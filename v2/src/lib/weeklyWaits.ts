/**
 * How long each week's approvals had waited since USCIS received them, by form ('uscis_weekly_waits', written by
 * scripts/ingest_uscis_sample.py from scripts/lib_weekly_waits.py, which decides the forms and weeks that can be shown).
 * One place for the words and the comparison, so a page, the API and the bot say the same.
 */
import { formatInt, formatShare } from "@convex/lib/format";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { longDate } from "@convex/lib/months";

import type { FilingRecord } from "@/lib/dacaRecord";
import { marginOf } from "@/lib/floors";
import { I140_PREMIUM_SPLIT, I140_SPLIT_READ_ON } from "@/lib/processing-times/i140PremiumSplit";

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
  /** The filings of a form followed whole (the I-821D), while it's shown. */
  records?: Record<string, FilingRecord>;
}

/** What a page hands its picker: one form's weeks, with the two limits its words name. */
export interface WaitsShown extends FormWaits {
  form: string;
  minWeek: number;
  soonDays: number;
}

/** Where the approval waits sit on a page: the section's id, and the start of its heading's. */
export const WEEKLY_WAITS_ID = "approval-waits";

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

/**
 * The interval printed beside a week's median, in days: its 95% range, each side at least as wide as the received days
 * can be off. An even one takes its wider side both ways; a lopsided one (a side twice the other) keeps its two ends,
 * because "94 days, give or take 88" would allow 6 days when the range starts at 84.
 */
export function waitInterval(w: Pick<FormWaits, "dated_within">, [, , mid, low, high]: WaitWeek): { low: number; high: number; even: boolean } {
  const down = Math.max(mid - low, w.dated_within);
  const up = Math.max(high - mid, w.dated_within);
  const side = Math.max(down, up);
  return side >= 2 * Math.min(down, up) ? { low: mid - down, high: mid + up, even: false } : { low: mid - side, high: mid + side, even: true };
}

/** "give or take 5", or "in a range of 84 to 182" */
export function marginWords(w: Pick<FormWaits, "dated_within">, week: WaitWeek): string {
  const { low, high, even } = waitInterval(w, week);
  return even ? marginOf(waitAmount(w, high - week[2])) : `in a range of ${waitAmount(w, low)} to ${waitAmount(w, high)}`;
}

/** "46 days, give or take 5" */
export const waitWithMargin = (w: Pick<FormWaits, "dated_within">, week: WaitWeek): string => `${waitWords(w, week[2])}, ${marginWords(w, week)}`;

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
 * Which way the median moved between two weeks. It has moved only when the two intervals we print don't meet, so the
 * words never call a change what the figures beside them allow to be none.
 */
export function waitMoved(w: Pick<FormWaits, "dated_within">, now: WaitWeek, then: WaitWeek): "longer" | "shorter" | "same" {
  const [a, b] = [waitInterval(w, now), waitInterval(w, then)];
  if (a.low > b.high) return "longer";
  return a.high < b.low ? "shorter" : "same";
}

export function movedWords(w: Pick<FormWaits, "dated_within">, now: WaitWeek, then: WaitWeek, than: string): string {
  const moved = waitMoved(w, now, then);
  return moved === "same" ? `About the same as ${than}` : `${moved === "longer" ? "Longer" : "Shorter"} than ${than}`;
}

export const weekOf = (monday: string) => `the week of ${longDate(monday) ?? monday}`;

/** "I-140s approved in the week of December 14, 2026 had waited a median of 46 days, give or take 5, since USCIS received them." */
export function waitSentence(w: WaitsShown, week: WaitWeek): string {
  return `${w.form}s approved in ${weekOf(week[0])} had typically waited ${waitWithMargin(w, week)}, since USCIS received them.`;
}

/** The week before, in one sentence, or null when it had too few. */
export function weekBeforeSentence(w: WaitsShown, got: WeekWait): string | null {
  return got.before ? `The week before, it was ${waitWithMargin(w, got.before)}.` : null;
}

/** How many came fast: for the forms premium processing covers, the median sits between two groups. */
export function soonSentence(w: WaitsShown, week: WaitWeek): string | null {
  return week[5] >= 0.05 ? `${formatShare(week[5])} were approved within ${w.soonDays} days.` : null;
}

/** Why the newest whole week isn't the one shown, or null when it is. */
export function newestWithheld(w: WaitsShown): string | null {
  return w.weeks.at(-1)![0] < w.newest
    ? `We counted fewer than ${formatInt(w.minWeek)} ${w.form} approvals in ${weekOf(w.newest)}, too few for a typical wait.`
    : null;
}

/**
 * USCIS's own split of the I-140 median by premium processing, for the page that shows ours beside USCIS's: `said` goes
 * before the link to its page and `then` after it.
 */
export function premiumSplit(form: string): { said: string; link: string; url: string; then: string } | null {
  if (form !== "I-140") return null;
  const { fiscalYear, premiumMonths, otherMonths, url } = I140_PREMIUM_SPLIT;
  return {
    said: "USCIS's quarterly file doesn't mention premium processing. The agency's",
    link: "yearly page",
    url,
    then: `lists the two apart: for fiscal year ${fiscalYear}, a typical ${premiumMonths} month for "Premium filed" and ${otherMonths} months for "non Premium filed" (read ${longDate(I140_SPLIT_READ_ON)}). Our typical time counts both together.`,
  };
}

/** Our median for USCIS's newest quarter beside its own, for the same form. */
export function quarterSentence(w: WaitsShown): string | null {
  const q = w.quarters[0];
  if (!q || q[5] === null) return null;
  const [fy, quarter, , , ours, theirs] = q;
  return `For quarter ${quarter} of fiscal year ${fy}, our typical time is ${ours} months and USCIS's own is ${theirs}. USCIS's covers denials too.`;
}
