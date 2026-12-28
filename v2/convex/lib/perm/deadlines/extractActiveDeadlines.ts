/**
 * Extract Active Deadlines from Case Data
 *
 * Central function for extracting all active (non-superseded) deadlines from a case.
 * Used by dashboard, calendar, scheduled jobs, and timeline components.
 *
 * This is the SINGLE SOURCE OF TRUTH for deadline extraction logic.
 *
 * @module
 */

import type {
  CaseDataForDeadlines,
  DeadlineType,
  ExtractedDeadline,
} from "./types";
import { ALL_DEADLINE_TYPES, DEADLINE_LABELS, adDeadlineLabel } from "./types";
import { getReadyToFileDate } from "../dates/filingWindow";
import { otherAdName, type Ad } from "../recruitment/adChoices";
import { auditAnswerDue, auditAnswerLapsed, auditAsOne } from "./auditAnswer";
import { buildDeadlineInput, type LooseDeadlineCaseData } from "./buildDeadlineInput";
import {
  isDeadlineActive,
  getActiveRfiEntry,
  getActiveRfeEntry,
} from "./isDeadlineActive";
import { loggers } from "../../logging";
import { getTodayISO } from "../../dateValidation";
import { daysBetween, daysBetweenOrNull } from "../../time";
import {
  DEADLINE_TIMEZONE_RULES,
  getTodayForDeadline,
  getTodayInTimezone,
  DEFAULT_USER_TIMEZONE,
} from "./timezones";
import { isWorkVisaDeadlineType, WORK_VISA_OPENINGS, workVisaDeadlines } from "./workVisaDeadlines";
import {
  isRenewalDeadlineType,
  REMINDED_OPENINGS,
  RENEWAL_DEADLINE_TYPES,
  RENEWAL_OPENINGS,
  renewalDeadlineDate,
} from "./renewalDeadlines";
import { PERSONAL_DOC_DEADLINE_TYPES, personalDocDeadlineDate } from "./personalDocDeadlines";
import { K1_DEADLINE_TYPES, k1DeadlineDate } from "./k1Deadlines";
import { I751_DEADLINE_TYPES, I751_OPENINGS, i751DeadlineDate, isI751DeadlineType } from "./i751Deadlines";
import { N400_DEADLINE_TYPES, N400_OPENINGS, isN400DeadlineType, n400DeadlineDate } from "./n400Deadlines";
import { OPT_DEADLINE_TYPES, optDeadlineDate } from "./optDeadlines";
import { DOL_REVIEW_DEADLINE_TYPES, dolReviewDeadlineDate, dolReviewLapsed } from "./dolReviewDeadlines";
import { caseTypeOf } from "../workVisa";
import { requestDueLabel, requestNoticeOf, rfeEntriesOn, rfeFormsFor } from "../rfeForms";
import { getFirstRecruitmentDate, pwdStepLimitFromCase, subtractBusinessDays } from "../dates";
import { calculateStepDeadlineUnderPwd, stepDeadlineConfigFor, STEP_DEADLINE_CONFIGS } from "../calculators/recruitment";
import { NOTICE_MIN_BUSINESS_DAYS } from "../constants";
import { calculateBalcaRequestDeadline, calculateDenialReviewDeadline } from "../calculators/denialReview";
import { casePremium, premiumDeadlineLabel } from "../calculators/casePremium";

const log = loggers.deadline;

// The one day difference (../../time) and today, re-exported for @/lib/perm's callers.
export { daysBetween, getTodayISO };

// ============================================================================
// MAIN EXTRACTION FUNCTION
// ============================================================================

/**
 * Extract all active deadlines from a case.
 *
 * This function:
 * 1. Checks each deadline type for supersession (using isDeadlineActive)
 * 2. Extracts the date and calculates days until (timezone-aware per deadline type)
 * 3. Returns only active, valid deadlines with their timezone rule
 *
 * @param caseData - Case data with deadline-relevant fields
 * @param todayISO - Today's date as ISO string (for testing — overrides timezone resolution)
 * @param userTimezone - User's IANA timezone for "local" deadlines (defaults to America/New_York)
 * @returns Array of active deadlines, sorted by daysUntil (most urgent first)
 *
 * @example
 * const deadlines = extractActiveDeadlines({
 *   pwdExpirationDate: "2025-06-30",
 *   eta9089FilingDate: undefined,
 * }, undefined, "America/Los_Angeles");
 * // Returns: [{ type: "pwd_expiration", date: "2025-06-30", daysUntil: 180, timezoneRule: "local", ... }]
 */
export function extractActiveDeadlines(
  asStored: CaseDataForDeadlines,
  todayISO?: string,
  userTimezone: string = DEFAULT_USER_TIMEZONE
): ExtractedDeadline[] {
  // An audit letter logged again as a request for information is one letter: one deadline, never two.
  const caseData = auditAsOne(asStored);
  const deadlines: ExtractedDeadline[] = [];

  // Helper: resolve "today" for a given deadline type.
  // If todayISO is provided (testing), use it for all types.
  // Otherwise, resolve per-type using timezone rules.
  const resolveToday = (type: DeadlineType): string =>
    todayISO ?? getTodayForDeadline(type, userTimezone);

  // An H-1B or H-2 case has its own dates and none of a green card case's, so it never reaches the rules below.
  if (caseTypeOf(caseData) !== "green-card") {
    return extractWorkVisaDeadlines(caseData, resolveToday, todayISO ?? getTodayInTimezone(userTimezone));
  }

  const premium = casePremium(caseData, null);
  // Field-based deadlines (type → date field)
  const fieldDeadlines: Array<{ type: DeadlineType; date: string | undefined }> = [
    { type: "pwd_expiration", date: caseData.pwdExpirationDate },
    { type: "pwd_rfi_due", date: caseData.pwdRfiDueDate },
    // "Ready to file": the window's first day, or the day after a last additional step still running then.
    { type: "filing_window_opens", date: caseData.filingWindowOpens ? getReadyToFileDate(caseData, caseData.filingWindowOpens) : undefined },
    { type: "filing_window_closes", date: caseData.filingWindowCloses },
    { type: "i140_filing_deadline", date: caseData.eta9089ExpirationDate },
    { type: "recruitment_window_closes", date: caseData.recruitmentWindowCloses },
    { type: "audit_answer_due", date: auditAnswerDue(caseData) },
    // 30 calendar days to ask DOL to look again at a denial (constants.ts, DENIAL_REVIEW_DAYS)
    {
      type: "denial_review_due",
      date: caseData.eta9089DenialDate ? calculateDenialReviewDeadline(caseData.eta9089DenialDate) : undefined,
    },
    {
      type: "balca_request_due",
      date: caseData.eta9089ReconsiderationDeniedDate
        ? calculateBalcaRequestDeadline(caseData.eta9089ReconsiderationDeniedDate)
        : undefined,
    },
    // The last day of the case's premium clock (calculators/casePremium.ts), while it counts.
    { type: "premium_action_due", date: premium?.clock.deadline ?? undefined },
  ];

  for (const { type, date } of fieldDeadlines) {
    const deadline = extractSingleDeadline(type, date, caseData, resolveToday(type));
    // The window OPENING is a moment, not a due date: once it has passed it is
    // simply open (perm_flow.md: "ready to file ... only goes away when filed
    // or passes"). Kept, it read as an overdue deadline on every surface.
    if (deadline && type === "filing_window_opens" && deadline.daysUntil < 0) continue;
    if (deadline && type === "audit_answer_due" && auditAnswerLapsed(caseData, deadline.daysUntil)) continue;
    // USCIS's premium day is USCIS's to meet, never the person's: once passed it isn't an overdue task. The case page
    // says the fee is owed back instead (PremiumNote).
    if (deadline && type === "premium_action_due" && deadline.daysUntil < 0) continue;
    if (deadline && type === "premium_action_due" && premium && premium.form !== "I-140") {
      deadlines.push({ ...deadline, label: premiumDeadlineLabel(premium.form), premiumForm: premium.form });
      continue;
    }
    if (deadline) deadlines.push(deadline);
  }

  // A PERM's wage review and supervised recruitment (dolReviewDeadlines.ts).
  for (const type of DOL_REVIEW_DEADLINE_TYPES) {
    const deadline = extractSingleDeadline(type, dolReviewDeadlineDate(type, caseData), caseData, resolveToday(type));
    if (deadline && !dolReviewLapsed(type, caseData, deadline.daysUntil)) deadlines.push(deadline);
  }

  // A pending I-485's work permit and travel document (renewalDeadlines.ts). The renewal's first day, once passed, is
  // simply open, as the ETA 9089 window's opening above; a passed expiry stays, a real miss.
  for (const type of RENEWAL_DEADLINE_TYPES) {
    const deadline = extractSingleDeadline(type, renewalDeadlineDate(type, caseData), caseData, resolveToday(type));
    if (deadline && RENEWAL_OPENINGS.has(type) && deadline.daysUntil < 0) continue;
    if (deadline) deadlines.push(deadline);
  }

  // The person's own passport, I-94 and visa stamp (personalDocDeadlines.ts): a passed day stays, a real miss.
  for (const type of PERSONAL_DOC_DEADLINE_TYPES) {
    const deadline = extractSingleDeadline(type, personalDocDeadlineDate(type, caseData), caseData, resolveToday(type));
    if (deadline) deadlines.push(deadline);
  }

  // An I-751 case's 90 days to file and its conditional card's end (i751Deadlines.ts), until it's filed. The opening,
  // once passed, is simply open; a passed card's end stays, a real miss.
  for (const type of I751_DEADLINE_TYPES) {
    const deadline = extractSingleDeadline(type, i751DeadlineDate(type, caseData), caseData, resolveToday(type));
    if (deadline && I751_OPENINGS.has(type) && deadline.daysUntil < 0) continue;
    if (deadline) deadlines.push(deadline);
  }

  // A K-1 case's day to marry by (k1Deadlines.ts), until the wedding is in.
  for (const type of K1_DEADLINE_TYPES) {
    const deadline = extractSingleDeadline(type, k1DeadlineDate(caseData), caseData, resolveToday(type));
    if (deadline) deadlines.push(deadline);
  }

  // A naturalization case's first day to file (n400Deadlines.ts), until it's filed; once passed, simply open.
  for (const type of N400_DEADLINE_TYPES) {
    const deadline = extractSingleDeadline(type, n400DeadlineDate(type, caseData), caseData, resolveToday(type));
    if (deadline && N400_OPENINGS.has(type) && deadline.daysUntil < 0) continue;
    if (deadline) deadlines.push(deadline);
  }

  // An OPT case's card, unemployment limit and next STEM reports (optDeadlines.ts), each through its own day: past it,
  // the case page says where things stand.
  for (const type of OPT_DEADLINE_TYPES) {
    const today = resolveToday(type);
    const deadline = extractSingleDeadline(type, optDeadlineDate(type, caseData, today), caseData, today);
    if (deadline && deadline.daysUntil >= 0) deadlines.push(deadline);
  }

  // RFI/RFE deadlines (use active entry date + entryId)
  const activeRfi = getActiveRfiEntry(caseData.rfiEntries ?? []);
  const rfiDeadline = extractSingleDeadline("rfi_due", activeRfi?.responseDueDate, caseData, resolveToday("rfi_due"), activeRfi?.id);
  if (rfiDeadline) deadlines.push(rfiDeadline);

  // One open evidence request per form, each its own deadline: a filing's run at once (rfeForms.ts).
  for (const form of rfeFormsFor(caseData)) {
    const open = getActiveRfeEntry(rfeEntriesOn(caseData.rfeEntries ?? [], form));
    const rfeDeadline = extractSingleDeadline("rfe_due", open?.responseDueDate, caseData, resolveToday("rfe_due"), open?.id);
    if (!rfeDeadline) continue;
    const notice = requestNoticeOf(open);
    deadlines.push({
      ...rfeDeadline,
      label: requestDueLabel(notice, form === "I-140" ? null : form),
      ...(form === "I-140" ? {} : { requestForm: form }),
      ...(notice ? { requestNotice: notice } : {}),
    });
  }

  // Per-step recruitment deadlines (computed from first recruitment + PWD)
  const perStepDeadlines = extractPerStepDeadlines(caseData, resolveToday);
  deadlines.push(...perStepDeadlines);

  // Sort by daysUntil (most urgent first)
  return deadlines.sort((a, b) => a.daysUntil - b.daysUntil);
}

// ============================================================================
// INDIVIDUAL DEADLINE EXTRACTORS
// ============================================================================

/**
 * An H-1B or H-2 case's deadlines: the dates workVisaDeadlines gives the case, each counted from today in its own
 * time zone (a filing DOL's FLAG takes on DOL's Eastern day, the rest on the person's). A filing's opening that has
 * passed is left out: the window is open, which is nothing to meet (as with the ETA 9089 window's opening above).
 */
function extractWorkVisaDeadlines(
  caseData: CaseDataForDeadlines,
  resolveToday: (type: DeadlineType) => string,
  localToday: string
): ExtractedDeadline[] {
  const deadlines: ExtractedDeadline[] = [];
  for (const d of workVisaDeadlines(caseData, localToday)) {
    if (!isDeadlineActive(d.type, caseData).isActive) continue;
    const daysUntil = daysBetween(resolveToday(d.type), d.date);
    if ((WORK_VISA_OPENINGS as ReadonlySet<string>).has(d.type) && daysUntil < 0) continue;
    deadlines.push({
      type: d.type,
      label: d.label,
      date: d.date,
      daysUntil,
      ...(d.entryId ? { entryId: d.entryId } : {}),
      ...(d.requestForm ? { requestForm: d.requestForm } : {}),
      ...(d.requestNotice ? { requestNotice: d.requestNotice } : {}),
      ...(d.premiumForm ? { premiumForm: d.premiumForm } : {}),
      timezoneRule: DEADLINE_TIMEZONE_RULES[d.type],
    });
  }
  return deadlines.sort((a, b) => a.daysUntil - b.daysUntil);
}

/**
 * Generic extractor for a single deadline type.
 * Checks supersession, validates date, computes daysUntil.
 */
function extractSingleDeadline(
  type: DeadlineType,
  date: string | undefined,
  caseData: CaseDataForDeadlines,
  todayISO: string,
  entryId?: string
): ExtractedDeadline | null {
  const status = isDeadlineActive(type, caseData);
  if (!status.isActive) return null;
  if (!date) return null;

  const daysUntil = daysBetweenOrNull(todayISO, date);
  if (daysUntil === null) {
    log.error(`Failed to extract ${type}`, { date, error: "not a real YYYY-MM-DD day" });
    return null;
  }
  return {
    type,
    label: DEADLINE_LABELS[type],
    date,
    daysUntil,
    timezoneRule: DEADLINE_TIMEZONE_RULES[type],
    entryId,
  };
}

/**
 * Extract per-step recruitment deadlines (job order, notice, Sunday ads).
 *
 * Uses calculateStepDeadlineUnderPwd, which applies the PWD rule in
 * dates/pwdValidity.ts. Nothing is returned until recruitment has a first
 * date: before that the PWD expiry is the day recruitment has to begin by,
 * shown as its own deadline.
 */
function extractPerStepDeadlines(
  caseData: CaseDataForDeadlines,
  resolveToday: (type: DeadlineType) => string
): ExtractedDeadline[] {
  const deadlines: ExtractedDeadline[] = [];

  const firstRecruit = getFirstRecruitmentDate(caseData);
  if (!firstRecruit) return deadlines;
  const pwdLimit = pwdStepLimitFromCase(caseData);

  // Map central config keys to deadline types
  const keyToType: Record<string, DeadlineType> = {
    job_order_start_deadline: "job_order_start_deadline",
    notice_of_filing_deadline: "notice_of_filing_start_deadline", // NOF uses start deadline
    first_sunday_ad_deadline: "first_sunday_ad_deadline",
    second_sunday_ad_deadline: "second_sunday_ad_deadline",
  };

  for (const config of STEP_DEADLINE_CONFIGS) {
    const type = keyToType[config.key];
    if (!type) continue;

    const status = isDeadlineActive(type, caseData);
    if (!status.isActive) continue;

    try {
      let date = calculateStepDeadlineUnderPwd(firstRecruit, pwdLimit, stepDeadlineConfigFor(config, caseData)).date;
      if (!date) continue;

      // NOF start = subtract 10 business days from the notice deadline
      if (type === "notice_of_filing_start_deadline") {
        date = subtractBusinessDays(date, NOTICE_MIN_BUSINESS_DAYS);
      }

      const daysUntil = daysBetweenOrNull(resolveToday(type), date);
      if (daysUntil === null) {
        log.error('Failed to extract per-step deadline', { type, error: "not a real YYYY-MM-DD day" });
        continue;
      }
      const ad: Ad | undefined =
        type === "first_sunday_ad_deadline" ? "first" : type === "second_sunday_ad_deadline" ? "second" : undefined;
      const adName = ad && otherAdName(ad, caseData);
      deadlines.push({
        type,
        label: adName ? adDeadlineLabel(adName) : DEADLINE_LABELS[type],
        date,
        daysUntil,
        timezoneRule: DEADLINE_TIMEZONE_RULES[type],
        ...(adName ? { adName } : {}),
      });
    } catch (error) {
      log.error('Failed to extract per-step deadline', {
        type,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return deadlines;
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Check if a deadline type is active for a case.
 *
 * Convenience re-export of isDeadlineActive for external use.
 */
export { isDeadlineActive } from "./isDeadlineActive";

/**
 * Get all active deadline types for a case (without extracting dates).
 *
 * Useful for quick filtering without computing daysUntil.
 *
 * @param caseData - Case data to check
 * @returns Array of active deadline types
 */
export function getActiveDeadlineTypes(
  caseData: CaseDataForDeadlines
): DeadlineType[] {
  return [...ALL_DEADLINE_TYPES, ...DOL_REVIEW_DEADLINE_TYPES, ...RENEWAL_DEADLINE_TYPES, ...PERSONAL_DOC_DEADLINE_TYPES, ...I751_DEADLINE_TYPES, ...K1_DEADLINE_TYPES, ...N400_DEADLINE_TYPES, ...OPT_DEADLINE_TYPES].filter(
    (type) => isDeadlineActive(type, caseData).isActive
  );
}

/**
 * A day a filing may first go in (the ETA 9089 window's opening, a work permit renewal's, an I-751's, an N-400's, an
 * LCA's, a petition's, an H-2 window's): a date to act from, never one a person can miss.
 */
export function isFilingOpening(type: DeadlineType): boolean {
  return (
    type === "filing_window_opens" ||
    (isRenewalDeadlineType(type) && RENEWAL_OPENINGS.has(type)) ||
    (isI751DeadlineType(type) && I751_OPENINGS.has(type)) ||
    (isN400DeadlineType(type) && N400_OPENINGS.has(type)) ||
    (isWorkVisaDeadlineType(type) && WORK_VISA_OPENINGS.has(type))
  );
}

/** Whether the reminder emails name the day an ETA 9089 is ready to file: `READY_TO_FILE_REMINDER_OPEN` "on". */
export function readyToFileReminderOpen(): boolean {
  return process.env.READY_TO_FILE_REMINDER_OPEN === "on";
}

/** An opening the person files on themselves, which the reminders name before it comes: a work permit renewal's, an I-751's, an N-400's. */
function isRemindedOpening(type: DeadlineType): boolean {
  return (
    (type === "filing_window_opens" && readyToFileReminderOpen()) ||
    (isRenewalDeadlineType(type) && REMINDED_OPENINGS.has(type)) ||
    (isI751DeadlineType(type) && I751_OPENINGS.has(type)) ||
    (isN400DeadlineType(type) && N400_OPENINGS.has(type))
  );
}

/**
 * The deadlines a reminder or digest may name: the central list, without a
 * filing's opening (a date to act from, not one a user can miss), except the
 * openings the person files on themselves (REMINDED_OPENINGS: the work permit renewal; I751_OPENINGS: the I-751;
 * N400_OPENINGS: the N-400) and, while its switch is on, the day the ETA 9089 is ready to file (readyToFileReminderOpen).
 * Both email paths read this, so an email never lists a deadline the
 * dashboard and calendar do not, or misses one they show. One exception:
 * USCIS's premium day (premium_action_due) is USCIS's to meet, never the
 * person's: its own email (convex/premiumReminders.ts) says so on the day and
 * again if the premium fee is owed back, so the reminders never name it
 * (NOT_EMAILED).
 */
export function extractReminderDeadlines(
  caseData: LooseDeadlineCaseData,
  userTimezone: string = DEFAULT_USER_TIMEZONE
): (ExtractedDeadline & { type: EmailedDeadlineType })[] {
  return extractActiveDeadlines(buildDeadlineInput(caseData), undefined, userTimezone).filter(
    (d): d is ExtractedDeadline & { type: EmailedDeadlineType } =>
      !(NOT_EMAILED as ReadonlySet<DeadlineType>).has(d.type) &&
      (!isFilingOpening(d.type) || isRemindedOpening(d.type))
  );
}

/** Deadlines the dashboard and calendar show that no reminder email names (extractReminderDeadlines). */
export const NOT_EMAILED = new Set(["premium_action_due"] as const);
type EmailedDeadlineType = Exclude<DeadlineType, typeof NOT_EMAILED extends Set<infer T> ? T : never>;

/**
 * Check if a specific deadline type should trigger a reminder.
 *
 * Combines supersession check with date existence check. A green card case's
 * types only: an H-1B or H-2 case's dates are reminded through
 * extractReminderDeadlines, so each of them answers false here. A work permit
 * renewal's first day answers by its date here, and the reminders name it
 * (extractReminderDeadlines keeps REMINDED_OPENINGS).
 *
 * @param deadlineType - Type of deadline
 * @param caseData - Case data
 * @returns True if this deadline should generate reminders
 */
export function shouldRemindForDeadline(
  deadlineType: DeadlineType,
  caseData: CaseDataForDeadlines
): boolean {
  const status = isDeadlineActive(deadlineType, caseData);
  if (!status.isActive) return false;

  // Check that the deadline has a date
  switch (deadlineType) {
    case "pwd_expiration":
      return !!caseData.pwdExpirationDate;
    case "pwd_rfi_due":
      return !!caseData.pwdRfiDueDate;
    case "filing_window_opens":
      return !!caseData.filingWindowOpens;
    case "filing_window_closes":
      return !!caseData.filingWindowCloses;
    case "recruitment_window_closes":
      return !!caseData.recruitmentWindowCloses;
    case "job_order_start_deadline":
    case "notice_of_filing_start_deadline":
    case "first_sunday_ad_deadline":
    case "second_sunday_ad_deadline": {
      // Per-step deadlines run from the first recruitment step
      return !!getFirstRecruitmentDate(caseData);
    }
    case "i140_filing_deadline":
      return !!caseData.eta9089ExpirationDate;
    case "rfi_due":
      return !!getActiveRfiEntry(caseData.rfiEntries ?? [])?.responseDueDate;
    case "rfe_due":
      return !!getActiveRfeEntry(caseData.rfeEntries ?? [])?.responseDueDate;
    case "audit_answer_due":
      return !!auditAnswerDue(caseData);
    case "denial_review_due":
      return !!caseData.eta9089DenialDate;
    case "balca_request_due":
      return !!caseData.eta9089ReconsiderationDeniedDate;
    case "pwd_review_due":
    case "supervised_ad_due":
    case "supervised_report_due":
      return !!dolReviewDeadlineDate(deadlineType, caseData);
    case "ead_renewal_opens":
    case "ead_expiration":
    case "ap_expiration":
      return !!renewalDeadlineDate(deadlineType, caseData);
    case "passport_expiration":
    case "i94_expiration":
    case "visa_stamp_expiration":
    case "i539_rfe_due":
      return !!personalDocDeadlineDate(deadlineType, caseData);
    case "i751_window_opens":
    case "conditional_card_ends":
      return !!i751DeadlineDate(deadlineType, caseData);
    case "k1_marry_by":
      return !!k1DeadlineDate(caseData);
    case "n400_filing_opens":
      return !!n400DeadlineDate(deadlineType, caseData);
    case "opt_ends":
    case "opt_unemployment_limit":
    case "stem_validation_due":
    case "stem_evaluation_due":
      return !!optDeadlineDate(deadlineType, caseData);
    default:
      return false;
  }
}
