import { ISO_DATE_REGEX } from "@convex/lib/dateValidation";
import { boundEnd, boundStart, longDate, monthFromIndex, monthIndex, monthYear } from "@convex/lib/months";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

/**
 * The time frame a reader picks for a figure: the last so many months, one month, their own first and last day, or all
 * of it. One rule for every section and the API, so "the last 6 months" is the same days everywhere, and the address
 * holds the pick (`time=3`, `time=2026-11`, `time=2026-07-01..2026-09-30`, `time=all`).
 */
export type TimeFrame =
  | { kind: "last"; months: LastMonths }
  | { kind: "month"; month: string }
  | { kind: "range"; from: string; to: string }
  | { kind: "all" };

/** The spans offered, in months, each with its days: the hourly build's own 6 and 12 months are 183 and 365. */
const LAST_DAYS = { 1: 31, 2: 62, 3: 92, 6: 183, 12: 365 } as const;
export type LastMonths = keyof typeof LAST_DAYS;
export const LAST_MONTHS: readonly LastMonths[] = [1, 2, 3, 6, 12];

/** The frame a stored figure covers before a reader picks: the last 12 months (STANDING_FRAME in lib_reported_summary.py). */
export const STANDING_FRAME: TimeFrame = { kind: "last", months: 12 };

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
function realDay(d: string): boolean {
  const n = ISO_DATE_REGEX.test(d) ? dayNumber(d) : NaN;
  return Number.isFinite(n) && dayFromNumber(n) === d;
}

/** The pick an address or a request holds; null for anything that isn't one, a reversed range included. */
export function parseTimeFrame(value: string | null | undefined): TimeFrame | null {
  const v = (value ?? "").trim();
  if (v === "all") return { kind: "all" };
  const last = LAST_MONTHS.find((m) => String(m) === v);
  if (last) return { kind: "last", months: last };
  if (MONTH.test(v)) return { kind: "month", month: v };
  const [from, to, more] = v.split("..");
  if (from && to && more === undefined && realDay(from) && realDay(to) && from <= to) return { kind: "range", from, to };
  return null;
}

/** The pick as an address holds it. */
export function timeFrameKey(f: TimeFrame): string {
  if (f.kind === "last") return String(f.months);
  if (f.kind === "month") return f.month;
  if (f.kind === "range") return `${f.from}..${f.to}`;
  return "all";
}

/** The first and last day a pick covers, today included, never past today. `earliest` is the data's first day. */
export function timeFrameDays(f: TimeFrame, today: string, earliest: string): { from: string; to: string } {
  if (f.kind === "last") return { from: dayFromNumber(dayNumber(today) - LAST_DAYS[f.months] + 1), to: today };
  if (f.kind === "all") return { from: earliest, to: today };
  const [from, to] = f.kind === "month" ? [boundStart(f.month), dayFromNumber(dayNumber(boundEnd(f.month)) - 1)] : [f.from, f.to];
  return { from, to: to > today ? today : to };
}

/** "in the last 6 months", "in November 2026", "from July 1, 2026 to September 30, 2026", "at any time". */
export function timeFrameWords(f: TimeFrame): string {
  if (f.kind === "last") return f.months === 1 ? "in the last month" : `in the last ${f.months} months`;
  if (f.kind === "month") return `in ${monthYear(f.month) ?? f.month}`;
  if (f.kind === "range") return f.from === f.to ? `on ${longDate(f.from)}` : `from ${longDate(f.from)} to ${longDate(f.to)}`;
  return "at any time";
}

/**
 * A pick over figures held by the month (`YYYY-MM`, oldest `first` to newest `newest`): the last N are the N newest
 * months held, a day range counts every month it touches, and nothing falls outside what's held.
 */
export function timeFrameMonths(f: TimeFrame, newest: string, first: string): { from: string; to: string } {
  if (f.kind === "all") return { from: first, to: newest };
  const [from, to] =
    f.kind === "last"
      ? [monthFromIndex(monthIndex(newest) - f.months + 1), newest]
      : f.kind === "month"
        ? [f.month, f.month]
        : [f.from.slice(0, 7), f.to.slice(0, 7)];
  const held = (m: string) => (m < first ? first : m > newest ? newest : m);
  return { from: held(from), to: held(to) };
}

/** "in September 2026", "from October 2025 to September 2026": the months a figure covers, named. */
export function monthSpanWords({ from, to }: { from: string; to: string }): string {
  return from === to ? `in ${monthYear(from) ?? from}` : `from ${monthYear(from) ?? from} to ${monthYear(to) ?? to}`;
}
