/**
 * Failed background runs. Convex keeps how every scheduled function ended for seven days, but a job in crons.ts that
 * throws is noted nowhere we can read. So each of those starts here, through the scheduler (the loop at the end of
 * crons.ts), and `look` records every run that failed: the admin page, the morning report and Sentry read those records.
 */

import { v } from "convex/values";
import { makeFunctionReference } from "convex/server";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { recordError } from "./lib/errorRecording";
import { MS_PER_HOUR } from "./lib/time";

/** Runs read in one pass; the next page goes in a mutation of its own. */
const PAGE = 1000;
/** Failures recorded in one page, so a day of one failing send isn't a thousand records. */
const RECORDED_A_PAGE = 20;
/** How long Convex keeps a finished run, with a day to spare. */
const KEPT_HOURS = 8 * 24;

export const start = internalMutation({
  args: { name: v.string(), args: v.record(v.string(), v.any()) },
  returns: v.null(),
  handler: async (ctx, { name, args }) => {
    await ctx.scheduler.runAfter(0, makeFunctionReference<"action">(name), args);
    return null;
  },
});

/**
 * Records the failures among the runs created in the last `hours`, each once. The first page fixes the time it reads
 * from and hands it on: Convex refuses a cursor on a range that has moved.
 */
export const look = internalMutation({
  args: { hours: v.number(), next: v.optional(v.object({ since: v.number(), cursor: v.string() })) },
  returns: v.number(),
  handler: async (ctx, { hours, next }) => {
    const now = Date.now();
    const since = next?.since ?? now - hours * MS_PER_HOUR;
    const runs = await ctx.db.system
      .query("_scheduled_functions")
      .withIndex("by_creation_time", (q) => q.gt("_creationTime", since))
      .paginate({ numItems: PAGE, cursor: next?.cursor ?? null });
    if (!runs.isDone) await ctx.scheduler.runAfter(0, internal.failedRuns.look, { hours, next: { since, cursor: runs.continueCursor } });

    const failed = runs.page.flatMap((r) => (r.state.kind === "failed" ? [{ id: r._id as string, name: r.name, error: r.state.error }] : []));
    if (failed.length === 0) return 0;
    const known = await ctx.db.query("systemErrors").withIndex("by_created_at", (q) => q.gt("createdAt", now - KEPT_HOURS * MS_PER_HOUR)).collect();
    const recorded = new Set(known.map((e) => e.resourceId));
    const fresh = failed.filter((f) => !recorded.has(f.id)).slice(0, RECORDED_A_PAGE);
    for (const f of fresh) {
      // The first line alone: a refused argument's error prints the arguments under it, a person's address among them.
      await recordError(ctx, "cron", f.name.replace(".js:", "."), new Error(String(f.error).split("\n")[0]), { resourceId: f.id });
    }
    return fresh.length;
  },
});
