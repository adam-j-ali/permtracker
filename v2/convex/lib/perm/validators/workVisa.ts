import type { ValidationIssue, ValidationResult } from '../types';
import { createValidationResult } from '../types';
import { error, inWords } from '../utils/validation';
import { isCalendarDay, PERM_STEP_YEARS_AHEAD, tooFarAhead } from './dates';

/**
 * An H-1B or H-2 case's dates, by the form's own field names (the issues name them, so the form shows each beside its
 * field):
 * - V-WV-02: a real calendar day in YYYY-MM-DD
 * - V-WV-03: a certification, approval or denial isn't after today (a start or a date of need may lie ahead)
 * - V-WV-04: each step not before the one it follows, a blank step between them no excuse: the LCA's filing, its
 *   certification, the H-1B petition (filed with a certified LCA, 8 CFR 214.2(h)(4)(i)(B)(1)) and its approval or denial; an H-2
 *   job order, the application, the labor certification, the petition (filed with it, 8 CFR 214.2(h)(5)(i)(A) and
 *   (h)(6)(iii)(C)) and its approval; DOL's notice of deficiency not before the application, nor its answer before the
 *   notice; DOL's decision not before the application, nor the appeal before the decision; and each period's end not before its start. The same day is allowed throughout.
 * - V-WV-05: no date further ahead than a real step reaches (V-DT-03, ./dates.ts): an H-1B period runs three years
 * (V-WV-01 is the save's own refusal while the kinds were closed, convex/cases.ts.)
 */
export type WorkVisaDates = Readonly<Record<string, string | null | undefined>>;

const H1B_CHAIN: readonly (readonly [string, string])[] = [
  ['lcaFilingDate', 'the LCA was filed'],
  ['lcaCertificationDate', 'the LCA was certified'],
  ['h1bFilingDate', 'the H-1B petition was filed'],
  ['h1bApprovalDate', 'the H-1B petition was approved'],
];

/** The petition's other ending: a denial, never before the filing. The approval and the denial aren't ordered between them. */
const H1B_DENIAL_CHAIN: typeof H1B_CHAIN = [...H1B_CHAIN.slice(0, -1), ['h1bDenialDate', 'the H-1B petition was denied']];

const H2_CHAIN: readonly (readonly [string, string])[] = [
  ['h2JobOrderDate', 'the job order went in'],
  ['h2ApplicationDate', 'the application was filed'],
  ['h2CertificationDate', 'the labor certification'],
  ['h2PetitionFilingDate', 'the petition was filed'],
  ['h2PetitionApprovalDate', 'the petition was approved'],
];

const PERIODS: readonly (readonly [string, string, string])[] = [
  ['lcaStartDate', 'lcaEndDate', "The LCA's end can't be before its start"],
  ['h1bStartDate', 'h1bEndDate', "The H-1B's end can't be before its start"],
  ['h2ApplicationDate', 'h2DeficiencyDate', "DOL's notice of deficiency can't come before the application was filed"],
  ['h2DeficiencyDate', 'h2DeficiencyResponseDate', "The answer can't be before DOL's notice of deficiency"],
  ['h2ApplicationDate', 'h2DenialDate', "DOL's decision can't come before the application was filed"],
  ['h2DenialDate', 'h2ReviewRequestDate', "The appeal can't go in before DOL's decision"],
  ['h2DateOfNeed', 'h2EndDate', "The season's end can't be before the date of need"],
];

const DECIDED = new Set(['lcaCertificationDate', 'h1bApprovalDate', 'h1bDenialDate', 'h2CertificationDate', 'h2PetitionApprovalDate', 'h2DeficiencyDate', 'h2DeficiencyResponseDate', 'h2DenialDate', 'h2ReviewRequestDate']);

export function validateWorkVisa(dates: WorkVisaDates | null | undefined, today?: string): ValidationResult {
  const errors: ValidationIssue[] = [];
  if (!dates) return createValidationResult(errors, []);
  const real = new Map<string, string>();
  for (const [field, raw] of Object.entries(dates)) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value) continue;
    if (!isCalendarDay(value)) {
      errors.push(error('V-WV-02', field, `${value} isn't a real day. Use a date like 2026-03-15.`));
      continue;
    }
    real.set(field, value);
    if (today && DECIDED.has(field) && value > today) {
      errors.push(error('V-WV-03', field, `This happened on a day that hasn't come yet (${inWords(value)}). Check the date on your notice.`));
    } else if (today) {
      const far = tooFarAhead(value, today, PERM_STEP_YEARS_AHEAD);
      if (far) errors.push(error('V-WV-05', field, far));
    }
  }
  for (const chain of [H1B_CHAIN, H1B_DENIAL_CHAIN, H2_CHAIN]) {
    let before: { at: string; name: string } | null = null;
    for (const [field, name] of chain) {
      const at = real.get(field);
      if (!at) continue;
      // The denial's chain repeats the filing's steps: only the denial itself is judged on it.
      const judged = chain !== H1B_DENIAL_CHAIN || field === 'h1bDenialDate';
      if (judged && before && at < before.at) errors.push(error('V-WV-04', field, `This date can't be before ${before.name} (${inWords(before.at)})`));
      if (!before || at > before.at) before = { at, name };
    }
  }
  for (const [startField, endField, message] of PERIODS) {
    const start = real.get(startField);
    const end = real.get(endField);
    if (start && end && end < start) errors.push(error('V-WV-04', endField, message));
  }
  return createValidationResult(errors, []);
}
