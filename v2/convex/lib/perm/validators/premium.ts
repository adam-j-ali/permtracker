import { premiumDecidedOn, premiumFiledOn, premiumKindOf, type CasePremiumFacts } from '../calculators/casePremium';
import type { ValidationIssue, ValidationResult } from '../types';
import { createValidationResult } from '../types';
import { error, inWords } from '../utils/validation';
import { isCalendarDay } from './dates';

/**
 * The day premium processing started on a form other than the I-140 (calculators/casePremium.ts), named by the form's
 * own field so the form shows the issue beside it. V-PRM-02: a real day, not after today, not before the petition or
 * the application was filed (USCIS counts from an I-907 it receives with the filing or after it, 8 CFR 106.4(b) and
 * (f)(2)), and not after the approval or the denial, which ends the clock. The same day is allowed throughout.
 *
 * The clock names the day a refund is owed, so a day typed wrong would tell a person USCIS missed one it didn't.
 * (V-PRM-01 is the save's own refusal while the day is closed, convex/cases.ts.)
 */
export function validatePremiumStart(c: CasePremiumFacts | null | undefined, today?: string): ValidationResult {
  const errors: ValidationIssue[] = [];
  const value = c?.premiumStartDate?.trim();
  const kind = c ? premiumKindOf(c) : null;
  if (!c || !value || !kind || kind === 'i140') return createValidationResult(errors, []);
  const issue = (message: string) => errors.push(error('V-PRM-02', 'premiumStartDate', message));
  if (!isCalendarDay(value)) {
    issue(`${value} isn't a real day. Use a date like 2026-03-15.`);
    return createValidationResult(errors, []);
  }
  const filed = premiumFiledOn(kind, c);
  const decided = premiumDecidedOn(kind, c);
  const what = kind === 'opt' ? 'application' : 'petition';
  if (today && value > today) issue(`Premium processing can't have started on a day that hasn't come yet (${inWords(value)}). Check the date on the notice.`);
  if (filed && value < filed) issue(`Premium processing can't start before the ${what} was filed (${inWords(filed)})`);
  if (decided && value > decided) issue(`Premium processing can't start after USCIS decided the ${what} (${inWords(decided)})`);
  return createValidationResult(errors, []);
}
