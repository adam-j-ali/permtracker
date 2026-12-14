import { parseISO, isAfter, isBefore, differenceInDays } from 'date-fns';
import type { ValidationResult, ValidationIssue } from '../types';
import { createValidationResult } from '../types';
import { getTodayISO, error, warning } from '../utils/validation';
import { RFE_WARNING_DAYS } from '../constants';
import { rfeFormOf, type RfeEntryForm } from '../rfeForms';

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
  /** The I-485's filing day, which a request on the I-485 is judged against. */
  i485_filing_date?: string | null;
}

/**
 * Validate RFE dates according to USCIS regulations.
 *
 * Rules:
 * - V-RFE-01: Received date must be after its own form's filing date (the I-140's, or the I-485's)
 * - V-RFE-02: Due date must be after received date
 * - V-RFE-03: Submitted date must be after received date
 * - V-RFE-04: Warning if submitted after due date
 * - V-RFE-05: Warning if due date approaching and not submitted
 *
 * A request on the I-485 names its own fields (`i485_rfe_received_date` and the rest), so its issues never land on the
 * I-140's entry.
 */
export function validateRFE(input: RFEValidationInput): ValidationResult {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const { rfe_received_date, rfe_due_date, rfe_submitted_date } = input;
  const form = rfeFormOf(input);
  const filed = form === 'I-485' ? input.i485_filing_date || null : input.i140_filing_date;
  const field = (name: 'rfe_received_date' | 'rfe_due_date' | 'rfe_submitted_date') => (form === 'I-485' ? `i485_${name}` : name);

  // V-RFE-01: Received after its own form's filing
  if (filed && rfe_received_date) {
    const filing = parseISO(filed);
    const received = parseISO(rfe_received_date);

    if (!isAfter(received, filing)) {
      errors.push(error(
        'V-RFE-01',
        field('rfe_received_date'),
        `RFE received date must be after ${form} filing date`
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
        'RFE due date must be after received date'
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
        'RFE submitted date must be on or after received date'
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
        `RFE was submitted after the due date. Due: ${rfe_due_date}, Submitted: ${rfe_submitted_date}`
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
        `RFE due date is approaching (${daysUntil} days remaining). Due: ${rfe_due_date}`
      ));
    }
  }

  return createValidationResult(errors, warnings);
}
