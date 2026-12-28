/**
 * Periods for every board, list and comparison (U1, Dec 2026): a day, a week, a month, a quarter, a federal fiscal
 * year, a calendar year or any range, as plain "YYYY-MM-DD" text, ends inclusive.
 *
 * OWNS: which period a day falls in, stepping periods, the same period a year earlier, listing the periods a range
 * covers, naming a period in words, and the SQL that groups a date column by period start. The SQL and periodOf
 * agree on every day (periods.test.ts checks six years against SQLite). Months, fiscal years and day arithmetic come
 * from the shared rules (convex/lib/months.ts, convex/lib/time.ts); nothing here builds a local-time Date.
 */

import { fiscalYearOf, monthIndex, monthFromIndex, MONTH_ABBR, shortDate } from "@convex/lib/months";
import { dayFromNumber, dayNumber } from "@/lib/time";

export const GRAINS = ["day", "week", "month", "quarter", "fy", "year"] as const;
export type Grain = (typeof GRAINS)[number];

export interface Period {
  grain: Grain | "range";
  start: string;
  /** The last day the period holds. */
  end: string;
}

/** The most periods one chart or comparison lays out: about 27 years of months, or most of three years of days. */
export const MAX_PERIODS = 1000;

/** The days of bars a day or a week view opens on when no range is set: the whole record would be too many to draw. */
export const DEFAULT_WINDOW_DAYS: Partial<Record<Grain, number>> = { day: 90, week: 730 };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** True for a "YYYY-MM-DD" day that exists: Feb 29 only in a leap year, no 31st in a 30-day month. */
function isRealDay(day: string): boolean {
  const n = DAY_RE.test(day) ? dayNumber(day) : Number.NaN;
  return Number.isFinite(n) && dayFromNumber(n) === day;
}

function realDay(day: string): string {
  if (!isRealDay(day)) throw new Error(`"${day}" isn't a real day`);
  return day;
}

const addDays = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const lastDayOfMonth = (ym: string) => addDays(`${monthFromIndex(monthIndex(ym) + 1)}-01`, -1);

/** The period of `grain` holding `day`. */
export function periodOf(day: string, grain: Grain): Period {
  realDay(day);
  const ym = day.slice(0, 7);
  switch (grain) {
    case "day":
      return { grain, start: day, end: day };
    case "week": {
      // Monday first. 1970-01-01 (day number 0) was a Thursday, so a Monday's day number is 4 more than a multiple of 7.
      const n = dayNumber(day);
      const monday = n - ((((n - 4) % 7) + 7) % 7);
      return { grain, start: dayFromNumber(monday), end: dayFromNumber(monday + 6) };
    }
    case "month":
      return { grain, start: `${ym}-01`, end: lastDayOfMonth(ym) };
    case "quarter": {
      const i = monthIndex(ym);
      const first = i - (i % 3);
      return { grain, start: `${monthFromIndex(first)}-01`, end: lastDayOfMonth(monthFromIndex(first + 2)) };
    }
    case "fy": {
      const fy = fiscalYearOf(day);
      return { grain, start: `${fy - 1}-10-01`, end: `${fy}-09-30` };
    }
    case "year":
      return { grain, start: `${day.slice(0, 4)}-01-01`, end: `${day.slice(0, 4)}-12-31` };
    default:
      throw new Error(`"${String(grain)}" isn't a period this search knows`);
  }
}

/** The period `n` steps later (negative: earlier). A range steps by its own length, so the two touch. */
export function shiftPeriod(p: Period, n: number): Period {
  if (p.grain === "range") {
    const len = dayNumber(p.end) - dayNumber(p.start) + 1;
    return { grain: "range", start: addDays(p.start, n * len), end: addDays(p.end, n * len) };
  }
  switch (p.grain) {
    case "day":
      return periodOf(addDays(p.start, n), "day");
    case "week":
      return periodOf(addDays(p.start, 7 * n), "week");
    case "month":
      return periodOf(`${monthFromIndex(monthIndex(p.start) + n)}-01`, "month");
    case "quarter":
      return periodOf(`${monthFromIndex(monthIndex(p.start) + 3 * n)}-01`, "quarter");
    case "fy":
    case "year":
      return periodOf(`${Number(p.start.slice(0, 4)) + n}${p.start.slice(4)}`, p.grain);
  }
}

/** A day a calendar year earlier; Feb 29 becomes Feb 28. */
function yearEarlier(day: string): string {
  const [y, m, d] = [Number(day.slice(0, 4)) - 1, day.slice(5, 7), day.slice(8, 10)];
  const candidate = `${y}-${m}-${d}`;
  return isRealDay(candidate) ? candidate : `${y}-02-28`;
}

/** The same period a year earlier: a week goes back 52 weeks (so it's still Monday to Sunday), the rest a calendar year. */
export function sameTimeLastYear(p: Period): Period {
  if (p.grain === "range") return { grain: "range", start: yearEarlier(p.start), end: yearEarlier(p.end) };
  if (p.grain === "week") return shiftPeriod(p, -52);
  if (p.grain === "day") return periodOf(yearEarlier(p.start), "day");
  return shiftPeriod(p, p.grain === "month" ? -12 : p.grain === "quarter" ? -4 : -1);
}

/** Every period of `grain` from the one holding `a` to the one holding `b`, in order; either end may come first. */
export function periodsCovering(a: string, b: string, grain: Grain): Period[] {
  const [from, to] = realDay(a) <= realDay(b) ? [a, b] : [b, a];
  const out: Period[] = [];
  for (let p = periodOf(from, grain); p.start <= to; p = shiftPeriod(p, 1)) {
    if (out.length >= MAX_PERIODS) {
      throw new Error(`${from} to ${to} by ${grain} is more than ${MAX_PERIODS} periods: pick a longer period`);
    }
    out.push(p);
  }
  return out;
}

const monthName = (day: string) => MONTH_ABBR[Number(day.slice(5, 7)) - 1]!;

/** A period in words: "Dec 1, 2026", "Week of Nov 30, 2026", "Dec 2026", "Oct to Dec 2026", "FY2027", "2026". */
export function periodLabel(p: Period): string {
  switch (p.grain) {
    case "day":
      return shortDate(p.start)!;
    case "week":
      return `Week of ${shortDate(p.start)}`;
    case "month":
      return `${monthName(p.start)} ${p.start.slice(0, 4)}`;
    case "quarter":
      return `${monthName(p.start)} to ${monthName(p.end)} ${p.end.slice(0, 4)}`;
    case "fy":
      return `FY${p.end.slice(0, 4)}`;
    case "year":
      return p.start.slice(0, 4);
    case "range": {
      const sameYear = p.start.slice(0, 4) === p.end.slice(0, 4);
      const startText = sameYear ? `${monthName(p.start)} ${Number(p.start.slice(8))}` : shortDate(p.start);
      return `${startText} to ${shortDate(p.end)}`;
    }
  }
}

/** True for the period holding today: its counts are still growing, and every chart says so. */
export function isCurrent(p: Period, today: string): boolean {
  return p.start <= today && today <= p.end;
}

const COLUMN_RE = /^[a-z_][a-z0-9_]*$/;

/**
 * The SQLite expression for the start day of the `grain` period holding `column`'s date, the same day periodOf gives.
 * `column` must be a bare column name: it is written into the statement, so nothing from a request may reach it.
 */
export function bucketSql(grain: Grain, column: string): string {
  if (!COLUMN_RE.test(column)) throw new Error(`"${column}" isn't a column name`);
  const c = column;
  const month = `CAST(substr(${c}, 6, 2) AS INTEGER)`;
  switch (grain) {
    case "day":
      return c;
    case "week":
      return `date(${c}, '-' || ((CAST(strftime('%w', ${c}) AS INTEGER) + 6) % 7) || ' days')`;
    case "month":
      return `substr(${c}, 1, 7) || '-01'`;
    case "quarter":
      return `substr(${c}, 1, 5) || printf('%02d', ((${month} - 1) / 3) * 3 + 1) || '-01'`;
    case "fy":
      return `CASE WHEN ${month} >= 10 THEN substr(${c}, 1, 4) || '-10-01' ELSE printf('%04d', CAST(substr(${c}, 1, 4) AS INTEGER) - 1) || '-10-01' END`;
    case "year":
      return `substr(${c}, 1, 4) || '-01-01'`;
    default:
      throw new Error(`"${String(grain)}" isn't a period this search knows`);
  }
}
