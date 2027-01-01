/**
 * Notification Helper Functions
 *
 * Pure helper functions for generating notification content, calculating priority,
 * and determining when notifications should be sent.
 *
 * All functions are testable without database dependencies.
 *
 * @see /perm_flow.md - Source of truth for PERM workflow
 * @see ./deadlineEnforcementHelpers.ts - Related deadline enforcement logic
 * @see ../schema.ts - Notification schema definition
 * @module
 */

import { todoLabel, TODO_TYPE } from "./todos";
import { formatRelativeDays } from "./time";
import {
  generateClosureTitle,
  type DeadlineViolation,
} from "./deadlineEnforcementHelpers";
import { DEFAULT_NOTIFICATION_PREFS, DEFAULT_URGENT_DAYS } from "./userDefaults";
import { DEADLINE_LABELS } from "./perm/deadlines/types";
import { requestNoun } from "./perm/rfeForms";
import { caseInSentence, whoseWord } from "./caseLabel";
import { lowerFirst, upperFirst } from "./format";
import { HEARING_REMINDER_LABEL } from "./courtHearings";
import type { CaseStatus } from "./perm/statusTypes";
import type { WorkVisaDeadlineType } from "./perm/deadlines/workVisaDeadlines";
import type { RenewalDeadlineType } from "./perm/deadlines/renewalDeadlines";
import type { DolReviewDeadlineType } from "./perm/deadlines/dolReviewDeadlines";
import { EARLY_REMINDER_NOTES, PERSONAL_DOC_DEADLINE_NOTES, hasEarlyReminder, isPersonalDocDeadlineType, type PersonalDocDeadlineType } from "./perm/deadlines/personalDocDeadlines";
import { I751_DEADLINE_NOTES, isI751DeadlineType, type I751DeadlineType } from "./perm/deadlines/i751Deadlines";
import { K1_DEADLINE_NOTES, isK1DeadlineType, type K1DeadlineType } from "./perm/deadlines/k1Deadlines";
import { QUIET_PERIOD_NOTE } from "./perm/constants";
import { ownCaseReminder, ownCaseReminderDay } from "./perm/deadlines/ownCaseWords";
import { N400_DEADLINE_NOTES, isN400DeadlineType, type N400DeadlineType } from "./perm/deadlines/n400Deadlines";
import { OPT_DEADLINE_NOTES, isOptDeadlineType, type OptDeadlineType } from "./perm/deadlines/optDeadlines";
import { ASYLUM_INTERVIEW_LABEL, asylumReminderChoice } from "./asylumInterview";
import { CASE_NOTICE_WORDS, isCaseNoticeType, type CaseNoticeType } from "./caseNoticeWords";
import { NVC_DAY_LABELS, NVC_DAY_NEWS, NVC_DAY_NOTES, isNvcDayType, type NvcDayType } from "./nvcDayNotice";
import { VISA_LOOK_REMINDER_LABEL, VISA_LOOK_REMINDER_NOTE, VISA_LOOK_REMINDER_TYPE } from "./visaLooks";
import { ROAD_DAY_LABELS, ROAD_DAY_NOTES, isRoadDayType, type RoadDayType } from "./roadDayWords";

/** The most unread notifications counted for one user; a badge past it shows the cap. */
export const UNREAD_COUNT_CAP = 1000;

// ============================================================================
// TYPES
// ============================================================================

/**
 * Notification types supported by the system.
 * Matches schema.notifications.type union.
 */
export type NotificationType =
  | "deadline_reminder"
  | "status_change"
  | "rfe_alert"
  | "rfi_alert"
  | "system"
  | "auto_closure";

/**
 * Priority levels for notifications.
 * Matches schema.notifications.priority union.
 */
export type PriorityLevel = "low" | "normal" | "high" | "urgent";

/**
 * Deadline types that can trigger notifications.
 * Matches schema.notifications.deadlineType values.
 */
export type DeadlineNotificationType =
  | "pwd_expiration"
  | "rfi_due"
  | "pwd_rfi_due"
  | "rfe_due"
  | "filing_window_opens"
  | "filing_window_closes"
  | "recruitment_window"
  | "recruitment_window_closes"
  | "eta9089_expiration"
  | "i140_filing_deadline"
  | "job_order_start_deadline"
  | "notice_of_filing_start_deadline"
  | "first_sunday_ad_deadline"
  | "second_sunday_ad_deadline"
  | "audit_answer_due"
  | "denial_review_due"
  | "balca_request_due"
  // An immigration court hearing (lib/courtHearings.ts): a date the court set, reminded like a deadline
  | "court_hearing"
  // An asylum case's interview (lib/asylumInterview.ts): a day the asylum office set, reminded like a hearing
  | "asylum_interview"
  // A week since the last look at a visa status that can still change (lib/visaLooks.ts)
  | typeof VISA_LOOK_REMINDER_TYPE
  // The National Visa Center has reached the case's own day (lib/nvcDayNotice.ts)
  | NvcDayType
  // A notice about the person's own case, told once (lib/caseNotices.ts)
  | CaseNoticeType
  // A DACA, TPS or asylum case's days (lib/roadDays.ts)
  | RoadDayType
  // A pending I-485's work permit renewal and the two cards' expiries (perm/deadlines/renewalDeadlines.ts)
  | RenewalDeadlineType
  // The person's own passport, I-94 and visa stamp (perm/deadlines/personalDocDeadlines.ts)
  | PersonalDocDeadlineType
  // A PERM's next wage review and supervised recruitment (perm/deadlines/dolReviewDeadlines.ts)
  | DolReviewDeadlineType
  // An I-751 case's 90 days to file and its conditional card's end (perm/deadlines/i751Deadlines.ts)
  | I751DeadlineType
  // A K-1 case's day to marry by (perm/deadlines/k1Deadlines.ts)
  | K1DeadlineType
  // A naturalization case's first day to file the N-400 (perm/deadlines/n400Deadlines.ts)
  | N400DeadlineType
  // An OPT case's card, unemployment limit and STEM reports (perm/deadlines/optDeadlines.ts)
  | OptDeadlineType
  // An H-1B or H-2 case's dates (perm/deadlines/workVisaDeadlines.ts)
  | WorkVisaDeadlineType
  // The person's own to-do on a case, never a legal deadline (lib/todos.ts)
  | typeof TODO_TYPE;

/**
 * Context for generating notification titles and messages.
 */
export interface NotificationContext {
  /** Type of deadline (for deadline_reminder and related types) */
  deadlineType?: DeadlineNotificationType;
  /** The form a request for evidence is on, when it isn't the petition's (perm/rfeForms.ts) */
  requestForm?: string;
  /** It's a notice of intent to deny or revoke instead (perm/rfeForms.ts) */
  requestNotice?: string;
  /** A to-do's own words (deadlineType "todo"). */
  todo?: string;
  /** The ad's name where it isn't the usual Sunday ad's (perm/recruitment/adChoices.ts). */
  adName?: string;
  /** A passport's or an I-94's earlier reminder (perm/deadlines/personalDocDeadlines.ts earlyReminderDue). */
  early?: boolean;
  /** It goes to the person waiting on the case, in their own words (perm/deadlines/ownCaseWords.ts). */
  ownWords?: boolean;
  /** Whose case it is, on the account's own or its family's ("Your", "Your spouse's"): said instead of the employer. */
  whose?: string;
  /** Days until deadline (negative = overdue) */
  daysUntilDeadline?: number;
  /** New case status (for status_change) */
  newStatus?: string;
  /** Employer name for case identification */
  employerName?: string;
  /** Beneficiary identifier for case identification */
  beneficiaryIdentifier?: string;
  /** Full case label (e.g., "John D. at Acme Corp") */
  caseLabel?: string;
  /** Deadline violation info (for auto_closure) */
  violation?: DeadlineViolation;
  /** Deadline date in ISO format */
  deadlineDate?: string;
}

/**
 * User notification preferences subset for email/push decision logic.
 * Matches relevant fields from schema.userProfiles.
 */
export interface UserNotificationPrefs {
  /** Master switch for email notifications */
  emailNotificationsEnabled: boolean;
  /** Whether to send deadline reminder emails */
  emailDeadlineReminders: boolean;
  /** Whether to send status update emails */
  emailStatusUpdates: boolean;
  /** Whether to send RFE alert emails */
  emailRfeAlerts: boolean;
  /** Whether to send RFI alert emails (same pref as RFE) */
  // Note: Schema uses emailRfeAlerts for both RFI and RFE
  /** Master switch for push notifications */
  pushNotificationsEnabled: boolean;
  /** Whether quiet hours are enabled */
  quietHoursEnabled: boolean;
  /** Quiet hours start time (HH:MM format) */
  quietHoursStart?: string;
  /** Quiet hours end time (HH:MM format) */
  quietHoursEnd?: string;
  /** User's timezone (IANA format) */
  timezone: string;
  /** Settings' "Which deadlines to remind you about": each off only when switched off (DEADLINE_REMINDER_SWITCH). */
  emailDeadlineReminderPwd?: boolean;
  emailDeadlineReminderRecruitment?: boolean;
  emailDeadlineReminderEta9089?: boolean;
  emailDeadlineReminderI140?: boolean;
  emailDeadlineReminderRfi?: boolean;
  /** Retired Dec 1 2026: an RFE's reminder follows emailDeadlineReminderI140. Kept so stored profiles still read. */
  emailDeadlineReminderRfe?: boolean;
  /** An H-1B or H-2 case's dates: the LCA, the petition, the stay, the H-2 labor certification and its report. */
  emailDeadlineReminderWorkVisa?: boolean;
  /**
   * A green card case's work permit card and travel document expiries, while the I-485 is pending, and the days the
   * person's own passport, I-94 and visa stamp end.
   */
  emailDeadlineReminderEadAp?: boolean;
  /** An I-751 case's 90 days to file and the day its conditional card ends: never the work permit's switch. */
  emailDeadlineReminderI751?: boolean;
  /** A naturalization case's first day to file the N-400. */
  emailDeadlineReminderN400?: boolean;
  /** An OPT case's days: the card's end, the unemployment limit, a STEM extension's reports. */
  emailDeadlineReminderOpt?: boolean;
  /** An immigration court hearing: a day the person has to appear. */
  emailDeadlineReminderCourt?: boolean;
  /** An asylum interview, its own switch; unset, it reads the court's (asylumReminderChoice). */
  emailDeadlineReminderAsylum?: boolean;
  /** The weekly reminder to look at a visa status again. */
  emailDeadlineReminderVisaStatus?: boolean;
  /** The National Visa Center has reached the case's own day. */
  emailDeadlineReminderNvc?: boolean;
  /** Settings' "Urgent deadline threshold": days before a deadline it's urgent, 1 to 30, 7 when unset. */
  urgentDeadlineDays?: number;
}

export type DeadlineReminderSwitch =
  | "emailDeadlineReminderPwd"
  | "emailDeadlineReminderRecruitment"
  | "emailDeadlineReminderEta9089"
  | "emailDeadlineReminderI140"
  | "emailDeadlineReminderRfi"
  | "emailDeadlineReminderWorkVisa"
  | "emailDeadlineReminderEadAp"
  | "emailDeadlineReminderI751"
  | "emailDeadlineReminderN400"
  | "emailDeadlineReminderOpt"
  | "emailDeadlineReminderCourt"
  | "emailDeadlineReminderAsylum"
  | "emailDeadlineReminderVisaStatus"
  | "emailDeadlineReminderNvc";

/**
 * Which of Settings' deadline switches covers each reminder, by the name the reminder is shown under
 * (formatDeadlineType): the certification's expiry reads "ETA 9089 expiration", so it's the ETA 9089 switch's. An RFE
 * answers the I-140, so its response reminder is the I-140 switch's (owner, Dec 1 2026; perm_flow.md takes RFE out of
 * the notification types): the RFE switch Settings showed until then is no longer read.
 */
export const DEADLINE_REMINDER_SWITCH: Record<Exclude<DeadlineNotificationType, RoadDayType | CaseNoticeType | typeof TODO_TYPE | K1DeadlineType>, DeadlineReminderSwitch> = {
  pwd_expiration: "emailDeadlineReminderPwd",
  recruitment_window: "emailDeadlineReminderRecruitment",
  recruitment_window_closes: "emailDeadlineReminderRecruitment",
  job_order_start_deadline: "emailDeadlineReminderRecruitment",
  notice_of_filing_start_deadline: "emailDeadlineReminderRecruitment",
  first_sunday_ad_deadline: "emailDeadlineReminderRecruitment",
  second_sunday_ad_deadline: "emailDeadlineReminderRecruitment",
  filing_window_opens: "emailDeadlineReminderEta9089",
  filing_window_closes: "emailDeadlineReminderEta9089",
  eta9089_expiration: "emailDeadlineReminderEta9089",
  audit_answer_due: "emailDeadlineReminderEta9089",
  denial_review_due: "emailDeadlineReminderEta9089",
  balca_request_due: "emailDeadlineReminderEta9089",
  pwd_review_due: "emailDeadlineReminderPwd",
  supervised_ad_due: "emailDeadlineReminderEta9089",
  supervised_report_due: "emailDeadlineReminderEta9089",
  i140_filing_deadline: "emailDeadlineReminderI140",
  rfi_due: "emailDeadlineReminderRfi",
  pwd_rfi_due: "emailDeadlineReminderRfi",
  rfe_due: "emailDeadlineReminderI140",
  // An H-1B or H-2 case's dates, one switch for all of them. A filing's opening is never reminded
  // (extractReminderDeadlines); its switch is named so the table stays whole.
  lca_filing_opens: "emailDeadlineReminderWorkVisa",
  h1b_petition_filing_opens: "emailDeadlineReminderWorkVisa",
  h1b_extension_filing_opens: "emailDeadlineReminderWorkVisa",
  h1b_stay_ends: "emailDeadlineReminderWorkVisa",
  h1b_extension_work_ends: "emailDeadlineReminderWorkVisa",
  h1b_six_years_end: "emailDeadlineReminderWorkVisa",
  h2_job_order_opens: "emailDeadlineReminderWorkVisa",
  h2_job_order_closes: "emailDeadlineReminderWorkVisa",
  h2_application_opens: "emailDeadlineReminderWorkVisa",
  h2_application_closes: "emailDeadlineReminderWorkVisa",
  h2a_application_due: "emailDeadlineReminderWorkVisa",
  h2_recruitment_report_due: "emailDeadlineReminderWorkVisa",
  h2_deficiency_response_due: "emailDeadlineReminderWorkVisa",
  h2_appeal_due: "emailDeadlineReminderWorkVisa",
  h2_three_years_end: "emailDeadlineReminderWorkVisa",
  work_visa_grace_ends: "emailDeadlineReminderWorkVisa",
  // A pending I-485's work permit and travel document, one switch for all three. The renewal's first day is never
  // reminded (a filing's opening, extractReminderDeadlines); its switch is named so the table stays whole.
  ead_renewal_opens: "emailDeadlineReminderEadAp",
  ead_expiration: "emailDeadlineReminderEadAp",
  ap_expiration: "emailDeadlineReminderEadAp",
  // The person's own passport, I-94 and visa stamp: documents too, so the same switch.
  passport_expiration: "emailDeadlineReminderEadAp",
  i94_expiration: "emailDeadlineReminderEadAp",
  visa_stamp_expiration: "emailDeadlineReminderEadAp",
  // An answer USCIS asked for on an I-539: the switch every other request for evidence is under.
  i539_rfe_due: "emailDeadlineReminderI140",
  // An I-751 case's 90 days to file and its conditional card's end: a switch of their own, since missing them ends the
  // status (8 CFR 216.4(a)(6)) and nobody turning off the work permit's reminders means to turn these off.
  i751_window_opens: "emailDeadlineReminderI751",
  conditional_card_ends: "emailDeadlineReminderI751",
  n400_filing_opens: "emailDeadlineReminderN400",
  // An OPT case's days, one switch for all of them.
  opt_ends: "emailDeadlineReminderOpt",
  opt_unemployment_limit: "emailDeadlineReminderOpt",
  stem_validation_due: "emailDeadlineReminderOpt",
  stem_evaluation_due: "emailDeadlineReminderOpt",
  // The days the person has to appear, a switch each.
  court_hearing: "emailDeadlineReminderCourt",
  asylum_interview: "emailDeadlineReminderAsylum",
  visa_status_look: "emailDeadlineReminderVisaStatus",
  nvc_reached_case: "emailDeadlineReminderNvc",
  nvc_reached_documents: "emailDeadlineReminderNvc",
};

/** False only when the person switched off the deadline switch that covers this reminder. */
export function remindsAbout(deadlineType: string, prefs: UserNotificationPrefs): boolean {
  const covering = (DEADLINE_REMINDER_SWITCH as Partial<Record<string, DeadlineReminderSwitch>>)[deadlineType];
  return covering === undefined || prefs[covering] !== false;
}

/** The person's urgent threshold, kept to Settings' 1 to 30 days; 7 when unset or out of range. */
export function urgentDays(prefs: Pick<UserNotificationPrefs, "urgentDeadlineDays"> | undefined): number {
  const n = Number(prefs?.urgentDeadlineDays);
  return Number.isInteger(n) && n >= 1 && n <= 30 ? n : DEFAULT_URGENT_DAYS;
}

/**
 * Icon names for notification UI display.
 */
export type NotificationIcon =
  | "clock"
  | "arrow-right"
  | "alert-circle"
  | "alert-triangle"
  | "x-circle"
  | "info";

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Format a case status for display in notifications.
 *
 * @param status - Case status string (pwd, recruitment, etc.)
 * @returns Human-readable status name
 *
 * @example
 * formatCaseStatus("pwd"); // "PWD"
 * formatCaseStatus("eta9089"); // "ETA 9089"
 */
/** A case's progress in words, the labels the case list and its badges use. */
export function formatProgressStatus(status: string): string {
  const labels: Record<string, string> = {
    working: "Working on it",
    waiting_intake: "Waiting for intake",
    waiting_period: "Waiting period",
    filed: "Filed",
    approved: "Approved",
    under_review: "Under review",
    rfi_rfe: "RFI/RFE",
  };
  return labels[status] || status;
}

/** Each stage's name as the app writes it. Complete is the green card received. */
export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  pwd: "PWD",
  recruitment: "Recruitment",
  eta9089: "ETA 9089",
  i130: "I-130",
  i140: "I-140",
  i485: "I-485",
  consular: "Consular processing",
  complete: "Complete",
  closed: "Closed",
};

/** A stage in words. The petition stage is named by its own form, which `petitionForm` gives (petitionFormOf): an EB-4's is
 * the I-360 and an EB-5's the I-526. */
export function formatCaseStatus(status: string, petitionForm?: string): string {
  if (status === "i140" && petitionForm) return petitionForm;
  return (CASE_STATUS_LABELS as Record<string, string>)[status] || status;
}

/**
 * Build UserNotificationPrefs object from a user profile.
 * Centralizes the default value logic to avoid duplication across mutations.
 *
 * @param userProfile - Partial user profile or null/undefined
 * @returns UserNotificationPrefs with defaults applied
 *
 * @example
 * const prefs = buildUserNotificationPrefs(userProfile);
 * if (shouldSendEmail("status_change", "normal", prefs)) { ... }
 */
export function buildUserNotificationPrefs(
  userProfile: Partial<UserNotificationPrefs> | null | undefined
): UserNotificationPrefs {
  return {
    emailNotificationsEnabled: userProfile?.emailNotificationsEnabled ?? DEFAULT_NOTIFICATION_PREFS.emailNotificationsEnabled,
    emailDeadlineReminders: userProfile?.emailDeadlineReminders ?? DEFAULT_NOTIFICATION_PREFS.emailDeadlineReminders,
    emailStatusUpdates: userProfile?.emailStatusUpdates ?? DEFAULT_NOTIFICATION_PREFS.emailStatusUpdates,
    emailRfeAlerts: userProfile?.emailRfeAlerts ?? DEFAULT_NOTIFICATION_PREFS.emailRfeAlerts,
    pushNotificationsEnabled: userProfile?.pushNotificationsEnabled ?? DEFAULT_NOTIFICATION_PREFS.pushNotificationsEnabled,
    quietHoursEnabled: userProfile?.quietHoursEnabled ?? DEFAULT_NOTIFICATION_PREFS.quietHoursEnabled,
    quietHoursStart: userProfile?.quietHoursStart,
    quietHoursEnd: userProfile?.quietHoursEnd,
    timezone: userProfile?.timezone ?? DEFAULT_NOTIFICATION_PREFS.timezone,
    // Plain copies, no fallbacks: absent means on, and an unset threshold reads 7 in urgentDays.
    emailDeadlineReminderPwd: userProfile?.emailDeadlineReminderPwd,
    emailDeadlineReminderRecruitment: userProfile?.emailDeadlineReminderRecruitment,
    emailDeadlineReminderEta9089: userProfile?.emailDeadlineReminderEta9089,
    emailDeadlineReminderI140: userProfile?.emailDeadlineReminderI140,
    emailDeadlineReminderRfi: userProfile?.emailDeadlineReminderRfi,
    emailDeadlineReminderRfe: userProfile?.emailDeadlineReminderRfe,
    emailDeadlineReminderWorkVisa: userProfile?.emailDeadlineReminderWorkVisa,
    emailDeadlineReminderEadAp: userProfile?.emailDeadlineReminderEadAp,
    emailDeadlineReminderI751: userProfile?.emailDeadlineReminderI751,
    emailDeadlineReminderN400: userProfile?.emailDeadlineReminderN400,
    emailDeadlineReminderOpt: userProfile?.emailDeadlineReminderOpt,
    emailDeadlineReminderCourt: userProfile?.emailDeadlineReminderCourt,
    emailDeadlineReminderAsylum: asylumReminderChoice(userProfile),
    emailDeadlineReminderVisaStatus: userProfile?.emailDeadlineReminderVisaStatus,
    emailDeadlineReminderNvc: userProfile?.emailDeadlineReminderNvc,
    urgentDeadlineDays: userProfile?.urgentDeadlineDays,
  };
}

// ============================================================================
// MAIN FUNCTIONS
// ============================================================================

/** The waiting person's own reminder for this day (perm/deadlines/ownCaseWords.ts), or null where the usual words go. */
function ownReminderOf({ ownWords, deadlineType, daysUntilDeadline: daysUntil, adName }: NotificationContext) {
  if (!ownWords || daysUntil === undefined) return null;
  const own = ownCaseReminder(deadlineType, daysUntil, adName);
  return own && { ...own, daysUntil };
}

/** What a reminder is about, opening its sentence: "Your passport" on the person's own case, "PWD for Ana at Acme" on a firm's. */
function subjectOf(noun: string, caseLabel: string, whose: string | undefined): string {
  // "Day 150 on your asylum clock" says whose already, on the person's own case.
  if (/\byour\b/.test(noun)) return whose === whoseWord(undefined) ? noun : `${noun} for ${caseLabel}`;
  return whose ? `${whose} ${lowerFirst(noun)}` : `${noun} for ${caseLabel}`;
}

/**
 * Generate a notification title based on type and context.
 *
 * @param type - Notification type
 * @param context - Context for title generation
 * @returns Human-readable notification title
 *
 * @example
 * generateNotificationTitle("deadline_reminder", {
 *   deadlineType: "pwd_expiration",
 *   daysUntilDeadline: 7
 * });
 * // "PWD expires in 7 days"
 */
/** A to-do's title, never worded as a legal deadline. */
function todoTitle(daysUntil: number | undefined): string {
  if (daysUntil === undefined) return "Your to-do";
  if (daysUntil < 0) return "Your to-do is late";
  return `Your to-do is due ${formatRelativeDays(daysUntil).toLowerCase()}`;
}

export function generateNotificationTitle(
  type: NotificationType,
  context: NotificationContext
): string {
  const own = ownReminderOf(context);
  if (own) return own.title;
  if (context.todo !== undefined) return todoTitle(context.daysUntilDeadline);
  switch (type) {
    case "deadline_reminder": {
      if (context.daysUntilDeadline === undefined) {
        return context.deadlineType ? `${formatDeadlineType(context.deadlineType)} reminder` : "Deadline reminder";
      }
      return deadlineTitle(context.deadlineType, context.daysUntilDeadline, context.adName);
    }

    case "status_change": {
      const statusLabel = context.newStatus
        ? formatCaseStatus(context.newStatus)
        : "a new status";
      return `Case moved to ${statusLabel}`;
    }

    case "rfi_alert":
      return context.daysUntilDeadline === undefined
        ? "RFI response due soon"
        : deadlineTitle("rfi_due", context.daysUntilDeadline);

    case "rfe_alert": {
      const title = context.daysUntilDeadline === undefined ? "RFE response due soon" : deadlineTitle("rfe_due", context.daysUntilDeadline);
      return title.replace(/^RFE/, requestNoun(context.requestNotice, context.requestForm));
    }

    case "auto_closure": {
      if (context.violation) {
        return generateClosureTitle(context.violation);
      }
      return "Case closed automatically";
    }

    case "system":
      return "System notification";

    default:
      return "Notification";
  }
}

/**
 * Generate a notification message body based on type and context.
 *
 * @param type - Notification type
 * @param context - Context for message generation
 * @returns Human-readable notification message
 *
 * @example
 * generateNotificationMessage("deadline_reminder", {
 *   deadlineType: "pwd_expiration",
 *   daysUntilDeadline: 7,
 *   caseLabel: "John D. at Acme Corp",
 *   deadlineDate: "2024-12-31"
 * });
 * // "PWD for John D. at Acme Corp expires on December 31, 2024. Take action to avoid case closure."
 */
export function generateNotificationMessage(
  type: NotificationType,
  context: NotificationContext
): string {
  const caseLabel =
    context.caseLabel ||
    caseInSentence(context, "this case");

  const formattedDate = context.deadlineDate
    ? new Date(context.deadlineDate + "T00:00:00Z").toLocaleDateString(
        "en-US",
        {
          year: "numeric",
          month: "long",
          day: "numeric",
          timeZone: "UTC",
        }
      )
    : undefined;

  if (context.todo !== undefined) return `${upperFirst(caseLabel)}: ${todoLabel(context.todo)}${formattedDate ? `, due ${formattedDate}` : ""}. It's your own to-do, not a legal deadline.`;

  const own = ownReminderOf(context);
  if (own && formattedDate) return `${upperFirst(caseLabel)}: ${ownCaseReminderDay(context.deadlineType, own.daysUntil, formattedDate)}. ${own.note} ${own.close}`;

  switch (type) {
    case "deadline_reminder": {
      if (context.deadlineType === VISA_LOOK_REMINDER_TYPE) return `${subjectOf(VISA_LOOK_REMINDER_LABEL, caseLabel, context.whose)}. ${VISA_LOOK_REMINDER_NOTE}`;
      if (isNvcDayType(context.deadlineType)) return `For ${caseLabel}, ${NVC_DAY_NEWS[context.deadlineType]}. ${NVC_DAY_NOTES[context.deadlineType]}`;
      if (isCaseNoticeType(context.deadlineType)) return `For ${caseLabel}, ${CASE_NOTICE_WORDS[context.deadlineType].news}. ${CASE_NOTICE_WORDS[context.deadlineType].note}`;
      const phrase = context.deadlineType ? DEADLINE_PHRASES[context.deadlineType] : undefined;
      const about = subjectOf(context.adName ?? phrase?.noun ?? "Deadline", caseLabel, context.whose);
      const verb = VERBS[phrase?.verb ?? "due"];
      const days = context.daysUntilDeadline;
      // The I-94's and the visa stamp's line, after the sentence (deadlineReminderNote).
      const note = deadlineReminderNote(context.deadlineType, context.early);
      const withNote = (sentence: string) => (note ? `${sentence} ${note}` : sentence);

      if (days !== undefined && days < 0) {
        const n = Math.abs(days);
        return withNote(`${about} ${verb.past} ${n} day${n === 1 ? "" : "s"} ago. Review the case now.`);
      }
      if (formattedDate) {
        if (days === 0) return withNote(`${about} ${verb.now} today (${formattedDate}).`);
        if (days === 1) return withNote(`${about} ${verb.now} tomorrow (${formattedDate}).`);
        return withNote(`${about} ${verb.now} on ${formattedDate}.`);
      }
      return withNote(`${about} is coming up. Review the case for details.`);
    }

    case "status_change": {
      const statusLabel = context.newStatus
        ? formatCaseStatus(context.newStatus)
        : "a new status";
      return `Case for ${caseLabel} has moved to ${statusLabel}. Review the case for updated deadlines and required actions.`;
    }

    case "rfi_alert": {
      if (context.daysUntilDeadline !== undefined) {
        if (context.daysUntilDeadline < 0) {
          return `RFI response for ${caseLabel} is overdue. DOL's response deadline has passed. Submit your response immediately.`;
        }
        if (context.daysUntilDeadline === 0) {
          return `RFI response for ${caseLabel} is due today. Submit your response to DOL immediately.`;
        }
        if (context.daysUntilDeadline === 1) {
          return `RFI response for ${caseLabel} is due tomorrow. Prepare and submit your response soon.`;
        }
      }
      if (formattedDate) {
        return `RFI response for ${caseLabel} is due on ${formattedDate}. Prepare your response to DOL.`;
      }
      return `RFI response for ${caseLabel} is due soon. Review the case for the response deadline.`;
    }

    case "rfe_alert": {
      const about = subjectOf(`${requestNoun(context.requestNotice, context.requestForm)} response`, caseLabel, context.whose);
      if (context.daysUntilDeadline !== undefined) {
        if (context.daysUntilDeadline < 0) {
          return `${about} is overdue. USCIS's response deadline has passed. Submit your response immediately.`;
        }
        if (context.daysUntilDeadline === 0) {
          return `${about} is due today. Submit your response to USCIS immediately.`;
        }
        if (context.daysUntilDeadline === 1) {
          return `${about} is due tomorrow. Prepare and submit your response soon.`;
        }
      }
      if (formattedDate) {
        return `${about} is due on ${formattedDate}. Prepare your response to USCIS.`;
      }
      return `${about} is due soon. Review the case for the response deadline.`;
    }

    case "auto_closure": {
      if (context.violation) {
        return `Case for ${caseLabel} has been automatically closed: ${context.violation.reason}`;
      }
      return `Case for ${caseLabel} has been automatically closed due to a missed deadline.`;
    }

    case "system":
      return "You have a new system notification. Check the notification center for details.";

    default:
      return "You have a new notification.";
  }
}

/**
 * Calculate the priority level based on days until deadline and notification type.
 *
 * Priority rules:
 * - urgent: overdue (< 0 days) or <= 7 days
 * - high: 8-14 days
 * - normal: 15-30 days
 * - low: 30+ days
 * - RFI/RFE alerts are always at least "high" priority
 *
 * "Urgent" reaches as far as the person's own threshold (Settings, 1 to 30 days, 7 when unset): the push for an urgent
 * deadline goes through quiet hours, as Settings says.
 *
 * @param daysUntil - Days until deadline (negative = overdue)
 * @param type - Notification type
 * @param urgentWithin - The person's urgent threshold in days (urgentDays(prefs))
 * @returns Priority level
 *
 * @example
 * calculatePriority(5, "deadline_reminder"); // "urgent"
 * calculatePriority(20, "deadline_reminder"); // "normal"
 * calculatePriority(45, "rfi_alert"); // "high" (RFI is always at least high)
 */
export function calculatePriority(
  daysUntil: number,
  type: NotificationType,
  urgentWithin: number = DEFAULT_URGENT_DAYS,
): PriorityLevel {
  // RFI/RFE alerts are always at least high priority
  const isRfiRfe = type === "rfi_alert" || type === "rfe_alert";
  const minPriority: PriorityLevel = isRfiRfe ? "high" : "low";

  // Calculate base priority from days until deadline
  let basePriority: PriorityLevel;

  if (daysUntil < 0) {
    // Overdue
    basePriority = "urgent";
  } else if (daysUntil <= urgentWithin) {
    basePriority = "urgent";
  } else if (daysUntil <= 14) {
    basePriority = "high";
  } else if (daysUntil <= 30) {
    basePriority = "normal";
  } else {
    basePriority = "low";
  }

  // Priority order for comparison
  const priorityOrder: PriorityLevel[] = ["low", "normal", "high", "urgent"];
  const basePriorityIndex = priorityOrder.indexOf(basePriority);
  const minPriorityIndex = priorityOrder.indexOf(minPriority);

  // Return the higher of basePriority and minPriority
  return basePriorityIndex >= minPriorityIndex ? basePriority : minPriority;
}

/**
 * Get the icon name for a notification type.
 *
 * Icon meanings:
 * - clock: Time-based reminder (deadline)
 * - arrow-right: Status transition
 * - alert-circle: RFI alert (DOL request)
 * - alert-triangle: RFE alert (USCIS request)
 * - x-circle: Case closure
 * - info: General system info
 *
 * @param type - Notification type
 * @returns Icon name for UI display
 *
 * @example
 * getNotificationIcon("deadline_reminder"); // "clock"
 * getNotificationIcon("rfe_alert"); // "alert-triangle"
 */
export function getNotificationIcon(type: NotificationType): NotificationIcon {
  switch (type) {
    case "deadline_reminder":
      return "clock";
    case "status_change":
      return "arrow-right";
    case "rfi_alert":
      return "alert-circle";
    case "rfe_alert":
      return "alert-triangle";
    case "auto_closure":
      return "x-circle";
    case "system":
      return "info";
    default:
      return "info";
  }
}

/**
 * How each deadline reads in a sentence: what it is, and what happens on its
 * date. Titles and messages are built from this one table, so an email, a
 * push and the notification list word a deadline the same way, in sentence
 * case.
 */
const DEADLINE_PHRASES: Record<Exclude<DeadlineNotificationType, CaseNoticeType>, { noun: string; verb: keyof typeof VERBS }> = {
  todo: { noun: "To-do", verb: "due" },
  pwd_expiration: { noun: "PWD", verb: "expires" },
  eta9089_expiration: { noun: "ETA 9089 certification", verb: "expires" },
  filing_window_opens: { noun: "ETA 9089", verb: "ready" },
  filing_window_closes: { noun: "ETA 9089 filing window", verb: "closes" },
  recruitment_window: { noun: "Recruitment window", verb: "closes" },
  recruitment_window_closes: { noun: "Recruitment window", verb: "closes" },
  i140_filing_deadline: { noun: "I-140 filing", verb: "due" },
  job_order_start_deadline: { noun: "Job order start", verb: "due" },
  notice_of_filing_start_deadline: { noun: "Notice of filing start", verb: "due" },
  first_sunday_ad_deadline: { noun: "First Sunday ad", verb: "due" },
  second_sunday_ad_deadline: { noun: "Second Sunday ad", verb: "due" },
  rfi_due: { noun: "RFI response", verb: "due" },
  pwd_rfi_due: { noun: "Wage request RFI response", verb: "due" },
  rfe_due: { noun: "RFE response", verb: "due" },
  audit_answer_due: { noun: "Audit answer", verb: "due" },
  denial_review_due: { noun: "Reconsideration or BALCA request", verb: "due" },
  balca_request_due: { noun: "BALCA request", verb: "due" },
  pwd_review_due: { noun: "Request for the next wage review", verb: "due" },
  supervised_ad_due: { noun: "Supervised recruitment draft ad", verb: "due" },
  supervised_report_due: { noun: "Supervised recruitment report", verb: "due" },
  court_hearing: { noun: "Immigration court hearing", verb: "is" },
  asylum_interview: { noun: ASYLUM_INTERVIEW_LABEL, verb: "is" },
  visa_status_look: { noun: "Look at your visa status", verb: "due" },
  nvc_reached_case: { noun: "NVC", verb: "is" },
  nvc_reached_documents: { noun: "NVC", verb: "is" },
  daca_renewal_opens: { noun: "Recommended DACA renewal window", verb: "opens" },
  daca_ends: { noun: "DACA", verb: "ends" },
  tps_reregistration_closes: { noun: "TPS re-registration", verb: "closes" },
  asylum_work_permit_opens: { noun: "Day 150 on your asylum clock", verb: "is" },
  asylum_annual_fee: { noun: "Annual asylum fee", verb: "due" },
  // An H-1B or H-2 case's dates, named as the central list names them (WORK_VISA_DEADLINE_LABELS)
  lca_filing_opens: { noun: "LCA filing", verb: "opens" },
  h1b_petition_filing_opens: { noun: "H-1B petition filing", verb: "opens" },
  h1b_extension_filing_opens: { noun: "H-1B extension filing", verb: "opens" },
  h1b_stay_ends: { noun: "H-1B stay", verb: "ends" },
  h1b_extension_work_ends: { noun: "Work on the pending H-1B extension", verb: "ends" },
  h1b_six_years_end: { noun: "Six years in H-1B", verb: "end" },
  h2_job_order_opens: { noun: "H-2A job order window", verb: "opens" },
  h2_job_order_closes: { noun: "H-2A job order window", verb: "closes" },
  h2_application_opens: { noun: "H-2B application window", verb: "opens" },
  h2_application_closes: { noun: "H-2B application window", verb: "closes" },
  h2a_application_due: { noun: "H-2A application", verb: "due" },
  h2_recruitment_report_due: { noun: "Recruitment report", verb: "due" },
  h2_deficiency_response_due: { noun: "Answer to the notice of deficiency", verb: "due" },
  h2_appeal_due: { noun: "Appeal of DOL's decision", verb: "due" },
  h2_three_years_end: { noun: "Three years in H-2", verb: "end" },
  work_visa_grace_ends: { noun: "Grace period after the job", verb: "ends" },
  // A pending I-485's work permit and travel document (RENEWAL_DEADLINE_LABELS)
  ead_renewal_opens: { noun: "Work permit renewal", verb: "opens" },
  ead_expiration: { noun: "Work permit card", verb: "expires" },
  ap_expiration: { noun: "Travel document", verb: "expires" },
  // The person's own passport, I-94 and visa stamp (PERSONAL_DOC_DEADLINE_LABELS)
  passport_expiration: { noun: "Passport", verb: "expires" },
  i94_expiration: { noun: "I-94", verb: "expires" },
  visa_stamp_expiration: { noun: "Visa stamp", verb: "expires" },
  i539_rfe_due: { noun: "I-539 RFE response", verb: "due" },
  // An I-751 case's 90 days to file and its conditional card's end (I751_DEADLINE_LABELS)
  i751_window_opens: { noun: "I-751 filing window", verb: "opens" },
  conditional_card_ends: { noun: "Conditional green card", verb: "ends" },
  // A K-1 case's day to marry by (K1_DEADLINE_LABELS)
  k1_marry_by: { noun: "The day to marry by", verb: "is" },
  // A naturalization case's first day to file (N400_DEADLINE_LABELS)
  n400_filing_opens: { noun: "N-400 filing", verb: "opens" },
  // An OPT case's days (OPT_DEADLINE_LABELS)
  opt_ends: { noun: "OPT", verb: "ends" },
  opt_unemployment_limit: { noun: "OPT unemployment limit", verb: "comes" },
  stem_validation_due: { noun: "STEM OPT validation report", verb: "due" },
  stem_evaluation_due: { noun: "STEM OPT self-evaluation", verb: "due" },
};

/**
 * The one plain line a reminder adds after its sentence, for the kinds whose day means more than its name says: the
 * I-94 (the stay itself), the visa stamp (not the stay), an I-751 case's two days (what to file by when),
 * the first day to file an ETA 9089 (the quiet period before it), the first day to file an N-400 (open from then on) and an OPT case's days (what each asks for). perm/deadlines/personalDocDeadlines.ts, i751Deadlines.ts,
 * n400Deadlines.ts and optDeadlines.ts have the sources. A passport's and an I-94's `early` reminder says what to do now.
 */
export function deadlineReminderNote(deadlineType: string | undefined, early = false): string | undefined {
  if (!deadlineType) return undefined;
  if (early && hasEarlyReminder(deadlineType)) return EARLY_REMINDER_NOTES[deadlineType];
  if (deadlineType === "filing_window_opens") return QUIET_PERIOD_NOTE;
  if (deadlineType === VISA_LOOK_REMINDER_TYPE) return VISA_LOOK_REMINDER_NOTE;
  if (isNvcDayType(deadlineType)) return NVC_DAY_NOTES[deadlineType];
  if (isCaseNoticeType(deadlineType)) return CASE_NOTICE_WORDS[deadlineType].note;
  if (isRoadDayType(deadlineType)) return ROAD_DAY_NOTES[deadlineType];
  if (isPersonalDocDeadlineType(deadlineType)) return PERSONAL_DOC_DEADLINE_NOTES[deadlineType];
  if (isK1DeadlineType(deadlineType)) return K1_DEADLINE_NOTES[deadlineType];
  if (isN400DeadlineType(deadlineType)) return N400_DEADLINE_NOTES[deadlineType];
  if (isOptDeadlineType(deadlineType)) return OPT_DEADLINE_NOTES[deadlineType];
  return isI751DeadlineType(deadlineType) ? I751_DEADLINE_NOTES[deadlineType] : undefined;
}

/** Each verb in a title ("due", "expires"), a sentence ("is due") and the past. */
const VERBS = {
  due: { title: "due", now: "is due", past: "was due", missed: "overdue" },
  expires: { title: "expires", now: "expires", past: "expired", missed: "expired" },
  ready: { title: "ready to file", now: "is ready to file", past: "was ready to file", missed: "is ready to file" },
  opens: { title: "opens", now: "opens", past: "opened", missed: "is open" },
  closes: { title: "closes", now: "closes", past: "closed", missed: "closed" },
  is: { title: "is", now: "is", past: "was", missed: "has passed" },
  comes: { title: "comes", now: "comes", past: "came", missed: "has passed" },
  ends: { title: "ends", now: "ends", past: "ended", missed: "ended" },
  end: { title: "end", now: "end", past: "ended", missed: "ended" },
} as const;

/**
 * A deadline's notification title: "PWD expires in 7 days", "RFI response
 * due tomorrow", "ETA 9089 filing window closed".
 */
export function deadlineTitle(
  deadlineType: DeadlineNotificationType | undefined,
  daysUntil: number,
  adName?: string
): string {
  // Something to do today, never a deadline with a day.
  if (deadlineType === VISA_LOOK_REMINDER_TYPE) return VISA_LOOK_REMINDER_LABEL;
  if (isNvcDayType(deadlineType)) return NVC_DAY_LABELS[deadlineType];
  if (isCaseNoticeType(deadlineType)) return CASE_NOTICE_WORDS[deadlineType].label;
  const phrase = deadlineType ? DEADLINE_PHRASES[deadlineType] : undefined;
  const noun = adName ?? phrase?.noun ?? "Deadline";
  const verb = VERBS[phrase?.verb ?? "due"];
  if (daysUntil < 0) return `${noun} ${verb.missed}`;
  if (daysUntil === 0) return `${noun} ${verb.title} today`;
  if (daysUntil === 1) return `${noun} ${verb.title} tomorrow`;
  return `${noun} ${verb.title} in ${daysUntil} days`;
}

/**
 * A deadline type's name in sentence case, for lists and email rows.
 *
 * @example
 * formatDeadlineType("pwd_expiration"); // "PWD expiration"
 * formatDeadlineType("rfi_due"); // "RFI response due"
 */
export function formatDeadlineType(
  deadlineType: DeadlineNotificationType
): string {
  if (isRoadDayType(deadlineType)) return ROAD_DAY_LABELS[deadlineType];
  if (isNvcDayType(deadlineType)) return NVC_DAY_LABELS[deadlineType];
  if (isCaseNoticeType(deadlineType)) return CASE_NOTICE_WORDS[deadlineType].label;
  switch (deadlineType) {
    case TODO_TYPE:
      return "To-do";
    case "pwd_expiration":
      return "PWD expiration";
    case "eta9089_expiration":
      return "ETA 9089 expiration";
    case "recruitment_window":
    case "recruitment_window_closes":
      return "Recruitment window closes";
    case "court_hearing":
      return HEARING_REMINDER_LABEL;
    case "asylum_interview":
      return ASYLUM_INTERVIEW_LABEL;
    case VISA_LOOK_REMINDER_TYPE:
      return VISA_LOOK_REMINDER_LABEL;
    default:
      return DEADLINE_LABELS[deadlineType] ?? deadlineType;
  }
}

/**
 * Parse a time string (HH:MM) to minutes since midnight.
 */
function parseTimeToMinutes(time: string): number | null {
  const match = time.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;

  const hours = parseInt(match[1]!, 10);
  const minutes = parseInt(match[2]!, 10);

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  return hours * 60 + minutes;
}

/**
 * Check if current time is within quiet hours.
 *
 * Handles overnight quiet hours (e.g., 22:00 to 08:00).
 *
 * @param currentTime - Current time in HH:MM format
 * @param quietStart - Quiet hours start in HH:MM format
 * @param quietEnd - Quiet hours end in HH:MM format
 * @returns true if within quiet hours
 */
function isWithinQuietHours(
  currentTime: string,
  quietStart: string,
  quietEnd: string
): boolean {
  const current = parseTimeToMinutes(currentTime);
  const start = parseTimeToMinutes(quietStart);
  const end = parseTimeToMinutes(quietEnd);

  if (current === null || start === null || end === null) {
    return false;
  }

  // Handle overnight quiet hours (e.g., 22:00 to 08:00)
  if (start > end) {
    // Quiet hours span midnight
    return current >= start || current < end;
  }

  // Normal case (e.g., 09:00 to 17:00)
  return current >= start && current < end;
}

/**
 * Whether an email goes for a notification: the master email switch, then the
 * switch for its kind. A deadline reminder, RFI and RFE ones included, also
 * needs "Deadline reminders" and the switch that covers its deadline
 * (DEADLINE_REMINDER_SWITCH), when the caller passes the deadline's type.
 *
 * Quiet hours never hold an email. The reminder email goes once a day at a
 * fixed hour and each reminder fires on one day only, so an email held was an
 * email never sent. Quiet hours hold the push: see shouldSendPush.
 */
export function shouldSendEmail(
  notificationType: NotificationType,
  _priority: PriorityLevel,
  userPrefs: UserNotificationPrefs,
  deadlineType?: string,
): boolean {
  // Check master switch
  if (!userPrefs.emailNotificationsEnabled) {
    return false;
  }

  // Check type-specific preferences
  switch (notificationType) {
    case "deadline_reminder":
      if (!userPrefs.emailDeadlineReminders) return false;
      if (deadlineType !== undefined && !remindsAbout(deadlineType, userPrefs)) return false;
      break;

    case "status_change":
      if (!userPrefs.emailStatusUpdates) return false;
      break;

    case "rfi_alert":
    case "rfe_alert":
      // The due-date reminders Settings lists under "Deadline reminders": "RFI response", and an RFE's under "I-140".
      // emailRfeAlerts has no control in Settings and stays read for anyone who set it another way.
      if (!userPrefs.emailRfeAlerts || !userPrefs.emailDeadlineReminders) return false;
      if (!remindsAbout(deadlineType ?? (notificationType === "rfi_alert" ? "rfi_due" : "rfe_due"), userPrefs)) return false;
      break;

    case "auto_closure":
      // Auto-closure always sends email if master switch is on
      // (critical notification)
      break;

    case "system":
      // System notifications follow general preferences
      // Use status updates preference as fallback
      if (!userPrefs.emailStatusUpdates) return false;
      break;
  }

  return true;
}

/** The notification a deadline reminder is filed as: an RFI's or an RFE's due date has its own kind. */
export function reminderNotificationType(deadlineType: string): NotificationType {
  if (deadlineType === "rfi_due") return "rfi_alert";
  if (deadlineType === "rfe_due") return "rfe_alert";
  return "deadline_reminder";
}

/**
 * Whether the day's reminder for this deadline is emailed, by the person's switches alone: the master email switch,
 * "Deadline reminders" and the switch for its kind of deadline (shouldSendEmail, which no priority changes). A case's
 * second reminder recipient gets exactly what this allows for the case's owner.
 */
export function emailsDeadlineReminder(deadlineType: string, prefs: UserNotificationPrefs): boolean {
  return shouldSendEmail(reminderNotificationType(deadlineType), "normal", prefs, deadlineType);
}

/**
 * Whether a push goes for a notification: the push switch, and quiet hours.
 * The email switches have no say, so email off with push on still pushes.
 * An urgent one goes inside quiet hours; so does any when the time isn't known.
 *
 * @param currentTimeInTimezone - the account's local time, HH:MM
 */
export function shouldSendPush(
  priority: PriorityLevel,
  userPrefs: UserNotificationPrefs,
  currentTimeInTimezone?: string,
): boolean {
  if (!userPrefs.pushNotificationsEnabled) return false;
  if (priority === "urgent") return true;
  if (!userPrefs.quietHoursEnabled || !userPrefs.quietHoursStart || !userPrefs.quietHoursEnd) return true;
  if (!currentTimeInTimezone) return true;
  return !isWithinQuietHours(currentTimeInTimezone, userPrefs.quietHoursStart, userPrefs.quietHoursEnd);
}

const NOTIFICATION_REF_PREFIX = "notification:";
/** The ref a notification's email waits under in the retry queue. */
export const notificationRef = (id: string): string => `${NOTIFICATION_REF_PREFIX}${id}`;
/** A notification's ref is account mail, never a subscription's: it follows the account and no list opt-out drops it. */
export const isNotificationRef = (ref: string): boolean => ref.startsWith(NOTIFICATION_REF_PREFIX);
