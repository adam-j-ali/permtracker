/**
 * The green card quiz's anonymous count (/tools/which-green-card and /self-petition): each finished quiz adds one to
 * the row for its Eastern day, its result (the codes that fit, or "none") and the page that opened it (a "skip the
 * wait" door, or "direct"). The admin page shows the last 30 days (`forAdmin`).
 *
 * Counters only: no row per person or per finish, no address, account, time finer than the Eastern day, or free
 * text, so nothing here is personal data.
 *
 * Public-endpoint checklist: the write is `record`, an internal mutation behind POST /quiz/result (convex/http.ts),
 * which caps the body and narrows its shape first. `record` checks every code against the quiz's own list and the
 * opening page against the fixed list (convex/lib/quizResults.ts), then charges the global daily budget
 * (`quizResultDaily` in convex/rateLimitConfig.ts) before it writes. A refused input or a spent budget writes nothing.
 *
 * @module
 */

import { v } from "convex/values";

import { internalMutation, query, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./lib/admin";
import { isQuizFrom, NO_FIT, QUIZ_LEFT_SCREENS, QUIZ_LEFT_STEP, quizAnswerRows, quizLeftRow, quizResultKey } from "./lib/quizResults";
import { easternDay } from "./lib/time";
import { rateLimiter } from "./rateLimitConfig";

/** The most rows the admin read takes: 30 days of every result and page seen in them, with room to spare. */
const ADMIN_READ = 5000;
const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const record = internalMutation({
  args: {
    fits: v.array(v.string()),
    from: v.string(),
    /** The answers, absent from a page opened before they were sent. */
    answers: v.optional(
      v.object({ sponsor: v.string(), job: v.optional(v.union(v.string(), v.null())), qualification: v.string(), statements: v.array(v.string()) }),
    ),
  },
  returns: v.object({ ok: v.boolean(), refused: v.optional(v.union(v.literal("input"), v.literal("budget"))) }),
  handler: async (ctx, args) => {
    const fits = quizResultKey(args.fits);
    if (fits === null || !isQuizFrom(args.from)) return { ok: false, refused: "input" as const };
    // The day's budget is charged before the count it guards: a refusal leaves nothing behind.
    const budget = await rateLimiter.limit(ctx, "quizResultDaily");
    if (!budget.ok) return { ok: false, refused: "budget" as const };
    const day = easternDay(Date.now());
    const row = await ctx.db
      .query("quizResults")
      .withIndex("by_day_and_fits_and_from", (q) => q.eq("day", day).eq("fits", fits).eq("from", args.from))
      .unique();
    if (row) await ctx.db.patch(row._id, { count: row.count + 1 });
    else await ctx.db.insert("quizResults", { day, fits, from: args.from, count: 1 });
    // Each answer on its own row; answers the quiz doesn't offer count nothing, and the result above still counts.
    for (const a of (args.answers ? quizAnswerRows(args.answers) : null) ?? []) {
      const had = await ctx.db
        .query("quizAnswers")
        .withIndex("by_day_and_step_and_choice", (q) => q.eq("day", day).eq("step", a.step).eq("choice", a.choice))
        .unique();
      if (had) await ctx.db.patch(had._id, { count: had.count + 1 });
      else await ctx.db.insert("quizAnswers", { day, step: a.step, choice: a.choice, count: 1 });
    }
    return { ok: true };
  },
});

/**
 * A quiz left before its result, on the screen the visitor was on, once they'd picked an answer: one count a run,
 * charged to the same daily budget as a finished one. Nothing else is stored.
 */
export const recordLeft = internalMutation({
  args: { screen: v.string() },
  returns: v.object({ ok: v.boolean(), refused: v.optional(v.union(v.literal("input"), v.literal("budget"))) }),
  handler: async (ctx, args) => {
    const row = quizLeftRow(args.screen);
    if (!row) return { ok: false, refused: "input" as const };
    const budget = await rateLimiter.limit(ctx, "quizResultDaily");
    if (!budget.ok) return { ok: false, refused: "budget" as const };
    const day = easternDay(Date.now());
    const had = await ctx.db
      .query("quizAnswers")
      .withIndex("by_day_and_step_and_choice", (q) => q.eq("day", day).eq("step", row.step).eq("choice", row.choice))
      .unique();
    if (had) await ctx.db.patch(had._id, { count: had.count + 1 });
    else await ctx.db.insert("quizAnswers", { day, step: row.step, choice: row.choice, count: 1 });
    return { ok: true };
  },
});

/**
 * Finished quizzes since an Eastern day (the admin page asks for its last 30), summed over the days by result and
 * opening page. For the admin only.
 */
export const forAdmin = query({
  args: { since: v.string() },
  returns: v.object({
    since: v.string(),
    rows: v.array(v.object({ fits: v.string(), from: v.string(), count: v.number() })),
    /** Each answer's count over the same days, question by question. */
    answers: v.array(v.object({ step: v.string(), choice: v.string(), count: v.number() })),
    capped: v.boolean(),
  }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    if (!ISO_DAY_RE.test(args.since)) throw new Error("since must be a day, YYYY-MM-DD");
    const read = await ctx.db
      .query("quizResults")
      .withIndex("by_day_and_fits_and_from", (q) => q.gte("day", args.since))
      .take(ADMIN_READ);
    const sums = new Map<string, { fits: string; from: string; count: number }>();
    for (const r of read) {
      const key = `${r.fits}|${r.from}`;
      const had = sums.get(key);
      if (had) had.count += r.count;
      else sums.set(key, { fits: r.fits, from: r.from, count: r.count });
    }
    const picked = await ctx.db
      .query("quizAnswers")
      .withIndex("by_day_and_step_and_choice", (q) => q.gte("day", args.since))
      .take(ADMIN_READ);
    const answers = new Map<string, { step: string; choice: string; count: number }>();
    for (const r of picked) {
      const key = `${r.step}|${r.choice}`;
      const had = answers.get(key);
      if (had) had.count += r.count;
      else answers.set(key, { step: r.step, choice: r.choice, count: r.count });
    }
    return {
      since: args.since,
      rows: [...sums.values()],
      answers: [...answers.values()],
      capped: read.length >= ADMIN_READ || picked.length >= ADMIN_READ,
    };
  },
});

/**
 * Finished quizzes per Eastern day since `since` (YYYY-MM-DD), and how many of them fit at least one category: the
 * morning report's quiz line (convex/dailyReport.ts). Counts only.
 */
export async function quizDays(
  ctx: QueryCtx,
  since: string,
): Promise<Array<{ day: string; finished: number; qualified: number; left: number; leftAt: Record<string, number> }>> {
  const read = await ctx.db
    .query("quizResults")
    .withIndex("by_day_and_fits_and_from", (q) => q.gte("day", since))
    .take(ADMIN_READ);
  type Day = { day: string; finished: number; qualified: number; left: number; leftAt: Record<string, number> };
  const days = new Map<string, Day>();
  const dayOf = (day: string): Day => {
    const d = days.get(day) ?? { day, finished: 0, qualified: 0, left: 0, leftAt: {} };
    days.set(day, d);
    return d;
  };
  for (const r of read) {
    const d = dayOf(r.day);
    d.finished += r.count;
    if (r.fits !== NO_FIT) d.qualified += r.count;
  }
  // Each day's quizzes left before the result, by the screen left on (one index range a day: step "left" only).
  for (const day of lastDays(since)) {
    const left = await ctx.db
      .query("quizAnswers")
      .withIndex("by_day_and_step_and_choice", (q) => q.eq("day", day).eq("step", QUIZ_LEFT_STEP))
      .take(QUIZ_LEFT_SCREENS.length);
    for (const r of left) {
      const d = dayOf(day);
      d.left += r.count;
      d.leftAt[r.choice] = (d.leftAt[r.choice] ?? 0) + r.count;
    }
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** The Eastern days from `since` through today, at most 31. */
function lastDays(since: string): string[] {
  const out: string[] = [];
  const today = easternDay(Date.now());
  for (let d = new Date(`${since}T12:00:00Z`); out.length < 31; d = new Date(d.getTime() + 86_400_000)) {
    const day = d.toISOString().slice(0, 10);
    if (day > today) break;
    out.push(day);
  }
  return out;
}
