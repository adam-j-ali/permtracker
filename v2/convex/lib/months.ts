/**
 * The month names, once. Convex-safe and browser-safe, so the site, the
 * emails and the backend all spell a month from the same list.
 */
import { dayNumber, daysBetween } from "./time";

/** A month as every URL, form, table and query here writes it: `2026-03`, months 01 to 12 only. */
export const ISO_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Shift a `YYYY-MM` by whole months, in integer arithmetic only. Never builds a
 * Date: one made with `Date.UTC` and shown through a local-time formatter moves
 * a month back everywhere west of UTC, which shipped a prevailing-wage estimate
 * a month early until a test caught it.
 */
export function shiftMonth(month: string, delta: number): string {
  return monthFromIndex(monthIndex(month) + delta);
}

/** A filing bound as the searches take it: a whole month (`2026-03`) or one day (`2026-03-05`). */
export const MONTH_OR_DAY_RE = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;

/** The first day a month-or-day bound includes: the month's first, or the day itself. */
export function boundStart(bound: string): string {
  return bound.length === 7 ? `${bound}-01` : bound;
}

/**
 * The first day AFTER a month-or-day bound, for a half-open range (`>= start AND < end`): the next month's first
 * day, or the next day. The day is stepped in UTC from its own text, so no reader's time zone moves it.
 */
export function boundEnd(bound: string): string {
  if (bound.length === 7) return `${shiftMonth(bound, 1)}-01`;
  const [y, m, d] = bound.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/**
 * Whether `iso` can be shown counted from `anchor` on `today`: it would be past even had the anchor been its month's last
 * day. Every public timeline row asks it before a step shows, so a step's first showing never dates the anchor.
 */
export const countable = (anchor: string, iso: string, today: string): boolean =>
  dayNumber(boundEnd(anchor.slice(0, 7))) - 1 + dayNumber(iso) - dayNumber(anchor) <= dayNumber(today);

/** A month as a whole number, so months subtract: `2026-01` less `2025-12` is 1. Reads any ISO date's month. */
export function monthIndex(iso: string): number {
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
}

/** The `YYYY-MM` a `monthIndex` stands for. */
export function monthFromIndex(i: number): string {
  const year = Math.floor(i / 12);
  return `${year}-${String(i - year * 12 + 1).padStart(2, "0")}`;
}

/** The federal fiscal year starts in October: FY2026 runs October 2025 to September 2026. */
export const FY_START_MONTH = 10;

/** The federal fiscal year a `YYYY-MM` or an ISO date falls in. */
export function fiscalYearOf(iso: string): number {
  const year = Number(iso.slice(0, 4));
  return Number(iso.slice(5, 7)) >= FY_START_MONTH ? year + 1 : year;
}

/** The months a fiscal year spans, first and last: FY2026 is 2025-10 to 2026-09. */
export function fiscalYearSpan(fy: number): { from: string; to: string } {
  return { from: shiftMonth(`${fy - 1}-${FY_START_MONTH}`, 0), to: shiftMonth(`${fy}-${FY_START_MONTH}`, -1) };
}

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

/** The three-letter forms, for axis labels, table cells and tight columns. */
export const MONTH_ABBR = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const;

const DAY = /^(\d{4})-(\d{2})-(\d{2})/;
const MONTH = /^(\d{4})-(\d{2})$/;

/**
 * "2026-09-11" (or a timestamp that starts with it) to "September 11, 2026".
 * Plain string work, no time zone: a date DOL printed is the same day for
 * every reader, and the server and the browser render the same text.
 * Null for anything that isn't a date.
 */
export function longDate(iso: string | null | undefined): string | null {
  const m = iso ? DAY.exec(iso) : null;
  const name = m ? MONTH_NAMES[Number(m[2]) - 1] : undefined;
  return m && name ? `${name} ${Number(m[3])}, ${m[1]}` : null;
}

/** The days of the week, Sunday first as `getUTCDay` counts them. */
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** "2026-10-28" to "Wednesday"; null for anything else. */
export function weekdayName(iso: string | null | undefined): string | null {
  const m = iso ? DAY.exec(iso) : null;
  return m ? WEEKDAY_NAMES[new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay()]! : null;
}

/** "2026-09-11" to "Sep 11, 2026", for table cells; null for anything else. */
export function shortDate(iso: string | null | undefined): string | null {
  const m = iso ? DAY.exec(iso) : null;
  const name = m ? MONTH_ABBR[Number(m[2]) - 1] : undefined;
  return m && name ? `${name} ${Number(m[3])}, ${m[1]}` : null;
}

/** "2026-09-11" to "Sep 11", for a chart tick or a date in this year's run; null for anything else. */
export function monthDay(iso: string | null | undefined): string | null {
  const m = iso ? DAY.exec(iso) : null;
  const name = m ? MONTH_ABBR[Number(m[2]) - 1] : undefined;
  return m && name ? `${name} ${Number(m[3])}` : null;
}

/**
 * How a chart names the days along its foot: "Aug 19" while they stay inside a year, "8/19/24" once the first and last
 * are a year or more apart, where a month and day alone would name two of them.
 */
export function dayTicks(days: readonly string[]): (iso: string) => string {
  const sorted = [...days].sort();
  const long = sorted.length > 1 && daysBetween(sorted[0]!, sorted[sorted.length - 1]!) >= 364;
  return (iso) => {
    const said = monthDay(iso);
    if (!said || !long) return said ?? iso;
    const [y, m, d] = iso.split("-");
    return `${Number(m)}/${Number(d)}/${y!.slice(2)}`;
  };
}

/** "2026-09" to "September 2026"; null for anything else. */
export function monthYear(ym: string | null | undefined): string | null {
  const m = ym ? MONTH.exec(ym) : null;
  const name = m ? MONTH_NAMES[Number(m[2]) - 1] : undefined;
  return m && name ? `${name} ${m[1]}` : null;
}

/**
 * "2025-06" to "Jun ’25", for a chart tick where a full year won't fit. The
 * apostrophe is the point: "Jun 25" reads as the 25th of June. Takes any ISO
 * date's month; null for anything else.
 */
export function monthTick(iso: string | null | undefined): string | null {
  const m = iso ? /^(\d{4})-(\d{2})/.exec(iso) : null;
  const name = m ? MONTH_ABBR[Number(m[2]) - 1] : undefined;
  return m && name ? `${name} \u2019${m[1]!.slice(2)}` : null;
}


/** "2026-09" (or any ISO date's month) to "September 2026". For a month known to be one; `monthYear` answers null. */
export const monthWords = (month: string): string => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** `monthWords`, showing what it was given where the month isn't one of the twelve. */
export function monthLabel(ym: string): string {
  const n = Number(ym.slice(5, 7));
  return `${MONTH_NAMES[n - 1] ?? ym} ${ym.slice(0, 4)}`;
}

/** "2026-09-11" to "September 11". For a day known to be one. */
export const monthDayWords = (iso: string): string => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;

/** "2026-09-11" to "Sep 11". For a day known to be one; `monthDay` answers null. */
export const monthDayShort = (day: string): string => `${MONTH_ABBR[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;

/** Whole months from one month (or day) to another: 2025-12 to 2026-01 is 1. */
export function monthsBetween(from: string, to: string): number {
  return monthIndex(to) - monthIndex(from);
}

/** How many days a `YYYY-MM` has. */
export const daysInMonth = (month: string): number =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/** A month's last day, as "YYYY-MM-DD". */
export const lastDayOf = (month: string): string =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

const utcWords = (iso: string, options: Intl.DateTimeFormatOptions): string =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

/** "September 11, 2026", as the calendar reads the day ("2026-02-31" is March 3). */
export const longDayOf = (iso: string): string => utcWords(iso, { month: "long", day: "numeric", year: "numeric" });

/** "Sep 11, 2026", read the same way. */
export const shortDayOf = (iso: string): string => utcWords(iso, { month: "short", day: "numeric", year: "numeric" });

/** "Sep 2026"; null for no day. */
export const shortMonthYearOf = (iso: string | null): string | null =>
  iso ? utcWords(iso, { month: "short", year: "numeric" }) : null;

/** "Fri, Sep 11". */
export const weekdayDayOf = (iso: string): string => utcWords(iso, { weekday: "short", month: "short", day: "numeric" });

/** "2026-09" (or a day) to "Sep 2026". For a month known to be one. */
export const monthAbbrWords = (month: string): string => `${MONTH_ABBR[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** The fiscal years a set of rows covers, oldest first. */
export const fiscalYearsOf = (rows: readonly { fy: number }[]): number[] => [...new Set(rows.map((r) => r.fy))].sort((a, b) => a - b);

/** A wage year as DOL names it, July to June: 2026 is "2026-27". */
export const wageYearLabel = (year: number): string => `${year}-${String((year + 1) % 100).padStart(2, "0")}`;
