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

export { ALL_DEADLINE_TYPES, DEADLINE_LABELS, SUPERSESSION_REASONS } from "./types";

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

// An H-1B or H-2 case's dates ahead (Phase 3), which the central list carries for those kinds
export {
  WORK_VISA_DEADLINE_TYPES,
  WORK_VISA_DEADLINE_LABELS,
  WORK_VISA_OPENINGS,
  isWorkVisaDeadlineType,
  workVisaDeadlines,
  type WorkVisaDeadline,
  type WorkVisaDeadlineCase,
  type WorkVisaDeadlineType,
} from "./workVisaDeadlines";
