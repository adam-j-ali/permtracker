/**
 * The day a PERM counts as filed, from DOL's own submitted time.
 *
 * DOL prints the time in UTC, often with no zone ("2025-10-01T00:02:03"), so a case filed after 8 PM Eastern (7 PM in
 * winter) carries the next day, in the time and in its number. The filing day is the priority date, so it's read as an
 * Eastern day. A time of exactly 00:00:00 is a date with no time and stands as printed; "00:00:00.56" is a time, half a
 * second past midnight UTC. Measured on 149,482 cases DOL's quarterly file also dates.
 *
 * The same rule as `queue_date` in scripts/lib_flag_serials.py, which also reads the quarterly file;
 * scripts/data/filing_day_cases.json holds the two together.
 */
import { easternDay } from "./time";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /^\d{2}:\d{2}:\d{2}$/;
/** A clock at midnight with nothing after it but zeros: DOL gave a day and no time. */
const NO_TIME = /^00:00:00[.0]*Z?$/;

/** The Eastern day of DOL's submitted time, "YYYY-MM-DD", or null when it holds no real day. */
export function submittedDay(submitted: string | null | undefined): string | null {
  const day = (submitted ?? "").slice(0, 10);
  const clock = (submitted ?? "").slice(11, 19);
  if (!DAY.test(day)) return null;
  const midnight = Date.parse(`${day}T00:00:00Z`);
  // A day that doesn't exist (Feb 30) can roll into the next month: refused.
  if (Number.isNaN(midnight) || new Date(midnight).toISOString().slice(0, 10) !== day) return null;
  if (!CLOCK.test(clock) || NO_TIME.test((submitted ?? "").slice(11))) return day;
  const at = Date.parse(`${day}T${clock}Z`);
  return Number.isNaN(at) ? day : easternDay(at);
}

/** DOL's submitted time as an Eastern day, else the day the case number carries. */
export function permFilingDay(submitted: string | null | undefined, numberDay: string | null | undefined): string | null {
  return submittedDay(submitted) ?? numberDay ?? null;
}

/**
 * The same day for any DOL case. An H-2A application (H-300) takes its job order's number, filed days or weeks before
 * it, so the number's day is never its own: with no submitted time its day isn't known.
 */
export function flagFilingDay(caseNumber: string, submitted: string | null | undefined, numberDay: string | null | undefined): string | null {
  return permFilingDay(submitted, caseNumber.startsWith("H-300-") ? null : numberDay);
}
