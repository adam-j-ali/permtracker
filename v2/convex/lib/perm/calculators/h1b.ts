import { addDays, addMonths, addYears, format, isValid, parseISO } from "date-fns";

/**
 * H-1B and LCA dates for a tracked case: when each filing may go in, how long each approval lasts, the six-year limit
 * and the ways past it. Read from the regulations themselves on Dec 9 2026 (eCFR, Titles 8 and 20 as current on
 * Dec 7 2026); the quoted words are theirs.
 *
 * Counting: a "period" that begins on a day includes that day, so a three-year period from Oct 1, 2027 ends on
 * Sep 30, 2030 and 240 days beginning on Sep 30, 2030 end on May 27, 2031. Where a rule names a day "after" another
 * (the LCA's "three years after the employment start date"), the day itself is used. Each choice errs toward the
 * earlier day, so a deadline is never shown later than the rule allows. Facts only an officer finds (a DOD project,
 * the specific days abroad, whether the line is current for a given petition) come in as inputs.
 */

/** 20 CFR 655.730(b): "no earlier than six months before the beginning date of the period of intended employment". */
export const LCA_EARLIEST_MONTHS = 6;
/** 20 CFR 655.750(a)(1): "three years after the employment start date under the LCA, whichever comes first". */
export const LCA_MAX_YEARS = 3;
/** 8 CFR 214.2(h)(2)(i)(J): "may not be filed earlier than 6 months before the date of actual need". */
export const H_PETITION_EARLIEST_MONTHS = 6;
/** 8 CFR 214.2(h)(9)(iii)(A)(1): "valid for a period of up to three years but may not exceed the validity period of the labor condition application". */
export const H1B_VALIDITY_YEARS = 3;
/** 8 CFR 214.2(h)(13)(iii)(A), (h)(15)(ii)(B)(1): "The alien's total period of stay may not exceed six years." */
export const H1B_LIMIT_YEARS = 6;
/** 8 CFR 214.2(h)(13)(iii)(D)(1): "if at least 365 days have elapsed since" the PERM or the I-140 was filed. */
export const AC21_ONE_YEAR_AFTER_DAYS = 365;
/** 8 CFR 274a.12(b)(20): "a period not to exceed 240 days beginning on the date of the expiration of the authorized period of stay". */
export const TIMELY_EXTENSION_WORK_DAYS = 240;
/** 8 CFR 214.1(l)(2): "for up to 60 consecutive days or until the end of the authorized validity period, whichever is shorter". */
export const H1B_GRACE_PERIOD_DAYS = 60;

/** A YYYY-MM-DD day as a local date, refusing anything that isn't a real calendar day (Feb 30 included). */
export function calendarDay(iso: string, field: string): Date {
  const d = parseISO(iso);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !isValid(d) || format(d, "yyyy-MM-dd") !== iso) {
    throw new Error(`${field} must be a date (YYYY-MM-DD), got ${iso}`);
  }
  return d;
}
const day = calendarDay;
const out = (d: Date) => format(d, "yyyy-MM-dd");
const earlier = (a: string, b: string) => (a <= b ? a : b);

/** The first day the LCA may be filed for a job starting `start`. */
export function lcaFilingOpens(start: string): string {
  return out(addMonths(day(start, "start"), -LCA_EARLIEST_MONTHS));
}

/** The last day the LCA covers: the end date on the form, or three years after the start, whichever comes first. */
export function lcaValidityEnd(start: string, endOnForm: string): string {
  return earlier(out(day(endOnForm, "endOnForm")), out(addYears(day(start, "start"), LCA_MAX_YEARS)));
}

/** The first day an H-1B petition may be filed for work starting `start`. */
export function h1bPetitionFilingOpens(start: string): string {
  return out(addMonths(day(start, "start"), -H_PETITION_EARLIEST_MONTHS));
}

/** The last day of an H-1B petition's validity: a three-year period from `start`, never past its LCA's last day. */
export function h1bPetitionValidityEnd(start: string, lcaEnd: string): string {
  return earlier(out(day(lcaEnd, "lcaEnd")), out(addDays(addYears(day(start, "start"), H1B_VALIDITY_YEARS), -1)));
}

/** The first day an extension may be filed: six months before its own first day, the day after the stay ends. */
export function extensionFilingOpens(stayEnds: string): string {
  return out(addMonths(addDays(day(stayEnds, "stayEnds"), 1), -H_PETITION_EARLIEST_MONTHS));
}

/**
 * The last day of the six years: six years counted from the first day in H or L status, plus every day recaptured
 * (each day abroad over 24 hours during an approved petition, 8 CFR 214.2(h)(13)(iii)(C), which the petitioner must
 * show; it comes in as a count).
 */
export function sixYearEnd({ firstStatusDay, recapturedDays }: { firstStatusDay: string; recapturedDays: number }): string {
  if (!Number.isInteger(recapturedDays) || recapturedDays < 0) throw new Error(`recapturedDays must be a whole number of days, got ${recapturedDays}`);
  return out(addDays(addYears(day(firstStatusDay, "firstStatusDay"), H1B_LIMIT_YEARS), recapturedDays - 1));
}

export interface Ac21Input {
  permFiled?: string;
  i140Filed?: string;
  i140Approved?: string;
  /** Whether the person's priority date is current for their category and country (the bulletin's final action chart). */
  lineCurrent?: boolean;
  today: string;
}

export interface Ac21Result {
  /** One-year steps past six years (8 CFR 214.2(h)(13)(iii)(D)): from the day 365 days after the earlier filing. */
  oneYear: { from: string; basis: "perm" | "i140" } | null;
  /** Three-year steps (8 CFR 214.2(h)(13)(iii)(E)): an approved I-140 and the line not current. */
  threeYear: boolean;
}

/** The ways past the six-year limit open to the person, from their own PERM and I-140. */
export function ac21Extensions(input: Ac21Input): Ac21Result {
  day(input.today, "today");
  const filed: { at: string; basis: "perm" | "i140" }[] = [];
  if (input.permFiled) filed.push({ at: out(day(input.permFiled, "permFiled")), basis: "perm" });
  if (input.i140Filed) filed.push({ at: out(day(input.i140Filed, "i140Filed")), basis: "i140" });
  const first = filed.sort((a, b) => a.at.localeCompare(b.at))[0];
  const oneYear = first ? { from: out(addDays(parseISO(first.at), AC21_ONE_YEAR_AFTER_DAYS)), basis: first.basis } : null;
  if (input.i140Approved) day(input.i140Approved, "i140Approved");
  const threeYear = !!input.i140Approved && input.lineCurrent === false;
  return { oneYear, threeYear };
}

/** The last day work may go on after the stay ends, with an extension filed on time, for the same employer. */
export function timelyExtensionWorkThrough(stayEnds: string): string {
  return out(addDays(day(stayEnds, "stayEnds"), TIMELY_EXTENSION_WORK_DAYS - 1));
}

/** The grace period's last day after the job ends: 60 days, or the end of the stay, whichever comes first. */
export function gracePeriodEnd({ jobEnded, validityEnd }: { jobEnded: string; validityEnd: string }): string {
  return earlier(out(addDays(day(jobEnded, "jobEnded"), H1B_GRACE_PERIOD_DAYS)), out(day(validityEnd, "validityEnd")));
}
