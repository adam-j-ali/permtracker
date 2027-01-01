/**
 * Field Name Mapping Utility
 *
 * Maps camelCase DB field names to snake_case validator field names.
 * Required because:
 * - Convex schema uses camelCase (JavaScript convention)
 * - Validators use snake_case (PERM regulation convention for clarity)
 *
 * @module
 */

import type { CaseData } from '../types';
import type { GreenCardFields } from '../greenCard';
import type { CaseStatus, ProgressStatus } from '../statusTypes';
import { getFirstRecruitmentStepForPwd } from '../dates/pwdValidity';
import { WORK_VISA_DATE_FIELDS } from '../workVisa';
import { premiumCheckOf, type CasePremiumFacts } from '../calculators/casePremium';
import { rfeValidatorDates } from '../rfeForms';
import { dolRequestsLeft, requestsLeft } from '../openRequests';

/**
 * RFI/RFE entry structure from the database
 */
interface RfiRfeEntry {
  id: string;
  title?: string;
  description?: string;
  notes?: string;
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
  createdAt: number;
  /** An RFE's form (rfeForms.ts); none is the I-140's. */
  form?: string;
}

/**
 * Additional recruitment method structure
 */
interface AdditionalRecruitmentMethod {
  method: string;
  date: string;
  description?: string;
}

/**
 * Input structure matching Convex mutation args (camelCase)
 */
export interface CamelCaseFields extends Omit<GreenCardFields, 'greenCardPath' | 'i140Category'> {
  // The basis, a family case's I-130 and its category, and past the petition (greenCard.ts): the I-485 or consular processing
  // dates, the card, the countries, the employment category.

  // PWD dates
  pwdFilingDate?: string | null;
  pwdDeterminationDate?: string | null;
  pwdExpirationDate?: string | null;

  // Recruitment dates
  sundayAdFirstDate?: string | null;
  sundayAdSecondDate?: string | null;
  sundayAdSecondInJournal?: boolean | null;
  noSundayPaper?: boolean | null;
  jobOrderStartDate?: string | null;
  jobOrderEndDate?: string | null;
  noticeOfFilingStartDate?: string | null;
  noticeOfFilingEndDate?: string | null;
  additionalRecruitmentStartDate?: string | null;

  // Derived recruitment dates (from derivedCalculations)
  recruitmentStartDate?: string | null;
  recruitmentEndDate?: string | null;

  // Professional occupation
  isProfessionalOccupation?: boolean;
  additionalRecruitmentMethods?: AdditionalRecruitmentMethod[];
  additionalRecruitmentEndDate?: string | null;

  // ETA 9089 dates
  eta9089FilingDate?: string | null;
  eta9089CertificationDate?: string | null;
  eta9089ExpirationDate?: string | null;
  eta9089DenialDate?: string | null;
  eta9089ReconsiderationDate?: string | null;
  eta9089ReconsiderationDeniedDate?: string | null;
  eta9089BalcaRequestDate?: string | null;
  eta9089AuditDate?: string | null;

  // I-140 dates
  i140FilingDate?: string | null;
  i140ReceiptDate?: string | null;
  // An asylum case's own dates (greenCard.ts CASE_BASES)
  i589FilingDate?: string | null;
  i730FilingDate?: string | null;
  asylumInterviewDate?: string | null;
  asylumDecisionDate?: string | null;
  // The days the person's own passport, I-94 and visa stamp end (../../personalDocDates.ts)
  passportExpirationDate?: string | null;
  i94ExpirationDate?: string | null;
  visaStampExpirationDate?: string | null;
  // The person's country of citizenship (../../citizenship.ts)
  citizenshipCountry?: string | null;
  // A TPS case's own dates (greenCard.ts TPS_DATE_FIELDS) and its country
  i821FilingDate?: string | null;
  i821BiometricsDate?: string | null;
  i821ApprovalDate?: string | null;
  i821DenialDate?: string | null;
  tpsReregistrationDate?: string | null;
  tpsCountry?: string | null;
  // A DACA case's own dates (greenCard.ts DACA_DATE_FIELDS)
  i821dFilingDate?: string | null;
  i821dBiometricsDate?: string | null;
  i821dApprovalDate?: string | null;
  i821dDenialDate?: string | null;
  dacaExpirationDate?: string | null;
  dacaRenewalFilingDate?: string | null;
  dacaRequestType?: string | null;
  // A naturalization case's own dates and rule (greenCard.ts N400_TEXT_FIELDS)
  n400FilingDate?: string | null;
  n400BiometricsDate?: string | null;
  n400InterviewDate?: string | null;
  n400ApprovalDate?: string | null;
  n400DenialDate?: string | null;
  n400OathDate?: string | null;
  residentSinceDate?: string | null;
  n400MarriageDate?: string | null;
  n400SpouseCitizenDate?: string | null;
  naturalizationPath?: string | null;
  // An O-1 case's own dates and choices (greenCard.ts O1_TEXT_FIELDS)
  o1FilingDate?: string | null;
  o1RfeIssuedDate?: string | null;
  o1RfeResponseDate?: string | null;
  o1ApprovalDate?: string | null;
  o1DenialDate?: string | null;
  o1VisaIssuedDate?: string | null;
  o1ValidFromDate?: string | null;
  o1ValidUntilDate?: string | null;
  o1ExtensionFilingDate?: string | null;
  o1Premium?: string | null;
  o1StatusPath?: string | null;
  // An OPT case's own dates, category and days counted earlier (greenCard.ts OPT_TEXT_FIELDS)
  optFilingDate?: string | null;
  optApprovalDate?: string | null;
  optDenialDate?: string | null;
  optCardReceivedDate?: string | null;
  optStartDate?: string | null;
  optEndDate?: string | null;
  optEmploymentStartDate?: string | null;
  optEmploymentEndDate?: string | null;
  optCategory?: string | null;
  optUnemploymentDaysBefore?: string | null;
  // An I-751 case's own dates and the day its conditional card ends (greenCard.ts I751_TEXT_FIELDS)
  i751FilingDate?: string | null;
  i751BiometricsDate?: string | null;
  i751InterviewDate?: string | null;
  i751ApprovalDate?: string | null;
  i751DenialDate?: string | null;
  // An H-4 case's own dates and what it rests on (greenCard.ts H4_TEXT_FIELDS)
  h4FilingDate?: string | null;
  h4ApprovalDate?: string | null;
  h4DenialDate?: string | null;
  h4CardReceivedDate?: string | null;
  h4CardEndDate?: string | null;
  h4RenewalFilingDate?: string | null;
  h4Basis?: string | null;
  // A K-1 case's own dates (greenCard.ts K1_TEXT_FIELDS)
  k1FilingDate?: string | null;
  k1ApprovalDate?: string | null;
  k1DenialDate?: string | null;
  k1NvcReceivedDate?: string | null;
  k1InterviewDate?: string | null;
  k1VisaIssuedDate?: string | null;
  k1EntryDate?: string | null;
  k1MarriageDate?: string | null;
  conditionalCardEndDate?: string | null;
  i140ApprovalDate?: string | null;
  i140DenialDate?: string | null;

  // RFI/RFE entries (arrays)
  rfiEntries?: RfiRfeEntry[];
  rfeEntries?: RfiRfeEntry[];

  // Status
  caseStatus?: CaseStatus;
  progressStatus?: ProgressStatus;
}

/**
 * Extract the first active (non-submitted) RFI/RFE entry from an array.
 * Validators expect single-entry format for RFI/RFE fields.
 *
 * One a decision ended (../openRequests.ts) gives way to one that still waits.
 *
 * @param entries - Array of RFI or RFE entries
 * @param left - The same entries without those a decision ended
 * @returns The first active entry or undefined if none found
 */
function getActiveEntry(
  entries: RfiRfeEntry[] | undefined,
  left: RfiRfeEntry[] | undefined,
): RfiRfeEntry | undefined {
  if (!entries || entries.length === 0) return undefined;

  // Find first entry without a submitted date (active)
  const active = [...(left ?? []), ...entries].find((e) => !e.responseSubmittedDate);

  // If no active entry, return the most recent one (for validation context)
  return active ?? entries[entries.length - 1];
}

/**
 * Map camelCase mutation args to snake_case validator format.
 *
 * This is the bridge between:
 * - Convex mutations (which use camelCase per JS convention)
 * - Validators (which use snake_case for PERM regulation clarity)
 *
 * @param fields - CamelCase fields from mutation args
 * @returns CaseData in snake_case format for validators
 *
 * @example
 * const validationInput = mapToValidatorFormat({
 *   pwdFilingDate: '2024-01-15',
 *   pwdDeterminationDate: '2024-03-01',
 *   ...args,
 * });
 * const result = validateCase(validationInput);
 */
/** An H-1B or H-2 case's dates as they sit on the case, for validators/workVisa.ts. */
export function workVisaDatesOf(fields: object): Record<string, string | null | undefined> {
  const source = fields as Record<string, unknown>;
  const out: Record<string, string | null | undefined> = {};
  for (const f of WORK_VISA_DATE_FIELDS) {
    const v = source[f];
    if (typeof v === 'string' && v) out[f] = v;
  }
  return out;
}

export function mapToValidatorFormat(
  fields: CamelCaseFields,
): CaseData & { work_visa: Record<string, string | null | undefined>; premium: CasePremiumFacts | null } {
  const activeRfi = getActiveEntry(fields.rfiEntries, fields.rfiEntries && dolRequestsLeft(fields, fields.rfiEntries));

  return {
    // PWD dates (|| null so empty strings are treated as "no value")
    pwd_filing_date: fields.pwdFilingDate || null,
    pwd_determination_date: fields.pwdDeterminationDate || null,
    pwd_expiration_date: fields.pwdExpirationDate || null,

    // Recruitment dates
    sunday_ad_first_date: fields.sundayAdFirstDate || null,
    sunday_ad_second_date: fields.sundayAdSecondDate || null,
    job_order_start_date: fields.jobOrderStartDate || null,
    job_order_end_date: fields.jobOrderEndDate || null,
    notice_of_filing_start_date: fields.noticeOfFilingStartDate || null,
    notice_of_filing_end_date: fields.noticeOfFilingEndDate || null,

    // Derived recruitment dates
    recruitment_start_date: fields.recruitmentStartDate || null,
    recruitment_end_date: fields.recruitmentEndDate || null,
    pwd_recruitment_start_date: getFirstRecruitmentStepForPwd(fields) ?? null,

    // Professional occupation flag
    is_professional_occupation: fields.isProfessionalOccupation ?? false,
    sunday_ad_second_in_journal: fields.sundayAdSecondInJournal ?? false,
    no_sunday_paper: fields.noSundayPaper ?? false,

    // ETA 9089 dates
    eta9089_filing_date: fields.eta9089FilingDate || null,
    eta9089_certification_date: fields.eta9089CertificationDate || null,
    eta9089_expiration_date: fields.eta9089ExpirationDate || null,
    eta9089_denial_date: fields.eta9089DenialDate || null,
    eta9089_reconsideration_date: fields.eta9089ReconsiderationDate || null,
    eta9089_reconsideration_denied_date: fields.eta9089ReconsiderationDeniedDate || null,
    eta9089_balca_request_date: fields.eta9089BalcaRequestDate || null,
    eta9089_audit_date: fields.eta9089AuditDate || null,
    work_visa: workVisaDatesOf(fields),
    // The day premium processing started on a form other than the I-140 (validators/premium.ts)
    premium: premiumCheckOf(fields),

    // I-140 dates
    i140_filing_date: fields.i140FilingDate || null,
    i140_approval_date: fields.i140ApprovalDate || null,

    // RFI dates (from first active entry)
    rfi_received_date: activeRfi?.receivedDate || null,
    rfi_due_date: activeRfi?.responseDueDate || null,
    rfi_submitted_date: activeRfi?.responseSubmittedDate || null,

    // Each form's RFE (from its own first active entry), judged against that form's filing (rfeForms.ts)
    ...rfeValidatorDates(fields.rfeEntries, (own) => getActiveEntry(own, requestsLeft(fields, own))),

    // The basis and a family case's I-130
    case_basis: fields.caseBasis || null,
    family_category: fields.familyCategory || null,
    eb_category: fields.ebCategory || null,
    i130_filing_date: fields.i130FilingDate || null,
    i130_receipt_date: fields.i130ReceiptDate || null,
    i130_approval_date: fields.i130ApprovalDate || null,
    i130_denial_date: fields.i130DenialDate || null,

    // Past the I-140
    i485_filing_date: fields.i485FilingDate || null,
    i485_receipt_date: fields.i485ReceiptDate || null,
    i485_biometrics_date: fields.i485BiometricsDate || null,
    i485_interview_date: fields.i485InterviewDate || null,
    i485_transfer_date: fields.i485TransferDate || null,
    i485_approval_date: fields.i485ApprovalDate || null,
    i485_denial_date: fields.i485DenialDate || null,
    ead_filing_date: fields.eadFilingDate || null,
    ead_biometrics_date: fields.eadBiometricsDate || null,
    ead_approval_date: fields.eadApprovalDate || null,
    ead_received_date: fields.eadReceivedDate || null,
    ead_expiration_date: fields.eadExpirationDate || null,
    ap_filing_date: fields.apFilingDate || null,
    ap_biometrics_date: fields.apBiometricsDate || null,
    ap_approval_date: fields.apApprovalDate || null,
    ap_received_date: fields.apReceivedDate || null,
    ap_expiration_date: fields.apExpirationDate || null,
    nvc_sent_date: fields.nvcSentDate || null,
    nvc_received_date: fields.nvcReceivedDate || null,
    nvc_welcome_letter_date: fields.nvcWelcomeLetterDate || null,
    nvc_fees_paid_date: fields.nvcFeesPaidDate || null,
    ds260_submitted_date: fields.ds260SubmittedDate || null,
    nvc_documentarily_complete_date: fields.nvcDocumentarilyCompleteDate || null,
    consular_interview_letter_date: fields.consularInterviewLetterDate || null,
    consular_interview_date: fields.consularInterviewDate || null,
    consular_admin_processing_date: fields.consularAdminProcessingDate || null,
    visa_issued_date: fields.visaIssuedDate || null,
    us_entry_date: fields.usEntryDate || null,
    consular_post: fields.consularPost || null,
    card_produced_date: fields.cardProducedDate || null,
    card_received_date: fields.cardReceivedDate || null,
    i140_receipt_date: fields.i140ReceiptDate || null,
    i140_denial_date: fields.i140DenialDate || null,
    i589_filing_date: fields.i589FilingDate || null,
    i730_filing_date: fields.i730FilingDate || null,
    asylum_interview_date: fields.asylumInterviewDate || null,
    asylum_decision_date: fields.asylumDecisionDate || null,
    passport_expiration_date: fields.passportExpirationDate || null,
    i94_expiration_date: fields.i94ExpirationDate || null,
    visa_stamp_expiration_date: fields.visaStampExpirationDate || null,
    i821_filing_date: fields.i821FilingDate || null,
    i821_biometrics_date: fields.i821BiometricsDate || null,
    i821_approval_date: fields.i821ApprovalDate || null,
    i821_denial_date: fields.i821DenialDate || null,
    tps_reregistration_date: fields.tpsReregistrationDate || null,
    tps_country: fields.tpsCountry || null,
    i821d_filing_date: fields.i821dFilingDate || null,
    i821d_biometrics_date: fields.i821dBiometricsDate || null,
    i821d_approval_date: fields.i821dApprovalDate || null,
    i821d_denial_date: fields.i821dDenialDate || null,
    daca_expiration_date: fields.dacaExpirationDate || null,
    daca_renewal_filing_date: fields.dacaRenewalFilingDate || null,
    daca_request_type: fields.dacaRequestType || null,
    n400_filing_date: fields.n400FilingDate || null,
    n400_biometrics_date: fields.n400BiometricsDate || null,
    n400_interview_date: fields.n400InterviewDate || null,
    n400_approval_date: fields.n400ApprovalDate || null,
    n400_denial_date: fields.n400DenialDate || null,
    n400_oath_date: fields.n400OathDate || null,
    resident_since_date: fields.residentSinceDate || null,
    n400_marriage_date: fields.n400MarriageDate || null,
    n400_spouse_citizen_date: fields.n400SpouseCitizenDate || null,
    naturalization_path: fields.naturalizationPath || null,
    o1_filing_date: fields.o1FilingDate || null,
    o1_rfe_issued_date: fields.o1RfeIssuedDate || null,
    o1_rfe_response_date: fields.o1RfeResponseDate || null,
    o1_approval_date: fields.o1ApprovalDate || null,
    o1_denial_date: fields.o1DenialDate || null,
    o1_visa_issued_date: fields.o1VisaIssuedDate || null,
    o1_valid_from_date: fields.o1ValidFromDate || null,
    o1_valid_until_date: fields.o1ValidUntilDate || null,
    o1_extension_filing_date: fields.o1ExtensionFilingDate || null,
    o1_premium: fields.o1Premium || null,
    o1_status_path: fields.o1StatusPath || null,
    opt_filing_date: fields.optFilingDate || null,
    opt_approval_date: fields.optApprovalDate || null,
    opt_denial_date: fields.optDenialDate || null,
    opt_card_received_date: fields.optCardReceivedDate || null,
    opt_start_date: fields.optStartDate || null,
    opt_end_date: fields.optEndDate || null,
    opt_employment_start_date: fields.optEmploymentStartDate || null,
    opt_employment_end_date: fields.optEmploymentEndDate || null,
    opt_category: fields.optCategory || null,
    opt_unemployment_days_before: fields.optUnemploymentDaysBefore || null,
    i751_filing_date: fields.i751FilingDate || null,
    i751_biometrics_date: fields.i751BiometricsDate || null,
    i751_interview_date: fields.i751InterviewDate || null,
    i751_approval_date: fields.i751ApprovalDate || null,
    i751_denial_date: fields.i751DenialDate || null,
    h4_filing_date: fields.h4FilingDate || null,
    h4_approval_date: fields.h4ApprovalDate || null,
    h4_denial_date: fields.h4DenialDate || null,
    h4_card_received_date: fields.h4CardReceivedDate || null,
    h4_card_end_date: fields.h4CardEndDate || null,
    h4_renewal_filing_date: fields.h4RenewalFilingDate || null,
    h4_basis: fields.h4Basis || null,
    k1_filing_date: fields.k1FilingDate || null,
    k1_approval_date: fields.k1ApprovalDate || null,
    k1_denial_date: fields.k1DenialDate || null,
    k1_nvc_received_date: fields.k1NvcReceivedDate || null,
    k1_interview_date: fields.k1InterviewDate || null,
    k1_visa_issued_date: fields.k1VisaIssuedDate || null,
    k1_entry_date: fields.k1EntryDate || null,
    k1_marriage_date: fields.k1MarriageDate || null,
    conditional_card_end_date: fields.conditionalCardEndDate || null,
    country_of_birth: fields.countryOfBirth || null,
    chargeability_country: fields.chargeabilityCountry || null,
    citizenship_country: fields.citizenshipCountry || null,

    // Status fields with defaults
    case_status: fields.caseStatus || 'pwd',
    progress_status: fields.progressStatus || 'working',
  };
}
