/**
 * Units of time and the Eastern calendar day, shared by Convex and the site.
 * Pure: no Convex imports, so a page, a component and a Convex function all
 * count a day the same way.
 *
 * src/ imports these through `@/lib/time`; anything Convex bundles (Convex
 * functions, src/emails and the src/lib modules they import) imports this
 * file by relative path.
 */

export const MS_PER_MINUTE = 60 * 1000;
export const MS_PER_HOUR = 60 * MS_PER_MINUTE;
export const MS_PER_DAY = 24 * MS_PER_HOUR;

/** 365.25 / 12 = 30.4375: the mean calendar month, for turning days into months. */
export const DAYS_PER_MONTH = 365.25 / 12;

/**
 * The mean month rounded to two places. Kept apart from DAYS_PER_MONTH
 * because the figures that use it were published with it, and the exact
 * value can move a rounded month count or a projected day by one.
 */
export const DAYS_PER_MONTH_2DP = 30.44;

/**
 * The zone DOL, USCIS and this site's readers count days in. After 8 PM
 * Eastern a UTC date is already tomorrow, so anything that says "today" or
 * names a day is computed in this zone.
 */
export const EASTERN_TIMEZONE = "America/New_York";

const ISO_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: EASTERN_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: EASTERN_TIMEZONE, hour: "numeric", minute: "2-digit" });
const SHORT_DAY = new Intl.DateTimeFormat("en-US", { timeZone: EASTERN_TIMEZONE, month: "short", day: "numeric" });

const HOUR = new Intl.DateTimeFormat("en-US", { timeZone: EASTERN_TIMEZONE, hour: "numeric", hourCycle: "h23" });

/** The Eastern hour of an instant, 0 to 23. */
export function easternHour(at: Date | number = new Date()): number {
  return Number(HOUR.format(at));
}

/** The Eastern calendar day of an instant, "YYYY-MM-DD". */
export function easternDay(at: Date | number = new Date()): string {
  return ISO_DAY.format(at);
}

/** The Eastern year of an instant, "YYYY": the server's own clock is already in the next one at 7 PM on December 31. */
export const easternYear = (at: Date | number = new Date()): string => easternDay(at).slice(0, 4);

/**
 * One day formatter a zone, kept: building one costs far more than using it. The daily reminder run asked for the day
 * some 32 times a case, each with a formatter of its own, and passed Convex's one second a query at 514 cases.
 */
const ZONE_DAYS = new Map([[EASTERN_TIMEZONE, ISO_DAY]]);
function zoneDayFormat(timeZone: string): Intl.DateTimeFormat {
  const kept = ZONE_DAYS.get(timeZone);
  if (kept) return kept;
  const made = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  ZONE_DAYS.set(timeZone, made);
  return made;
}

/**
 * The calendar day of an instant in a person's own time zone, "YYYY-MM-DD".
 * Falls back to Eastern when the zone is missing or not one Intl knows.
 */
export function dayInZone(timeZone: string | undefined, at: Date | number = new Date()): string {
  if (!timeZone) return easternDay(at);
  try {
    return zoneDayFormat(timeZone).format(at);
  } catch {
    return easternDay(at);
  }
}

const LONG_DAY = new Intl.DateTimeFormat("en-US", { timeZone: EASTERN_TIMEZONE, month: "long", day: "numeric", year: "numeric" });

/**
 * "October 11, 2026, 9:20 AM ET": when something happened, in an email. Convex
 * runs on UTC, so a bare toLocaleDateString printed UTC hours with no zone
 * (a 9:20 AM change read "01:20 PM") until Oct 11 2026.
 */
export function emailStamp(at: Date | number = new Date()): string {
  return `${LONG_DAY.format(at)}, ${CLOCK.format(at)} ET`;
}

/** "5:25 AM ET": a time of day in Eastern, for a sentence that already names the day. */
export function clockLabel(ms: number): string {
  return `${CLOCK.format(ms)} ET`;
}

/** "5:25 AM ET, Oct 1": when something was checked, as a reader can check it. */
export function checkedLabel(ms: number): string {
  return `${CLOCK.format(ms)} ET, ${SHORT_DAY.format(ms)}`;
}

const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * UTC midnight of a real calendar day, "YYYY-MM-DD", or NaN. Date.parse alone
 * rolls February 30 into March and reads "2026-09" as September 1, so the shape
 * is checked first and a day that comes back as a different day of the month
 * isn't one.
 */
function dayStart(day: string): number {
  if (!DAY_SHAPE.test(day)) return Number.NaN;
  const ms = Date.parse(`${day}T00:00:00Z`);
  return new Date(ms).getUTCDate() === Number(day.slice(8, 10)) ? ms : Number.NaN;
}

/**
 * Calendar days from `from` to `to`, both "YYYY-MM-DD", counted at UTC
 * midnight so daylight saving never shifts it. Negative when `to` is earlier;
 * NaN when either isn't a real day (February 30, a month, a timestamp).
 *
 * The one day difference for the site and Convex: the data scripts' half is
 * scripts/lib_days.py, and both are held to scripts/data/day_cases.json.
 */
export function daysBetween(from: string, to: string): number {
  return Math.round((dayStart(to) - dayStart(from)) / MS_PER_DAY);
}

/**
 * A day as a whole number of days since 1970-01-01, for placing days on an
 * axis or carrying them through arithmetic: two days subtract to the days
 * between them. NaN when it isn't a real "YYYY-MM-DD" day.
 */
export function dayNumber(day: string): number {
  return Math.round(dayStart(day) / MS_PER_DAY);
}

/** The "YYYY-MM-DD" day a `dayNumber` names, rounded to the nearest whole day. Throws on NaN, as a bad Date does. */
export function dayFromNumber(n: number): string {
  return new Date(Math.round(n) * MS_PER_DAY).toISOString().slice(0, 10);
}

/** `daysBetween`, or null when either day is missing or isn't a real day: "we don't know" never reads as 0. */
export function daysBetweenOrNull(from: string | null | undefined, to: string | null | undefined): number | null {
  if (!from || !to) return null;
  const days = daysBetween(from, to);
  return Number.isNaN(days) ? null : days;
}

/** "2026-11-30" to "Monday, November 30"; null when it isn't a date. The weekday is computed, never typed. */
export function formatWeekdayDay(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const at = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return null;
  return at.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" });
}

/** The same day of the year `years` on ("YYYY-MM-DD"); February 28 for a February 29, the earlier of the two readings. */
export function sameDayYearsOn(day: string, years: number): string {
  return `${Number(day.slice(0, 4)) + years}-${day.slice(5) === "02-29" ? "02-28" : day.slice(5)}`;
}

/** Midnight in New York is 4 or 5 hours past midnight UTC: the one that lands on the day's first hour. */
export function easternMidnight(day: string): number {
  const utc = Date.parse(`${day}T00:00:00Z`);
  for (const hours of [4, 5]) {
    const at = utc + hours * MS_PER_HOUR;
    if (easternDay(at) === day && easternHour(at) === 0) return at;
  }
  throw new Error(`no Eastern midnight for ${day}`);
}

/**
 * The first instant of the Eastern day `days` before the one `now` falls in. A window that opens here holds its oldest
 * day whole, and every read of the day asks for the same rows, so a copy of the answer is shared all day.
 */
export function easternDaysBack(now: number, days: number): number {
  return easternMidnight(dayFromNumber(dayNumber(easternDay(now)) - days));
}

/** How far off a day is: "in 3 days", "Tomorrow", "2 days overdue". */
export function formatRelativeDays(daysUntil: number): string {
  if (daysUntil === 0) return "Today";
  if (daysUntil === 1) return "Tomorrow";
  if (daysUntil === -1) return "Yesterday";
  if (daysUntil < 0) return `${Math.abs(daysUntil)} days overdue`;
  return `in ${daysUntil} days`;
}

/** An instant as its Eastern day in words: "Sep 11, 2026". */
export function easternShortDay(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: EASTERN_TIMEZONE });
}

const easternParts = (ms: number, extra: Intl.DateTimeFormatOptions): string =>
  new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: EASTERN_TIMEZONE,
    ...extra,
  });

/** "Sep 11, 2026, 9:20 AM" in Eastern; empty for no time. */
export const easternDateTime = (ms: number | null | undefined): string => (ms ? easternParts(ms, { year: "numeric" }) : "");

/** `easternDateTime` without the year. */
export const easternDayTime = (ms: number | null | undefined): string => (ms ? easternParts(ms, {}) : "");

/** "Sep 11, 9:20 AM EDT", naming the zone. */
export const easternZoneTime = (ms: number): string => easternParts(ms, { timeZoneName: "short" });
