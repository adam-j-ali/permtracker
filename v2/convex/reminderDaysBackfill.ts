/**
 * One-time (owner, Tue Dec 1 2026, 9:05 PM): accounts still on the five reminder days every account stored before
 * Dec 1 2026 (30, 14, 7, 3 and 1 day before a deadline) move to the schedule a new account gets, a month, a week and a
 * day before (DEFAULT_REMINDER_DAYS). Any other list is one a person chose and stays. A deleted account's profile is
 * left alone. `updatedAt` is left alone too: nobody edited the profile.
 *
 * A page at a time and safe to run twice; `dryRun` counts and writes nothing. Every page in one go:
 *
 *   npx convex run reminderDaysBackfill:moveOldFiveDaysAll '{"dryRun":true}' --prod
 *   npx convex run reminderDaysBackfill:moveOldFiveDaysAll '{}' --prod
 *
 * Or by hand, page by page, passing back the cursor each page prints until it says done:
 *
 *   npx convex run reminderDaysBackfill:moveOldFiveDays '{"dryRun":true}' --prod
 *   npx convex run reminderDaysBackfill:moveOldFiveDays '{"cursor":"<the cursor printed>"}' --prod
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction, internalMutation } from "./_generated/server";
import { DEFAULT_REMINDER_DAYS, isOldReminderDays } from "./lib/userDefaults";

/** Profiles per page: a profile is small, but each page is one transaction. */
const PAGE = 200;

const pageResult = v.object({ read: v.number(), changed: v.number(), cursor: v.string(), done: v.boolean() });

export const moveOldFiveDays = internalMutation({
  args: {
    cursor: v.optional(v.union(v.string(), v.null())),
    dryRun: v.optional(v.boolean()),
    /** Profiles per page, 1 to 500; 200 when left out. */
    numItems: v.optional(v.number()),
  },
  returns: pageResult,
  handler: async (ctx, args) => {
    const numItems = Math.min(500, Math.max(1, Math.floor(args.numItems ?? PAGE)));
    const page = await ctx.db.query("userProfiles").paginate({ numItems, cursor: args.cursor ?? null });
    let changed = 0;
    for (const p of page.page) {
      if (p.deletedAt !== undefined) continue;
      if (!isOldReminderDays(p.reminderDaysBefore)) continue;
      changed += 1;
      if (!args.dryRun) await ctx.db.patch(p._id, { reminderDaysBefore: [...DEFAULT_REMINDER_DAYS] });
    }
    return { read: page.page.length, changed, cursor: page.continueCursor, done: page.isDone };
  },
});

/** Every page of `moveOldFiveDays` in turn, with the totals. A failure part way is safe to run again. */
export const moveOldFiveDaysAll = internalAction({
  args: { dryRun: v.optional(v.boolean()) },
  returns: v.object({ dryRun: v.boolean(), read: v.number(), changed: v.number(), pages: v.number() }),
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? false;
    let cursor: string | null = null;
    let read = 0;
    let changed = 0;
    let pages = 0;
    for (;;) {
      const page: { read: number; changed: number; cursor: string; done: boolean } = await ctx.runMutation(
        internal.reminderDaysBackfill.moveOldFiveDays,
        { cursor, dryRun },
      );
      pages += 1;
      read += page.read;
      changed += page.changed;
      if (page.done) break;
      cursor = page.cursor;
    }
    return { dryRun, read, changed, pages };
  },
});
