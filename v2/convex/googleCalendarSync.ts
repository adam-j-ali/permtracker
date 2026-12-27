/**
 * Google Calendar Sync - Internal Queries and Mutations
 *
 * This file contains internal queries and mutations for calendar sync.
 * These run in Convex's standard runtime (not Node.js).
 *
 * The actions that make external API calls are in googleCalendarActions.ts
 * which runs in Node.js runtime.
 */

import type { Id } from "./_generated/dataModel";
import { internalQuery, internalMutation, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { sideOf } from "./lib/audience";
import { getDefaultCalendarPreferences } from "./lib/calendarEventExtractor";
import { calendarSyncCase } from "./lib/caseDates";
import { calendarPreferencesOf } from "./lib/calendarTypes";
import type {
  CaseDataForCalendar,
  UserCalendarPreferences,
} from "./lib/calendarTypes";
import { savedFactCalendars } from "./lib/switchedDeadlines";

// ============================================================================
// INTERNAL QUERIES
// ============================================================================

/**
 * Get case data for calendar sync
 *
 * Internal query to fetch case data needed for extracting calendar events.
 * Returns null if case not found or deleted.
 */
export const getCaseForCalendarSync = internalQuery({
  args: { caseId: v.id("cases") },
  handler: async (ctx, args): Promise<CaseDataForCalendar | null> => {
    const caseDoc = await ctx.db.get(args.caseId);

    if (!caseDoc || caseDoc.deletedAt) {
      return null;
    }

    return calendarSyncCase(caseDoc);
  },
});

/** The person's calendar switches as the sync reads them: the defaults with no profile, only what they've allowed, and which side they're on. */
export async function calendarPreferencesFor(ctx: QueryCtx, userId: Id<"users">): Promise<UserCalendarPreferences> {
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .unique();
  const prefs = profile ? calendarPreferencesOf(profile) : getDefaultCalendarPreferences();
  return { ...savedFactCalendars(prefs, await ctx.db.get("users", userId)), ownCase: sideOf(profile) === "waiting" };
}

export const getUserCalendarPreferences = internalQuery({
  args: { userId: v.id("users") },
  handler: (ctx, args): Promise<UserCalendarPreferences> => calendarPreferencesFor(ctx, args.userId),
});

/**
 * Get existing calendar event IDs for a case
 *
 * Internal query to fetch current event IDs before sync (for deletion).
 */
export const getCaseCalendarEventIds = internalQuery({
  args: { caseId: v.id("cases") },
  handler: async (ctx, args) => {
    const caseDoc = await ctx.db.get(args.caseId);
    return caseDoc?.calendarEventIds ?? null;
  },
});

/**
 * Get all cases for a user that have calendar events stored.
 *
 * Used by bulkDeleteEventsByType to find cases that need event cleanup
 * when a calendar sync preference is switched off.
 *
 * @param userId - The user ID to query cases for
 * @returns Array of cases with their _id and calendarEventIds
 */
export const getCasesWithCalendarEvents = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    // Get all non-deleted cases for the user
    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_id", (q) => q.eq("userId", args.userId))
      .filter((q) => q.eq(q.field("deletedAt"), undefined))
      .collect();

    // Filter to only cases that have calendarEventIds
    const casesWithEvents = cases
      .filter((c) => c.calendarEventIds !== undefined)
      .map((c) => ({
        _id: c._id,
        calendarEventIds: c.calendarEventIds,
      }));

    return casesWithEvents;
  },
});

// ============================================================================
// INTERNAL MUTATIONS
// ============================================================================

/**
 * Update calendar event IDs on a case
 *
 * Internal mutation to store the Google Calendar event IDs on a case
 * after sync completes.
 */
export const updateCaseCalendarEventIds = internalMutation({
  args: {
    caseId: v.id("cases"),
    calendarEventIds: v.object({
      pwd_expiration: v.optional(v.string()),
      eta9089_filing_window: v.optional(v.string()),
      eta9089_filing: v.optional(v.string()),
      filing_window_closes: v.optional(v.string()),
      eta9089_expiration: v.optional(v.string()),
      i140_filing_deadline: v.optional(v.string()),
      rfi_due: v.optional(v.string()),
      pwd_rfi_due: v.optional(v.string()),
      rfe_due: v.optional(v.string()),
      recruitment_end: v.optional(v.string()),
      recruitment_window_closes: v.optional(v.string()),
      job_order_start_deadline: v.optional(v.string()),
      notice_of_filing_start_deadline: v.optional(v.string()),
      first_sunday_ad_deadline: v.optional(v.string()),
      second_sunday_ad_deadline: v.optional(v.string()),
      audit_answer_due: v.optional(v.string()),
      denial_review_due: v.optional(v.string()),
      balca_request_due: v.optional(v.string()),
      pwd_review_due: v.optional(v.string()),
      supervised_ad_due: v.optional(v.string()),
      supervised_report_due: v.optional(v.string()),
      premium_action_due: v.optional(v.string()),
      biometrics_appointment: v.optional(v.string()),
      i485_interview: v.optional(v.string()),
      consular_interview: v.optional(v.string()),
      asylum_biometrics: v.optional(v.string()),
      asylum_interview: v.optional(v.string()),
      i130_interview: v.optional(v.string()),
      court_hearing_1: v.optional(v.string()),
      court_hearing_2: v.optional(v.string()),
      court_hearing_3: v.optional(v.string()),
      court_hearing_4: v.optional(v.string()),
      court_hearing_5: v.optional(v.string()),
      court_hearing_6: v.optional(v.string()),
      lca_filing_opens: v.optional(v.string()),
      h1b_petition_filing_opens: v.optional(v.string()),
      h1b_extension_filing_opens: v.optional(v.string()),
      h1b_stay_ends: v.optional(v.string()),
      h1b_extension_work_ends: v.optional(v.string()),
      h1b_six_years_end: v.optional(v.string()),
      h2_job_order_opens: v.optional(v.string()),
      h2_job_order_closes: v.optional(v.string()),
      h2_application_opens: v.optional(v.string()),
      h2_application_closes: v.optional(v.string()),
      h2a_application_due: v.optional(v.string()),
      h2_recruitment_report_due: v.optional(v.string()),
      h2_deficiency_response_due: v.optional(v.string()),
      h2_appeal_due: v.optional(v.string()),
      h2_three_years_end: v.optional(v.string()),
      work_visa_grace_ends: v.optional(v.string()),
      ead_renewal_opens: v.optional(v.string()),
      ead_expiration: v.optional(v.string()),
      ap_expiration: v.optional(v.string()),
      passport_expiration: v.optional(v.string()),
      i94_expiration: v.optional(v.string()),
      visa_stamp_expiration: v.optional(v.string()),
      i539_rfe_due: v.optional(v.string()),
      i751_window_opens: v.optional(v.string()),
      conditional_card_ends: v.optional(v.string()),
      n400_filing_opens: v.optional(v.string()),
      opt_ends: v.optional(v.string()),
      opt_unemployment_limit: v.optional(v.string()),
      stem_validation_due: v.optional(v.string()),
      stem_evaluation_due: v.optional(v.string()),
    }),
    /** The ids the sync started from: when the case holds others by now, or is gone, nothing is stored. */
    was: v.optional(v.record(v.string(), v.string())),
  },
  returns: v.boolean(),
  handler: async (ctx, args): Promise<boolean> => {
    if (args.was) {
      const now = await ctx.db.get("cases", args.caseId);
      const ids = (o: Record<string, string | undefined>) => JSON.stringify(Object.entries(o).filter(([, id]) => id).sort());
      if (!now || now.deletedAt || ids(now.calendarEventIds ?? {}) !== ids(args.was)) return false;
    }
    // Bookkeeping, not a change to the case: updatedAt stays, or every sync
    // would read as an edit (the weekly summary's "recent updates", a waiting
    // chat card refused as stale).
    await ctx.db.patch(args.caseId, {
      calendarEventIds: args.calendarEventIds,
    });
    return true;
  },
});

/**
 * Mark the newest job over every case (a sync of them all, or a clearing), so an older one still running stops before its
 * next case (googleCalendarActions.syncEach). Returns the mark.
 */
export const markCalendarJob = internalMutation({
  args: { userId: v.id("users") },
  returns: v.union(v.number(), v.null()),
  handler: async (ctx, args): Promise<number | null> => {
    const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", args.userId)).unique();
    if (!profile) return null;
    const at = Math.max(Date.now(), (profile.calendarResyncAt ?? 0) + 1);
    await ctx.db.patch(profile._id, { calendarResyncAt: at });
    return at;
  },
});

/**
 * Clear calendar event IDs on a case
 *
 * Internal mutation to remove all calendar event IDs from a case.
 * Called after events are deleted from Google Calendar.
 */
export const clearCaseCalendarEventIds = internalMutation({
  args: {
    caseId: v.id("cases"),
  },
  handler: async (ctx, args): Promise<void> => {
    // Bookkeeping, not a change to the case: updatedAt stays.
    await ctx.db.patch(args.caseId, {
      calendarEventIds: undefined,
    });
  },
});
