/**
 * Deadline Timezone Rules
 *
 * Central source of truth for which timezone governs each deadline type.
 *
 * Rules:
 * - "local": Deadline is active for the entire calendar day in the user's
 *   local timezone. Used for administrative deadlines and activities at the
 *   employer's location (recruitment, PWD validity, USCIS filings).
 *   Displayed as "11:59 PM your time" in the UI.
 *
 * - "dol": Deadline is active for the entire calendar day in Eastern Time
 *   (America/New_York). Used for deadlines involving the DOL FLAG system
 *   or DOL submissions (ETA-9089 filing, RFI responses).
 *   Displayed as "11:59 PM ET" in the UI.
 *
 * @see https://flag.dol.gov - FLAG system operates on Eastern Time
 * @module
 */

import type { DeadlineType } from "./types";
import type { ViolationType } from "../../deadlineEnforcementHelpers";
import { loggers } from "../../logging";
import { EASTERN_TIMEZONE } from "../../time";

// ============================================================================
// TYPES
// ============================================================================

/**
 * Timezone rule for a deadline.
 *
 * - "local": User's configured timezone (from userProfile.timezone)
 * - "dol": DOL Eastern Time (America/New_York)
 */
export type TimezoneRule = "local" | "dol";

// ============================================================================
// CONSTANTS
// ============================================================================

/** DOL operates on Eastern Time (Washington, DC) */
export const DOL_TIMEZONE = EASTERN_TIMEZONE;

/** Default timezone when user hasn't configured one */
export const DEFAULT_USER_TIMEZONE = EASTERN_TIMEZONE;

/**
 * Timezone rule for each deadline type.
 *
 * This is the SINGLE SOURCE OF TRUTH for which timezone governs each deadline.
 * To change a rule, update it here — all consumers read from this map.
 */
export const DEADLINE_TIMEZONE_RULES = {
  pwd_expiration: "local",
  filing_window_opens: "local",
  filing_window_closes: "dol", // ETA-9089 filed through DOL FLAG system
  recruitment_window_closes: "local",
  job_order_start_deadline: "local", // Employer activity
  notice_of_filing_start_deadline: "local", // Employer activity
  first_sunday_ad_deadline: "local", // Employer activity
  second_sunday_ad_deadline: "local", // Employer activity
  i140_filing_deadline: "local", // I-140 filed with USCIS
  rfi_due: "dol", // Response submitted to DOL
  pwd_rfi_due: "dol", // So is the answer on a wage request
  rfe_due: "local", // Response submitted to USCIS
  audit_answer_due: "dol", // Sent to DOL in FLAG
  denial_review_due: "dol", // Requested in DOL FLAG
  balca_request_due: "dol", // Requested in DOL FLAG ("Continue to BALCA")
  pwd_review_due: "dol", // Requested in DOL FLAG
  supervised_ad_due: "dol", // Sent to the Certifying Officer
  supervised_report_due: "dol",
  premium_action_due: "local", // USCIS's premium clock, counted in business days from the case's own days
  // An H-1B or H-2 case (workVisaDeadlines.ts): the filings DOL's FLAG takes run on Eastern time, the rest on the
  // person's own day.
  lca_filing_opens: "dol", // The LCA (ETA-9035) is filed in DOL FLAG
  h1b_petition_filing_opens: "local", // The I-129 goes to USCIS
  h1b_extension_filing_opens: "local", // The I-129 goes to USCIS
  h1b_stay_ends: "local",
  h1b_extension_work_ends: "local",
  h1b_six_years_end: "local",
  h2_job_order_opens: "dol", // The H-2A job order (ETA-790/790A) is submitted in DOL FLAG
  h2_job_order_closes: "dol",
  h2_application_opens: "dol", // The H-2B application (ETA-9142B) is filed in DOL FLAG
  h2_application_closes: "dol",
  h2a_application_due: "dol", // The H-2A application (ETA-9142A) is filed in DOL FLAG
  h2_recruitment_report_due: "local",
  h2_deficiency_response_due: "dol", // The answer goes to DOL
  h2_appeal_due: "dol", // The appeal goes to DOL's administrative law judges
  h2_three_years_end: "local",
  work_visa_grace_ends: "local",
  // A pending I-485's work permit and travel document (renewalDeadlines.ts): a USCIS filing and a card's own day
  ead_renewal_opens: "local", // The I-765 goes to USCIS
  ead_expiration: "local",
  ap_expiration: "local",
  // The person's own passport, I-94 and visa stamp (personalDocDeadlines.ts): each ends on the person's own day
  passport_expiration: "local",
  i94_expiration: "local",
  visa_stamp_expiration: "local",
  i539_rfe_due: "local", // The answer goes to USCIS
  // An I-751 case's 90 days to file and the conditional card's end (i751Deadlines.ts): the I-751 goes to USCIS
  i751_window_opens: "local",
  conditional_card_ends: "local",
  // A naturalization case's first day to file (n400Deadlines.ts): the N-400 goes to USCIS
  n400_filing_opens: "local",
  // An OPT case's card, unemployment limit and STEM reports (optDeadlines.ts): the person's own day, and their school's
  opt_ends: "local",
  opt_unemployment_limit: "local",
  stem_validation_due: "local",
  stem_evaluation_due: "local",
} as const satisfies Record<DeadlineType, TimezoneRule>;

/**
 * Timezone rule for each enforcement violation type.
 *
 * Maps violation checks to the appropriate timezone for "today" resolution.
 */
export const ENFORCEMENT_TIMEZONE_RULES = {
  pwd_expired: "local",
  recruitment_window_missed: "local",
  filing_window_missed: "dol",
  eta9089_expired: "local",
} as const satisfies Record<ViolationType, TimezoneRule>;

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get the effective IANA timezone string for a deadline.
 *
 * @param rule - The timezone rule ("local" or "dol")
 * @param userTimezone - User's configured IANA timezone
 * @returns IANA timezone string
 *
 * @example
 * getEffectiveTimezone("dol", "America/Los_Angeles") // "America/New_York"
 * getEffectiveTimezone("local", "America/Los_Angeles") // "America/Los_Angeles"
 */
export function getEffectiveTimezone(
  rule: TimezoneRule,
  userTimezone: string
): string {
  return rule === "dol" ? DOL_TIMEZONE : userTimezone;
}

/**
 * Get today's date (YYYY-MM-DD) in a specific timezone.
 *
 * Uses Intl.DateTimeFormat for reliable timezone conversion without
 * external dependencies. Uses formatToParts for guaranteed YYYY-MM-DD format.
 *
 * @param timezone - IANA timezone string (e.g., "America/New_York")
 * @returns ISO date string (YYYY-MM-DD) representing "today" in that timezone
 *
 * @example
 * // At 11:30 PM Pacific on June 30:
 * getTodayInTimezone("America/Los_Angeles") // "2025-06-30"
 * getTodayInTimezone("America/New_York")    // "2025-07-01" (already July 1 ET)
 */
export function getTodayInTimezone(timezone: string): string {
  try {
    const now = new Date();
    // "en-CA" locale natively produces YYYY-MM-DD ordering in formatToParts
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);

    const year = parts.find((p) => p.type === "year")?.value;
    const month = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;

    if (!year || !month || !day) {
      loggers.deadline.warn("getTodayInTimezone: formatToParts missing components, using default timezone", {
        timezone,
      });
      return getTodayInTimezone(DEFAULT_USER_TIMEZONE);
    }

    return `${year}-${month}-${day}`;
  } catch (error) {
    loggers.deadline.error("getTodayInTimezone: invalid timezone, using default timezone", {
      timezone,
      error: error instanceof Error ? error.message : String(error),
    });
    // Fall back to DEFAULT_USER_TIMEZONE instead of UTC for consistency
    // with how missing profile timezone is handled elsewhere
    try {
      return getTodayInTimezone(DEFAULT_USER_TIMEZONE);
    } catch {
      // Last resort: UTC (should never happen since DEFAULT_USER_TIMEZONE is valid)
      return new Date().toISOString().split("T")[0]!;
    }
  }
}

/**
 * Get today's date for a specific deadline type.
 *
 * Combines the timezone rule lookup with timezone-aware date resolution.
 * This is the primary function consumers should use.
 *
 * @param deadlineType - The type of deadline
 * @param userTimezone - User's configured IANA timezone
 * @returns ISO date string (YYYY-MM-DD) representing "today" in the effective timezone
 *
 * @example
 * // User in Pacific Time, checking a DOL deadline:
 * getTodayForDeadline("rfi_due", "America/Los_Angeles")
 * // Returns today in ET (DOL timezone), not PT
 *
 * // User in Pacific Time, checking a local deadline:
 * getTodayForDeadline("pwd_expiration", "America/Los_Angeles")
 * // Returns today in PT (user's timezone)
 */
export function getTodayForDeadline(
  deadlineType: DeadlineType,
  userTimezone: string
): string {
  const rule = DEADLINE_TIMEZONE_RULES[deadlineType];
  const tz = getEffectiveTimezone(rule, userTimezone);
  return getTodayInTimezone(tz);
}

/**
 * Get the display label for a deadline's timezone context.
 *
 * Used by frontend components to show "11:59 PM ET" or "11:59 PM your time".
 *
 * @param rule - The timezone rule
 * @returns Human-readable timezone label
 *
 * @example
 * getTimezoneDisplayLabel("dol")   // "11:59 PM ET"
 * getTimezoneDisplayLabel("local") // "11:59 PM your time"
 */
export function getTimezoneDisplayLabel(rule: TimezoneRule): string {
  return rule === "dol" ? "11:59 PM ET" : "11:59 PM your time";
}
