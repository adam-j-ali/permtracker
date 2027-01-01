/**
 * Onboarding Convex Functions
 *
 * Manages the onboarding wizard, product tour, and getting-started checklist state.
 * State is stored on the userProfiles table.
 */

import type { MutationCtx } from "./_generated/server";
import { query, mutation, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { OWN_CASE_ROLE, audienceOf, sideOf } from "./lib/audience";
import { CASE_UPDATES_ON_FROM } from "./lib/userDefaults";
import { ConvexError, v } from "convex/values";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { buildSampleCaseDates } from "./lib/sampleCase";
import { joinsPractice, lookSoon } from "./lib/practiceNews";
import { FIRM_DAY_EMAIL_ON } from "./lib/firmDayEmailSwitch";

/**
 * Lookup the authenticated user's profile. Throws if not found.
 *
 * Each failure is a ConvexError so its words reach the browser and Sentry: a plain Error arrives as a masked
 * "Server Error", and that was all Sentry 46, 4B, 57 and 5C (Oct 23 2026, skipping the wizard three minutes after
 * sign-up) could show.
 */
async function requireProfile(ctx: MutationCtx) {
  const userId = await getCurrentUserIdOrNull(ctx);
  if (userId === null) throw new ConvexError("Not signed in");
  const profiles = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .take(2);
  if (profiles.length === 0) throw new ConvexError("User profile not found");
  if (profiles.length > 1) throw new ConvexError("More than one user profile");
  return profiles[0]!;
}

/**
 * Get current user's onboarding state.
 * Returns null if not authenticated or no profile exists.
 */
export const getOnboardingState = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return null;

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    // An account scheduled for deletion is not onboarded again.
    if (!profile || profile.deletedAt !== undefined) return null;

    return {
      onboardingStep: (profile.onboardingStep as string | undefined) ?? null,
      onboardingCompletedAt: profile.onboardingCompletedAt ?? null,
      onboardingChecklist: profile.onboardingChecklist ?? [],
      onboardingChecklistDismissed: profile.onboardingChecklistDismissed ?? false,
      termsAcceptedAt: profile.termsAcceptedAt ?? null,
      fullName: profile.fullName ?? null,
    };
  },
});

/**
 * Update onboarding step (wizard/tour progress).
 */
/** Valid onboarding step values */
const onboardingStepValidator = v.union(
  v.literal("welcome"),
  v.literal("role"),
  v.literal("create_case"),
  v.literal("value_preview"),
  v.literal("completion"),
  v.literal("tour_pending"),
  v.literal("tour_completed"),
  v.literal("done")
);

/** Valid checklist item IDs */
const checklistItemValidator = v.union(
  v.literal("create_case"),
  v.literal("add_dates"),
  v.literal("explore_calendar"),
  v.literal("setup_notifications"),
  v.literal("try_assistant"),
  v.literal("explore_settings")
);

/** Valid role values */
const roleValidator = v.union(
  v.literal("Immigration Attorney"),
  v.literal("Paralegal"),
  v.literal("HR Professional"),
  v.literal("Employer/Petitioner"),
  v.literal("Waiting on my own case"),
  v.literal("Managing cases"),
  v.literal("Other")
);

export const updateOnboardingStep = mutation({
  args: {
    step: onboardingStepValidator,
  },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);

    const update: Record<string, unknown> = {
      onboardingStep: args.step,
      updatedAt: Date.now(),
    };

    // Set completedAt when wizard finishes (entering tour or skipping directly to done)
    if (
      (args.step === "tour_pending" || args.step === "tour_completed" || args.step === "done") &&
      !profile.onboardingCompletedAt
    ) {
      update.onboardingCompletedAt = Date.now();
    }

    await ctx.db.patch(profile._id, update);
  },
});

/**
 * Save role selection during onboarding.
 * Updates jobTitle field on the user profile.
 */
export const saveOnboardingRole = mutation({
  args: {
    role: roleValidator,
  },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    // A new account's first role turns its case updates on (CASE_UPDATES_ON_FROM): at once for the waiting side, once a
    // day for an account that manages cases (FIRM_DAY_EMAIL_ON). A later role change never flips either.
    const firstRole = !profile.jobTitle && profile._creationTime >= CASE_UPDATES_ON_FROM;
    const waitingFromStart = firstRole && args.role === OWN_CASE_ROLE;
    const managingFromStart = FIRM_DAY_EMAIL_ON && firstRole && audienceOf(args.role) === "practice";

    await ctx.db.patch(profile._id, {
      jobTitle: args.role,
      ...(waitingFromStart ? { emailStatusUpdates: true } : {}),
      ...(managingFromStart ? { emailStatusUpdates: true, emailStatusUpdatesDaily: true } : {}),
      updatedAt: Date.now(),
    });
    if (joinsPractice(profile.jobTitle, args.role)) await lookSoon(ctx, profile.userId, true);
  },
});

/**
 * Mark a checklist item as complete.
 */
export const completeChecklistItem = mutation({
  args: {
    itemId: checklistItemValidator,
  },
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);

    if (profile.onboardingChecklistDismissed) return;

    const currentItems = profile.onboardingChecklist ?? [];
    if (currentItems.includes(args.itemId)) return;

    await ctx.db.patch(profile._id, {
      onboardingChecklist: [...currentItems, args.itemId],
      updatedAt: Date.now(),
    });
  },
});

/**
 * Restart just the product tour (not the full wizard).
 * Keeps onboardingCompletedAt so wizard doesn't re-show.
 */
export const restartTour = mutation({
  args: {},
  handler: async (ctx) => {
    const profile = await requireProfile(ctx);
    await ctx.db.patch(profile._id, {
      onboardingStep: "tour_pending",
      updatedAt: Date.now(),
    });
  },
});

/**
 * Create a sample case for onboarding.
 * Pre-populates a realistic PERM case filled through Recruitment stage.
 * Called when user completes or skips the onboarding wizard.
 */
export const createSampleCase = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserId(ctx);

    // The sample is a firm's PERM case mid-recruitment: someone waiting on their own green card gets none.
    const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).first();
    if (sideOf(profile) === "waiting") return null;

    // Check if user already has a sample case (idempotent). Reads only this user's cases, stopping at the first sample.
    for await (const existing of ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", userId))) {
      if (existing.isSample === true) return existing._id;
    }

    const now = Date.now();

    // Build PERM-compliant dates relative to today.
    // All dates must pass validateCase() — see convex/lib/perm/validators/.
    const sampleDates = buildSampleCaseDates();

    const caseId = await ctx.db.insert("cases", {
      userId,
      isSample: true,
      employerName: "Acme Technology Inc.",
      positionTitle: "Senior Software Engineer",
      beneficiaryIdentifier: "Sample Beneficiary",
      caseStatus: "recruitment",
      progressStatus: "working",
      progressStatusOverride: true,
      priorityLevel: "normal",
      isFavorite: false,
      isPinned: false,
      isProfessionalOccupation: true,
      recruitmentApplicantsCount: 3,
      additionalRecruitmentMethods: [
        { method: "employer_website", date: sampleDates.additionalMethod1Date, description: "Posted on careers page" },
        { method: "job_website_ad", date: sampleDates.additionalMethod2Date, description: "Metro Job Board" },
        { method: "campus_placement", date: sampleDates.additionalMethod3Date, description: "Sample State University" },
      ],
      tags: ["sample"],
      documents: [],
      // Demo data: no Google Calendar events, so no calendar reminders.
      calendarSyncEnabled: false,
      showOnTimeline: true,

      // PWD dates (completed)
      pwdFilingDate: sampleDates.pwdFilingDate,
      pwdDeterminationDate: sampleDates.pwdDeterminationDate,
      pwdExpirationDate: sampleDates.pwdExpirationDate,
      pwdCaseNumber: "P-100-00000-000000",
      pwdWageAmount: 155000, // $155,000
      pwdWageLevel: "Level III",

      // Recruitment dates (in progress)
      jobOrderStartDate: sampleDates.jobOrderStartDate,
      jobOrderEndDate: sampleDates.jobOrderEndDate,
      sundayAdFirstDate: sampleDates.sundayAdFirstDate,
      sundayAdSecondDate: sampleDates.sundayAdSecondDate,
      sundayAdNewspaper: "Metro Daily News",
      noticeOfFilingStartDate: sampleDates.noticeOfFilingStartDate,
      noticeOfFilingEndDate: sampleDates.noticeOfFilingEndDate,

      // Derived recruitment dates
      recruitmentStartDate: sampleDates.jobOrderStartDate,
      recruitmentEndDate: undefined, // Still in progress
      recruitmentWindowCloses: undefined,
      filingWindowOpens: undefined,
      filingWindowCloses: undefined,

      // No ETA 9089 or I-140 yet (not that far along)
      rfiEntries: [],
      rfeEntries: [],

      socCode: "15-1252",
      socTitle: "Software Developers",
      jobOrderState: "CA",

      notes: [
        {
          id: "sample-note-1",
          content: "This is a sample case showing what a PERM case looks like mid-recruitment. Delete the sample anytime from the case menu.",
          createdAt: now,
          status: "pending" as const,
          category: "internal" as const,
        },
      ],

      createdAt: now,
      updatedAt: now,
    });

    return caseId;
  },
});

/**
 * Dismiss the entire onboarding checklist.
 */
export const dismissChecklist = mutation({
  args: {},
  handler: async (ctx) => {
    const profile = await requireProfile(ctx);

    await ctx.db.patch(profile._id, {
      onboardingChecklistDismissed: true,
      onboardingStep: "done",
      updatedAt: Date.now(),
    });
  },
});

// ============================================================================
// Sample Case Migration
// ============================================================================

/** Profiles read per run of `removeWaitingSamples`; the rest follow in the runs it schedules. */
const SAMPLE_SWEEP_PAGE = 200;

/**
 * Remove the sample case from every waiting account (made before `createSampleCase` stopped making one there): a
 * soft delete, the way the case menu deletes it. Walks the profiles a page at a time and schedules the next page
 * itself (a scheduler drops a return value); managing accounts keep theirs.
 */
export const removeWaitingSamples = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())), removedSoFar: v.optional(v.number()) },
  returns: v.object({ removed: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query("userProfiles").paginate({ cursor: args.cursor ?? null, numItems: SAMPLE_SWEEP_PAGE });
    let removed = 0;
    const now = Date.now();
    for (const profile of page.page) {
      if (sideOf(profile) !== "waiting") continue;
      for await (const c of ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", profile.userId))) {
        if (c.isSample !== true || c.deletedAt !== undefined) continue;
        await ctx.db.patch(c._id, { deletedAt: now, updatedAt: now });
        removed++;
      }
    }
    const total = (args.removedSoFar ?? 0) + removed;
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.onboarding.removeWaitingSamples, { cursor: page.continueCursor, removedSoFar: total });
    } else {
      console.log(`removeWaitingSamples: ${total} sample case(s) removed from waiting accounts`);
    }
    return { removed, done: page.isDone };
  },
});

