import type { ValidationResult, ValidationIssue } from '../types';
import { createValidationResult } from '../types';
import { error } from '../utils/validation';

/**
 * Every date on a case, wherever it sits:
 * - V-DT-01: a real calendar day in YYYY-MM-DD (Feb 30 is refused even with nothing to compare it to)
 * - V-DT-02: a decision, receipt or issue date isn't after today (a filing may be planned ahead; an approval can't).
 *   Nor is the day a person took the oath (a citizen from that day, 8 CFR 337.9(a)), or the day their permanent
 *   residence began. Checked only when the caller passes today, so pure checks of old records stay as they were.
 */
const DECIDED = /_(approval|certification|determination|denial|decision|issued|received|receipt|produced|withdrawal|oath|since)_date$/;

export function isCalendarDay(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export function validateDates(caseData: Record<string, unknown>, today?: string): ValidationResult {
  const errors: ValidationIssue[] = [];
  for (const [field, value] of Object.entries(caseData)) {
    if (!field.endsWith('_date') || typeof value !== 'string' || value.trim() === '') continue;
    if (!isCalendarDay(value)) {
      errors.push(error('V-DT-01', field, `${value} isn't a real day. Use a date like 2026-03-15.`));
      continue;
    }
    if (today && DECIDED.test(field) && value > today) {
      errors.push(error('V-DT-02', field, `This happened on a day that hasn't come yet (${value}). Check the date on your notice.`));
    }
  }
  return createValidationResult(errors, []);
}
