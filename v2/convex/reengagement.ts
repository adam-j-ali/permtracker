/**
 * Re-engagement nudge + weekly-digest auto-pause.
 *
 * Flow for a verified user who has email and the weekly digest ON, has at least one
 * live case of their own, and has gone quiet:
 *   1. After INACTIVE_DAYS with no activity, send ONE "we've missed you" email
 *      and stamp reengagementNudgeSentAt.
 *   2. If still no activity SUPPRESS_GRACE_DAYS after that nudge, pause the weekly
 *      digest (emailWeeklyDigest=false) and stamp weeklyDigestSuppressedAt.
 *
 * Logging back in clears reengagementNudgeSentAt (recordMyLogin) so the cycle can
 * restart later. The auto-pause is NOT auto-undone on login — instead the in-app
 * banner (getReengagementBannerState) lets the user turn the digest back on, so
 * the choice stays explicit. Deadline reminders are never affected.
 *
 * @module
 */

import {
  query,
  mutation,
  internalQuery,
  internalMutation,
  internalAction,
} from "./_generated/server";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { countLiveCases } from "./lib/liveCases";
import { loggers } from "./lib/logging";
import { MS_PER_DAY } from "./lib/time";
import { accountFirstName } from "./lib/replyName";

const log = loggers.scheduler;

/** The user's profile row (or null), by user id. */
function getProfileByUserId(ctx: QueryCtx | MutationCtx, userId: Id<"users">) {
  return ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .unique();
}

/** Days of no activity before the first nudge. */
const INACTIVE_DAYS = 60;
/** Days after the nudge, still inactive, before the weekly digest is paused. */
const SUPPRESS_GRACE_DAYS = 14;

/** Profiles read at once, and pages one run reads before it hands the rest to the next. */
const PAGE_SIZE = 200;
const PAGES_A_RUN = 25;

/** What a profile's own row says is owed: the nudge, the pause, or nothing. */
function owed(profile: Doc<"userProfiles">, now: number): "nudge" | "pause" | null {
  // Digest is ON unless explicitly false (matches getUsersForWeeklyDigest's
  // `!== false`), so legacy profiles with `undefined` are covered, not skipped.
  if (profile.emailWeeklyDigest === false) return null; // nothing to pause
  // The master switch in Settings: an account with email off gets none of this.
  if (profile.emailNotificationsEnabled === false) return null;
  if (profile.deletedAt !== undefined) return null;
  const lastSeen = profile.lastActiveAt ?? profile.lastLoginAt ?? profile._creationTime;
  if (lastSeen >= now - INACTIVE_DAYS * MS_PER_DAY) return null; // still active
  const nudgedAt = profile.reengagementNudgeSentAt;
  if (nudgedAt === undefined) return "nudge";
  const unanswered =
    now - nudgedAt > SUPPRESS_GRACE_DAYS * MS_PER_DAY &&
    lastSeen < nudgedAt && // no activity since the nudge
    profile.weeklyDigestSuppressedAt === undefined;
  return unanswered ? "pause" : null;
}

/** One page of profiles, with those on it that look owed something. The claim checks each again. */
export const candidatePage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()), now: v.number(), pageSize: v.number() },
  returns: v.object({ ids: v.array(v.id("userProfiles")), continueCursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, { cursor, now, pageSize }) => {
    const page = await ctx.db.query("userProfiles").paginate({ numItems: pageSize, cursor });
    return {
      ids: page.page.filter((p) => owed(p, now) !== null).map((p) => p._id),
      continueCursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

/**
 * One account's nudge or pause, in one transaction: the rules read again, the stamp written and the email scheduled
 * together. An account met twice (a page read again, two runs at once) finds the stamp and is skipped.
 *
 * NOTE: the nudge is stamped here even though the send is best-effort and won't throw back. If Resend is broadly down
 * during a run, accounts are stamped without an email arriving, and the pause 14 days later could still come. Each
 * failed send is recordError'd, so the outage is visible; gating the pause on a confirmed delivery was judged not worth
 * the extra state for this low-stakes path.
 */
export const claimFor = internalMutation({
  args: { profileId: v.id("userProfiles"), now: v.number(), delayMs: v.number() },
  returns: v.union(v.literal("nudged"), v.literal("paused"), v.literal("skipped")),
  handler: async (ctx, { profileId, now, delayMs }) => {
    const profile = await ctx.db.get(profileId);
    const due = profile && owed(profile, now);
    if (!profile || !due) return "skipped";

    const user = await ctx.db.get(profile.userId);
    if (!user || user.deletedAt || !user.email) return "skipped";

    // The email says "your N cases are still being tracked" and warns that the weekly
    // case summary will pause. Neither is true of an account with no case of its own
    // (none, or only the sample), which never gets a summary.
    const liveCases = await countLiveCases(ctx, profile.userId);
    if (liveCases === 0) return "skipped";

    if (due === "pause") {
      await ctx.db.patch(profileId, { emailWeeklyDigest: false, weeklyDigestSuppressedAt: now, updatedAt: now });
      return "paused";
    }
    await ctx.db.patch(profileId, { reengagementNudgeSentAt: now, updatedAt: now });
    await ctx.scheduler.runAfter(delayMs, internal.notificationActions.sendReengagementNudge, {
      to: user.email,
      userName: accountFirstName(profile, user) ?? (user.email.split("@")[0] || "there"),
      activeCaseCount: liveCases,
    });
    return "nudged";
  },
});

/**
 * Daily: nudge newly-inactive users, and pause the weekly digest for those whose
 * nudge went unanswered through the grace period. Reads the profiles a page at a
 * time, and past PAGES_A_RUN pages schedules itself from where it stopped, with
 * the counts so far.
 */
export const runReengagementCheck = internalAction({
  args: {
    cursor: v.optional(v.string()),
    nudged: v.optional(v.number()),
    suppressed: v.optional(v.number()),
    /** Smaller in tests. */
    pageSize: v.optional(v.number()),
    pagesARun: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ nudged: number; suppressed: number }> => {
    const now = Date.now();
    let cursor: string | null = args.cursor ?? null;
    let nudged = args.nudged ?? 0;
    let suppressed = args.suppressed ?? 0;
    let sentNow = 0;

    for (let page = 0; page < (args.pagesARun ?? PAGES_A_RUN); page++) {
      const { ids, continueCursor, isDone }: { ids: Id<"userProfiles">[]; continueCursor: string; isDone: boolean } =
        await ctx.runQuery(internal.reengagement.candidatePage, { cursor, now, pageSize: args.pageSize ?? PAGE_SIZE });
      for (const profileId of ids) {
        const did = await ctx.runMutation(internal.reengagement.claimFor, { profileId, now, delayMs: sentNow * 1000 });
        if (did === "nudged") {
          nudged++;
          sentNow++; // one email a second
        } else if (did === "paused") suppressed++;
      }
      if (isDone) {
        log.info("Reengagement check complete", { nudged, suppressed });
        return { nudged, suppressed };
      }
      cursor = continueCursor;
    }

    // Starts after this run's last email, so the two never send in the same second.
    await ctx.scheduler.runAfter(sentNow * 1000, internal.reengagement.runReengagementCheck, {
      ...args,
      cursor: cursor ?? undefined,
      nudged,
      suppressed,
    });
    return { nudged, suppressed };
  },
});

// ============================================================================
// IN-APP BANNER (client-facing)
// ============================================================================

/** True if the current user's weekly digest was auto-paused (drives the banner). */
export const getReengagementBannerState = query({
  args: {},
  handler: async (ctx): Promise<{ weeklyDigestPaused: boolean }> => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return { weeklyDigestPaused: false };
    const profile = await getProfileByUserId(ctx, userId);
    return { weeklyDigestPaused: profile?.weeklyDigestSuppressedAt !== undefined };
  },
});

/** Turn the weekly digest back on (from the banner) and clear the paused state. */
export const reactivateWeeklyDigest = mutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    const userId = await getCurrentUserId(ctx);
    const profile = await getProfileByUserId(ctx, userId);
    if (!profile) throw new Error("Profile not found");
    await ctx.db.patch(profile._id, {
      emailWeeklyDigest: true,
      weeklyDigestSuppressedAt: undefined,
      reengagementNudgeSentAt: undefined,
      updatedAt: Date.now(),
    });
  },
});

/**
 * Acknowledge the pause without re-enabling: clears the paused marker so the
 * banner stops showing, but leaves the weekly digest OFF.
 */
export const dismissReengagementBanner = mutation({
  args: {},
  handler: async (ctx): Promise<void> => {
    const userId = await getCurrentUserId(ctx);
    const profile = await getProfileByUserId(ctx, userId);
    if (!profile) return;
    await ctx.db.patch(profile._id, {
      weeklyDigestSuppressedAt: undefined,
      updatedAt: Date.now(),
    });
  },
});
