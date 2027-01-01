import { STEM_REPORT_FIELDS, STEM_REPORT_LABELS, type StemReportField } from '../../stemReports';
import type { ValidationIssue, ValidationResult } from '../types';
import { createValidationResult } from '../types';
import { error, inWords } from '../utils/validation';
import { isCalendarDay } from './dates';

/**
 * A STEM OPT student's report days (../../stemReports.ts), each named by its own field so the page shows the issue
 * beside it. V-STEM-02: a real day, not after today (it says the report is in), and no report or self-evaluation before
 * the extension's first day. The I-983 does come before it: the student gives it to the school "prior to the new DSO
 * recommendation" (8 CFR 214.2(f)(10)(ii)(C)(7)(i)).
 *
 * A wrong day would tell a person a report is in when it's still owed. (V-STEM-01 is the save's own refusal while the
 * days are closed, convex/cases.ts.)
 */
export function validateStemReports(c: Partial<Record<StemReportField | 'optStartDate', string | null | undefined>>, today: string): ValidationResult {
  const errors: ValidationIssue[] = [];
  for (const field of STEM_REPORT_FIELDS) {
    const value = c[field];
    if (!value) continue;
    const issue = (message: string) => errors.push(error('V-STEM-02', field, `${STEM_REPORT_LABELS[field]}: ${message}`));
    if (!isCalendarDay(value)) issue(`${value} isn't a real day. Use a date like 2026-03-15.`);
    else if (value > today) issue(`that day hasn't come yet (${inWords(value)}). Add the report once you've sent one.`);
    else if (field !== 'optTrainingPlanDate' && c.optStartDate && value < c.optStartDate) issue(`that day can't be before your STEM extension starts (${inWords(c.optStartDate)}).`);
  }
  return createValidationResult(errors, []);
}
