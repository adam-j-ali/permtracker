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

import { internalMutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/admin";
import { isQuizFrom, quizResultKey } from "./lib/quizResults";
import { easternDay } from "./lib/time";
import { rateLimiter } from "./rateLimitConfig";

/** The most rows the admin read takes: 30 days of every result and page seen in them, with room to spare. */
const ADMIN_READ = 5000;
const ISO_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const record = internalMutation({
  args: { fits: v.array(v.string()), from: v.string() },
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
    return { since: args.since, rows: [...sums.values()], capped: read.length >= ADMIN_READ };
  },
});
