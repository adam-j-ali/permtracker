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
import { validatePremiumStart } from './premium';
import type { CasePremiumFacts } from '../calculators/casePremium';
import { validateDates } from './dates';
import { needsLaborCertification, petitionFormOf } from '../greenCard';
import { RFE_ENTRY_FORMS, RFE_FIELD_PREFIX, type RfeNotices } from '../rfeForms';

/**
 * Validation-relevant subset of CaseData (excludes status fields).
 */
export type ValidationCaseData = Omit<CaseData, 'case_status' | 'progress_status'> & RfeNotices & {
  /** An H-1B or H-2 case's dates, by the form's own field names (validators/workVisa.ts). */
  work_visa?: WorkVisaDates | null;
  /** What judges the day premium processing started on a form other than the I-140 (validators/premium.ts). */
  premium?: CasePremiumFacts | null;
};

/** Each form's request for evidence, judged against its own form's filing and never another's (rfeForms.ts). */
function validateRFEs(caseData: ValidationCaseData): ValidationResult {
  return mergeResults(
    RFE_ENTRY_FORMS.map((form) => {
      const prefix = RFE_FIELD_PREFIX[form];
      return validateRFE({
        form,
        petition_form: petitionFormOf({ ebCategory: caseData.eb_category }),
        i140_filing_date: caseData.i140_filing_date,
        i485_filing_date: caseData.i485_filing_date || null,
        // An OPT or an H-4 case's own I-765 is its work permit (greenCard.ts OPT_TEXT_FIELDS, H4_TEXT_FIELDS).
        i765_filing_date: caseData.ead_filing_date || caseData.opt_filing_date || caseData.h4_filing_date || null,
        i131_filing_date: caseData.ap_filing_date || null,
        // An H-1B's or an H-2's petition (workVisa.ts), by the form's own field names, or the person's own O-1's.
        i129_filing_date: caseData.work_visa?.h1bFilingDate || caseData.work_visa?.h2PetitionFilingDate || caseData.o1_filing_date || null,
        i130_filing_date: caseData.i130_filing_date || null,
        i129f_filing_date: caseData.k1_filing_date || null,
        n400_filing_date: caseData.n400_filing_date || null,
        i751_filing_date: caseData.i751_filing_date || null,
        i821_filing_date: caseData.i821_filing_date || null,
        i821d_filing_date: caseData.i821d_filing_date || null,
        i730_filing_date: caseData.i730_filing_date || null,
        notice: caseData.rfe_notices?.[form] ?? null,
        rfe_received_date: caseData[`${prefix}rfe_received_date`] || null,
        rfe_due_date: caseData[`${prefix}rfe_due_date`] || null,
        rfe_submitted_date: caseData[`${prefix}rfe_submitted_date`] || null,
      });
    }),
  );
}

/**
 * Master validation function that runs all PERM validators.
 *
 * Validates:
 * - PWD (V-PWD-01 to V-PWD-04)
 * - Recruitment (V-REC-01 to V-REC-12)
 * - ETA 9089 (V-ETA-01 to V-ETA-07)
 * - ETA 9089 denial, reconsideration and BALCA review (V-DEN-01 to V-DEN-04)
 * - I-140 (V-I140-01 to V-I140-03)
 * - RFI (V-RFI-01 to V-RFI-05)
 * - RFE (V-RFE-01 to V-RFE-05): each form's request against its own form's filing (the I-140, the I-485, the I-765, the
 *   I-131, the I-129, the I-130)
 * - Past the I-140: the I-485 or consular processing, the card, the countries (V-GC-01 to V-GC-08)
 * - A family-based case's I-130, and the line between the two kinds of case (V-FAM-01 to V-FAM-05)
 * - The day premium processing started on an O-1, H-1B, H-2B or OPT case (V-PRM-02)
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
        petition_form: petitionFormOf({ ebCategory: caseData.eb_category }),
        eta9089_certification_date: null,
        eta9089_expiration_date: null,
        i140_filing_date: caseData.i140_filing_date,
        i140_approval_date: caseData.i140_approval_date,
        i140_denial_date: caseData.i140_denial_date ?? null,
      }),
      validateRFEs(caseData),
      validateGreenCard(caseData),
      validateFamily(caseData),
      validateWorkVisa(caseData.work_visa, options.today),
      validatePremiumStart(caseData.premium, options.today),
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
      is_professional_occupation: caseData.is_professional_occupation,
      no_sunday_paper: caseData.no_sunday_paper,
      sunday_ad_second_in_journal: caseData.sunday_ad_second_in_journal,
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
      petition_form: petitionFormOf({ ebCategory: caseData.eb_category }),
      eta9089_certification_date: caseData.eta9089_certification_date,
      eta9089_expiration_date: caseData.eta9089_expiration_date,
      i140_filing_date: caseData.i140_filing_date,
      i140_approval_date: caseData.i140_approval_date,
      i140_denial_date: caseData.i140_denial_date ?? null,
      eta9089_filing_date: caseData.eta9089_filing_date,
    }),
    validateRFI({
      eta9089_filing_date: caseData.eta9089_filing_date,
      rfi_received_date: caseData.rfi_received_date,
      rfi_due_date: caseData.rfi_due_date,
      rfi_submitted_date: caseData.rfi_submitted_date,
    }),
    validateRFEs(caseData),
    validateGreenCard(caseData),
    validateFamily(caseData),
    // An H-1B or H-2 case reads as this branch's kind: it has no basis and no category, so its own dates are judged here.
    validateWorkVisa(caseData.work_visa, options.today),
    validatePremiumStart(caseData.premium, options.today),
    dates,
  ]);
}
