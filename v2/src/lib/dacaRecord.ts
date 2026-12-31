/**
 * What became of the I-821Ds USCIS received each week, and which filing months each week's approvals came from
 * (`records` in 'uscis_weekly_waits', written by scripts/lib_weekly_waits.py while the form passes its test). One place
 * for the rules and the words, so /daca, the API and the assistant say the same.
 *
 * A record, never a forecast. Four ways of giving a date were tried on every week since January 2024, and none held:
 * USCIS works recent and old filings in the same week, and which ones changes without notice.
 */
import { formatInt, formatShareOf } from "@convex/lib/format";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { longDate, monthYear } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";
import { FLOORS, marginPoints, marginWords } from "@/lib/floors";

/** [the week's Monday, filed, approved, ended another way, median days of the approved, approved within each step] */
export type FiledWeek = [string, number, number, number, number | null, number[]];
/** [filing month, approvals, the median days they had waited] */
export type FilingMonth = [string, number, number];

export interface FilingRecord {
  /** The last day an approval is counted to. */
  to: string;
  /** Days between two counts of `FiledWeek`'s last list: within 15 days, 30, 45. */
  step: number;
  filed: FiledWeek[];
  /** The same by whole filing month, its first day in the Monday's place. */
  filed_months: FiledWeek[];
  /** {the approval week's Monday: [every approval with a filing month, its months with enough to print]} */
  months: Record<string, [number, FilingMonth[]]>;
  /** [fiscal year, quarter, our approvals, USCIS's, our typical months, USCIS's], newest first; absent before Dec 31 2026. */
  quarters?: [number, number, number, number, number, number | null][];
}

/** How far our typical wait has been from USCIS's own over the newest year, or null when nothing compares. */
export function besideUscis(r: FilingRecord): string | null {
  const apart = (r.quarters ?? []).slice(0, 4).flatMap(([, , , , ours, theirs]) => (theirs === null ? [] : [Math.abs(ours - theirs)]));
  if (apart.length < 4) return null;
  const most = Math.round(Math.max(...apart) * 10) / 10;
  return `In each of the last four quarters USCIS has reported, our typical wait was ${most === 0 ? "the same as" : `within ${most} months of`} USCIS's own.`;
}

const day = (iso: string) => longDate(iso) ?? iso;
const month = (m: string) => monthYear(m) ?? m;

/* Which filings a week's approvals came from. */

export interface ApprovedMonths {
  week: string;
  total: number;
  months: FilingMonth[];
}

export function approvedMonths(r: FilingRecord, monday: string | null): ApprovedMonths | null {
  const weeks = Object.keys(r.months).sort();
  const week = monday && r.months[monday] ? monday : weeks.at(-1);
  if (!week) return null;
  const [total, months] = r.months[week]!;
  return { week, total, months };
}

/** The two largest filing months of a week, in one sentence, the newer filed first. */
export function largestMonths({ week, total, months }: ApprovedMonths): string {
  const said = ([m, n, wait]: FilingMonth) => `${month(m)} (${formatShareOf(n, total)}, half within ${formatInt(wait)} days)`;
  const top = [...months].sort((a, b) => b[1] - a[1]).slice(0, 2).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const lead = `In the week of ${day(week)}, USCIS approved I-821Ds from ${months.length === 1 ? "one filing month" : `${months.length} filing months`}.`;
  if (top.length === 0) return `We couldn't date the filings behind the approvals of the week of ${day(week)}.`;
  return top.length === 1 ? `${lead} Most were filed in ${said(top[0]!)}.` : `${lead} The two largest groups were filed in ${said(top[0]!)} and ${said(top[1]!)}.`;
}

/* The week the reader filed. */

export type FiledAnswer = { kind: "before"; first: string } | { kind: "after"; newest: string } | { kind: "few"; month: FiledWeek | null } | { kind: "week"; week: FiledWeek };

export function filedOn(r: FilingRecord, filed: string): FiledAnswer | null {
  const first = r.filed[0];
  const newest = r.filed.at(-1);
  if (!first || !newest) return null;
  if (filed < first[0]) return { kind: "before", first: first[0] };
  if (filed > addDaysToISO(newest[0], 6)) return { kind: "after", newest: newest[0] };
  const week = r.filed.find((w) => filed >= w[0] && filed <= addDaysToISO(w[0], 6));
  return week ? { kind: "week", week } : { kind: "few", month: r.filed_months.find((m) => m[0].slice(0, 7) === filed.slice(0, 7)) ?? null };
}

/** What the page says for the day typed, one sentence each. */
export function filedLines(r: FilingRecord, got: FiledAnswer): string[] {
  if (got.kind === "before") return [`Our figures start with requests USCIS received in the week of ${day(got.first)}.`];
  if (got.kind === "after") return [`That's newer than our last whole week of filings, the week of ${day(got.newest)}.`];
  if (got.kind === "few") return [`We checked fewer than ${FLOORS.share.min} requests USCIS received that week, too few to say.`];
  return rowLines(r, got.week, `the week of ${day(got.week[0])}`, addDaysToISO(got.week[0], 6));
}

/** The same for a whole filing month, offered when the reader's week has too few. */
export const filedMonthLines = (r: FilingRecord, row: FiledWeek): string[] => rowLines(r, row, month(row[0].slice(0, 7)), lastDayOfMonth(row[0]));

const lastDayOfMonth = (first: string) => addDaysToISO(`${addDaysToISO(first, 31).slice(0, 7)}-01`, -1);

function rowLines(r: FilingRecord, [first, filed, approved, ended, median]: FiledWeek, when: string, last: string): string[] {
  const waiting = filed - approved - ended;
  const stillWaited = waiting > 0 ? ` The ones still waiting had waited ${formatInt(daysBetween(last, r.to))} to ${formatInt(daysBetween(first, r.to))} days.` : "";
  return [
    `We checked ${formatInt(filed)} requests USCIS received in ${when}. By ${day(r.to)}, ${formatInt(approved)} (${formatShareOf(approved, filed)}) were approved and ${formatInt(waiting)} (${formatShareOf(waiting, filed)}) were still waiting. The approved share is ${marginWords(marginPoints(approved, filed)!)}.`,
    ...(median !== null ? [`Half of the approved ones took ${formatInt(median)} days or less.${stillWaited}`] : []),
  ];
}

/* Before filing: how recent filings did in the days a reader has left. */

export interface WithinDays {
  from: string;
  to: string;
  days: number;
  filed: number;
  approved: number;
}

const POOL = 4;

/**
 * Of the four newest filing weeks that have had `days` days, how many were approved within them. `days` is rounded down
 * to a step, so the share is never more than those days gave. Null under one step, past what any week has had, or
 * when a week between them is missing: the dates printed must be the weeks counted.
 */
export function approvedWithin(r: FilingRecord, days: number): WithinDays | null {
  const at = Math.floor(days / r.step) - 1;
  const had = at < 0 ? [] : r.filed.filter((w) => w[5].length > at).slice(-POOL);
  if (had.length < POOL || daysBetween(had[0]![0], had.at(-1)![0]) !== 7 * (POOL - 1)) return null;
  return {
    from: had[0]![0],
    to: addDaysToISO(had.at(-1)![0], 6),
    days: (at + 1) * r.step,
    filed: had.reduce((n, w) => n + w[1], 0),
    approved: had.reduce((n, w) => n + w[5][at]!, 0),
  };
}

/** "Of the 7,900 requests we checked that USCIS received from July 6 to August 2, 2026, 3,239 (41%) were approved within 120 days." */
export function withinLine(w: WithinDays): string {
  return `Of the ${formatInt(w.filed)} requests we checked that USCIS received from ${day(w.from)} to ${day(w.to)}, ${formatInt(w.approved)} (${formatShareOf(w.approved, w.filed)}) were approved within ${w.days} days.`;
}

/** Why no date is given, with what the test found. Typed from the backtest of the day it names. */
export const NO_FORECAST = "We don't predict your approval date.";
export const NO_FORECAST_TEST =
  "We tested four ways of doing it on every week since January 2024: a range meant to hold for 8 in 10 people held for fewer than 6 in 10 of those who filed in the second half of 2025 (tested December 24, 2026).";

/** What the status page can't tell apart, and what that does to the counts. */
export const FIRST_REQUESTS =
  "USCIS's Case Status page doesn't say whether a request is a first one or a renewal. USCIS says it isn't processing first requests, so one we checked counts among those still waiting.";
