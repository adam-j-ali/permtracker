/**
 * Deadline Enforcement Mutations & Queries
 *
 * Provides automatic deadline enforcement functionality:
 * - Check and enforce deadlines on login (mutation)
 * - Close case + notify for cron-based enforcement (internalMutation)
 * - Query for auto-closure alerts (query)
 * - Dismiss alerts — single or all (mutations)
 * - Check if enforcement is enabled (query)
 *
 * @see ./lib/deadlineEnforcementHelpers.ts - Pure enforcement logic
 * @see /perm_flow.md - Source of truth for business rules
 * @module
 */

import { petitionFormOf } from "./lib/perm/greenCard";
import { emailStamp } from "./lib/time";
import { query, mutation, internalMutation } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { verifyCaseAccess } from "./lib/caseAccount";
import {
  checkDeadlineViolations,
  CLOSURE_HINT_TITLES,
  closureHint,
  closureHintKey,
  closureHintMessage,
  closureReason,
  generateClosureMessage,
  generateClosureTitle,
  mapCaseToEnforcementData,
  VIOLATION_TO_DEADLINE_TYPE,
} from "./lib/deadlineEnforcementHelpers";
import { sideOf } from "./lib/audience";
import { noticeOwnChange } from "./lib/caseActivityNotice";
import { caseInSentence, givenNameOf } from "./lib/caseLabel";
import { titleForCase } from "./lib/caseNameInTitles";
import { ownCaseAlone } from "./lib/caseNotices";
import { formatCaseStatus } from "./lib/notificationHelpers";
import { logUpdate } from "./lib/audit";
import { scheduleCalendarSync } from "./lib/calendarSyncHelpers";
import { rateLimiter } from "./rateLimitConfig";
import { shouldSendEmail, formatDeadlineType, buildUserNotificationPrefs } from "./lib/notificationHelpers";
import { loggers } from "./lib/logging";
import { recordError } from "./lib/errorRecording";
import { DEFAULT_USER_TIMEZONE } from "./lib/perm/deadlines/timezones";

const log = loggers.deadline;

// ============================================================================
// TYPES
// ============================================================================

/** Summary of enforcement actions taken */
interface EnforcementResult {
  /** Whether enforcement was enabled */
  enabled: boolean;
  /** Number of cases checked */
  casesChecked: number;
  /** Number of cases closed */
  casesClosed: number;
  /** Details of closed cases */
  closedCases: Array<{
    caseId: string;
    employerName: string;
    beneficiaryIdentifier: string;
    roadName?: string;
    violationType: string;
    reason: string;
  }>;
}

/** Auto-closure alert for dashboard display */
export interface AutoClosureAlert {
  notificationId: Id<"notifications">;
  caseId: Id<"cases"> | null;
  title: string;
  message: string;
  closureReason: string;
  employerName: string;
  beneficiaryIdentifier: string;
  roadName?: string;
  positionTitle: string;
  createdAt: number;
  isRead: boolean;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

// violationTypeToDeadlineType and mapCaseToEnforcementData now imported from
// ./lib/deadlineEnforcementHelpers (VIOLATION_TO_DEADLINE_TYPE, mapCaseToEnforcementData)

// ============================================================================
// MUTATIONS
// ============================================================================

/**
 * Check and enforce deadlines for the current user.
 *
 * Called on login when auto-deadline enforcement is enabled.
 * Checks all active cases for deadline violations and:
 * 1. Closes cases with violations that require closure
 * 2. Creates notifications for each closed case
 *
 * @returns Summary of enforcement actions taken
 */
export const checkAndEnforceDeadlines = mutation({
  args: {},
  handler: async (ctx): Promise<EnforcementResult> => {
    // The home asks as it opens, and a session that has just ended asks too: nothing of anybody's is checked.
    const userId = await getCurrentUserIdOrNull(ctx);
    const profile = userId && (await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique());

    // If no profile or enforcement disabled, return early
    if (!profile || !profile.autoDeadlineEnforcementEnabled) {
      return {
        enabled: false,
        casesChecked: 0,
        casesClosed: 0,
        closedCases: [],
      };
    }

    // Get all active (non-deleted, non-closed) cases for user
    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .collect();

    // Filter to active cases only; the sample case is demo data and is never
    // closed, notified or emailed about.
    const activeCases = cases.filter(
      (c) => c.deletedAt === undefined && c.caseStatus !== "closed" && c.isSample !== true
    );

    const closedCases: EnforcementResult["closedCases"] = [];
    const now = Date.now();

    // Resolve user timezone from profile
    const userTimezone = profile.timezone || DEFAULT_USER_TIMEZONE;

    // Check each case for violations
    for (const caseDoc of activeCases) {
      const caseData = mapCaseToEnforcementData(caseDoc);
      const violation = checkDeadlineViolations(caseData, undefined, userTimezone);

      // Only process violations that require closure
      if (violation && violation.suggestedAction === "close") {
        // Close the case
        await ctx.db.patch(caseDoc._id, {
          caseStatus: "closed",
          closureReason: violation.type,
          closedAt: now,
          updatedAt: now,
        });

        // Create notification
        const title = titleForCase(generateClosureTitle(violation), caseDoc);
        const message = generateClosureMessage(
          violation,
          caseDoc.employerName,
          caseDoc.beneficiaryIdentifier ?? "",
          givenNameOf(caseDoc).roadName,
        );

        const notificationId = await ctx.db.insert("notifications", {
          userId: userId,
          caseId: caseDoc._id,
          type: "auto_closure",
          title,
          message,
          priority: "urgent",
          deadlineType: violation.type,
          isRead: false,
          emailSent: false,
          createdAt: now,
          updatedAt: now,
        });

        // Schedule auto-closure email
        // Auto-closure emails ALWAYS send if master switch is enabled (critical notification)
        try {
          if (shouldSendEmail("auto_closure", "urgent", buildUserNotificationPrefs(profile))) {
            // Get user email from users table
            const user = await ctx.db.get(userId);
            if (user?.email) {
              await ctx.scheduler.runAfter(0, internal.notificationActions.sendAutoClosureEmail, {
                notificationId,
                to: user.email,
                beneficiaryName: caseDoc.beneficiaryIdentifier ?? "",
                ...givenNameOf(caseDoc),
                companyName: caseDoc.employerName,
                violationType: formatDeadlineType(VIOLATION_TO_DEADLINE_TYPE[violation.type]),
                reason: violation.reason,
                closedAt: emailStamp(now),
                caseId: caseDoc._id.toString(),
                caseNumber: caseDoc.internalCaseNumber,
              });
            }
          }
        } catch (emailError) {
          // Log email scheduling failure but don't fail the auto-closure operation
          log.error('Failed to schedule auto-closure email', {
            resourceId: caseDoc._id,
            error: emailError instanceof Error ? emailError.message : String(emailError),
          });
          await recordError(ctx, "mutation", "deadlineEnforcement.checkAndEnforce.emailSchedule", emailError, { userId, resourceId: caseDoc._id });
        }

        // Schedule push notification (critical — always send if push enabled)
        if (profile.pushNotificationsEnabled) {
          await ctx.scheduler.runAfter(0, internal.pushNotifications.sendPushNotification, {
            userId,
            title,
            body: message,
            url: `/cases/${caseDoc._id}`,
            tag: `auto-closure-${caseDoc._id}`,
          });
        }

        closedCases.push({
          caseId: caseDoc._id,
          employerName: caseDoc.employerName,
          beneficiaryIdentifier: caseDoc.beneficiaryIdentifier ?? "",
          ...givenNameOf(caseDoc),
          violationType: violation.type,
          reason: violation.reason,
        });
      }
    }

    return {
      enabled: true,
      casesChecked: activeCases.length,
      casesClosed: closedCases.length,
      closedCases,
    };
  },
});

/**
 * Dismiss a single auto-closure alert by marking it as read.
 */
export const dismissAutoClosureAlert = mutation({
  args: {
    notificationId: v.id("notifications"),
  },
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);

    // Get notification and verify ownership
    const notification = await ctx.db.get(args.notificationId);

    if (!notification) {
      throw new Error("Notification not found");
    }

    if (notification.userId !== userId) {
      throw new Error("Access denied");
    }

    if (notification.type !== "auto_closure") {
      throw new Error("Not an auto-closure notification");
    }

    // Mark as read
    await ctx.db.patch(args.notificationId, {
      isRead: true,
      readAt: Date.now(),
      updatedAt: Date.now(),
    });

    return { success: true };
  },
});

/**
 * Dismiss all auto-closure alerts for the current user.
 */
export const dismissAllAutoClosureAlerts = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getCurrentUserId(ctx);
    const now = Date.now();

    // Get all unread auto-closure notifications for user
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_user_and_unread", (q) =>
        q.eq("userId", userId).eq("isRead", false)
      )
      .collect();

    // Filter to auto_closure type only
    const autoClosureNotifications = notifications.filter(
      (n) => n.type === "auto_closure"
    );

    // Mark all as read
    let dismissedCount = 0;
    for (const notification of autoClosureNotifications) {
      await ctx.db.patch(notification._id, {
        isRead: true,
        readAt: now,
        updatedAt: now,
      });
      dismissedCount++;
    }

    return { success: true, dismissedCount };
  },
});

// ============================================================================
// QUERIES
// ============================================================================

/**
 * Get unread auto-closure alerts for dashboard display.
 *
 * Returns enriched alerts with case information for the alert banner.
 */
export const getAutoClosureAlerts = query({
  args: {},
  handler: async (ctx): Promise<AutoClosureAlert[]> => {
    const userId = await getCurrentUserIdOrNull(ctx);

    if (userId === null) {
      return [];
    }

    // Get all unread notifications for user
    const notifications = await ctx.db
      .query("notifications")
      .withIndex("by_user_and_unread", (q) =>
        q.eq("userId", userId).eq("isRead", false)
      )
      .collect();

    // Filter to auto_closure type
    const autoClosureNotifications = notifications.filter(
      (n) => n.type === "auto_closure"
    );

    // Enrich with case data
    const alerts: AutoClosureAlert[] = [];

    for (const notification of autoClosureNotifications) {
      let employerName = "Unknown";
      let beneficiaryIdentifier = "Unknown";
      let positionTitle = "Unknown";
      let named: { roadName?: string } = {};
      let closureReason = notification.deadlineType || "unknown";

      // Get case data if available
      if (notification.caseId) {
        const caseDoc = await ctx.db.get(notification.caseId);
        if (caseDoc) {
          employerName = caseDoc.employerName;
          beneficiaryIdentifier = caseDoc.beneficiaryIdentifier ?? "";
          positionTitle = caseDoc.positionTitle;
          named = givenNameOf(caseDoc);
          closureReason = caseDoc.closureReason || closureReason;
        }
      }

      alerts.push({
        notificationId: notification._id,
        caseId: notification.caseId ?? null,
        title: notification.title,
        message: notification.message,
        closureReason,
        employerName,
        beneficiaryIdentifier,
        ...named,
        positionTitle,
        createdAt: notification.createdAt,
        isRead: notification.isRead,
      });
    }

    // Sort by creation date (newest first)
    alerts.sort((a, b) => b.createdAt - a.createdAt);

    return alerts;
  },
});

/**
 * Check if the current user has deadline enforcement enabled.
 * Used by frontend to determine whether to call checkAndEnforceDeadlines.
 */
export const isEnforcementEnabled = query({
  args: {},
  handler: async (ctx): Promise<boolean> => {
    const userId = await getCurrentUserIdOrNull(ctx);

    if (userId === null) {
      return false;
    }

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();

    return profile?.autoDeadlineEnforcementEnabled ?? false;
  },
});

// ============================================================================
// INTERNAL MUTATIONS (for cron job)
// ============================================================================

/**
 * Close a case and create its auto-closure notification.
 * Called by the daily enforcement cron (enforceDeadlinesForAllUsers action).
 * Returns the notification ID for email scheduling, or null if already handled.
 *
 * Security: No ownership verification — caller must ensure authorization.
 * Internal-only (not exposed to client).
 */
export const closeCaseAndNotify = internalMutation({
  args: {
    caseId: v.id("cases"),
    userId: v.id("users"),
    title: v.string(),
    message: v.string(),
    violationType: v.union(
      v.literal("pwd_expired"),
      v.literal("recruitment_window_missed"),
      v.literal("filing_window_missed"),
      v.literal("eta9089_expired"),
    ),
    closedAt: v.number(),
  },
  handler: async (ctx, args): Promise<Id<"notifications"> | null> => {
    // Idempotency guard: skip if already closed or deleted (race with login-triggered enforcement)
    const caseDoc = await ctx.db.get(args.caseId);
    if (!caseDoc || caseDoc.caseStatus === "closed" || caseDoc.deletedAt !== undefined || caseDoc.isSample) {
      return null;
    }

    await ctx.db.patch(args.caseId, {
      caseStatus: "closed",
      closureReason: args.violationType,
      closedAt: args.closedAt,
      updatedAt: args.closedAt,
    });

    return await ctx.db.insert("notifications", {
      userId: args.userId,
      caseId: args.caseId,
      type: "auto_closure",
      title: args.title,
      message: args.message,
      priority: "urgent",
      deadlineType: args.violationType,
      isRead: false,
      emailSent: false,
      createdAt: args.closedAt,
      updatedAt: args.closedAt,
    });
  },
});

// ============================================================================
// AUTO-CLOSE OFF: SAY THE CASE CAN BE CLOSED
// ============================================================================

/** Live cases a page of the morning pass reads. */
const HINT_PAGE = 200;

/**
 * The morning pass for accounts with auto-close off (scheduled by scheduledJobs.enforceDeadlinesForAllUsers): each
 * open case the app would close if it were on gets one notice in the app that it can be closed, never an email, and
 * stays open. `closureHintFor` on the case keeps it to once per closure, even after the notice is deleted. Pages
 * through live cases and schedules the next page itself.
 */
export const noteClosableCases = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())) },
  returns: v.object({ read: v.number(), noted: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("cases")
      .withIndex("by_deleted_at", (q) => q.eq("deletedAt", undefined))
      .paginate({ numItems: HINT_PAGE, cursor: args.cursor ?? null });

    // Each account's switch, timezone and side, read once a page.
    const owners = new Map<Id<"users">, { autoCloseOn: boolean; timezone: string; waiting: boolean }>();
    let noted = 0;
    for (const c of page.page) {
      if (c.caseStatus === "closed" || c.isSample === true) continue;
      let owner = owners.get(c.userId);
      if (!owner) {
        const profile = await ctx.db
          .query("userProfiles")
          .withIndex("by_user_id", (q) => q.eq("userId", c.userId))
          .first();
        owner = {
          autoCloseOn: profile?.autoDeadlineEnforcementEnabled === true,
          timezone: profile?.timezone || DEFAULT_USER_TIMEZONE,
          waiting: sideOf(profile) === "waiting",
        };
        owners.set(c.userId, owner);
      }
      const data = mapCaseToEnforcementData(c);
      const violation = closureHint(data, owner.autoCloseOn, undefined, owner.timezone);
      if (!violation) continue;
      const key = closureHintKey(violation, data);
      if (c.closureHintFor === key) continue;

      const now = Date.now();
      const own = ownCaseAlone(c, owner.waiting);
      await ctx.db.insert("notifications", {
        userId: c.userId,
        caseId: c._id,
        type: "system",
        title: titleForCase(CLOSURE_HINT_TITLES[own ? "own" : "firm"], c),
        message: closureHintMessage(closureReason(violation, data, own), own),
        priority: "high",
        deadlineType: violation.type,
        isRead: false,
        emailSent: false,
        createdAt: now,
        updatedAt: now,
      });
      // Not an edit: updatedAt stays.
      await ctx.db.patch(c._id, { closureHintFor: key });
      noted++;
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.deadlineEnforcement.noteClosableCases, { cursor: page.continueCursor });
    }
    if (noted > 0) log.info("Closable cases noted", { noted });
    return { read: page.page.length, noted, done: page.isDone };
  },
});

/**
 * Close a case from its "can be closed" hint: checked again here, so only a case the expired determination ends is
 * closed, with that as its reason. The case's hint notices are marked read; the change is told in the app like any
 * other (convex/lib/caseActivityNotice.ts).
 */
export const closeExpiredCase = mutation({
  args: { caseId: v.id("cases") },
  returns: v.object({ closureReason: v.string() }),
  handler: async (ctx, { caseId }) => {
    const caseDoc = await ctx.db.get(caseId);
    const account = await verifyCaseAccess(ctx, caseDoc);
    const c = caseDoc!;
    await rateLimiter.limit(ctx, "caseUpdate", { key: account.actorId, throws: true });
    if (c.deletedAt !== undefined || c.caseStatus === "closed" || c.isSample === true) {
      throw new ConvexError("This case is already closed, or can't be closed from here.");
    }

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", c.userId))
      .first();
    const violation = checkDeadlineViolations(
      mapCaseToEnforcementData(c),
      undefined,
      profile?.timezone || DEFAULT_USER_TIMEZONE,
    );
    if (!violation || violation.suggestedAction !== "close") {
      throw new ConvexError("This case's wage determination still lets it go on, so it wasn't closed.");
    }

    const now = Date.now();
    await ctx.db.patch(caseId, {
      caseStatus: "closed",
      // Closed by hand: a later edit of its dates doesn't reopen it (as closing from the cases page).
      progressStatusOverride: true,
      closureReason: violation.type,
      closedAt: now,
      updatedAt: now,
    });

    try {
      await logUpdate(ctx, "cases", caseId, c as Record<string, unknown>, (await ctx.db.get(caseId)) as Record<string, unknown>);
    } catch (auditError) {
      await recordError(ctx, "mutation", "deadlineEnforcement.closeExpiredCase.audit", auditError, {
        userId: c.userId,
        resourceId: caseId,
      });
    }

    // The hint is answered, whether or not its title begins with the case's name.
    for await (const n of ctx.db.query("notifications").withIndex("by_case_id", (q) => q.eq("caseId", caseId))) {
      if (Object.values(CLOSURE_HINT_TITLES).some((title) => n.title.endsWith(title)) && !n.isRead) await ctx.db.patch(n._id, { isRead: true, readAt: now, updatedAt: now });
    }

    await noticeOwnChange(ctx, {
      userId: c.userId,
      caseId,
      by: account.colleague,
      self: !account.colleague,
      type: "status_change",
      title: "Stage updated",
      message: `${caseInSentence(c, "Your case")} moved from ${formatCaseStatus(c.caseStatus, petitionFormOf(c))} to Closed.`,
      priority: "normal",
    });

    // Its deadlines leave Google Calendar the way any closed case's do (best effort).
    try {
      await scheduleCalendarSync(ctx, c.userId, caseId);
    } catch (calendarError) {
      await recordError(ctx, "mutation", "deadlineEnforcement.closeExpiredCase.calendar", calendarError, {
        userId: c.userId,
        resourceId: caseId,
      });
    }

    return { closureReason: violation.type };
  },
});
