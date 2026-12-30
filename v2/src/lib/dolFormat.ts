/**
 * Formatting helpers for DOL processing-time data.
 *
 * Kept separate from the page so they can be unit tested. Every function here
 * is presentation only: none of them derive, estimate or extrapolate a figure.
 * The numbers on the page are the numbers DOL published.
 *
 * @module
 */

import { daysBetween } from "@convex/lib/time";
import { formatInt } from "../../convex/lib/format";
import { DAYS_PER_MONTH_2DP, easternDay } from "../../convex/lib/time";
import { MONTH_NAMES } from "../../convex/lib/months";

/**
 * "2025-09" to "September 2025".
 *
 * Returns null for null input so a caller must decide what an absent value
 * looks like, rather than silently rendering a fabricated month.
 */
export function formatMonth(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) return null;
  const idx = Number(m[2]) - 1;
  const name = MONTH_NAMES[idx];
  return name ? `${name} ${m[1]}` : null;
}

/**
 * "2026-08" to "Aug 2026". For axis labels and other tight columns.
 *
 * The full form overflows a chart gutter: "September 2024" is 98px at 13px
 * type, which ran past the left edge of a 96px axis gutter.
 */
export function formatMonthShort(value: string | null | undefined): string | null {
  const full = formatMonth(value);
  if (!full) return null;
  const [name, year] = full.split(" ");
  return name && year ? `${name.slice(0, 3)} ${year}` : full;
}

/** `formatMonthShort` for a month that's known to be one: the text itself when it isn't. */
export const shortMonthName = (ym: string): string => formatMonthShort(ym) ?? ym;

/** "2026-08-20" to "August 20, 2026". Used for DOL's own as-of stamps. */
export function formatAsOf(value: string | null | undefined): string | null {
  if (!value) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const name = MONTH_NAMES[Number(m[2]) - 1];
  return name ? `${name} ${Number(m[3])}, ${m[1]}` : null;
}

/** "2026-11-30" to "Monday, November 30" (convex/lib/time.ts, one rule for the pages and the emails). */
export { formatWeekdayDay } from "../../convex/lib/time";

/** A timestamp that names its zone ("...Z", "...+00:00"): an instant, whose day depends on where it's read. */
const ZONED = /^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:?\d{2})$/;

/**
 * A date or a timestamp to "August 20, 2026"; null when it's neither. A date, or a timestamp with no zone (DOL's
 * "2026-08-20T13:05:00"), is named by the day it's written with; an instant with a zone by its Eastern day, since
 * after 8 PM Eastern its UTC date is already tomorrow.
 */
export function formatDay(value: string | null | undefined): string | null {
  if (!value) return null;
  if (ZONED.test(value)) {
    const at = Date.parse(value);
    return Number.isFinite(at) ? formatAsOf(easternDay(at)) : null;
  }
  return formatAsOf(value.slice(0, 10));
}

/**
 * "2026-08-05" to "Aug 5, 2026". For tight columns, as formatMonthShort is.
 *
 * The long form overflows a narrow gutter: the I-485 release rows give the
 * date an 88px track below 640px, where "August 5, 2026" truncates and
 * "Aug 5, 2026" fits.
 */
export function formatAsOfShort(value: string | null | undefined): string | null {
  const full = formatAsOf(value);
  if (!full) return null;
  const [name, ...rest] = full.split(" ");
  return name ? `${name.slice(0, 3)} ${rest.join(" ")}` : full;
}

/** `formatMonthDay` for a date that's known to be one: the text itself when it isn't. */
export const shortDayName = (iso: string): string => formatMonthDay(iso) ?? iso;

/** "2026-10-27" to "Oct 27": a chart label or a table cell where the year is plain. */
export function formatMonthDay(value: string | null | undefined): string | null {
  const short = formatAsOfShort(value);
  return short ? short.replace(/, \d{4}$/, "") : null;
}

/**
 * Whole months from `from` to `to`, both "YYYY-MM".
 *
 * This is the forward-velocity measurement: how far the queue moved between
 * two snapshots we actually hold. It is arithmetic on two published dates, so
 * it stays a measurement and never becomes a projection.
 */
export function monthsMoved(from: string | null, to: string | null): number | null {
  if (!from || !to) return null;
  const f = /^(\d{4})-(\d{2})$/.exec(from);
  const t = /^(\d{4})-(\d{2})$/.exec(to);
  if (!f || !t) return null;
  return (Number(t[1]) - Number(f[1])) * 12 + (Number(t[2]) - Number(f[2]));
}

/** 14386 to "14,386". Null in, null out, like every other formatter here. */
export function formatCount(n: number | null | undefined): string | null {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  return formatInt(n);
}

/**
 * Turn a count of calendar days into a plain reading aid.
 * 372 becomes "about 12 months". Deliberately vague at the month level,
 * because pretending 372 days is "12.2 months" implies precision DOL's own
 * average does not carry.
 */
export function daysAsApproxMonths(days: number | null | undefined): string | null {
  // Guarded rather than trusting the caller: every upstream source of this
  // number is `number | null`, and an unguarded version renders the literal
  // string "about NaN months" onto a public page.
  if (days === null || days === undefined || !Number.isFinite(days) || days < 0) {
    return null;
  }
  const months = Math.round(days / DAYS_PER_MONTH_2DP);
  return `about ${months} month${months === 1 ? "" : "s"}`;
}

/**
 * The time between two dates as people say it, in either order: whole years and months, or days under two months.
 * "3 years, 2 months", "1 year", "45 days".
 */
export function spanWords(a: string, b: string): string {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  const months = (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
  const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (months < 2) return count(daysBetween(from, to), "day");
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return [years > 0 ? count(years, "year") : "", rest > 0 ? count(rest, "month") : ""].filter(Boolean).join(", ");
}

/** Newest selectable filing month, on the Eastern calendar DOL files by, computed once per server render. */
export function currentMonthEastern(): string {
  return easternDay().slice(0, 7);
}
