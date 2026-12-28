// Re-export shared status types (single source of truth)
export {
  type CaseStatus,
  type ProgressStatus,
  CASE_STATUSES,
  PROGRESS_STATUSES,
  isCaseStatus,
  isProgressStatus,
} from "./statusTypes";

import type { CaseStatus, ProgressStatus } from "./statusTypes";
import type { CaseBasis, EbCategory, FamilyCategory } from "./greenCard";

// ============================================================================
// Branded Types
// ============================================================================

/**
 * Brand symbol to prevent direct construction of ISODateString.
 * Use createISODate() or isISODateString() to create/validate instances.
 */
declare const ISODateBrand: unique symbol;

/**
 * Branded type for ISO date strings (YYYY-MM-DD format).
 * Provides compile-time safety for date string handling.
 *
 * @example
 * const date = createISODate("2024-01-15"); // Returns ISODateString
 * const date = "2024-01-15" as ISODateString; // Bypass (use sparingly)
 */
export type ISODateString = string & { readonly [ISODateBrand]: true };

/**
 * Validate and create an ISODateString from a raw string.
 * Returns null if the string is not in valid YYYY-MM-DD format.
 *
 * @example
 * const date = createISODate("2024-01-15"); // ISODateString
 * const invalid = createISODate("not-a-date"); // null
 */
export function createISODate(dateStr: string): ISODateString | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return null;
  }
  // Additional validation: check if it parses to a valid date
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(year!, month! - 1, day);
  if (
    isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month! - 1 ||
    date.getDate() !== day
  ) {
    return null; // Invalid date like 2024-02-30
  }
  return dateStr as ISODateString;
}

/**
 * Type guard to check if a string is a valid ISODateString.
 *
 * @example
 * if (isISODateString(value)) {
 *   // value is ISODateString
 * }
 */
export function isISODateString(value: string | null | undefined): value is ISODateString {
  if (!value) return false;
  return createISODate(value) !== null;
}

// Validation types
export type ValidationSeverity = "error" | "warning";

export interface ValidationIssue {
  ruleId: string; // V-PWD-01, V-REC-03, etc.
  severity: ValidationSeverity;
  field: string; // Field that triggered the issue
  message: string; // User-facing message
  regulation?: string; // CFR reference if applicable
}

/**
 * Brand symbol to prevent direct construction of ValidationResult.
 * Use createValidationResult() factory to create instances.
 */
declare const ValidationResultBrand: unique symbol;

/**
 * ValidationResult with invariant: valid === (errors.length === 0)
 * MUST be created via createValidationResult() factory function.
 */
export interface ValidationResult {
  readonly valid: boolean; // false if any errors (warnings OK)
  readonly errors: readonly ValidationIssue[];
  readonly warnings: readonly ValidationIssue[];
  /** @internal Brand to prevent direct construction */
  readonly [ValidationResultBrand]: true;
}

/**
 * Factory function to create ValidationResult with guaranteed consistency.
 * Ensures `valid` is always correctly derived from errors array.
 *
 * @example
 * const result = createValidationResult(
 *   [{ ruleId: 'V-PWD-01', severity: 'error', field: 'pwd_filing_date', message: 'Required' }],
 *   [{ ruleId: 'V-PWD-02', severity: 'warning', field: 'pwd_expiration_date', message: 'Expires soon' }]
 * );
 */
export function createValidationResult(
  errors: ValidationIssue[],
  warnings: ValidationIssue[] = []
): ValidationResult {
  return {
    valid: errors.length === 0,
    errors,
    warnings,
  } as unknown as ValidationResult;
}

/**
 * Complete case data for validation.
 * Includes all date fields used across the PERM process.
 *
 * DATE FORMAT REQUIREMENT: All date fields must be in ISO format (YYYY-MM-DD).
 * Use isISODateString() to validate or createISODate() to create dates before assignment.
 *
 * For stricter compile-time safety, consider using ISODateString type at system boundaries
 * (API inputs/outputs) and casting with createISODate() when populating CaseData.
 *
 * @example
 * // Validate before assignment
 * const date = createISODate(userInput);
 * if (date) {
 *   caseData.pwd_filing_date = date;
 * }
 */
export interface CaseData {
  // PWD dates (must be YYYY-MM-DD format or null)
  pwd_filing_date: string | null;
  pwd_determination_date: string | null;
  pwd_expiration_date: string | null;

  // Recruitment dates
  sunday_ad_first_date: string | null;
  sunday_ad_second_date: string | null;
  job_order_start_date: string | null;
  job_order_end_date: string | null;
  notice_of_filing_start_date: string | null;
  notice_of_filing_end_date: string | null;
  recruitment_start_date: string | null; // MIN of all recruitment start dates (first step)
  recruitment_end_date: string | null;   // MAX of all recruitment end dates (last step)
  /**
   * The first 20 CFR 656.17(e) recruitment step, the Notice of Filing left out
   * (getFirstRecruitmentStepForPwd). It decides whether the PWD expiry still
   * limits the filing (dates/pwdValidity.ts). Optional so older builders keep
   * compiling; when it's missing the validators fall back to
   * recruitment_start_date, the stricter reading.
   */
  pwd_recruitment_start_date?: string | null;
  is_professional_occupation: boolean;
  /** The second ad ran in a professional journal (recruitment/adChoices.ts); optional so older builders keep compiling. */
  sunday_ad_second_in_journal?: boolean;
  no_sunday_paper?: boolean;

  // ETA 9089 dates
  eta9089_filing_date: string | null;
  eta9089_certification_date: string | null;
  eta9089_expiration_date: string | null;
  // The denial path (calculators/denialReview.ts); optional so older builders keep compiling
  eta9089_denial_date?: string | null;
  eta9089_reconsideration_date?: string | null;
  eta9089_reconsideration_denied_date?: string | null;
  eta9089_balca_request_date?: string | null;
  // DOL's audit letter (20 CFR 656.20), on a filed application
  eta9089_audit_date?: string | null;


  // I-140 dates
  i140_filing_date: string | null;
  i140_approval_date: string | null;

  // RFI dates (single active)
  rfi_received_date: string | null;
  rfi_due_date: string | null;
  rfi_submitted_date: string | null;

  // RFE dates (single active): the I-140's request, an entry naming no form or the I-140 (rfeForms.ts)
  rfe_received_date: string | null;
  rfe_due_date: string | null;
  rfe_submitted_date: string | null;

  // The I-485's active request for evidence, judged against the I-485's filing; optional so older builders compile
  i485_rfe_received_date?: string | null;
  i485_rfe_due_date?: string | null;
  i485_rfe_submitted_date?: string | null;

  // The work permit's (I-765) and the travel document's (I-131), each judged against its own filing
  i765_rfe_received_date?: string | null;
  i765_rfe_due_date?: string | null;
  i765_rfe_submitted_date?: string | null;
  i131_rfe_received_date?: string | null;
  i131_rfe_due_date?: string | null;
  i131_rfe_submitted_date?: string | null;

  // An H-1B's or an H-2's petition's (I-129)
  i129_rfe_received_date?: string | null;
  i129_rfe_due_date?: string | null;
  i129_rfe_submitted_date?: string | null;

  // A family-based case's petition's (I-130), and a fiancé(e) petition's (I-129F)
  i130_rfe_received_date?: string | null;
  i130_rfe_due_date?: string | null;
  i130_rfe_submitted_date?: string | null;
  i129f_rfe_received_date?: string | null;
  i129f_rfe_due_date?: string | null;
  i129f_rfe_submitted_date?: string | null;

  // The person's own filings': the N-400's, the I-751's, the I-821's, the I-821D's and the I-730's
  n400_rfe_received_date?: string | null;
  n400_rfe_due_date?: string | null;
  n400_rfe_submitted_date?: string | null;
  i751_rfe_received_date?: string | null;
  i751_rfe_due_date?: string | null;
  i751_rfe_submitted_date?: string | null;
  i821_rfe_received_date?: string | null;
  i821_rfe_due_date?: string | null;
  i821_rfe_submitted_date?: string | null;
  i821d_rfe_received_date?: string | null;
  i821d_rfe_due_date?: string | null;
  i821d_rfe_submitted_date?: string | null;
  i730_rfe_received_date?: string | null;
  i730_rfe_due_date?: string | null;
  i730_rfe_submitted_date?: string | null;

  // The basis and a family case's I-130 (greenCard.ts); optional so older builders keep compiling. A case with no
  // basis is employment-based.
  case_basis?: CaseBasis | null;
  family_category?: FamilyCategory | null;
  eb_category?: EbCategory | null;
  i130_filing_date?: string | null;
  i130_receipt_date?: string | null;
  i130_approval_date?: string | null;
  i130_denial_date?: string | null;

  // Past the I-140 (greenCard.ts); optional so older builders keep compiling
  i485_filing_date?: string | null;
  i485_receipt_date?: string | null;
  i485_biometrics_date?: string | null;
  i485_interview_date?: string | null;
  i485_transfer_date?: string | null;
  i485_approval_date?: string | null;
  i485_denial_date?: string | null;
  ead_filing_date?: string | null;
  ead_biometrics_date?: string | null;
  ead_approval_date?: string | null;
  ead_received_date?: string | null;
  ead_expiration_date?: string | null;
  ap_filing_date?: string | null;
  ap_biometrics_date?: string | null;
  ap_approval_date?: string | null;
  ap_received_date?: string | null;
  ap_expiration_date?: string | null;
  nvc_sent_date?: string | null;
  nvc_received_date?: string | null;
  nvc_welcome_letter_date?: string | null;
  nvc_fees_paid_date?: string | null;
  ds260_submitted_date?: string | null;
  nvc_documentarily_complete_date?: string | null;
  consular_interview_letter_date?: string | null;
  consular_interview_date?: string | null;
  consular_admin_processing_date?: string | null;
  visa_issued_date?: string | null;
  us_entry_date?: string | null;
  consular_post?: string | null;
  card_produced_date?: string | null;
  card_received_date?: string | null;
  i140_receipt_date?: string | null;
  i140_denial_date?: string | null;
  i589_filing_date?: string | null;
  i730_filing_date?: string | null;
  asylum_interview_date?: string | null;
  asylum_decision_date?: string | null;
  // The days the person's own passport, I-94 and visa stamp end: real days (V-DT-01), never a decision, so one may be ahead
  passport_expiration_date?: string | null;
  i94_expiration_date?: string | null;
  visa_stamp_expiration_date?: string | null;
  i821_filing_date?: string | null;
  i821_biometrics_date?: string | null;
  i821_approval_date?: string | null;
  i821_denial_date?: string | null;
  tps_reregistration_date?: string | null;
  tps_country?: string | null;
  i821d_filing_date?: string | null;
  i821d_biometrics_date?: string | null;
  i821d_approval_date?: string | null;
  i821d_denial_date?: string | null;
  daca_expiration_date?: string | null;
  daca_renewal_filing_date?: string | null;
  daca_request_type?: string | null;
  n400_filing_date?: string | null;
  n400_biometrics_date?: string | null;
  n400_interview_date?: string | null;
  n400_approval_date?: string | null;
  n400_denial_date?: string | null;
  n400_oath_date?: string | null;
  resident_since_date?: string | null;
  n400_marriage_date?: string | null;
  n400_spouse_citizen_date?: string | null;
  naturalization_path?: string | null;
  o1_filing_date?: string | null;
  o1_rfe_issued_date?: string | null;
  o1_rfe_response_date?: string | null;
  o1_approval_date?: string | null;
  o1_denial_date?: string | null;
  o1_visa_issued_date?: string | null;
  o1_valid_from_date?: string | null;
  o1_valid_until_date?: string | null;
  o1_extension_filing_date?: string | null;
  o1_premium?: string | null;
  o1_status_path?: string | null;
  opt_filing_date?: string | null;
  opt_approval_date?: string | null;
  opt_denial_date?: string | null;
  opt_card_received_date?: string | null;
  opt_start_date?: string | null;
  opt_end_date?: string | null;
  opt_employment_start_date?: string | null;
  opt_employment_end_date?: string | null;
  opt_category?: string | null;
  opt_unemployment_days_before?: string | null;
  i751_filing_date?: string | null;
  i751_biometrics_date?: string | null;
  i751_interview_date?: string | null;
  i751_approval_date?: string | null;
  i751_denial_date?: string | null;
  h4_filing_date?: string | null;
  h4_approval_date?: string | null;
  h4_denial_date?: string | null;
  h4_card_received_date?: string | null;
  h4_card_end_date?: string | null;
  h4_renewal_filing_date?: string | null;
  h4_basis?: string | null;
  k1_filing_date?: string | null;
  k1_approval_date?: string | null;
  k1_denial_date?: string | null;
  k1_nvc_received_date?: string | null;
  k1_interview_date?: string | null;
  k1_visa_issued_date?: string | null;
  k1_entry_date?: string | null;
  k1_marriage_date?: string | null;
  conditional_card_end_date?: string | null;
  country_of_birth?: string | null;
  chargeability_country?: string | null;
  // The person's country of citizenship: a two-letter code, read only for the travel caution
  citizenship_country?: string | null;

  // Status
  case_status: CaseStatus;
  progress_status: ProgressStatus;
}


/**
 * Type-safe field change that enforces correlation between field and value types.
 * Uses mapped types to ensure the value type matches the field's type in CaseData.
 */
export type FieldChange = {
  [K in keyof CaseData]-?: { field: K; value: Exclude<CaseData[K], undefined> }
}[keyof CaseData];

// Recruitment deadline output
export interface RecruitmentDeadlines {
  notice_of_filing_deadline: string;
  job_order_start_deadline: string;
  first_sunday_ad_deadline: string;
  second_sunday_ad_deadline: string;
  recruitment_window_closes: string;
}
