/**
 * The month so far at USCIS, one form at a time, from the sample ('uscis_sample_month_so_far',
 * scripts/ingest_uscis_sample.py write_month_so_far): approvals and denials on each day of the month by the day on
 * USCIS's own notice, and the month each approved case was filed. Set beside USCIS's own count for a whole month, which
 * comes out about three weeks after the month ends.
 */
import { ordinal } from "@/lib/bulletinRelease";
import { formatInt, formatShareOf } from "@/lib/format";
import type { BarsSpec } from "@/lib/shareSpecs";
import type { UscisMonthly } from "@/lib/uscisMonthly";
import { LEVEL_PCT } from "@/lib/uscisWeeks";
import { federalHolidayName, isBusinessDay } from "@convex/lib/perm/dates/holidays";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { longDate, monthYear, shiftMonth } from "@convex/lib/months";
import { CENTER_NUMBERS, IOE_NUMBERS } from "@convex/lib/receiptWords";

/**
 * What our counts by the day hold, on every surface that prints one (the pages, the bot, the API's descriptions): every
 * case we check, whatever its receipt's letters. The I-129F and the I-601A are all service center numbers and the N-400
 * all IOE numbers, so no share of either is typed. The counts by filing month are apart: they hold IOE numbers alone, and
 * say so.
 */
const BOTH_NUMBERS = `${IOE_NUMBERS} and ${CENTER_NUMBERS} alike`;
export const COUNTED_CASES = `the cases on the USCIS receipts we check, ${BOTH_NUMBERS}`;

export interface MonthFigures {
  /** [approved, denied] a day, from the 1st. */
  days: [number, number][];
  /** Approved cases by the month they were filed, "YYYY-MM". */
  filed: Record<string, number>;
  /** Approved cases with no filing month known. */
  undated: number;
}

export interface MonthSoFarDoc {
  month: string;
  /** The newest day counted. */
  to: string;
  /** The newest day our checks have finished with (settled_day); absent from a document written before Dec 25 2026. */
  settled?: string;
  forms: Record<string, MonthFigures>;
  /** The whole month before, once the sample has watched one from its first day. */
  before: { month: string; to: string; forms: Record<string, MonthFigures> } | null;
}

/** A day's decisions usually keep turning up for this many days: the guess for a document that doesn't say (`settled`). */
const SETTLING_DAYS = 2;

/**
 * The newest day whose decisions have all turned up. The loader measures it: the day after which 95% of the open cases
 * have been looked at again, so a slow spell of our own checks never reads as a slow spell at USCIS.
 */
export function settledThrough(doc: { to: string; settled?: string | null }): string {
  if (!doc.settled) return addDaysToISO(doc.to, -SETTLING_DAYS);
  return doc.settled < doc.to ? doc.settled : doc.to;
}

/** Fewer finished working days than this and there's no pace to speak of. */
export const PACE_MIN_WORKDAYS = 5;
/** Fewer approvals than this and a form's month is a handful of cases. */
export const PACE_MIN_APPROVED = 50;

export interface PaceDay {
  day: string;
  approved: number;
  denied: number;
  /** USCIS's offices are open: a weekday that isn't a federal holiday. */
  open: boolean;
  /** Still filling: its decisions are still turning up. */
  settling: boolean;
}

export interface MonthPace {
  form: string;
  month: string;
  to: string;
  days: PaceDay[];
  approved: number;
  denied: number;
  /** Working days in the whole month. */
  workdays: number;
  /** Approvals per working day over the days that have finished filling, or null while there are too few. */
  perWorkday: number | null;
  /** Where our count, not USCIS's total, ends the month if every working day left keeps that pace, to the nearest hundred, or null. */
  projected: number | null;
  /** This month's finished days beside the same dates of the month before, or null until that month is held. */
  sameDays: SameDays | null;
}

export interface SameDaysMonth {
  month: string;
  approved: number;
  workdays: number;
  /** Approved each working day over those dates: what the two months are compared by. */
  perWorkday: number;
}

export interface SameDays {
  /** The last day of the month both sides are counted to. */
  through: number;
  now: SameDaysMonth;
  before: SameDaysMonth;
}

/**
 * Both months counted from the 1st to the last day this month has finished with, or null without both, or while either
 * side is too few days or too few approvals to compare. By the working day, because the same dates of two months rarely
 * hold as many of them.
 */
function sameDaysOf(doc: MonthSoFarDoc, form: string, days: readonly PaceDay[]): SameDays | null {
  const held = doc.before?.forms[form]?.days;
  const done = days.filter((d) => !d.settling);
  const n = done.length;
  if (!doc.before || !held || n === 0 || held.length < n) return null;
  const side = (month: string, approved: number): SameDaysMonth => {
    const workdays = Array.from({ length: n }, (_, i) => addDaysToISO(`${month}-01`, i)).filter((d) => isBusinessDay(d)).length;
    return { month, approved, workdays, perWorkday: workdays > 0 ? Math.round(approved / workdays) : 0 };
  };
  const now = side(doc.month, done.reduce((a, d) => a + d.approved, 0));
  const before = side(doc.before.month, held.slice(0, n).reduce((a, d) => a + Number(d[0]), 0));
  const enough = (s: SameDaysMonth) => s.workdays >= PACE_MIN_WORKDAYS && s.approved >= PACE_MIN_APPROVED;
  return enough(now) && enough(before) ? { through: n, now, before } : null;
}

/** "2026-12" to "December": the year goes without saying in a sentence about this month and the last. */
const nameOf = (month: string) => (monthYear(month) ?? month).replace(/ \d{4}$/, "");

/** "Among the cases we check, USCIS approved 103 I-485s each working day from December 1 to 12, 38% more than
    over the same dates in November." Inside LEVEL_PCT it's the same: our own checking varies by about that much. */
export function sameDaysSentence(form: string, s: SameDays): string {
  const moved = Math.round((s.now.approved / s.now.workdays / (s.before.approved / s.before.workdays) - 1) * 100);
  const against =
    Math.abs(moved) < LEVEL_PCT ? "about the same as" : `${Math.abs(moved)}% ${moved > 0 ? "more" : "fewer"} than`;
  return `Among the cases we check, USCIS approved ${formatInt(s.now.perWorkday)} ${form}s each working day from ${nameOf(s.now.month)} 1 to ${s.through}, ${against} over the same dates in ${nameOf(s.before.month)}.`;
}

/**
 * How USCIS's own dates fall over the week for this form, from the month's finished days, or null when there's too little
 * to say. It differs by form: the I-485's notices often carry a Saturday's date, and the I-140's almost never do.
 */
export function noticeDays(p: Pick<MonthPace, "form" | "days">): string | null {
  const mean = (weekday: number): number | null => {
    const of = p.days.filter((d) => !d.settling && !federalHolidayName(d.day) && new Date(`${d.day}T12:00:00Z`).getUTCDay() === weekday);
    return of.length > 1 ? of.reduce((n, d) => n + d.approved, 0) / of.length : null;
  };
  const saturday = mean(6);
  const monday = mean(1);
  if (saturday === null || monday === null || Math.max(saturday, monday) < 10) return null;
  if (saturday > monday * 1.5) return "Many notices carry a Saturday's date and few a Monday's, so the notice seems to be dated a day after the work.";
  if (saturday * 10 < monday) return `Almost no ${p.form} notice carries a weekend's date, so an empty weekend is normal.`;
  return null;
}

function daysOf(month: string): string[] {
  const next = `${shiftMonth(month, 1)}-01`;
  const out: string[] = [];
  for (let d = `${month}-01`; d < next; d = addDaysToISO(d, 1)) out.push(d);
  return out;
}

/**
 * The month every page and answer shows: the one before until this one holds PACE_MIN_WORKDAYS working days, since a
 * month's first days are a handful of cases, and the filing months USCIS is approving would go blank on every 1st.
 */
export function monthShown(doc: MonthSoFarDoc | null): MonthSoFarDoc | null {
  if (!doc?.before) return doc;
  const counted = daysOf(doc.month).filter((d) => d <= doc.to && isBusinessDay(d)).length;
  return counted >= PACE_MIN_WORKDAYS ? doc : { ...doc.before, settled: doc.settled, before: null };
}

/** The count runs to the month's last day. */
export function monthOver(p: Pick<MonthPace, "month" | "to">): boolean {
  return addDaysToISO(p.to, 1) === `${shiftMonth(p.month, 1)}-01`;
}

/** Working days in a month: weekdays that aren't federal holidays. */
export function workdaysIn(month: string): number {
  return daysOf(month).filter(isBusinessDay).length;
}

export function monthPace(doc: MonthSoFarDoc | null, form: string): MonthPace | null {
  const got = doc?.forms[form];
  if (!doc || !got) return null;
  const settledTo = settledThrough(doc);
  const days = got.days.map(([approved, denied], i) => {
    const day = addDaysToISO(`${doc.month}-01`, i);
    return { day, approved: Number(approved), denied: Number(denied), open: isBusinessDay(day), settling: day > settledTo };
  });
  const approved = days.reduce((n, d) => n + d.approved, 0);
  if (approved < PACE_MIN_APPROVED) return null;
  const settled = days.filter((d) => !d.settling);
  const done = settled.filter((d) => d.open).length;
  const soFar = settled.reduce((n, d) => n + d.approved, 0);
  const pace = done >= PACE_MIN_WORKDAYS ? soFar / done : null;
  const workdays = workdaysIn(doc.month);
  return {
    form,
    month: doc.month,
    to: doc.to,
    days,
    approved,
    denied: days.reduce((n, d) => n + d.denied, 0),
    workdays,
    perWorkday: pace === null ? null : Math.round(pace),
    projected: pace === null ? null : Math.max(approved, Math.round((soFar + pace * (workdays - done)) / 100) * 100),
    sameDays: sameDaysOf(doc, form, days),
  };
}

export interface OfficialMonth {
  month: string;
  approved: number;
  workdays: number;
}

/** USCIS's own count of a form's approvals in the newest month it has reported, every basis added, or null. */
export function officialMonth(doc: UscisMonthly | null, form: string): OfficialMonth | null {
  const month = doc?.newest;
  const lines = doc?.lines.filter((l) => l.form === form) ?? [];
  if (!month || lines.length === 0) return null;
  let approved = 0;
  for (const l of lines) {
    const n = l.points.find((p) => p.month === month)?.approved;
    // One basis missing would make the total look like a slow month.
    if (n === null || n === undefined) return null;
    approved += n;
  }
  return { month, approved, workdays: workdaysIn(month) };
}

/** How many of the newest filing months are drawn one by one; the rest are one bar. */
export const FILED_BARS = 18;

export interface WhoseTurn {
  /** Newest first. */
  months: { month: string; approved: number; share: string }[];
  /** Cases filed before the oldest month drawn. */
  older: { before: string; approved: number; share: string } | null;
  /** Half the approved cases were filed in this month or later. */
  half: string;
  busiest: { month: string; share: string };
  /** Approved more than a year after the month they were filed. */
  overAYear: { approved: number; share: string };
  counted: number;
}

/** The id of the page's section on it, so a link can land there. */
export const WHOSE_TURN_ID = "whose-turn";

/** Which filing months the month's approvals came from. */
export function whoseTurn(doc: MonthSoFarDoc | null, form: string): WhoseTurn | null {
  const filed = Object.entries(doc?.forms[form]?.filed ?? {})
    .map(([month, n]) => ({ month, approved: Number(n) }))
    .sort((a, b) => b.month.localeCompare(a.month));
  const counted = filed.reduce((n, f) => n + f.approved, 0);
  if (!doc || counted < PACE_MIN_APPROVED) return null;
  const share = (n: number) => formatShareOf(n, counted);
  let seen = 0;
  const half = filed.find((f) => (seen += f.approved) * 2 >= counted)!.month;
  const oldest = shiftMonth(doc.month, -(FILED_BARS - 1));
  const drawn = filed.filter((f) => f.month >= oldest);
  const before = filed.filter((f) => f.month < oldest).reduce((n, f) => n + f.approved, 0);
  const yearAgo = shiftMonth(doc.month, -12);
  const over = filed.filter((f) => f.month < yearAgo).reduce((n, f) => n + f.approved, 0);
  const busiest = filed.reduce((a, b) => (b.approved > a.approved ? b : a));
  return {
    months: drawn.map((f) => ({ ...f, share: share(f.approved) })),
    older: before > 0 ? { before: oldest, approved: before, share: share(before) } : null,
    half,
    busiest: { month: busiest.month, share: share(busiest.approved) },
    overAYear: { approved: over, share: share(over) },
    counted,
  };
}

/** The answer: "USCIS approved at least 24,346 I-485s from December 1 to December 21, 2026." */
export function paceSentence(p: Pick<MonthPace, "form" | "month" | "approved">, through: string): string {
  return `USCIS approved at least ${formatInt(p.approved)} ${p.form}s in ${monthYear(p.month)}, counted through ${through}.`;
}

/** Whose turn it is, in a sentence. */
export function turnSentence(t: WhoseTurn): string {
  return `Half of them were filed in ${monthYear(t.half)} or later. ${t.overAYear.share} had waited more than a year.`;
}

/** Rows a picture holds and still reads at the width of a phone; the rest join the one bar for everything older. */
const PICTURE_MONTHS = 13;

/**
 * The section's answer for a group chat: the line to paste, and the picture of its bars. A form with premium
 * processing says its bars hold both kinds, or its newest months would read as how fast a regular case goes.
 */
export function turnShare(pace: MonthPace, t: WhoseTurn, address: string, premium: boolean): { line: string; picture: BarsSpec } {
  const last = t.months.reduce((at, m, i) => (m.approved / t.counted >= 0.01 ? i : at), 0);
  const shown = t.months.slice(0, Math.min(PICTURE_MONTHS, last + 1));
  const older = t.counted - shown.reduce((n, m) => n + m.approved, 0);
  const through = longDate(pace.to) ?? pace.to;
  const both = premium ? " Premium and regular cases are counted together." : "";
  return {
    line: `USCIS approved at least ${formatInt(pace.approved)} ${pace.form}s in ${monthYear(pace.month)}, counted through ${through}. ${turnSentence(t)}${both} Find your filing month: ${address}`,
    picture: {
      kind: "bars",
      title: `Which ${pace.form}s is USCIS approving now?`,
      lead: { value: formatInt(pace.approved), rest: `approved so far in ${monthYear(pace.month)}, by month filed` },
      rows: [
        ...shown.map((m) => ({ label: monthYear(m.month) ?? m.month, value: m.approved, text: m.share.replace("under ", "<") })),
        ...(older > 0 ? [{ label: `Before ${monthYear(shown[shown.length - 1]!.month)}`, value: older, text: formatShareOf(older, t.counted), older: true as const }] : []),
      ],
      note: `Every kind of ${pace.form} we check, ${BOTH_NUMBERS}, by the date on USCIS's notice, through ${through}. Shares of the ${formatInt(t.counted)} with a known filing month.${both}`,
    },
  };
}

/** What a saved case needs of its form's month so far (/api/step-estimates sends it; the case's own month stays in the page). */
export interface CaseMonth {
  form: string;
  month: string;
  to: string;
  approved: number;
  /** Half the approved cases were filed in this month or later. */
  half: string;
  filed: Record<string, number>;
}

export function caseMonth(doc: MonthSoFarDoc | null, form: string): CaseMonth | null {
  const pace = monthPace(doc, form);
  const turn = whoseTurn(doc, form);
  return pace && turn ? { form, month: pace.month, to: pace.to, approved: pace.approved, half: turn.half, filed: doc!.forms[form]!.filed } : null;
}

/** The month so far beside a case: how many were approved, and how many of them were filed the same month as this one. */
export function caseMonthSentence(m: CaseMonth, filedOn: string | null | undefined): string {
  const total = `USCIS approved at least ${formatInt(m.approved)} ${m.form}s in ${monthYear(m.month)}, counted through the ${ordinal(Number(m.to.slice(8)))}.`;
  const month = filedOn?.slice(0, 7);
  const same = month ? Number(m.filed[month] ?? 0) : 0;
  if (!month || same === 0) return `${total} Half of them were filed in ${monthYear(m.half)} or later.`;
  return `${total} At least ${formatInt(same)} ${same === 1 ? "was" : "were"} filed in ${monthYear(month)}, the month this case was filed.`;
}
