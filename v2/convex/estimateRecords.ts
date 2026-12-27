/**
 * The estimates a person was shown for their own case's steps, kept to measure how good each kind of estimate is
 * (PT-13; the scoring rule is convex/lib/estimateScore.ts). One record per case, step and week: the window shown
 * first that week, frozen. Scored once the step's decision is on the case; only totals are ever published.
 *
 * The USCIS steps' totals are counted after each day's scoring (tallyShown) and read by the public scorecard (uscisTotals).
 *
 * Off until its Privacy Policy line is live: ESTIMATE_SCORING=on (`npx convex env set ESTIMATE_SCORING on --prod`),
 * the policy text first, then this switch. Off, nothing is kept.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { scoreEstimate, SCORED_STEPS } from "./lib/estimateScore";
import { addTo, emptyTotals, estimateTotalsValidator, gradeShown, publicTotals } from "./lib/estimateTotals";
import { datedByKind } from "./lib/petitionKind";
import { easternDay } from "./lib/time";

export function scoringOpen(): boolean {
  return process.env.ESTIMATE_SCORING === "on";
}

export const scoringIsOpen = query({ args: {}, returns: v.boolean(), handler: async () => scoringOpen() });

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** More than this many records in one account's week is a script, not a person reading their cases. */
const MAX_A_WEEK = 40;
const SCORE_BATCH = 200;

/** The Monday of an Eastern day's week, "YYYY-MM-DD". */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/** Keep the window a person's own case showed for one of its steps, the first time this week. */
export const note = mutation({
  args: { caseId: v.id("cases"), step: v.string(), basis: v.string(), from: v.string(), to: v.string() },
  returns: v.null(),
  handler: async (ctx, a) => {
    if (!scoringOpen()) return null;
    if (!SCORED_STEPS.includes(a.step) || !ISO.test(a.from) || !ISO.test(a.to) || a.from > a.to || a.basis.length > 24) return null;
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    const c = await ctx.db.get(a.caseId);
    if (!c || c.userId !== userId || c.deletedAt !== undefined || c.isSample || datedByKind(a, c)) return null;
    const week = mondayOf(easternDay());
    const held = await ctx.db
      .query("estimateRecords")
      .withIndex("by_case_step_week", (q) => q.eq("caseId", a.caseId).eq("step", a.step).eq("week", week))
      .first();
    if (held) return null;
    const thisWeek = await ctx.db
      .query("estimateRecords")
      .withIndex("by_user_week", (q) => q.eq("userId", userId).eq("week", week))
      .take(MAX_A_WEEK);
    if (thisWeek.length >= MAX_A_WEEK) return null;
    await ctx.db.insert("estimateRecords", { userId, caseId: a.caseId, step: a.step, basis: a.basis, from: a.from, to: a.to, week });
    return null;
  },
});

/**
 * Score every unscored record whose step is now decided, a page at a time (the next page scheduled with its cursor, so
 * no row is read twice in a pass). A record whose case is gone is deleted with it.
 */
export const scoreDue = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db
      .query("estimateRecords")
      .withIndex("by_outcome", (q) => q.eq("outcome", undefined))
      .paginate({ cursor: cursor ?? null, numItems: SCORE_BATCH });
    for (const r of page.page) {
      const c = await ctx.db.get(r.caseId);
      if (!c || c.deletedAt !== undefined) {
        await ctx.db.delete(r._id);
        continue;
      }
      const s = scoreEstimate(r, c as unknown as Record<string, unknown>);
      if (s) await ctx.db.patch(r._id, s);
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.estimateRecords.scoreDue, { cursor: page.continueCursor });
    else if (scoringOpen()) await ctx.scheduler.runAfter(0, internal.estimateRecords.tallyShown, {});
    return null;
  },
});

const TALLY_BATCH = 100;

/**
 * Count the day's totals for the USCIS steps, a page at a time in case and step order, so the first record of each pair
 * is the first range that case was shown. The last page replaces the one stored row.
 */
export const tallyShown = internalMutation({
  args: { cursor: v.optional(v.string()), last: v.optional(v.string()), totals: v.optional(estimateTotalsValidator) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const today = easternDay();
    const page = await ctx.db
      .query("estimateRecords")
      .withIndex("by_case_step_week")
      .paginate({ cursor: a.cursor ?? null, numItems: TALLY_BATCH });
    let last = a.last;
    let totals = a.totals ?? emptyTotals();
    for (const r of page.page) {
      const key = `${r.caseId}|${r.step}`;
      if (key === last) continue;
      last = key;
      const c = await ctx.db.get(r.caseId);
      const graded = c ? gradeShown(r, c as unknown as Record<string, unknown>, today) : null;
      if (graded) totals = addTo(totals, graded);
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.estimateRecords.tallyShown, { cursor: page.continueCursor, last, totals });
      return null;
    }
    const held = await ctx.db.query("estimateTotals").first();
    if (held) await ctx.db.replace(held._id, { on: today, totals });
    else await ctx.db.insert("estimateTotals", { on: today, totals });
    return null;
  },
});

const COUNT = v.union(v.number(), v.null());

/** The USCIS steps' totals as the public scorecard prints them; null while scoring is off or before the first count. */
export const uscisTotals = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      on: v.string(),
      rows: v.array(
        v.object({
          group: v.union(v.literal("i140"), v.literal("i140Posted"), v.literal("i485"), v.literal("i485Posted")),
          recorded: COUNT,
          graded: COUNT,
          exceptions: COUNT,
          inside: v.union(v.number(), v.literal("few"), v.literal("all but few"), v.null()),
          readableOn: v.union(v.string(), v.null()),
        }),
      ),
    }),
  ),
  handler: async (ctx) => {
    if (!scoringOpen()) return null;
    const held = await ctx.db.query("estimateTotals").first();
    return held ? { on: held.on, rows: publicTotals(held.totals) } : null;
  },
});
