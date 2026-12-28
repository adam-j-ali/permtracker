/**
 * The last day to file an I-140 on a certified PERM, when it isn't a business day. The day shown never moves; this is the
 * one line that says what the extra day is worth, and to whom.
 *
 * USCIS's own rule, read December 23, 2026. Volume 6, Part E, Chapter 6, section B.3 of its Policy Manual takes a petition
 * received by the end of the next business day; Volume 1, Part B, Chapter 6, section E ("Electronic Filings") says it "does
 * not apply the regulatory definition of day to extend the filing period for benefit requests filed electronically".
 */
import { longDate, weekdayName } from "../../months";
import { daysBetween } from "../../time";
import { onOrNextBusinessDay } from "../dates";

/** `daysUntil` counts to the last day, negative once it has passed. Null on a business day, and once the extra day is over. */
export function i140LastDayNote(last: string, daysUntil = 0): string | null {
  const next = onOrNextBusinessDay(last);
  if (next === last || daysUntil + daysBetween(last, next) < 0) return null;
  const day = daysUntil < 0 ? `${longDate(last)} wasn't` : "That isn't";
  return `${day} a business day. USCIS takes a paper filing it receives by the end of ${weekdayName(next)}, ${longDate(next)}, but gives an online one no extra day.`;
}
