import { addDays, differenceInCalendarDays, format, isValid, parseISO } from "date-fns";

/**
 * The 90 days a K-1 has to marry the citizen who petitioned, counted from the day of entry. Read on Dec 22 2026 from:
 *
 *  - INA 214(d)(1), 8 U.S.C. 1184(d)(1): "In the event the marriage with the petitioner does not occur within three
 *    months after the admission of the said alien and minor children, they shall be required to depart".
 *  - 8 CFR 214.2(k)(6)(ii): the K-1 may apply for the green card "upon contracting a valid marriage to the petitioner
 *    within 90 days of his or her admission"; 8 CFR 245.1(c)(6)(i): "within 90 days of entry".
 *  - USCIS, Visas for Fiancé(e)s of U.S. Citizens: the status "automatically expires after 90 days and cannot be
 *    extended", and a work permit asked for on arrival "is valid for only 90 days after" the entry.
 *
 * None of them says whether the day of entry is the first of the 90, so the day given is the earlier of the two ways
 * of counting: the entry's own day as day one. It's inside the 90 days, and inside three months, however they're
 * counted. The weekend rule of 8 CFR 1.2 is never applied: a wedding isn't a filing, and the earlier day is the safe one.
 */

export const K1_MARRIAGE_DAYS = 90;

export interface K1MarriageResult {
  /** The last day to marry, the entry's day counted as day one. */
  marryBy: string;
  /** Days from today to that day: 0 on the day itself, negative once it has passed. */
  daysLeft: number;
  stage: "open" | "late";
}

function day(name: string, v: string): Date {
  const d = parseISO(v);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !isValid(d) || format(d, "yyyy-MM-dd") !== v) {
    throw new Error(`${name}: expected a real date as YYYY-MM-DD, got ${JSON.stringify(v)}`);
  }
  return d;
}

export function k1MarriageDeadline({ entered, today }: { entered: string; today: string }): K1MarriageResult {
  const by = addDays(day("entered", entered), K1_MARRIAGE_DAYS - 1);
  const left = differenceInCalendarDays(by, day("today", today));
  return { marryBy: format(by, "yyyy-MM-dd"), daysLeft: left, stage: left >= 0 ? "open" : "late" };
}
