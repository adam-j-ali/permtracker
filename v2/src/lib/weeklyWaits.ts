/**
 * How long each week's approvals had waited since USCIS received them, by form ('uscis_weekly_waits', written by
 * scripts/ingest_uscis_sample.py from scripts/lib_weekly_waits.py, which decides the forms and weeks that can be shown).
 * One place for the words and the comparison, so a page, the API and the bot say the same.
 */
import { formatInt, formatShare } from "@convex/lib/format";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { longDate } from "@convex/lib/months";

/** [the week's Monday, approvals, median days, the 95% range's low and high days, share approved within soon_days] */
export type WaitWeek = [string, number, number, number, number, number];

export interface FormWaits {
  /** The first week held, and the newest whole week, held or not. */
  from: string;
  newest: string;
  /** How far a case's received day can be off, in days, when it's taken from the numbers around it. */
  dated_within: number;
  /** [fiscal year, quarter, our approvals, USCIS's, our median months, USCIS's], newest first. */
  quarters: [number, number, number, number, number, number | null][];
  weeks: WaitWeek[];
}

export interface WeeklyWaitsDoc {
  as_of: string;
  min_week: number;
  soon_days: number;
  forms: Record<string, FormWaits>;
}

/** What a page hands its picker: one form's weeks, with the two limits its words name. */
export interface WaitsShown extends FormWaits {
  form: string;
  minWeek: number;
  soonDays: number;
}

export function waitsOf(doc: WeeklyWaitsDoc | null, form: string): WaitsShown | null {
  const got = doc?.forms[form];
  return doc && got && got.weeks.length > 0 ? { ...got, form, minWeek: doc.min_week, soonDays: doc.soon_days } : null;
}

const MONTH_DAYS = 365.25 / 12;

/** A form dated only to within a week or more is said in months: its days would claim more than we know. */
export const inMonths = (w: Pick<FormWaits, "dated_within">) => w.dated_within > 7;

const oneDecimal = (days: number) => Math.round((days / MONTH_DAYS) * 10) / 10;

/** The number drawn and read out for a wait: days, or months to one decimal. */
export const waitAmount = (w: Pick<FormWaits, "dated_within">, days: number): number => (inMonths(w) ? oneDecimal(days) : days);

export function waitWords(w: Pick<FormWaits, "dated_within">, days: number): string {
  return `${inMonths(w) ? "about " : ""}${waitFigure(w, days)}`;
}

/** The same wait on its own in a tile: "46 days", "29.9 months". */
export function waitFigure(w: Pick<FormWaits, "dated_within">, days: number): string {
  const n = waitAmount(w, days);
  const unit = inMonths(w) ? "month" : "day";
  return `${inMonths(w) ? n : formatInt(n)} ${unit}${n === 1 ? "" : "s"}`;
}

const weekAt = (w: FormWaits, monday: string): WaitWeek | null => w.weeks.find((x) => x[0] === monday) ?? null;

export interface WeekWait {
  week: WaitWeek;
  before: WaitWeek | null;
  yearBefore: WaitWeek | null;
}

/** The week asked for with the one before it and the same one a year earlier (52 weeks back), or the newest held. */
export function weekWait(w: FormWaits, monday: string | null): WeekWait {
  const week = (monday && weekAt(w, monday)) || w.weeks.at(-1)!;
  return { week, before: weekAt(w, addDaysToISO(week[0], -7)), yearBefore: weekAt(w, addDaysToISO(week[0], -364)) };
}

/**
 * Which way the median moved between two weeks. It has moved only when the two ranges don't meet and the difference is
 * more than the two weeks' received days can be off together, so a week's own mix of cases never reads as a change.
 */
export function waitMoved(w: Pick<FormWaits, "dated_within">, now: WaitWeek, then: WaitWeek): "longer" | "shorter" | "same" {
  if (Math.abs(now[2] - then[2]) <= 2 * w.dated_within) return "same";
  if (now[3] > then[4]) return "longer";
  return now[4] < then[3] ? "shorter" : "same";
}

export function movedWords(w: Pick<FormWaits, "dated_within">, now: WaitWeek, then: WaitWeek, than: string): string {
  const moved = waitMoved(w, now, then);
  return moved === "same" ? `About the same as ${than}` : `${moved === "longer" ? "Longer" : "Shorter"} than ${than}`;
}

export const weekOf = (monday: string) => `the week of ${longDate(monday) ?? monday}`;

/** "I-140s approved in the week of December 14, 2026 had waited a median of 46 days since USCIS received them." */
export function waitSentence(w: WaitsShown, week: WaitWeek): string {
  return `${w.form}s approved in ${weekOf(week[0])} had waited a median of ${waitWords(w, week[2])} since USCIS received them.`;
}

/** The week before, in one sentence, or null when it had too few. */
export function weekBeforeSentence(w: WaitsShown, got: WeekWait): string | null {
  return got.before ? `The week before, it was ${waitWords(w, got.before[2])}.` : null;
}

/** How many came fast: for the forms premium processing covers, the median sits between two groups. */
export function soonSentence(w: WaitsShown, week: WaitWeek): string | null {
  return week[5] >= 0.05 ? `${formatShare(week[5])} were approved within ${w.soonDays} days.` : null;
}

/** Why the newest whole week isn't the one shown, or null when it is. */
export function newestWithheld(w: WaitsShown): string | null {
  return w.weeks.at(-1)![0] < w.newest
    ? `We counted fewer than ${formatInt(w.minWeek)} ${w.form} approvals in ${weekOf(w.newest)}, too few for a median.`
    : null;
}

/** Our median for USCIS's newest quarter beside its own, for the same form. */
export function quarterSentence(w: WaitsShown): string | null {
  const q = w.quarters[0];
  if (!q || q[5] === null) return null;
  const [fy, quarter, , , ours, theirs] = q;
  return `For quarter ${quarter} of fiscal year ${fy}, our median is ${ours} months and USCIS's own is ${theirs}. USCIS's covers denials too.`;
}
