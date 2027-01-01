import type { ValidationResult, ValidationIssue } from '../types';
import { createValidationResult } from '../types';
import { error, inWords } from '../utils/validation';

/**
 * Every date on a case, wherever it sits:
 * - V-DT-01: a real calendar day in YYYY-MM-DD (Feb 30 is refused even with nothing to compare it to)
 * - V-DT-02: a decision, receipt or issue date isn't after today (a filing may be planned ahead; an approval can't).
 *   Nor is the day a person took the oath (a citizen from that day, 8 CFR 337.9(a)), or the day their permanent
 *   residence began, or the day a K-1 entered or married. Checked only when the caller passes today, so pure checks of old records stay as they were.
 * - V-DT-03: no date further ahead than a real step reaches, so a mistyped year (2062 for 2026) is refused, by today too.
 *   Seven years for the wage request through the I-140 and any evidence request: DOL's longest PERM filed since
 *   October 2019 took 1,790 days, and a year for the wage request, half a year to recruit and the 180 days to file the
 *   I-140 after it (20 CFR 656.30(b)) come to about that. Thirty years for every other date, since a wait for a visa
 *   number is counted in decades: the longest in the December 2026 bulletin is 25 years and 8 months (Mexico, F4,
 *   April 22, 2001).
 */
export const PERM_STEP_YEARS_AHEAD = 7;
export const VISA_WAIT_YEARS_AHEAD = 30;
/** The wage request, the recruitment, the PERM, the I-140's filing and the requests that come with a short due date. */
const PERM_STEP = /^(pwd|sunday_ad|job_order|notice_of_filing|recruitment|eta9089|rfi)_|^i140_filing_date$|(^|_)rfe_/;

/** The same day `years` later; February 29 goes to March 1. */
function yearsAfter(day: string, years: number): string {
  const [y, m, d] = [Number(day.slice(0, 4)) + years, Number(day.slice(5, 7)), Number(day.slice(8, 10))];
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
}

/** What to say about a day further ahead than `years` from today, or null for one inside it. */
export function tooFarAhead(value: string, today: string, years: number): string | null {
  if (value <= yearsAfter(today, years)) return null;
  return `${value} is more than ${years} years from now, so the year looks mistyped. Check the year, or leave the date empty until closer to the day.`;
}

/** A day something was decided, issued or received: never after today (V-DT-02). */
const DECIDED = /_(approval|certification|determination|denial|decision|issued|received|receipt|produced|withdrawal|oath|since)_date$|^k1_(entry|marriage)_date$/;

/** The last day a date field may hold, by V-DT-02 and V-DT-03, so a date box offers what a save takes. */
export function latestDayFor(field: string, today: string): string {
  return DECIDED.test(field) ? today : yearsAfter(today, PERM_STEP.test(field) ? PERM_STEP_YEARS_AHEAD : VISA_WAIT_YEARS_AHEAD);
}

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
      errors.push(error('V-DT-02', field, `This happened on a day that hasn't come yet (${inWords(value)}). Check the date on your notice.`));
    } else if (today) {
      const far = tooFarAhead(value, today, PERM_STEP.test(field) ? PERM_STEP_YEARS_AHEAD : VISA_WAIT_YEARS_AHEAD);
      if (far) errors.push(error('V-DT-03', field, far));
    }
  }
  return createValidationResult(errors, []);
}
