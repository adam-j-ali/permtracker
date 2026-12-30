/**
 * Default User Profile Factory
 *
 * Centralizes the default profile values used when creating new user profiles.
 * ALL default values live here — other files must import, never hardcode.
 */

import type { Id } from "../_generated/dataModel";
import type { UserNotificationPrefs } from "./notificationHelpers";
import { DEFAULT_USER_TIMEZONE } from "./perm/deadlines/timezones";

/**
 * Current Terms of Service version — single source of truth.
 * Matches the effective date on the /terms page (YYYY-MM-DD).
 * Update this when terms change.
 */
/**
 * The days before a deadline a reminder goes out, unless the account changes them: a month, a week and a day
 * (perm_flow.md, Notifications). A profile stores its own list when it's made, so changing this reaches new accounts
 * and accounts with no profile. A list already stored is never rewritten on read; the accounts still holding the old
 * five days were moved once, by hand (convex/reminderDaysBackfill.ts, owner, Dec 1 2026).
 */
export const DEFAULT_REMINDER_DAYS = [1, 7, 30] as const;

/** The five days every account stored before Dec 1 2026: 30, 14, 7, 3 and 1 day before. */
export const OLD_REMINDER_DAYS = [1, 3, 7, 14, 30] as const;

/** Whether a stored list is exactly the old five days, in any order. */
export function isOldReminderDays(days: readonly (number | bigint)[]): boolean {
  const held = [...new Set(days.map(Number))].sort((a, b) => a - b);
  return held.length === OLD_REMINDER_DAYS.length && held.every((d, i) => d === OLD_REMINDER_DAYS[i]) && days.length === held.length;
}

/**
 * The days Settings offers to pick from. Wider than the default, so a list an account already holds (the five days
 * every account had before Dec 1 2026) still shows as chosen and can be changed.
 */
export const REMINDER_DAY_OPTIONS = [1, 3, 7, 14, 30] as const;

/** Reminder days as copy says them, furthest first: "30, 7 and 1 day" for the default. */
export function reminderDaysInWords(days: readonly number[] = DEFAULT_REMINDER_DAYS): string {
  const furthestFirst = [...days].sort((a, b) => b - a);
  const last = furthestFirst[furthestFirst.length - 1];
  const unit = last === 1 ? "day" : "days";
  if (furthestFirst.length < 2) return `${last} ${unit}`;
  return `${furthestFirst.slice(0, -1).join(", ")} and ${last} ${unit}`;
}

/** A deadline this close counts as urgent, unless the account changes it. */
export const DEFAULT_URGENT_DAYS = 7;

export const TERMS_VERSION = "2026-02-17";

/**
 * Default notification preferences — single source of truth.
 * Used by scheduledJobs, notificationHelpers, and cases fallback logic.
 */
export const DEFAULT_NOTIFICATION_PREFS: UserNotificationPrefs = {
  emailNotificationsEnabled: true,
  emailDeadlineReminders: true,
  emailStatusUpdates: false,
  emailRfeAlerts: true,
  pushNotificationsEnabled: false,
  quietHoursEnabled: false,
  timezone: DEFAULT_USER_TIMEZONE,
};

/**
 * Build a default user profile for a new user.
 *
 * @param userId - The user's ID
 * @param overrides - Optional field overrides (e.g., fullName, profilePhotoUrl)
 */
/**
 * From this day a new account counts its saved cases in the public figures unless switched off (the Privacy Policy,
 * "Count my cases in the public figures"); accounts made before keep the choice they made.
 */
export const COUNT_CASES_DEFAULT_FROM = Date.parse("2026-12-10T00:00:00-05:00");

/**
 * From this day an account whose first role choice is "Waiting on my own case" gets "Case updates" email on: the person
 * waiting hears when DOL or USCIS moves their own case. Accounts made before keep what they had; an account that manages
 * cases gets them once a day when FIRM_DAY_EMAIL_ON is on; a later role change never flips it.
 */
export const CASE_UPDATES_ON_FROM = Date.parse("2026-12-21T00:00:00-05:00");

export function buildDefaultProfile(
  userId: Id<"users">,
  overrides?: {
    fullName?: string;
    profilePhotoUrl?: string;
    termsAcceptedAt?: number;
    termsVersion?: string;
    /** When the account itself was made (the user's _creationTime): only an account made from the day counts by default. */
    accountMadeAt?: number;
  }
) {
  const now = Date.now();
  return {
    userId,
    fullName: overrides?.fullName,
    profilePhotoUrl: overrides?.profilePhotoUrl,
    userType: "individual" as const,
    emailNotificationsEnabled: DEFAULT_NOTIFICATION_PREFS.emailNotificationsEnabled,
    smsNotificationsEnabled: false,
    pushNotificationsEnabled: DEFAULT_NOTIFICATION_PREFS.pushNotificationsEnabled,
    urgentDeadlineDays: DEFAULT_URGENT_DAYS,
    reminderDaysBefore: [...DEFAULT_REMINDER_DAYS],
    emailDeadlineReminders: DEFAULT_NOTIFICATION_PREFS.emailDeadlineReminders,
    emailStatusUpdates: DEFAULT_NOTIFICATION_PREFS.emailStatusUpdates,
    emailRfeAlerts: DEFAULT_NOTIFICATION_PREFS.emailRfeAlerts,
    emailWeeklyDigest: true,
    quietHoursEnabled: DEFAULT_NOTIFICATION_PREFS.quietHoursEnabled,
    timezone: DEFAULT_NOTIFICATION_PREFS.timezone,
    calendarSyncEnabled: true,
    calendarSyncPwd: true,
    calendarSyncEta9089: true,
    calendarSyncI140: true,
    calendarSyncRfe: true,
    calendarSyncRfi: true,
    calendarSyncRecruitment: true,
    calendarSyncFilingWindow: true,
    calendarSyncBiometrics: true,
    calendarSyncInterviews: true,
    calendarSyncHearings: true,
    calendarSyncWorkVisa: true,
    calendarSyncEadAp: true,
    calendarSyncN400: true,
    calendarSyncOpt: true,
    googleCalendarConnected: false,
    gmailConnected: false,
    casesSortBy: "updatedAt",
    casesSortOrder: "desc" as const,
    casesPerPage: 20,
    dismissedDeadlines: [],
    darkModeEnabled: false,
    autoDeadlineEnforcementEnabled: false,
    loginCount: 0,
    lastLoginAt: now,
    termsAcceptedAt: overrides?.termsAcceptedAt ?? now,
    termsVersion: overrides?.termsVersion ?? TERMS_VERSION,
    createdAt: now,
    updatedAt: now,
    // Keyed on the account, never the profile: an older account whose profile is made later keeps counting off.
    ...(overrides?.accountMadeAt !== undefined && overrides.accountMadeAt >= COUNT_CASES_DEFAULT_FROM ? { countCaseDates: true, countCaseDatesAt: now } : {}),
  };
}
