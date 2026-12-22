/**
 * Canonical Recruitment Completion Check
 *
 * This is the SINGLE SOURCE OF TRUTH for determining if recruitment is complete.
 *
 * Per PERM regulations (20 CFR 656.17), recruitment is complete when ALL of:
 * - Job order has BOTH start AND end dates (30-day minimum)
 * - Both Sunday newspaper ads have dates
 * - Notice of filing has BOTH start AND end dates (10 business days)
 * - For professional occupations: 3+ different additional recruitment steps with dates
 *
 * @module
 */

import { recruitmentStep } from "./steps";

/**
 * Additional recruitment method structure (Feature 006: extended with per-method dates)
 */
interface AdditionalMethod {
  method: string;
  date: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  subEntries?: Array<{ date: string; description?: string }>;
}

/**
 * Input for recruitment completion checks.
 * Supports both camelCase (frontend forms) and snake_case (validators) through optional fields.
 */
export interface RecruitmentCheckInput {
  // Basic recruitment - Sunday ads
  sundayAdFirstDate?: string | null;
  sundayAdSecondDate?: string | null;
  sunday_ad_first_date?: string | null;
  sunday_ad_second_date?: string | null;

  // Basic recruitment - Job order
  jobOrderStartDate?: string | null;
  jobOrderEndDate?: string | null;
  job_order_start_date?: string | null;
  job_order_end_date?: string | null;

  // Basic recruitment - Notice of filing
  noticeOfFilingStartDate?: string | null;
  noticeOfFilingEndDate?: string | null;
  notice_of_filing_start_date?: string | null;
  notice_of_filing_end_date?: string | null;

  // Professional occupation flag
  isProfessionalOccupation?: boolean;
  is_professional_occupation?: boolean;

  // Professional occupation - Additional methods (array of 3+ required)
  additionalRecruitmentMethods?: AdditionalMethod[];

  // Legacy support - Single date field for additional recruitment
  additionalRecruitmentEndDate?: string | null;
  additionalRecruitmentStartDate?: string | null;
}

/**
 * Helper to get a field value supporting both camelCase and snake_case.
 */
function getField(
  input: RecruitmentCheckInput,
  camelCase: keyof RecruitmentCheckInput,
  snakeCase: keyof RecruitmentCheckInput
): string | null | undefined {
  return (input[camelCase] as string | null | undefined) ??
         (input[snakeCase] as string | null | undefined);
}

/**
 * Helper to get boolean field supporting both camelCase and snake_case.
 */
function getBoolField(
  input: RecruitmentCheckInput,
  camelCase: keyof RecruitmentCheckInput,
  snakeCase: keyof RecruitmentCheckInput
): boolean {
  return (input[camelCase] as boolean | undefined) ??
         (input[snakeCase] as boolean | undefined) ??
         false;
}

/**
 * Check if basic (non-professional) recruitment is complete.
 *
 * Basic recruitment requires:
 * - Job order with BOTH start AND end dates
 * - Both Sunday newspaper ads with dates
 * - Notice of filing with BOTH start AND end dates
 *
 * @param input - Recruitment field values
 * @returns true if all basic recruitment requirements are met
 *
 * @example
 * const complete = isBasicRecruitmentComplete({
 *   jobOrderStartDate: '2024-01-15',
 *   jobOrderEndDate: '2024-02-14',
 *   sundayAdFirstDate: '2024-01-21',
 *   sundayAdSecondDate: '2024-01-28',
 *   noticeOfFilingStartDate: '2024-01-15',
 *   noticeOfFilingEndDate: '2024-01-29',
 * }); // true
 */
export function isBasicRecruitmentComplete(input: RecruitmentCheckInput): boolean {
  // Job order: need BOTH start AND end dates
  const jobOrderStart = getField(input, 'jobOrderStartDate', 'job_order_start_date');
  const jobOrderEnd = getField(input, 'jobOrderEndDate', 'job_order_end_date');
  const hasJobOrder = !!(jobOrderStart && jobOrderEnd);

  // Sunday ads: need BOTH first AND second dates
  const sundayFirst = getField(input, 'sundayAdFirstDate', 'sunday_ad_first_date');
  const sundaySecond = getField(input, 'sundayAdSecondDate', 'sunday_ad_second_date');
  const hasSundayAds = !!(sundayFirst && sundaySecond);

  // Notice of filing: need BOTH start AND end dates
  const noticeStart = getField(input, 'noticeOfFilingStartDate', 'notice_of_filing_start_date');
  const noticeEnd = getField(input, 'noticeOfFilingEndDate', 'notice_of_filing_end_date');
  const hasNotice = !!(noticeStart && noticeEnd);

  return hasJobOrder && hasSundayAds && hasNotice;
}

/** The three additional steps a professional job needs (20 CFR 656.17(e)(1)(ii)). */
export const ADDITIONAL_STEPS_REQUIRED = 3;

/**
 * The alternative a method is, by its paragraph of 20 CFR 656.17(e)(1)(ii): "Radio and television advertisements" are
 * one, (J), so a radio ad and a television ad are one step between them. A name the rule doesn't list stands for itself.
 */
export function additionalStepOf(method: string): string {
  return recruitmentStep(method)?.cite ?? method;
}

/** How many different alternatives these methods cover, dates or not. */
export function additionalStepsNamed(methods: ReadonlyArray<{ method: string }> | null | undefined): number {
  return new Set((methods ?? []).filter((m) => m.method).map((m) => additionalStepOf(m.method))).size;
}

/** How many additional steps have been taken: the different alternatives with a date. */
export function additionalStepsTaken(
  methods: ReadonlyArray<{ method: string; date?: string; startDate?: string; subEntries?: ReadonlyArray<{ date?: string }> }> | null | undefined,
): number {
  return additionalStepsNamed((methods ?? []).filter((m) => m.date || m.startDate || m.subEntries?.some((s) => s.date)));
}

/**
 * Check if professional recruitment methods are complete.
 *
 * For professional occupations (20 CFR 656.17(e)), requires 3 additional
 * recruitment methods beyond the basic requirements.
 *
 * @param input - Recruitment field values
 * @returns true if professional requirements are met OR not required
 *
 * @example
 * const complete = isProfessionalRecruitmentComplete({
 *   isProfessionalOccupation: true,
 *   additionalRecruitmentMethods: [
 *     { method: 'Campus Placement', date: '2024-01-10' },
 *     { method: 'Job Fair', date: '2024-01-12' },
 *     { method: 'Trade Publication', date: '2024-01-15' },
 *   ],
 * }); // true
 */
export function isProfessionalRecruitmentComplete(input: RecruitmentCheckInput): boolean {
  const isProfessional = getBoolField(input, 'isProfessionalOccupation', 'is_professional_occupation');

  // Not required for non-professional occupations
  if (!isProfessional) {
    return true;
  }

  // Check array-based additional methods (3+ required)
  // Feature 006: methods can have dates in date, startDate, or subEntries
  const hasProfessionalMethods = additionalStepsTaken(input.additionalRecruitmentMethods) >= ADDITIONAL_STEPS_REQUIRED;

  // Legacy support: also accept additionalRecruitmentEndDate
  const hasLegacyAdditional = !!input.additionalRecruitmentEndDate;

  return hasProfessionalMethods || hasLegacyAdditional;
}

/**
 * Check if ALL recruitment is complete (basic + professional if applicable).
 *
 * This is the canonical recruitment completion check that should be used
 * throughout the application.
 *
 * @param input - Recruitment field values
 * @returns true if all applicable recruitment requirements are met
 *
 * @example
 * // Non-professional case
 * isRecruitmentComplete({
 *   jobOrderStartDate: '2024-01-15',
 *   jobOrderEndDate: '2024-02-14',
 *   sundayAdFirstDate: '2024-01-21',
 *   sundayAdSecondDate: '2024-01-28',
 *   noticeOfFilingStartDate: '2024-01-15',
 *   noticeOfFilingEndDate: '2024-01-29',
 *   isProfessionalOccupation: false,
 * }); // true
 *
 * @example
 * // Professional case - needs additional methods
 * isRecruitmentComplete({
 *   ...basicFields,
 *   isProfessionalOccupation: true,
 *   additionalRecruitmentMethods: [
 *     { method: 'Campus Placement', date: '2024-01-10' },
 *     { method: 'Job Fair', date: '2024-01-12' },
 *     { method: 'Trade Publication', date: '2024-01-15' },
 *   ],
 * }); // true
 */
export function isRecruitmentComplete(input: RecruitmentCheckInput): boolean {
  return isBasicRecruitmentComplete(input) && isProfessionalRecruitmentComplete(input);
}

/**
 * Whether any recruitment step has a date: the job order, either Sunday ad, the notice of filing and, for a
 * professional occupation, an additional step. The dashboard's recruitment tile reads it: "ready to start if nothing
 * there, in progress if at least one filled out" (perm_flow.md, Design, Dashboard).
 */
export function hasRecruitmentStep(input: RecruitmentCheckInput): boolean {
  const basic = [
    getField(input, 'jobOrderStartDate', 'job_order_start_date'),
    getField(input, 'jobOrderEndDate', 'job_order_end_date'),
    getField(input, 'sundayAdFirstDate', 'sunday_ad_first_date'),
    getField(input, 'sundayAdSecondDate', 'sunday_ad_second_date'),
    getField(input, 'noticeOfFilingStartDate', 'notice_of_filing_start_date'),
    getField(input, 'noticeOfFilingEndDate', 'notice_of_filing_end_date'),
  ];
  if (basic.some(Boolean)) return true;
  if (!getBoolField(input, 'isProfessionalOccupation', 'is_professional_occupation')) return false;
  if (input.additionalRecruitmentStartDate || input.additionalRecruitmentEndDate) return true;
  return (input.additionalRecruitmentMethods ?? []).some(
    (m) => !!(m.date || m.startDate || m.endDate || m.subEntries?.some((s) => s.date)),
  );
}
