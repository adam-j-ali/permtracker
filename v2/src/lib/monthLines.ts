/**
 * How a filing month empties out ('uscis_month_lines', written nightly by scripts/lib_month_lines.py): of the cases
 * filed in a month, how many were still waiting at the end of each finished week. What happened to the cases we check,
 * never a forecast for one of them.
 */
import { formatInt, lowerFirst } from "@convex/lib/format";
import { longDate, monthYear, shiftMonth } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import { daysBetween } from "@convex/lib/time";
import { marginOf, marginPoints, meetsFloor } from "@/lib/floors";

/** [the month filed, its cases, how many were open at each week's end (null before the month ended)] */
export type MonthLineRow = [string, number, (number | null)[]];
export interface MonthLinesDoc {
  /** The Sundays that end each week, oldest first. */
  weeks: string[];
  forms: Record<string, MonthLineRow[]>;
}

/** One form's months, oldest first, as its page hands them to the browser. */
export interface FormMonthLines {
  form: string;
  weeks: string[];
  rows: MonthLineRow[];
}

/** The filing months a reader picks from; the ones before them are drawn as the year earlier. */
const PICK_MONTHS = 24;
/** The month a page opens on has at least this many cases, when one does. */
const OPENING_CASES = 100;
/** "A month ago" is four finished weeks back. */
const MONTH_BACK = 4;

export function monthLinesOf(doc: MonthLinesDoc | null, form: string): FormMonthLines | null {
  const rows = (doc?.forms[form] ?? []).filter((r) => meetsFloor("share", r[1]));
  return doc && rows.length > 0 ? { form, weeks: doc.weeks, rows } : null;
}

/** The months offered, newest first. */
export function pickMonths(lines: FormMonthLines): string[] {
  const newest = lines.rows.at(-1)![0];
  const oldest = shiftMonth(newest, 1 - PICK_MONTHS);
  return lines.rows.flatMap(([m]) => (m >= oldest ? [m] : [])).reverse();
}

const newestShare = ([, cases, line]: MonthLineRow) => (line.at(-1) ?? 0) / cases;

/** The month drawn before anyone picks: the one nearest half decided, where the most is happening. */
export function openingMonth(lines: FormMonthLines): string {
  const offered = new Set(pickMonths(lines));
  const rows = lines.rows.filter((r) => offered.has(r[0]));
  const held = rows.filter((r) => r[1] >= OPENING_CASES);
  return (held.length > 0 ? held : rows).reduce((a, b) => (Math.abs(newestShare(b) - 0.5) <= Math.abs(newestShare(a) - 0.5) ? b : a))[0];
}

export const per100 = (open: number, cases: number) => Math.round((100 * open) / cases);

/** "61 of 100", never a clean 0 or 100 the counts don't have. */
function of100(open: number, cases: number): string {
  const n = per100(open, cases);
  if (n === 0 && open > 0) return "Fewer than 1 of 100";
  if (n === 100 && open < cases) return "More than 99 of 100";
  return `${n} of 100`;
}

export interface MonthLine {
  month: string;
  headline: string;
  /** What the headline counts and the day it stands on. */
  basis: string;
  /** The month a year earlier, or null where it isn't held. */
  before: { month: string; line: string } | null;
  points: { week: string; now: number | null; before: number | null }[];
}

/** A filing month's line and words, or null when the form's months don't hold it. */
export function monthLine(lines: FormMonthLines, month: string): MonthLine | null {
  const row = lines.rows.find((r) => r[0] === month);
  const open = row?.[2].at(-1);
  if (!row || open === null || open === undefined) return null;
  const [, cases, line] = row;
  const last = lines.weeks.length - 1;
  const filed = monthYear(month)!;
  const earlier = lines.rows.find((r) => r[0] === shiftMonth(month, -12));
  const asOf = lines.weeks[last]!;
  return {
    month,
    headline: `${of100(open, cases)} filed in ${filed} ${open === cases ? "are all" : "are"} still waiting${moved(lines, row)}.`,
    basis: `Counted from ${formatInt(cases)} ${withIoeNumbers(`${lines.form}s`)}, as of ${longDate(asOf)}. The share still open is ${marginOf(Math.ceil(marginPoints(open, cases)!))} in 100.`,
    before: earlier ? { month: earlier[0], line: `Of those filed a year earlier, in ${monthYear(earlier[0])}, it's ${lowerFirst(of100(earlier[2].at(-1) ?? 0, earlier[1]))}.` } : null,
    points: lines.weeks.map((week, i) => ({
      week,
      now: line[i] == null ? null : per100(line[i], cases),
      before: earlier?.[2][i] == null ? null : per100(earlier[2][i], earlier[1]),
    })),
  };
}


/** ", 4 fewer than a month ago": against four weeks back, or the oldest week held until there are four. */
function moved(lines: FormMonthLines, [, cases, line]: MonthLineRow): string {
  const last = line.length - 1;
  const now = line[last]!;
  const from = Math.max(last - MONTH_BACK, line.findIndex((k) => k !== null));
  const n = per100(now, cases);
  // A share told as "fewer than 1" or "more than 99" has no whole number to take a difference from, and "all" needs none.
  if (from >= last || now === cases || (n === 0 && now > 0) || (n === 100 && now < cases)) return "";
  const weeks = daysBetween(lines.weeks[from]!, lines.weeks[last]!) / 7;
  const ago = weeks === MONTH_BACK ? "a month ago" : weeks === 1 ? "a week ago" : `${weeks} weeks ago`;
  const fell = per100(line[from]!, cases) - n;
  if (fell === 0) return `, about the same as ${ago}`;
  return `, ${Math.abs(fell)} ${fell > 0 ? "fewer" : "more"} than ${ago}`;
}
