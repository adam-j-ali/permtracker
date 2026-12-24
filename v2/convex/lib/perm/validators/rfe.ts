import { parseISO, isAfter, isBefore, differenceInDays } from 'date-fns';
import type { ValidationResult, ValidationIssue } from '../types';
import { createValidationResult, isISODateString } from '../types';
import { getTodayISO, error, warning, inWords } from '../utils/validation';
import { RFE_WARNING_DAYS } from '../constants';
import { NOID_MAX_RESPONSE_DAYS, RFE_MAX_RESPONSE_DAYS, rfeResponseDeadline } from '../calculators/rfeDeadline';
import type { PetitionForm } from '../greenCard';
import { REQUEST_NOTICE_NAMES, RFE_FIELD_PREFIX, requestNoticeOf, rfeFormOf, type RequestNotice, type RfeEntryForm } from '../rfeForms';

/**
 * Input data for RFE validation: one request's dates, and the filing days of the forms it can be on.
 */
export interface RFEValidationInput {
  i140_filing_date: string | null;
  rfe_received_date: string | null;
  rfe_due_date: string | null;
  rfe_submitted_date: string | null;
  /** The form the request is on (rfeForms.ts); none is the I-140's. */
  form?: RfeEntryForm | null;
  /** A notice of intent to deny or revoke instead of a request (rfeForms.ts). */
  notice?: RequestNotice | null;
  /** The form the petition is filed on (petitionFormOf): an EB-4's or EB-5's request is kept as the I-140's. */
  petition_form?: PetitionForm;
  /** The I-485's filing day, which a request on the I-485 is judged against. */
  i485_filing_date?: string | null;
  /** The work permit's filing day (Form I-765), which a request on it is judged against. */
  i765_filing_date?: string | null;
  /** The travel document's filing day (Form I-131), which a request on it is judged against. */
  i131_filing_date?: string | null;
  /** An H-1B, H-2 or O-1 petition's filing day (Form I-129), which a request on it is judged against. */
  i129_filing_date?: string | null;
  /** A family-based case's petition's filing day (Form I-130), which a request on it is judged against. */
  i130_filing_date?: string | null;
  /** A K-1 case's petition's filing day (Form I-129F), which a request on it is judged against. */
  i129f_filing_date?: string | null;
  /** The person's own filings, each judged against its own day. */
  n400_filing_date?: string | null;
  i751_filing_date?: string | null;
  i821_filing_date?: string | null;
  i821d_filing_date?: string | null;
  i730_filing_date?: string | null;
}

/** The filing day each form's request must come after (the I-129F's is kept by a K-1 case alone). */
export const RFE_FILED_FIELD: Record<RfeEntryForm, Extract<keyof RFEValidationInput, `${string}_filing_date`>> = {
  'I-140': 'i140_filing_date',
  'I-485': 'i485_filing_date',
  'I-765': 'i765_filing_date',
  'I-131': 'i131_filing_date',
  'I-129': 'i129_filing_date',
  'I-130': 'i130_filing_date',
  'I-129F': 'i129f_filing_date',
  'N-400': 'n400_filing_date',
  'I-751': 'i751_filing_date',
  'I-821': 'i821_filing_date',
  'I-821D': 'i821d_filing_date',
  'I-730': 'i730_filing_date',
};

/**
 * Validate RFE dates according to USCIS regulations.
 *
 * Rules:
 * - V-RFE-01: Received date must be after its own form's filing date (the I-140's, the I-485's, the I-765's, the
 *   I-131's, the I-129's, the I-130's or the person's own filing's)
 * - V-RFE-02: Due date must be after received date
 * - V-RFE-03: Submitted date must be after received date
 * - V-RFE-04: Warning if submitted after due date
 * - V-RFE-05: Warning if due date approaching and not submitted
 * - V-RFE-06: Warning if the due date is later than USCIS can give: twelve weeks, or thirty days for a notice of intent to
 *   deny (8 CFR 103.2(b)(8)(iv)), three days for
 *   mail (103.8(b)), and the next business day (calculators/rfeDeadline.ts), counted from the day it came.
 *   A notice of intent to revoke has no such cap in the rules, so its printed day is never questioned.
 *
 * A request on any form but the I-140 names its own fields (`i485_rfe_received_date`, `i765_rfe_due_date` and the rest),
 * so its issues never land on another form's entry.
 */
export function validateRFE(input: RFEValidationInput): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const { rfe_received_date, rfe_due_date, rfe_submitted_date } = input;
  const form = rfeFormOf(input);
  const notice = requestNoticeOf(input);
  const word = notice ? `The ${REQUEST_NOTICE_NAMES[notice]}'s` : 'RFE';
  const filedField = RFE_FILED_FIELD[form];
  const filed = (filedField && input[filedField]) || null;
  const field = (name: 'rfe_received_date' | 'rfe_due_date' | 'rfe_submitted_date') => `${RFE_FIELD_PREFIX[form]}${name}`;

  // V-RFE-01: Received after its own form's filing
  if (filed && rfe_received_date) {
    const filing = parseISO(filed);
    const received = parseISO(rfe_received_date);

    if (!isAfter(received, filing)) {
      errors.push(error(
        'V-RFE-01',
        field('rfe_received_date'),
        `${word} received date must be after ${form === 'I-140' ? (input.petition_form ?? form) : form} filing date`
      ));
    }
  }

  // V-RFE-02: Due after received
  if (rfe_received_date && rfe_due_date) {
    const received = parseISO(rfe_received_date);
    const due = parseISO(rfe_due_date);

    if (!isAfter(due, received)) {
      errors.push(error(
        'V-RFE-02',
        field('rfe_due_date'),
        `${word} due date must be after received date`
      ));
    }
  }

  // V-RFE-06: Later than the longest time USCIS may give, so a mistyped day never hides the real one
  if (isISODateString(rfe_received_date) && rfe_due_date && notice !== 'revoke') {
    const latest = rfeResponseDeadline({ noticeDate: rfe_received_date, responseDays: notice === 'deny' ? NOID_MAX_RESPONSE_DAYS : RFE_MAX_RESPONSE_DAYS, mailed: true }).due;
    if (rfe_due_date > latest) {
      warnings.push(warning(
        'V-RFE-06',
        field('rfe_due_date'),
        `USCIS gives at most ${notice === 'deny' ? `${NOID_MAX_RESPONSE_DAYS} days to answer a notice of intent to deny` : 'twelve weeks to answer an RFE'}, so one received ${rfe_received_date} is due by ${latest} at the latest. Check the date on the notice.`
      ));
    }
  }

  // V-RFE-03: Submitted on or after received (same-day submission is valid)
  if (rfe_received_date && rfe_submitted_date) {
    const received = parseISO(rfe_received_date);
    const submitted = parseISO(rfe_submitted_date);

    if (isBefore(submitted, received)) {
      errors.push(error(
        'V-RFE-03',
        field('rfe_submitted_date'),
        notice ? "The answer can't be sent before the notice came" : 'RFE submitted date must be on or after received date'
      ));
    }
  }

  // V-RFE-04: Late submission warning
  if (rfe_due_date && rfe_submitted_date) {
    const due = parseISO(rfe_due_date);
    const submitted = parseISO(rfe_submitted_date);

    if (isAfter(submitted, due)) {
      warnings.push(warning(
        'V-RFE-04',
        field('rfe_submitted_date'),
        `${notice ? 'The answer to the notice' : 'RFE'} was submitted after the due date. Due: ${inWords(rfe_due_date)}, Submitted: ${inWords(rfe_submitted_date)}`
      ));
    }
  }

  // V-RFE-05: Approaching deadline warning
  if (rfe_due_date && !rfe_submitted_date) {
    const due = parseISO(rfe_due_date);
    const today = parseISO(getTodayISO());
    const daysUntil = differenceInDays(due, today);

    if (daysUntil >= 0 && daysUntil <= RFE_WARNING_DAYS) {
      warnings.push(warning(
        'V-RFE-05',
        field('rfe_due_date'),
        `${word} due date is approaching (${daysUntil} days remaining). Due: ${inWords(rfe_due_date)}`
      ));
    }
  }

  return createValidationResult(errors, warnings);
}
