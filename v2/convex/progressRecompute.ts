/**
 * The recruitment stage's time-based progress, kept true in the stored case (perm_flow.md). After recruitment the case waits 30 days before the ETA 9089 can be filed: it reads
 * "Waiting period" (progressStatus "waiting_period") while they run, then moves on to the ETA 9089 stage, "Working".
 * The status rule (convex/lib/perm/statusCalculation.ts, calculateAutoStatus) says which, but a stored status changed
 * only when someone saved the case, so the lists and the "Waiting period" filter read a stale one: every such case
 * stored before Dec 1 2026 said "Filed", and one whose 30 days ran out said "Waiting period" until it was saved.
 *
 * This pass brings exactly those cases up to the rule: open (not deleted, not closed or complete), status set by the
 * dates (never `progressStatusOverride`), stored in the recruitment stage as "filed" or "waiting_period". Anything else
 * is left as it is. It runs once by hand for the old cases and then daily (convex/crons.ts), so a waiting period ends in
 * the stored case on the day it ends. A page at a time and safe to run twice; `dryRun` counts and writes nothing:
 *
 *   npx convex run progressRecompute:recomputeAll '{"dryRun":true}' --prod
 *   npx convex run progressRecompute:recomputeAll '{}' --prod
 */
import { ruleFor } from "./lib/caseRestage";
import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation } from "./_generated/server";

/** Cases per page: each page is one transaction. */
const PAGE = 200;

/** The stored stages this pass may correct: the recruitment stage's two time-based progress values. */
function inScope(c: Doc<"cases">): boolean {
  return (
    c.deletedAt === undefined &&
    c.progressStatusOverride !== true &&
    c.caseStatus === "recruitment" &&
    (c.progressStatus === "filed" || c.progressStatus === "waiting_period")
  );
}

/** What the status rule says for a stored case, from its own fields (lib/caseRestage.ts, the rule a save applies). */
export { ruleFor };

const pageResult = v.object({ read: v.number(), changed: v.number(), cursor: v.string(), done: v.boolean() });

export const recomputePage = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    dryRun: v.optional(v.boolean()),
    /** Cases per page, 1 to 500; 200 when left out. */
    numItems: v.optional(v.number()),
    /**
     * "roads": every open own road (ownRoad) whose status is set by its fields, brought up to the rule once, as when
     * a step's own number came to start the step (statusCalculation.ts). "numbers": every open case with a number in
     * its DOL case number box, once, as when a wage request's number stopped reading as a filed PERM. Left out: the
     * daily recruitment pass.
     */
    scope: v.optional(v.union(v.literal("roads"), v.literal("numbers"))),
  },
  returns: pageResult,
  handler: async (ctx, args) => {
    const numItems = Math.min(500, Math.max(1, Math.floor(args.numItems ?? PAGE)));
    const page = await ctx.db.query("cases").paginate({ numItems, cursor: args.cursor ?? null });
    let changed = 0;
    for (const c of page.page) {
      if (!(args.scope === "roads" ? roadInScope(c) : args.scope === "numbers" ? numberInScope(c) : inScope(c))) continue;
      const want = ruleFor(c);
      if (want.caseStatus === c.caseStatus && want.progressStatus === c.progressStatus) continue;
      changed += 1;
      // `updatedAt` is left alone: nobody edited the case, the calendar moved.
      if (!args.dryRun) await ctx.db.patch(c._id, { caseStatus: want.caseStatus, progressStatus: want.progressStatus });
    }
    return { read: page.page.length, changed, cursor: page.continueCursor, done: page.isDone };
  },
});

/** Every page of `recomputePage` in turn, with the totals. A failure part way is safe to run again. */
export const recomputeAll = internalAction({
  args: { dryRun: v.optional(v.boolean()), scope: v.optional(v.union(v.literal("roads"), v.literal("numbers"))) },
  returns: v.object({ dryRun: v.boolean(), read: v.number(), changed: v.number(), pages: v.number() }),
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? false;
    let cursor: string | null = null;
    let read = 0;
    let changed = 0;
    let pages = 0;
    for (;;) {
      const r: { read: number; changed: number; cursor: string; done: boolean } = await ctx.runMutation(
        internal.progressRecompute.recomputePage,
        { cursor, dryRun, ...(args.scope ? { scope: args.scope } : {}) },
      );
      read += r.read;
      changed += r.changed;
      pages += 1;
      if (r.done) break;
      cursor = r.cursor;
    }
    return { dryRun, read, changed, pages };
  },
});

/** An open case whose status is set by its fields: not deleted, not the sample, not set by hand, not ended. */
function openByRule(c: Doc<"cases">): boolean {
  return c.deletedAt === undefined && c.isSample !== true && c.progressStatusOverride !== true && c.caseStatus !== "closed" && c.caseStatus !== "complete";
}

/** A person's own road: the roads pass's scope. */
function roadInScope(c: Doc<"cases">): boolean {
  return c.ownRoad === true && openByRule(c);
}

/** A green card case, anyone's, with a number in its DOL case number box: the numbers pass's scope. */
function numberInScope(c: Doc<"cases">): boolean {
  return !!c.caseNumber && (c.caseType === undefined || c.caseType === "green-card") && openByRule(c);
}

