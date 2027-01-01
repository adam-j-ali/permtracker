import type { ValidationResult, ValidationIssue } from '../types';
import { createValidationResult } from '../types';
import { error, warning, inWords } from '../utils/validation';
import { calculateBalcaRequestDeadline, calculateDenialReviewDeadline } from '../calculators/denialReview';
import { DENIAL_REVIEW_DAYS } from '../constants';

/**
 * Input data for validating an ETA 9089 denial and the requests after it.
 */
export interface DenialReviewValidationInput {
  eta9089_filing_date: string | null;
  eta9089_denial_date?: string | null;
  eta9089_reconsideration_date?: string | null;
  eta9089_reconsideration_denied_date?: string | null;
  eta9089_balca_request_date?: string | null;
}

/**
 * Validate the denial path (calculators/denialReview.ts).
 *
 * - V-DEN-01: the denial can't come before the ETA 9089 filing
 * - V-DEN-02: a request can't come before what it answers (reconsideration and
 *   BALCA review after the denial; the reconsideration decision after the
 *   request; BALCA review after a reconsideration decision, when there is one)
 * - V-DEN-03: warning when a request is later than 30 days, 20 CFR 656.24(g)(1)
 *   and 656.26(a)(2)(i)
 * - V-DEN-04: warning when both were requested with no reconsideration decision:
 *   DOL's PERM FAQ Round 14 treats "a submission that ... asks for both" as a
 *   request for reconsideration
 *
 * Dates are ISO strings, so they compare as text.
 */
export function validateDenialReview(input: DenialReviewValidationInput): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const filing = input.eta9089_filing_date || null;
  const denial = input.eta9089_denial_date || null;
  const reconsideration = input.eta9089_reconsideration_date || null;
  const upheld = input.eta9089_reconsideration_denied_date || null;
  const balca = input.eta9089_balca_request_date || null;

  if (!denial) return createValidationResult(errors, warnings);

  if (filing && denial < filing) {
    errors.push(error('V-DEN-01', 'eta9089_denial_date', `The denial (${inWords(denial)}) can't come before the ETA 9089 filing (${inWords(filing)}).`));
  }

  if (reconsideration && reconsideration < denial) {
    errors.push(error('V-DEN-02', 'eta9089_reconsideration_date', `Reconsideration (${inWords(reconsideration)}) can't be requested before the denial (${inWords(denial)}).`));
  }
  if (upheld && reconsideration && upheld < reconsideration) {
    errors.push(error('V-DEN-02', 'eta9089_reconsideration_denied_date', `The reconsideration decision (${inWords(upheld)}) can't come before the request (${inWords(reconsideration)}).`));
  }
  if (balca && balca < (upheld || denial)) {
    errors.push(error(
      'V-DEN-02',
      'eta9089_balca_request_date',
      upheld
        ? `BALCA review (${inWords(balca)}) can't be requested before the reconsideration decision (${inWords(upheld)}).`
        : `BALCA review (${inWords(balca)}) can't be requested before the denial (${inWords(denial)}).`,
    ));
  }

  const reviewDue = calculateDenialReviewDeadline(denial);
  const firstRequest = [reconsideration, upheld ? null : balca].filter((d): d is string => !!d).sort()[0];
  if (firstRequest && firstRequest > reviewDue) {
    warnings.push(warning(
      'V-DEN-03',
      firstRequest === reconsideration ? 'eta9089_reconsideration_date' : 'eta9089_balca_request_date',
      `Requested ${inWords(firstRequest)}, after ${inWords(reviewDue)}: DOL takes a request within ${DENIAL_REVIEW_DAYS} days of the denial letter's date.`,
      '20 CFR 656.24(g)(1), 656.26(a)(2)(i)',
    ));
  }
  if (upheld && balca && balca > calculateBalcaRequestDeadline(upheld)) {
    warnings.push(warning(
      'V-DEN-03',
      'eta9089_balca_request_date',
      `BALCA review requested ${inWords(balca)}, after ${inWords(calculateBalcaRequestDeadline(upheld))}: DOL takes the request within ${DENIAL_REVIEW_DAYS} days of the reconsideration notice.`,
      "DOL's PERM FAQ Round 14",
    ));
  }

  if (reconsideration && balca && !upheld) {
    warnings.push(warning(
      'V-DEN-04',
      'eta9089_balca_request_date',
      'Both reconsideration and BALCA review are recorded with no reconsideration decision. DOL treats a request for both as reconsideration.',
      "DOL's PERM FAQ Round 14",
    ));
  }

  return createValidationResult(errors, warnings);
}
