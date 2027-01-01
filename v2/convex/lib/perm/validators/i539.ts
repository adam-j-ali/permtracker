import { I539_DATE_FIELDS, I539_LABELS, type I539DateField, type I539Facts } from '../../i539';
import type { ValidationIssue, ValidationResult } from '../types';
import { createValidationResult } from '../types';
import { error, inWords } from '../utils/validation';
import { isCalendarDay, PERM_STEP_YEARS_AHEAD, tooFarAhead } from './dates';

/** The days that say something happened: none can be after today. The biometrics and the due day can be ahead. */
const HAPPENED: ReadonlySet<I539DateField> = new Set<I539DateField>(['i539FilingDate', 'i539RfeDate', 'i539RfeAnsweredDate', 'i539ApprovalDate', 'i539DenialDate']);

/**
 * An I-539's days (../../i539.ts), each issue named by its own field so the page shows it beside the day.
 *
 * - V-I539-02: a real day, and never after today for what has happened.
 * - V-I539-03: in order: nothing before the filing, the answer due after the request came, the answer sent no earlier
 *   than it came, and one decision, never two.
 *
 * (V-I539-01 is the save's own refusal while the fields are closed, convex/cases.ts.)
 */
export function validateI539(c: I539Facts, today: string): ValidationResult {
  const errors: ValidationIssue[] = [];
  const bad = (rule: string, field: I539DateField, message: string) => errors.push(error(rule, field, `${I539_LABELS[field]}: ${message}`));
  for (const field of I539_DATE_FIELDS) {
    const value = c[field];
    if (!value) continue;
    if (!isCalendarDay(value)) bad('V-I539-02', field, `${value} isn't a real day. Use a date like 2026-03-15.`);
    else if (HAPPENED.has(field) && value > today) bad('V-I539-02', field, `that day hasn't come yet (${inWords(value)}). Check the date on your notice.`);
    else if (tooFarAhead(value, today, PERM_STEP_YEARS_AHEAD)) bad('V-I539-02', field, tooFarAhead(value, today, PERM_STEP_YEARS_AHEAD)!);
    else if (field !== 'i539FilingDate' && c.i539FilingDate && value < c.i539FilingDate) bad('V-I539-03', field, `that day can't be before the I-539 was filed (${c.i539FilingDate}).`);
  }
  if (c.i539RfeDate && c.i539RfeDueDate && c.i539RfeDueDate <= c.i539RfeDate) bad('V-I539-03', 'i539RfeDueDate', 'the due date has to come after the day the request came.');
  if (c.i539RfeDate && c.i539RfeAnsweredDate && c.i539RfeAnsweredDate < c.i539RfeDate) bad('V-I539-03', 'i539RfeAnsweredDate', "your answer can't be before the day the request came.");
  if (c.i539ApprovalDate && c.i539DenialDate) bad('V-I539-03', 'i539DenialDate', 'an I-539 is approved or denied, never both. Remove the one that is wrong.');
  return createValidationResult(errors, []);
}
