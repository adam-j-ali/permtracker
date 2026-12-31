/**
 * When a work permit (EAD) can be renewed, from the day its card expires.
 *
 * USCIS's Form I-765 page (uscis.gov/i-765, Last Reviewed/Updated 12/01/2026) gives two numbers, both advice rather
 * than a rule a filing breaks:
 *   "We generally recommend you file a Form I-765 to request a renewal Employment Authorization Document (EAD) ...
 *   up to 180 days before your current EAD expires."
 *   "To renew your Employment Authorization Document, file Form I-765 at least 90 days before the expiration."
 * So the earliest day is a day to act from, never one a person can miss.
 *
 * A travel document (advance parole) has no such window: USCIS's Form I-131 page (Last Reviewed/Updated 12/01/2026,
 * form edition 04/22/26) states none for renewing one, so none is drawn.
 *
 * @module
 */

import { formatUTC, isValidISODate } from "../dates";
import { addDaysUTC } from "../dates/dateUtils";

/** USCIS: a renewal may be filed "up to 180 days before your current EAD expires". */
export const EAD_RENEWAL_EARLIEST_DAYS = 180;

/** USCIS: "file Form I-765 at least 90 days before the expiration". */
export const EAD_RENEWAL_LATEST_ADVISED_DAYS = 90;

/** Both numbers in plain words, where a person reads the renewal's day. */
export const EAD_RENEWAL_NOTE =
  `USCIS generally recommends filing Form I-765 to renew a work permit up to ${EAD_RENEWAL_EARLIEST_DAYS} days ` +
  `before the card expires, and says to file at least ${EAD_RENEWAL_LATEST_ADVISED_DAYS} days before.`;

/**
 * The first day a renewal can be filed: the card's expiry less 180 calendar days. The day is read from the string
 * itself, so the answer is the same in every time zone. Throws on a value that isn't a real YYYY-MM-DD day.
 *
 * @example
 * eadRenewalOpens("2027-05-31") // 180 days earlier
 */
export function eadRenewalOpens(eadExpirationDate: string): string {
  if (!isValidISODate(eadExpirationDate)) {
    throw new Error(`Not a real day for eadExpirationDate: "${eadExpirationDate}"`);
  }
  const [year, month, day] = eadExpirationDate.split("-").map(Number) as [number, number, number];
  return formatUTC(addDaysUTC(new Date(Date.UTC(year, month - 1, day)), -EAD_RENEWAL_EARLIEST_DAYS));
}
