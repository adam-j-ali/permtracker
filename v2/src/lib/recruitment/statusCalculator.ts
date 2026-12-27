/**
 * Recruitment Status Calculator
 *
 * Calculates recruitment filing window status based on PERM regulations.
 * Per 20 CFR 656.17(e): the ETA 9089 can be filed 30 days after the last mandatory
 * step and must be filed within 180 days of the first.
 */

import { differenceInDays, parseISO, format } from "date-fns";
import { eta9089Filed, type FiledInput } from "@convex/lib/perm/filed";
import { daysBetween, easternDay } from "@convex/lib/time";
import { cantFileLine, getLastRecruitmentDate, getReadyToFileDate, calculateFilingWindowFromCase, countBusinessDays, additionalStepsTaken, isProfessionalRecruitmentComplete, secondAdInJournal } from "../perm";

// ============================================================================
// TYPES
// ============================================================================

/**
 * Recruitment status enum representing the current state of the filing window.
 */
export type RecruitmentStatusType =
  | "waiting" // Must wait until 30 days passed
  | "ready" // In the 30-180 day filing window
  | "incomplete" // Missing mandatory recruitment steps
  | "cannot-file" // These dates leave no day to file on, or the last one has passed
  | "filed"; // The ETA 9089 went in; the window is settled

/**
 * Mandatory recruitment steps status.
 */
export interface MandatoryStepsStatus {
  noticeOfFiling: {
    complete: boolean;
    startDate?: string;
    endDate?: string;
    businessDays?: number;
  };
  jobOrder: {
    complete: boolean;
    startDate?: string;
    endDate?: string;
    durationDays?: number;
  };
  sundayAdFirst: {
    complete: boolean;
    date?: string;
  };
  sundayAdSecond: {
    complete: boolean;
    date?: string;
  };
  allComplete: boolean;
}

/**
 * Professional occupation additional methods status.
 */
export interface ProfessionalMethodsStatus {
  required: boolean;
  completedCount: number;
  requiredCount: number;
  methods: Array<{
    method: string;
    date: string;
    description?: string;
    startDate?: string;
    endDate?: string;
    subEntries?: Array<{ date: string; description?: string }>;
  }>;
  allComplete: boolean;
}

/**
 * Complete recruitment status result.
 */
export interface RecruitmentStatus {
  status: RecruitmentStatusType;
  message: string;
  /** ISO dates, both left out when the first day to file would come after the last: there's no window to show. */
  filingWindowOpens?: string;
  filingWindowCloses?: string;
  daysUntilWindowOpens?: number;
  daysRemainingInWindow?: number;
  recruitmentEndDate?: string; // ISO date
  mandatorySteps: MandatoryStepsStatus;
  professionalMethods: ProfessionalMethodsStatus;
}

// ============================================================================
// INPUT TYPE
// ============================================================================

/**
 * Case data needed for recruitment status calculation.
 */
export interface RecruitmentCaseData {
  // Notice of Filing
  noticeOfFilingStartDate?: string;
  noticeOfFilingEndDate?: string;

  // Job Order
  jobOrderStartDate?: string;
  jobOrderEndDate?: string;

  // Sunday Ads
  sundayAdFirstDate?: string;
  sundayAdSecondDate?: string;
  sundayAdSecondInJournal?: boolean;

  // Additional recruitment methods
  additionalRecruitmentMethods?: Array<{
    method: string;
    date: string;
    description?: string;
    startDate?: string;
    endDate?: string;
    subEntries?: Array<{ date: string; description?: string }>;
  }>;
  additionalRecruitmentEndDate?: string;

  // Professional occupation flag
  isProfessionalOccupation: boolean;

  // PWD expiration for window calculation, and the determination date that
  // decides whether it still caps the window (convex/lib/perm/dates/pwdValidity.ts)
  pwdExpirationDate?: string;
  pwdDeterminationDate?: string;

  // Once the ETA 9089 is filed, by its day or its number, the window no longer runs out on the case
  eta9089FilingDate?: string;
  eta9089CaseNumber?: string;
  caseNumber?: string;
}

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Calculate the recruitment end date (latest of all recruitment activities).
 * Uses canonical getLastRecruitmentDate() from lib/perm.
 */
function calculateRecruitmentEndDate(data: RecruitmentCaseData): string | null {
  return getLastRecruitmentDate(data, data.isProfessionalOccupation) ?? null;
}

/**
 * Build status for a step with start/end dates and duration calculation
 */
function buildDateRangeStepStatus<T extends { complete: boolean; startDate?: string; endDate?: string }>(
  startDate: string | undefined,
  endDate: string | undefined,
  calculateDuration: (start: string, end: string) => number,
  durationKey: string
): T {
  const complete = !!(startDate && endDate);
  const result: Record<string, unknown> = {
    complete,
    startDate,
    endDate,
  };

  if (complete) {
    result[durationKey] = calculateDuration(startDate!, endDate!);
  }

  return result as T;
}

/**
 * Build status for a simple date field step
 */
function buildSimpleStepStatus(date: string | undefined): { complete: boolean; date?: string } {
  return {
    complete: !!date,
    date,
  };
}

// ============================================================================
// MAIN FUNCTION
// ============================================================================

/**
 * Calculate comprehensive recruitment status.
 *
 * @param data - Case data with recruitment dates
 * @returns RecruitmentStatus with complete status information
 *
 * @example
 * ```ts
 * const status = calculateRecruitmentStatus({
 *   noticeOfFilingStartDate: "2024-01-15",
 *   noticeOfFilingEndDate: "2024-01-29",
 *   jobOrderStartDate: "2024-01-10",
 *   jobOrderEndDate: "2024-02-10",
 *   sundayAdFirstDate: "2024-01-14",
 *   sundayAdSecondDate: "2024-01-21",
 *   isProfessionalOccupation: true,
 *   additionalRecruitmentMethods: [...],
 * });
 * ```
 */
export function calculateRecruitmentStatus(
  data: RecruitmentCaseData
): RecruitmentStatus {
  // DOL's day (Eastern), where the application is filed, compared and counted as days. Measured from this moment to a date's midnight, the count fell
  // a day short of the case page's other counts after midnight (18 beside the Next up box's 19), and the window's last
  // day read "Filing window closed" from its first minute.
  const today = easternDay();

  // -------------------------------------------------------------------------
  // Step 1: Check mandatory steps
  // -------------------------------------------------------------------------

  const mandatorySteps: MandatoryStepsStatus = {
    noticeOfFiling: buildDateRangeStepStatus(
      data.noticeOfFilingStartDate,
      data.noticeOfFilingEndDate,
      countBusinessDays,
      'businessDays'
    ),
    jobOrder: buildDateRangeStepStatus(
      data.jobOrderStartDate,
      data.jobOrderEndDate,
      (start, end) => differenceInDays(parseISO(end), parseISO(start)),
      'durationDays'
    ),
    sundayAdFirst: buildSimpleStepStatus(data.sundayAdFirstDate),
    sundayAdSecond: buildSimpleStepStatus(data.sundayAdSecondDate),
    allComplete: false,
  };

  mandatorySteps.allComplete =
    mandatorySteps.noticeOfFiling.complete &&
    mandatorySteps.jobOrder.complete &&
    mandatorySteps.sundayAdFirst.complete &&
    mandatorySteps.sundayAdSecond.complete;

  // -------------------------------------------------------------------------
  // Step 2: Check professional occupation methods (if applicable)
  // -------------------------------------------------------------------------

  const professionalMethods: ProfessionalMethodsStatus = {
    required: data.isProfessionalOccupation,
    // A method counts once it has a date, as in the engine's own rule below: one only picked hasn't been run.
    completedCount: additionalStepsTaken(data.additionalRecruitmentMethods),
    requiredCount: data.isProfessionalOccupation ? 3 : 0,
    methods: data.additionalRecruitmentMethods ?? [],
    allComplete: false,
  };

  professionalMethods.allComplete = isProfessionalRecruitmentComplete(data);

  // -------------------------------------------------------------------------
  // Step 3: Check overall completeness
  // -------------------------------------------------------------------------

  const isComplete =
    mandatorySteps.allComplete && professionalMethods.allComplete;

  if (!isComplete) {
    const missingSteps: string[] = [];
    const stepChecks = [
      { condition: !mandatorySteps.noticeOfFiling.complete, label: "Notice of filing" },
      { condition: !mandatorySteps.jobOrder.complete, label: "Job order" },
      { condition: !mandatorySteps.sundayAdFirst.complete, label: "First Sunday ad" },
      { condition: !mandatorySteps.sundayAdSecond.complete, label: secondAdInJournal(data) ? "Professional journal ad" : "Second Sunday ad" },
    ];

    stepChecks.forEach(({ condition, label }) => {
      if (condition) missingSteps.push(label);
    });

    if (!professionalMethods.allComplete && data.isProfessionalOccupation) {
      const remaining = Math.max(1, 3 - professionalMethods.completedCount);
      missingSteps.push(
        `${remaining} additional recruitment method${remaining > 1 ? "s" : ""}`
      );
    }

    return {
      status: "incomplete",
      message: `Complete recruitment steps first: ${missingSteps.join(", ")}`,
      mandatorySteps,
      professionalMethods,
    };
  }

  // -------------------------------------------------------------------------
  // Step 4: Calculate filing window
  // -------------------------------------------------------------------------

  const recruitmentEndDate = calculateRecruitmentEndDate(data);

  if (!recruitmentEndDate) {
    return {
      status: "incomplete",
      message: "Unable to determine recruitment end date",
      mandatorySteps,
      professionalMethods,
    };
  }

  // Use central filing window calculation (correctly uses first+180 for closes, not last+180)
  const filingWindow = calculateFilingWindowFromCase(data);

  if (!filingWindow) {
    return {
      status: "incomplete",
      message: "Unable to calculate filing window from recruitment dates",
      mandatorySteps,
      professionalMethods,
    };
  }

  const windowOpensStr = filingWindow.opens;
  const windowClosesStr = filingWindow.closes;

  // The window can open while the last additional step still runs: the filing waits for that step to be over.
  const readyOn = getReadyToFileDate(data, windowOpensStr) ?? windowOpensStr;
  const daysUntilWindowOpens = daysBetween(today, windowOpensStr);
  const daysRemainingInWindow = daysBetween(today, windowClosesStr);

  // -------------------------------------------------------------------------
  // Step 5: Determine status based on current date
  // -------------------------------------------------------------------------

  const determineStatus = (): { status: RecruitmentStatusType; message: string } => {
    if (!data.eta9089FilingDate && eta9089Filed(data as FiledInput)) return { status: "filed", message: "ETA 9089 filed" };
    if (data.eta9089FilingDate) {
      const filed = data.eta9089FilingDate;
      const inside = filed >= windowOpensStr && filed <= windowClosesStr;
      return {
        status: "filed",
        message: `ETA 9089 filed ${format(parseISO(filed), "MMM d, yyyy")}, ${inside ? "inside" : "outside"} the filing window`,
      };
    }

    const cantFile = cantFileLine(data, today);
    if (cantFile) return { status: "cannot-file", message: cantFile };

    if (today < readyOn) {
      return {
        status: "waiting",
        message: `Must wait until ${format(parseISO(readyOn), "MMM d, yyyy")} to file`,
      };
    }

    return {
      status: "ready",
      message: `Ready to file. ${Math.max(0, daysRemainingInWindow)} days remaining`,
    };
  };

  const { status, message } = determineStatus();

  return {
    status,
    message,
    ...(readyOn <= windowClosesStr ? { filingWindowOpens: windowOpensStr, filingWindowCloses: windowClosesStr } : {}),
    daysUntilWindowOpens: Math.max(0, daysUntilWindowOpens),
    daysRemainingInWindow: Math.max(0, daysRemainingInWindow),
    recruitmentEndDate,
    mandatorySteps,
    professionalMethods,
  };
}

/**
 * Format a filing window date range for display.
 *
 * @param opensDate - ISO date when window opens
 * @param closesDate - ISO date when window closes
 * @returns Formatted string like "Jan 31, 2026 to Jun 30, 2026"
 */
export function formatFilingWindowRange(
  opensDate: string,
  closesDate: string
): string {
  const opens = format(parseISO(opensDate), "MMM d, yyyy");
  const closes = format(parseISO(closesDate), "MMM d, yyyy");
  return `${opens} to ${closes}`;
}
