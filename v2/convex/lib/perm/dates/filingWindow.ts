/**
 * ETA 9089 Filing Window Calculation
 *
 * CANONICAL SOURCE for filing window calculations per 20 CFR 656.17.
 *
 * Rules:
 * - Window OPENS: 30 days after LAST recruitment step ends
 * - Window CLOSES: 180 days after FIRST recruitment step starts, or at the
 *   PWD expiration only while the PWD still limits the case (pwdValidity.ts:
 *   recruitment begun before the determination, after the expiry, or with no
 *   determination date recorded; 20 CFR 656.40(c), Karl Storz, BALCA 2011)
 * - Recruitment must COMPLETE: 150 days after FIRST recruitment step starts
 *   (or 30 days before that same PWD limit, whichever is earlier)
 *
 * @see convex/lib/perm/constants.ts - SINGLE SOURCE OF TRUTH for all constants
 * @see convex/lib/derivedCalculations.ts - Convex mutation orchestrator that calls these functions
 * @module
 */

import { differenceInDays, format, max, min, parseISO, isValid, startOfDay } from "date-fns";
import { easternDay } from "../../time";
import { getFirstRecruitmentStepForPwd, methodFirstDay, pwdFilingLimitFromCase } from "./pwdValidity";

// ============================================================================
// CONSTANTS - Imported from single source of truth
// ============================================================================

import {
  FILING_WINDOW_WAIT_DAYS,
  FILING_WINDOW_CLOSE_DAYS,
  RECRUITMENT_WINDOW_DAYS,
  PWD_RECRUITMENT_BUFFER_DAYS,
} from "../constants";

// Re-export for consumers that import from this file
export {
  FILING_WINDOW_WAIT_DAYS,
  FILING_WINDOW_CLOSE_DAYS,
  RECRUITMENT_WINDOW_DAYS,
  PWD_RECRUITMENT_BUFFER_DAYS,
};

// ============================================================================
// TYPES
// ============================================================================

/**
 * Filing window for ETA 9089 application
 */
export interface FilingWindow {
  /** ISO date when window opens (recruitment end + 30 days) */
  opens: string;
  /** ISO date when window closes (first recruitment + 180 days, or the PWD limit) */
  closes: string;
  /** Whether the PWD expiration truncates the window (only while it still limits the case) */
  isPwdLimited: boolean;
}

/**
 * Filing window status with timing information
 */
export interface FilingWindowStatus {
  /** Current status of the filing window */
  status: "waiting" | "open" | "closed";
  /** Filing window dates (if calculable) */
  window?: FilingWindow;
  /** Days until window opens (if waiting) */
  daysUntilOpen?: number;
  /** Days remaining in window (if open) */
  daysRemaining?: number;
  /** Human-readable message */
  message: string;
}

/**
 * Input data for filing window calculation
 */
export interface FilingWindowInput {
  // First recruitment date (earliest of recruitment start dates)
  firstRecruitmentDate?: string;
  // Last recruitment date (latest of recruitment end dates)
  lastRecruitmentDate?: string;
  // The PWD limit (optional constraint). Case-based callers pass pwdFilingLimitFromCase(),
  // never the raw expiry: once recruitment began inside the validity period it doesn't cap.
  pwdExpirationDate?: string;
}

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Safely parse an ISO date string to UTC midnight.
 * This ensures consistent date math regardless of local timezone.
 * Matches the parsing logic in derivedCalculations.ts.
 */
function safeParseISO(dateStr: string | undefined | null): Date | null {
  if (!dateStr) return null;
  try {
    // Parse as UTC midnight to avoid timezone issues with date-only strings
    const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      // Fallback to date-fns for non-standard formats
      const parsed = parseISO(dateStr);
      return isValid(parsed) && !isNaN(parsed.getTime()) ? parsed : null;
    }
    const [, year, month, day] = match;
    const parsed = new Date(Date.UTC(parseInt(year!, 10), parseInt(month!, 10) - 1, parseInt(day!, 10)));
    return !isNaN(parsed.getTime()) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Add days to a date in UTC (avoids DST issues)
 */
function addDaysUTC(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

/**
 * Format a Date to ISO date string (YYYY-MM-DD) using UTC.
 * This ensures consistent formatting regardless of local timezone.
 */
function formatUTC(date: Date): string {
  return date.toISOString().split("T")[0]!;
}

// ============================================================================
// MAIN FUNCTIONS
// ============================================================================

/**
 * Calculate the ETA 9089 filing window.
 *
 * Per 20 CFR 656.17:
 * - Must wait 30 days after recruitment ends before filing
 * - Must file within 180 days of first recruitment step
 * - Cannot file after PWD expiration
 *
 * @param input - Dates needed for calculation
 * @returns Filing window or null if insufficient data
 *
 * @example
 * const window = calculateFilingWindow({
 *   firstRecruitmentDate: "2024-01-15",
 *   lastRecruitmentDate: "2024-02-20",
 *   pwdExpirationDate: "2024-12-31",
 * });
 * // { opens: "2024-03-21", closes: "2024-07-13", isPwdLimited: false }
 */
export function calculateFilingWindow(
  input: FilingWindowInput
): FilingWindow | null {
  const firstDate = safeParseISO(input.firstRecruitmentDate);
  const lastDate = safeParseISO(input.lastRecruitmentDate);

  if (!firstDate || !lastDate) {
    return null;
  }

  // Window opens 30 days after last recruitment ends
  const opensDate = addDaysUTC(lastDate, FILING_WINDOW_WAIT_DAYS);
  const opens = formatUTC(opensDate);

  // Window closes 180 days after first recruitment starts
  const naturalCloseDate = addDaysUTC(firstDate, FILING_WINDOW_CLOSE_DAYS);
  const naturalCloseISO = formatUTC(naturalCloseDate);
  let closes = naturalCloseISO;
  let isPwdLimited = false;

  // PWD expiration can truncate the window
  // Compare by date string (YYYY-MM-DD) to avoid DST timestamp issues
  const pwdDate = safeParseISO(input.pwdExpirationDate);
  if (pwdDate) {
    const pwdISO = formatUTC(pwdDate);
    if (pwdISO < naturalCloseISO) {
      closes = pwdISO;
      isPwdLimited = true;
    }
  }

  return { opens, closes, isPwdLimited };
}

/**
 * Get the current status of the filing window.
 *
 * @param input - Dates needed for calculation
 * @param referenceDate - Date to check against (defaults to today, Eastern)
 * @returns Filing window status with timing information
 *
 * @example
 * const status = getFilingWindowStatus({
 *   firstRecruitmentDate: "2024-01-15",
 *   lastRecruitmentDate: "2024-02-20",
 * });
 * // { status: "open", window: {...}, daysRemaining: 45, message: "..." }
 */
export function getFilingWindowStatus(
  input: FilingWindowInput,
  referenceDate?: Date
): FilingWindowStatus {
  const window = calculateFilingWindow(input);
  // The ETA 9089 is filed with DOL, so the window opens and closes on DOL's calendar, whatever the reader's clock says.
  const today = startOfDay(referenceDate ?? parseISO(easternDay()));

  if (!window) {
    return {
      status: "closed",
      message: "Complete recruitment dates to calculate filing window",
    };
  }

  const opensDate = parseISO(window.opens);
  const closesDate = parseISO(window.closes);

  // Check if window is valid (opens before closes)
  if (opensDate > closesDate) {
    return {
      status: "closed",
      window,
      message: "Filing window is invalid (opens after it closes). Review recruitment dates.",
    };
  }

  if (today < opensDate) {
    const daysUntilOpen = differenceInDays(opensDate, today);
    return {
      status: "waiting",
      window,
      daysUntilOpen,
      message: `Must wait ${daysUntilOpen} day${daysUntilOpen === 1 ? "" : "s"} before filing`,
    };
  }

  if (today <= closesDate) {
    const daysRemaining = differenceInDays(closesDate, today);
    const pwdNote = window.isPwdLimited ? " (limited by PWD expiration)" : "";
    return {
      status: "open",
      window,
      daysRemaining,
      message: `Ready to file! ${daysRemaining} day${daysRemaining === 1 ? "" : "s"} remaining${pwdNote}`,
    };
  }

  return {
    status: "closed",
    window,
    message: "Filing window has closed. Must restart recruitment.",
  };
}

/**
 * Format a filing window for display.
 *
 * @param window - Filing window to format
 * @returns Formatted string like "Mar 21, 2024 - Jul 13, 2024"
 */
export function formatFilingWindow(window: FilingWindow): string {
  const opens = format(parseISO(window.opens), "MMM d, yyyy");
  const closes = format(parseISO(window.closes), "MMM d, yyyy");
  const pwdNote = window.isPwdLimited ? " (PWD limited)" : "";
  return `${opens} - ${closes}${pwdNote}`;
}

// ============================================================================
// RECRUITMENT WINDOW CALCULATION
// ============================================================================

/**
 * Result of recruitment window calculation
 */
export interface RecruitmentWindow {
  /** ISO date when recruitment must complete */
  closes: string;
  /** Whether PWD constraint is limiting (vs 150-day rule) */
  isPwdLimited: boolean;
}

/**
 * The day a case's recruitment runs out: the first recruitment step + 180 days, the last day the ETA 9089 can be filed
 * on it (20 CFR 656.17(e)). It's the filing window's natural close; the PWD can close the window earlier
 * (calculateFilingWindow), but the recruitment itself is good until this day. The case card's "Expires" under
 * Recruitment (owner, Dec 1 2026: + 180).
 *
 * @param firstRecruitmentDate - The first recruitment step (getFirstRecruitmentDate), ISO
 * @returns ISO date, or null without a first step
 *
 * @example
 * calculateRecruitmentExpiration("2024-01-15") // "2024-07-13"
 */
export function calculateRecruitmentExpiration(firstRecruitmentDate: string | null | undefined): string | null {
  const firstDate = safeParseISO(firstRecruitmentDate ?? undefined);
  if (!firstDate) return null;
  return formatUTC(addDaysUTC(firstDate, FILING_WINDOW_CLOSE_DAYS));
}

/**
 * Calculate when all recruitment must complete.
 *
 * Formula: MIN(firstRecruitment + 150, pwdExpiration - 30)
 *
 * This is an "effective" deadline that accounts for the 30-day waiting period.
 * Recruitment must complete early enough to leave time for the mandatory 30-day
 * quiet period before filing, while still filing within 180 days of first recruitment.
 *
 * Per PERM_SYSTEM_ARCHITECTURE.md:
 * - recruitment_window_closes = MIN(first + 150, pwd - 30)
 *
 * @param firstRecruitmentDate - Earliest recruitment start date (ISO string)
 * @param pwdExpirationDate - PWD expiration date (ISO string)
 * @returns RecruitmentWindow or null if insufficient data
 *
 * @example
 * const window = calculateRecruitmentWindowCloses("2024-01-15", "2024-12-31");
 * // { closes: "2024-06-13", isPwdLimited: false } // 150 days from first
 *
 * @example
 * const window = calculateRecruitmentWindowCloses("2024-01-15", "2024-05-01");
 * // { closes: "2024-04-01", isPwdLimited: true } // pwd - 30 is earlier
 */
export function calculateRecruitmentWindowCloses(
  firstRecruitmentDate: string | undefined,
  pwdExpirationDate: string | undefined
): RecruitmentWindow | null {
  const firstDate = safeParseISO(firstRecruitmentDate);
  const pwdDate = safeParseISO(pwdExpirationDate);

  if (!firstDate) {
    return null;
  }

  // 150 days from first recruitment
  const naturalClose = addDaysUTC(firstDate, RECRUITMENT_WINDOW_DAYS);
  const naturalCloseISO = formatUTC(naturalClose);

  // If no PWD, use natural close
  if (!pwdDate) {
    return {
      closes: naturalCloseISO,
      isPwdLimited: false,
    };
  }

  // PWD constraint: must complete 30 days before PWD expires
  const pwdConstraint = addDaysUTC(pwdDate, -PWD_RECRUITMENT_BUFFER_DAYS);
  const pwdConstraintISO = formatUTC(pwdConstraint);

  // Take the earlier of the two
  // Compare by date string (YYYY-MM-DD) to avoid DST timestamp issues
  if (pwdConstraintISO < naturalCloseISO) {
    return {
      closes: pwdConstraintISO,
      isPwdLimited: true,
    };
  }

  return {
    closes: naturalCloseISO,
    isPwdLimited: false,
  };
}

/**
 * Calculate recruitment window from case data.
 * Convenience function that extracts first date and calculates window.
 *
 * @param caseData - Case data with recruitment fields
 * @returns RecruitmentWindow or null
 */
export function calculateRecruitmentWindowFromCase(caseData: {
  sundayAdFirstDate?: string;
  sundayAdSecondDate?: string;
  sundayAdSecondInJournal?: boolean;
  noSundayPaper?: boolean;
  jobOrderStartDate?: string;
  noticeOfFilingStartDate?: string;
  additionalRecruitmentStartDate?: string;
  additionalRecruitmentMethods?: Array<MethodDateFields>;
  isProfessionalOccupation?: boolean;
  pwdDeterminationDate?: string;
  pwdExpirationDate?: string;
}): RecruitmentWindow | null {
  const firstRecruitmentDate = getFirstRecruitmentDate(caseData);
  return calculateRecruitmentWindowCloses(firstRecruitmentDate, pwdFilingLimitFromCase(caseData));
}

// ============================================================================
// METHOD DATE UTILITIES
// ============================================================================

/**
 * Shape of an additional recruitment method with all possible date fields.
 * Supports single-date, date-range, and sub-entries method types.
 */
export interface MethodDateFields {
  date?: string;
  startDate?: string;
  endDate?: string;
  subEntries?: Array<{ date?: string }>;
}

/**
 * Get the latest (most relevant) date from a single additional recruitment method.
 *
 * For quiet period and deadline calculations, we need one representative date per method:
 * - date-range methods → endDate (fallback startDate)
 * - sub-entries methods → max of all sub-entry dates
 * - single-date methods → date
 *
 * @param method - Additional recruitment method with date fields
 * @returns ISO date string or undefined if no date filled in
 */
export function getMethodLatestDate(method: MethodDateFields): string | undefined {
  const candidates: string[] = [];

  // Prefer endDate for date-range methods; fall back to startDate if endDate is invalid
  if (method.endDate && safeParseISO(method.endDate)) {
    candidates.push(method.endDate);
  } else if (method.startDate) {
    candidates.push(method.startDate);
  }

  // Include sub-entry dates
  if (method.subEntries) {
    for (const entry of method.subEntries) {
      if (entry.date) candidates.push(entry.date);
    }
  }

  // Include single date
  if (method.date) {
    candidates.push(method.date);
  }

  if (candidates.length === 0) return undefined;

  const parsed = candidates
    .map((d) => safeParseISO(d))
    .filter((d): d is Date => d !== null);
  if (parsed.length === 0) return undefined;

  return formatUTC(max(parsed));
}

// ============================================================================
// CONVENIENCE EXTRACTORS
// ============================================================================

/**
 * The date the filing window's 180 days run from: the earliest of the first
 * 20 CFR 656.17(e) step (job order, the earlier of the two ads and, for a professional
 * occupation, its additional steps: "None of the steps may have taken place
 * more than 180 days prior to filing the application", 656.17(e)(1)(ii)) and
 * the Notice of Filing, which isn't a recruitment step but has its own rule,
 * "between 30 and 180 days before filing the application" (656.10(d)(3)(iv)).
 * The PWD test uses the first step alone (pwdValidity.ts).
 *
 * @param data - Object with recruitment date fields
 * @returns ISO date string or undefined
 */
export function getFirstRecruitmentDate(data: {
  sundayAdFirstDate?: string | null;
  sundayAdSecondDate?: string | null;
  sundayAdSecondInJournal?: boolean | null;
  noSundayPaper?: boolean | null;
  jobOrderStartDate?: string | null;
  noticeOfFilingStartDate?: string | null;
  isProfessionalOccupation?: boolean | null;
  additionalRecruitmentStartDate?: string | null;
  additionalRecruitmentMethods?: ReadonlyArray<MethodDateFields> | null;
}): string | undefined {
  const dates = [
    getFirstRecruitmentStepForPwd(data),
    data.noticeOfFilingStartDate,
  ].filter((d): d is string => !!d);

  if (dates.length === 0) return undefined;

  // Return earliest date (parsed as UTC for consistency)
  const parsed = dates
    .map((d) => safeParseISO(d))
    .filter((d): d is Date => d !== null);
  if (parsed.length === 0) return undefined;

  return formatUTC(min(parsed));
}

/** The days recruitment steps end on, as a case holds them. */
interface RecruitmentEndFields {
  sundayAdFirstDate?: string | null;
  sundayAdSecondDate?: string | null;
  jobOrderEndDate?: string | null;
  noticeOfFilingEndDate?: string | null;
  additionalRecruitmentEndDate?: string | null;
  additionalRecruitmentMethods?: ReadonlyArray<MethodDateFields> | null;
}

/** A step's first day; with only its last day entered, that one, the stricter reading. */
const begunOn = (m: MethodDateFields): string | undefined => methodFirstDay(m) ?? getMethodLatestDate(m);

/**
 * Which additional step may fall wholly inside the 30 days before filing: the one that begins last, or -1 when none has
 * a day. 20 CFR 656.17(e)(1)(ii): "Only one of the additional steps may consist solely of activity that took place within
 * 30 days of the filing of the application." Every other one needs only to have begun before those 30 days: it may still
 * be running inside them.
 */
export function lastStepToBegin(methods: ReadonlyArray<MethodDateFields> | null | undefined): number {
  const firsts = (methods ?? []).map(begunOn);
  return firsts.reduce((last, day, i) => (day && (last < 0 || day > firsts[last]!) ? i : last), -1);
}

/**
 * The day the 30-day wait before filing runs from.
 *
 * The latest of the later of the two ads, the job order's end and the notice of filing's end, which all have to be over
 * by then. For a professional occupation also the first day of each additional step but the last to begin
 * (lastStepToBegin).
 *
 * IMPORTANT: Additional recruitment dates (additionalRecruitmentEndDate, additionalRecruitmentMethods)
 * should ONLY be included if isProfessionalOccupation is true. Non-professional cases
 * should ignore these dates even if filled out.
 *
 * @param data - Object with recruitment date fields
 * @param isProfessionalOccupation - Whether to include additional recruitment dates (default: false)
 * @returns ISO date string or undefined
 */
export function getLastRecruitmentDate(data: RecruitmentEndFields, isProfessionalOccupation: boolean = false): string | undefined {
  return latestStepDay(data, isProfessionalOccupation, beforeTheWait);
}

/**
 * The day the case's recruitment is really over: the end of every step it has, the latest additional one included.
 * An additional step may run inside the 30 days before filing (20 CFR 656.17(e)(1)(ii)), so its last day never moves the
 * filing window (getLastRecruitmentDate), but recruitment isn't complete while one is still up.
 */
export function getRecruitmentOverDate(data: RecruitmentEndFields, isProfessionalOccupation: boolean = false): string | undefined {
  return latestStepDay(data, isProfessionalOccupation, (methods) => methods.map(getMethodLatestDate));
}

/**
 * The first day the ETA 9089 is ready to file: the day the window opens, or the day after the last additional step ends
 * when that step is still running then. The rule counts activity that took place before the filing, so a step still up
 * holds the filing, never the window's own days.
 *
 * @param opens - The day the window opens, when the caller holds it; worked out from the case otherwise
 */
export function getReadyToFileDate(
  data: RecruitmentEndFields & { isProfessionalOccupation?: boolean | null },
  opens?: string | null,
): string | undefined {
  const professional = data.isProfessionalOccupation ?? false;
  const last = safeParseISO(getLastRecruitmentDate(data, professional));
  const opensOn = opens || (last ? formatUTC(addDaysUTC(last, FILING_WINDOW_WAIT_DAYS)) : undefined);
  const over = safeParseISO(getRecruitmentOverDate(data, professional));
  if (!opensOn || !over) return opensOn;
  const dayAfter = formatUTC(addDaysUTC(over, 1));
  return dayAfter > opensOn ? dayAfter : opensOn;
}

/** The day each additional step has to have begun by: its first, for every one but the last to begin. */
function beforeTheWait(methods: ReadonlyArray<MethodDateFields>): (string | undefined)[] {
  const exempt = lastStepToBegin(methods);
  return methods.map((m, i) => (i === exempt ? undefined : begunOn(m)));
}

function latestStepDay(
  data: RecruitmentEndFields,
  isProfessionalOccupation: boolean,
  additionalDays: (methods: ReadonlyArray<MethodDateFields>) => (string | undefined)[],
): string | undefined {
  // Base recruitment dates (required for all cases)
  const dates = [
    data.sundayAdSecondDate,
    // The Sunday ad may run after a professional journal ad (recruitment/adChoices.ts); alone it ends nothing.
    data.sundayAdSecondDate ? data.sundayAdFirstDate : undefined,
    data.jobOrderEndDate,
    data.noticeOfFilingEndDate,
  ].filter((d): d is string => !!d);

  // Professional occupation dates (only if applicable)
  if (isProfessionalOccupation) {
    // Legacy flat field — always contributes (NOT eligible for "special" exclusion)
    if (data.additionalRecruitmentEndDate) {
      dates.push(data.additionalRecruitmentEndDate);
    }

    dates.push(...additionalDays(data.additionalRecruitmentMethods ?? []).filter((d): d is string => !!d));
  }

  if (dates.length === 0) return undefined;

  // Return latest date (parsed as UTC for consistency)
  const parsed = dates
    .map((d) => safeParseISO(d))
    .filter((d): d is Date => d !== null);
  if (parsed.length === 0) return undefined;

  return formatUTC(max(parsed));
}

/**
 * Calculate filing window from case data.
 * Convenience function that extracts dates and calculates window.
 *
 * @param caseData - Case data with all recruitment fields
 * @returns Filing window or null
 */
export function calculateFilingWindowFromCase(caseData: {
  sundayAdFirstDate?: string;
  sundayAdSecondDate?: string;
  sundayAdSecondInJournal?: boolean;
  noSundayPaper?: boolean;
  jobOrderStartDate?: string;
  jobOrderEndDate?: string;
  noticeOfFilingStartDate?: string;
  noticeOfFilingEndDate?: string;
  additionalRecruitmentStartDate?: string;
  additionalRecruitmentEndDate?: string;
  additionalRecruitmentMethods?: Array<MethodDateFields>;
  pwdDeterminationDate?: string;
  pwdExpirationDate?: string;
  isProfessionalOccupation?: boolean;
}): FilingWindow | null {
  return calculateFilingWindow({
    firstRecruitmentDate: getFirstRecruitmentDate(caseData),
    lastRecruitmentDate: getLastRecruitmentDate(caseData, caseData.isProfessionalOccupation ?? false),
    pwdExpirationDate: pwdFilingLimitFromCase(caseData),
  });
}

/**
 * Get filing window status from case data.
 * Convenience function that extracts dates and calculates status.
 *
 * @param caseData - Case data with all recruitment fields
 * @param referenceDate - Date to check against (defaults to today)
 * @returns Filing window status
 */
export function getFilingWindowStatusFromCase(
  caseData: {
    sundayAdFirstDate?: string;
    sundayAdSecondDate?: string;
    sundayAdSecondInJournal?: boolean;
    noSundayPaper?: boolean;
    jobOrderStartDate?: string;
    jobOrderEndDate?: string;
    noticeOfFilingStartDate?: string;
    noticeOfFilingEndDate?: string;
    additionalRecruitmentStartDate?: string;
    additionalRecruitmentEndDate?: string;
    additionalRecruitmentMethods?: Array<MethodDateFields>;
    pwdDeterminationDate?: string;
    pwdExpirationDate?: string;
    isProfessionalOccupation?: boolean;
  },
  referenceDate?: Date
): FilingWindowStatus {
  return getFilingWindowStatus(
    {
      firstRecruitmentDate: getFirstRecruitmentDate(caseData),
      lastRecruitmentDate: getLastRecruitmentDate(caseData, caseData.isProfessionalOccupation ?? false),
      pwdExpirationDate: pwdFilingLimitFromCase(caseData),
    },
    referenceDate
  );
}
