import { v } from "convex/values";

import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { getAdminEmail } from "./lib/admin";
import { openIdentity } from "./lib/accountLock";
import { extractUserIdFromAction } from "./lib/auth";
import { rows as mirrorRows } from "./lib/publicMirror";

/**
 * Our figures scored against DOL's own (figure_scores, written by scripts/score_official_figures.py after DOL's
 * Selected Statistics are read), for the admin's Scorecard tab only. An action because the scores sit in the
 * public-data database; the admin check mirrors adminScorecard.get. Returns the rows as a JSON string, or null before
 * the first scores exist (the table is made by the first run). `waits` holds the figures the scorer names that can't
 * score yet, each with why (figure_score_waits), as a JSON string: "[]" when none wait or before that table exists.
 */
const noTable = (error: unknown) => String(error instanceof Error ? error.message : error).includes("no such table");

export const get = action({
  args: {},
  returns: v.union(v.null(), v.object({ json: v.string(), waits: v.optional(v.string()) })),
  handler: async (ctx) => {
    const identity = await openIdentity(ctx);
    if (!identity) throw new Error("Unauthorized: Not authenticated");
    const userId = extractUserIdFromAction(identity.subject);
    const user = await ctx.runQuery(internal.admin.getUserEmail, { userId });
    if (!user || user.email !== getAdminEmail()) {
      throw new Error("Unauthorized: Admin access required");
    }
    const columns = `figure, scope, as_of, unit, ours, theirs, tolerance, gap, gap_pct, within, ours_source, theirs_source,
                theirs_read_on, note`;
    const order = "ORDER BY as_of DESC, figure, scope LIMIT 200";
    let got: unknown[];
    try {
      try {
        got = await mirrorRows(`SELECT ${columns}, kind FROM figure_scores ${order}`);
      } catch (error) {
        // A table from before Dec 9 2026 has no kind column until the scorer's next run adds it: every row is a score.
        if (!/no such column/i.test(String(error))) throw error;
        got = await mirrorRows(`SELECT ${columns} FROM figure_scores ${order}`);
      }
    } catch (error) {
      // Before the scorer's first run there's no table: say so in the panel, never as an error.
      if (noTable(error)) return null;
      throw error;
    }
    let waits: unknown[] = [];
    try {
      waits = await mirrorRows(`SELECT figure, scope, reason FROM figure_score_waits ORDER BY figure, scope LIMIT 200`);
    } catch (error) {
      // The waiting list's table comes with the scorer's first run after it shipped: until then nothing waits.
      if (!noTable(error)) throw error;
    }
    return { json: JSON.stringify(got), waits: JSON.stringify(waits) };
  },
});
