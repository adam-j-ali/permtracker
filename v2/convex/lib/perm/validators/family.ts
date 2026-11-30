import { isValid, parseISO } from 'date-fns';
import type { CaseData, ValidationResult, ValidationIssue } from '../types';
import { createValidationResult } from '../types';
import { EMPLOYMENT_ONLY_FIELDS, FAMILY_ONLY_FIELDS, caseBasisOf, validatorFieldName } from '../greenCard';
import { error } from '../utils/validation';

/**
 * Input for the family checks: the basis, the I-130's dates, and whatever else the case holds (the other kind's
 * fields are read by their validator names, `pwd_filing_date`, `eb_category` and so on).
 */
export type FamilyValidationInput = Partial<Omit<CaseData, 'case_status' | 'progress_status'>>;

/** An ISO day that parses, or null. */
function day(value: string | null | undefined): string | null {
  return value && isValid(parseISO(value)) ? value : null;
}

/** The validator-named fields of `fields` that `input` holds a value for. */
function held(input: FamilyValidationInput, fields: readonly string[]): string[] {
  const record = input as Record<string, unknown>;
  return fields.map(validatorFieldName).filter((f) => {
    const value = record[f];
    return value !== null && value !== undefined && value !== '';
  });
}

/**
 * A family-based case's I-130, and the line between the two kinds of case. The law sets no clock on the I-130, so the
 * date checks refuse only what can't happen: a step dated before the filing. Same-day dates pass.
 *
 * Rules:
 * - V-FAM-01: The I-130's approval can't be before its filing
 * - V-FAM-02: The I-130's receipt can't be before its filing
 * - V-FAM-03: The I-130's denial can't be before its filing
 * - V-FAM-04: An employment-based case holds no I-130 and no family category
 * - V-FAM-05: A family-based case holds no PERM, no I-140 and no employment category
 */
export function validateFamily(input: FamilyValidationInput): ValidationResult {
  const errors: ValidationIssue[] = [];

  const notBefore = (ruleId: string, field: string, later: string | null | undefined, message: string) => {
    const a = day(later);
    const b = day(input.i130_filing_date);
    if (a && b && a < b) errors.push(error(ruleId, field, message));
  };
  notBefore('V-FAM-01', 'i130_approval_date', input.i130_approval_date, 'I-130 approval date cannot be before its filing date');
  notBefore('V-FAM-02', 'i130_receipt_date', input.i130_receipt_date, 'I-130 receipt date cannot be before its filing date');
  notBefore('V-FAM-03', 'i130_denial_date', input.i130_denial_date, 'I-130 denial date cannot be before its filing date');

  if (caseBasisOf({ caseBasis: input.case_basis }) === 'family') {
    const stray = held(input, EMPLOYMENT_ONLY_FIELDS);
    if (stray.length > 0) {
      errors.push(
        error('V-FAM-05', stray[0]!, `A family-based case has no PERM, I-140 or employment category. Clear: ${stray.join(', ')}`),
      );
    }
  } else {
    const stray = held(input, FAMILY_ONLY_FIELDS);
    if (stray.length > 0) {
      errors.push(
        error('V-FAM-04', stray[0]!, `An employment-based case has no I-130 or family category. Clear: ${stray.join(', ')}`),
      );
    }
  }

  return createValidationResult(errors, []);
}
