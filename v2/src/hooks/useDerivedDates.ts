/**
 * useDerivedDates Hook
 *
 * Provides filing window and recruitment window dates with fallback calculations.
 * Uses stored values when available, otherwise recalculates from raw recruitment dates.
 *
 * Both ends of recruitment come from the central rules (getFirstRecruitmentDate, getLastRecruitmentDate), as the
 * backend's (convex/lib/derivedCalculations.ts) and the edit form's do, so a case shows one window everywhere.
 */

import { useMemo } from "react";

import {
  FILING_WINDOW_WAIT_DAYS,
  FILING_WINDOW_CLOSE_DAYS,
  getFirstRecruitmentDate,
  getLastRecruitmentDate,
  type MethodDateFields,
  pwdFilingLimitFromCase,
} from "@/lib/perm";

export interface DerivedDatesInput {
  filingWindowOpens?: string | null;
  filingWindowCloses?: string | null;
  recruitmentStartDate?: string | null;
  recruitmentEndDate?: string | null;
  recruitmentWindowCloses?: string | null;
  sundayAdFirstDate?: string | null;
  sundayAdSecondDate?: string | null;
  sundayAdSecondInJournal?: boolean | null;
  noSundayPaper?: boolean | null;
  jobOrderStartDate?: string | null;
  jobOrderEndDate?: string | null;
  noticeOfFilingStartDate?: string | null;
  noticeOfFilingEndDate?: string | null;
  additionalRecruitmentEndDate?: string | null;
  additionalRecruitmentMethods?: MethodDateFields[];
  isProfessionalOccupation?: boolean;
  pwdExpirationDate?: string | null;
  pwdDeterminationDate?: string | null;
  additionalRecruitmentStartDate?: string | null;
}

export interface DerivedDatesOutput {
  filingWindowOpens: string | undefined;
  filingWindowCloses: string | undefined;
  recruitmentStartDate: string | undefined;
  recruitmentEndDate: string | undefined;
  recruitmentWindowCloses: string | undefined;
}

function addDays(dateStr: string, days: number): string {
  const date = new Date(dateStr + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().split("T")[0]!;
}

function calculateRecruitmentStartDate(data: DerivedDatesInput): string | null {
  // The canonical rule, a professional occupation's additional steps included
  return getFirstRecruitmentDate(data) ?? null;
}

function calculateRecruitmentEndDate(data: DerivedDatesInput): string | null {
  // The canonical rule: a method's own end day, and one additional step may still run in the quiet period
  // (20 CFR 656.17(e)(1)(ii)), so the latest one doesn't move the end
  const last = getLastRecruitmentDate(
    {
      sundayAdFirstDate: data.sundayAdFirstDate || undefined,
      sundayAdSecondDate: data.sundayAdSecondDate || undefined,
      jobOrderEndDate: data.jobOrderEndDate || undefined,
      noticeOfFilingEndDate: data.noticeOfFilingEndDate || undefined,
      additionalRecruitmentEndDate: data.additionalRecruitmentEndDate || undefined,
      additionalRecruitmentMethods: data.additionalRecruitmentMethods,
    },
    data.isProfessionalOccupation ?? false,
  );
  return last ?? null;
}

// These derive the open and close dates INDEPENDENTLY, on purpose: the form
// shows each bound the moment its own input exists (a close date the instant
// recruitment START is entered, before the END is), which is what makes the
// live-derivation feel responsive during data entry. The canonical
// calculateFilingWindow requires BOTH dates and returns null otherwise — right
// for a settled case, but it would blank a half-filled form. So the rule (the
// canonical FILING_WINDOW_* day counts and the same min-with-PWD cap, applied
// only while pwdFilingLimitFromCase says the PWD still limits the case) is shared
// with the canonical; only the "compute each end alone" policy is local. Do not
// "consolidate" these into calculateFilingWindow — that is a regression, not a
// cleanup. The both-dates-present path (ETA9089Section) does use the canonical.
function calculateFilingWindowOpens(recruitmentEndDate: string | null): string | null {
  return recruitmentEndDate ? addDays(recruitmentEndDate, FILING_WINDOW_WAIT_DAYS) : null;
}

function calculateFilingWindowCloses(
  recruitmentStartDate: string | null,
  pwdExpirationDate: string | null
): string | null {
  if (!recruitmentStartDate) return null;
  const fromRecruitment = addDays(recruitmentStartDate, FILING_WINDOW_CLOSE_DAYS);
  if (!pwdExpirationDate) return fromRecruitment;
  return fromRecruitment < pwdExpirationDate ? fromRecruitment : pwdExpirationDate;
}

/** Convert null to undefined for React prop compatibility */
function toUndefined(value: string | null | undefined): string | undefined {
  return value ?? undefined;
}

/**
 * Hook to get derived dates with fallback calculations.
 * Uses stored values if available, otherwise calculates from raw dates.
 */
export function useDerivedDates(caseData: DerivedDatesInput | null | undefined): DerivedDatesOutput {
  return useMemo(() => {
    if (!caseData) {
      return {
        filingWindowOpens: undefined,
        filingWindowCloses: undefined,
        recruitmentStartDate: undefined,
        recruitmentEndDate: undefined,
        recruitmentWindowCloses: undefined,
      };
    }

    const recruitmentStartDate = toUndefined(
      caseData.recruitmentStartDate ?? calculateRecruitmentStartDate(caseData)
    );
    const recruitmentEndDate = toUndefined(
      caseData.recruitmentEndDate ?? calculateRecruitmentEndDate(caseData)
    );

    return {
      recruitmentStartDate,
      recruitmentEndDate,
      filingWindowOpens: toUndefined(
        caseData.filingWindowOpens ?? calculateFilingWindowOpens(recruitmentEndDate ?? null)
      ),
      filingWindowCloses: toUndefined(
        caseData.filingWindowCloses ??
          calculateFilingWindowCloses(recruitmentStartDate ?? null, pwdFilingLimitFromCase(caseData) ?? null)
      ),
      recruitmentWindowCloses: toUndefined(caseData.recruitmentWindowCloses),
    };
  }, [caseData]);
}
