/**
 * Deadline Extraction and Supersession Module
 *
 * Central module for determining which deadlines are active and extracting
 * deadline information from cases.
 *
 * This module is the SINGLE SOURCE OF TRUTH for deadline supersession logic.
 * All components that need deadline information should import from here.
 *
 * @module
 */

// ============================================================================
// TYPES
// ============================================================================

export type {
  DeadlineType,
  PermDeadlineType,
  RfiEntry,
  RfeEntry,
  AdditionalRecruitmentMethod,
  CaseDataForDeadlines,
  ExtractedDeadline,
  DeadlineActiveStatus,
  SupersessionReason,
} from "./types";

export { ALL_DEADLINE_TYPES, DEADLINE_LABELS, JOURNAL_AD_DEADLINE_LABEL, SUPERSESSION_REASONS } from "./types";

// ============================================================================
// SUPERSESSION LOGIC
// ============================================================================

export {
  isDeadlineActive,
  getActiveRfiEntry,
  getActiveRfeEntry,
  hasAnyActiveDeadline,
} from "./isDeadlineActive";

// ============================================================================
// DEADLINE EXTRACTION
// ============================================================================

export {
  extractActiveDeadlines,
  getActiveDeadlineTypes,
  shouldRemindForDeadline,
  extractReminderDeadlines,
  isFilingOpening,
  daysBetween,
  getTodayISO,
} from "./extractActiveDeadlines";

export { buildDeadlineInput, type LooseDeadlineCaseData } from "./buildDeadlineInput";

// ============================================================================
// TIMEZONE RULES
// ============================================================================

export type { TimezoneRule } from "./timezones";

export {
  DEADLINE_TIMEZONE_RULES,
  ENFORCEMENT_TIMEZONE_RULES,
  DOL_TIMEZONE,
  DEFAULT_USER_TIMEZONE,
  getEffectiveTimezone,
  getTodayInTimezone,
  getTodayForDeadline,
  getTimezoneDisplayLabel,
} from "./timezones";

// A pending I-485's work permit and travel document dates, which the central list carries for a green card case
export {
  RENEWAL_DEADLINE_TYPES,
  RENEWAL_DEADLINE_LABELS,
  RENEWAL_DEADLINE_NOTES,
  RENEWAL_OPENINGS,
  RENEWAL_INPUT_FIELDS,
  isRenewalDeadlineType,
  renewalDeadlineDate,
  renewalFieldsOf,
  i485Standing,
  type I485Standing,
  type RenewalDeadlineCase,
  type RenewalDeadlineType,
  type RenewalInputField,
} from "./renewalDeadlines";

// The person's own passport, I-94 and visa stamp, which the central list carries for a green card case
export {
  PERSONAL_DOC_DEADLINE_TYPES,
  PERSONAL_DOC_DEADLINE_LABELS,
  PERSONAL_DOC_DEADLINE_NOTES,
  PERSONAL_DOC_FIELD_OF,
  PERSONAL_DOC_INPUT_FIELDS,
  isPersonalDocDeadlineType,
  personalDocDeadlineDate,
  personalDocFieldsOf,
  type PersonalDocDeadlineCase,
  type PersonalDocDeadlineType,
  type PersonalDocInputField,
} from "./personalDocDeadlines";

// A PERM's wage review and supervised recruitment, which the central list carries for a case with a PERM
export {
  DOL_REVIEW_DEADLINE_TYPES,
  DOL_REVIEW_DEADLINE_LABELS,
  isDolReviewDeadlineType,
  type DolReviewDeadlineType,
} from "./dolReviewDeadlines";

// An I-751 case's 90 days to file and its conditional card's end, which the central list carries for that kind
export {
  I751_DEADLINE_TYPES,
  I751_DEADLINE_LABELS,
  I751_DEADLINE_NOTES,
  I751_INPUT_FIELDS,
  isI751DeadlineType,
  i751DeadlineDate,
  i751FieldsOf,
  type I751DeadlineCase,
  type I751DeadlineType,
  type I751InputField,
} from "./i751Deadlines";
export {
  K1_DEADLINE_TYPES,
  K1_DEADLINE_LABELS,
  K1_DEADLINE_NOTES,
  isK1DeadlineType,
  k1DeadlineDate,
  k1FieldsOf,
  type K1DeadlineType,
  type K1InputField,
} from "./k1Deadlines";

// A naturalization case's first day to file the N-400, which the central list carries for that kind
export {
  N400_DEADLINE_TYPES,
  N400_DEADLINE_LABELS,
  N400_DEADLINE_NOTES,
  N400_INPUT_FIELDS,
  isN400DeadlineType,
  n400DeadlineDate,
  n400FieldsOf,
  type N400Dates,
  type N400DeadlineType,
  type N400InputField,
  type N400LooseDates,
} from "./n400Deadlines";

// What a weekend or holiday on the I-140's last day is worth
export { i140LastDayNote } from "./i140LastDay";

// An OPT case's card, unemployment limit and STEM reports, which the central list carries for that kind
export {
  OPT_DEADLINE_TYPES,
  OPT_DEADLINE_LABELS,
  OPT_DEADLINE_NOTES,
  OPT_INPUT_FIELDS,
  isOptDeadlineType,
  optDeadlineDate,
  optFieldsOf,
  type OptDeadlineType,
  type OptInputField,
} from "./optDeadlines";

// An H-1B or H-2 case's dates ahead (Phase 3), which the central list carries for those kinds
export {
  WORK_VISA_DEADLINE_TYPES,
  WORK_VISA_DEADLINE_LABELS,
  WORK_VISA_OPENINGS,
  isWorkVisaDeadlineType,
  h1bEndsWhileI140Waits,
  workVisaDeadlines,
  type WorkVisaDeadline,
  type WorkVisaDeadlineCase,
  type WorkVisaDeadlineType,
} from "./workVisaDeadlines";
