import type { ValidationResult, CaseData } from '../types';
import { composeValidators as _composeValidators, mergeResults } from '../utils/validation';
import { validatePWD } from './pwd';
import { validateRecruitment } from './recruitment';
import { validateETA9089 } from './eta9089';
import { validateI140 } from './i140';
import { validateRFI } from './rfi';
import { validateRFE } from './rfe';
import { validateDenialReview } from './denialReview';
import { validateGreenCard } from './greenCard';
import { validateFamily } from './family';
import { validateWorkVisa, type WorkVisaDates } from './workVisa';
import { validateDates } from './dates';
import { needsLaborCertification } from '../greenCard';

/**
 * Validation-relevant subset of CaseData (excludes status fields).
 */
export type ValidationCaseData = Omit<CaseData, 'case_status' | 'progress_status'> & {
  /** An H-1B or H-2 case's dates, by the form's own field names (validators/workVisa.ts). */
  work_visa?: WorkVisaDates | null;
};

/** The I-485's active request for evidence, judged against the I-485's filing, never the I-140's (rfeForms.ts). */
function validateI485RFE(caseData: ValidationCaseData): ValidationResult {
  return validateRFE({
    form: 'I-485',
    i140_filing_date: caseData.i140_filing_date,
    i485_filing_date: caseData.i485_filing_date || null,
    rfe_received_date: caseData.i485_rfe_received_date || null,
    rfe_due_date: caseData.i485_rfe_due_date || null,
    rfe_submitted_date: caseData.i485_rfe_submitted_date || null,
  });
}

/**
 * Master validation function that runs all PERM validators.
 *
 * Validates:
 * - PWD (V-PWD-01 to V-PWD-04)
 * - Recruitment (V-REC-01 to V-REC-12)
 * - ETA 9089 (V-ETA-01 to V-ETA-05)
 * - ETA 9089 denial, reconsideration and BALCA review (V-DEN-01 to V-DEN-04)
 * - I-140 (V-I140-01 to V-I140-03)
 * - RFI (V-RFI-01 to V-RFI-05)
 * - RFE (V-RFE-01 to V-RFE-05): the I-140's request, and the I-485's against the I-485's filing
 * - Past the I-140: the I-485 or consulate, the card, the countries (V-GC-01 to V-GC-08)
 * - A family-based case's I-130, and the line between the two kinds of case (V-FAM-01 to V-FAM-05)
 *
 * A case whose category needs no labor certification (greenCard.ts) runs none of the PERM rules: the PERM dates it
 * may have kept from before its category changed are hidden, and a rule judging what a person can't see or fix would
 * only block the save. Its I-140, read without a certification, its evidence requests and its green card steps are
 * judged as any case's.
 */
export function validateCase(caseData: ValidationCaseData, options: { today?: string } = {}): ValidationResult {
  const dates = validateDates(caseData as unknown as Record<string, unknown>, options.today);
  if (!needsLaborCertification({ caseBasis: caseData.case_basis, ebCategory: caseData.eb_category })) {
    return mergeResults([
      validateI140({
        eta9089_certification_date: null,
        eta9089_expiration_date: null,
        i140_filing_date: caseData.i140_filing_date,
        i140_approval_date: caseData.i140_approval_date,
      }),
      validateRFE({
        i140_filing_date: caseData.i140_filing_date,
        rfe_received_date: caseData.rfe_received_date,
        rfe_due_date: caseData.rfe_due_date,
        rfe_submitted_date: caseData.rfe_submitted_date,
      }),
      validateI485RFE(caseData),
      validateGreenCard(caseData),
      validateFamily(caseData),
      validateWorkVisa(caseData.work_visa, options.today),
      dates,
    ]);
  }
  return mergeResults([
    validatePWD({
      pwd_filing_date: caseData.pwd_filing_date,
      pwd_determination_date: caseData.pwd_determination_date,
      pwd_expiration_date: caseData.pwd_expiration_date,
    }),
    validateRecruitment({
      sunday_ad_first_date: caseData.sunday_ad_first_date,
      sunday_ad_second_date: caseData.sunday_ad_second_date,
      job_order_start_date: caseData.job_order_start_date,
      job_order_end_date: caseData.job_order_end_date,
      notice_of_filing_start_date: caseData.notice_of_filing_start_date,
      notice_of_filing_end_date: caseData.notice_of_filing_end_date,
    }),
    validateETA9089({
      recruitment_start_date: caseData.recruitment_start_date,
      pwd_recruitment_start_date: caseData.pwd_recruitment_start_date,
      pwd_determination_date: caseData.pwd_determination_date,
      recruitment_end_date: caseData.recruitment_end_date,
      eta9089_filing_date: caseData.eta9089_filing_date,
      pwd_expiration_date: caseData.pwd_expiration_date,
      eta9089_certification_date: caseData.eta9089_certification_date,
      eta9089_expiration_date: caseData.eta9089_expiration_date,
      eta9089_audit_date: caseData.eta9089_audit_date,
    }),
    validateDenialReview({
      eta9089_filing_date: caseData.eta9089_filing_date,
      eta9089_denial_date: caseData.eta9089_denial_date,
      eta9089_reconsideration_date: caseData.eta9089_reconsideration_date,
      eta9089_reconsideration_denied_date: caseData.eta9089_reconsideration_denied_date,
      eta9089_balca_request_date: caseData.eta9089_balca_request_date,
    }),
    validateI140({
      eta9089_certification_date: caseData.eta9089_certification_date,
      eta9089_expiration_date: caseData.eta9089_expiration_date,
      i140_filing_date: caseData.i140_filing_date,
      i140_approval_date: caseData.i140_approval_date,
      eta9089_filing_date: caseData.eta9089_filing_date,
    }),
    validateRFI({
      eta9089_filing_date: caseData.eta9089_filing_date,
      rfi_received_date: caseData.rfi_received_date,
      rfi_due_date: caseData.rfi_due_date,
      rfi_submitted_date: caseData.rfi_submitted_date,
    }),
    validateRFE({
      i140_filing_date: caseData.i140_filing_date,
      rfe_received_date: caseData.rfe_received_date,
      rfe_due_date: caseData.rfe_due_date,
      rfe_submitted_date: caseData.rfe_submitted_date,
    }),
    validateI485RFE(caseData),
    validateGreenCard(caseData),
    validateFamily(caseData),
    dates,
  ]);
}
