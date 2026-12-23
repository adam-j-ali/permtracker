/**
 * "PERM certified Oct 5, by when do we file the I-140": the certification's last day, from the one certification day a
 * line names. The rule is calculateI140FilingDeadline (certification + 179, the day DOL prints); this file only reads
 * the line.
 *
 * It answers only when the day sits right beside the certification ("certified on Oct 5", "PERM approved 10/5/2026"): a
 * day beside anything else may be a filing or a receipt, so the line gets the page and no date. So does a line with no
 * day, with two, or with one still to come. Pure: no reads.
 *
 * The weekend rule is USCIS's own, read Dec 23 2026. Volume 6, Part E, Chapter 6, section B.3 of its Policy Manual takes a
 * petition received by the end of the next business day; Volume 1, Part B, Chapter 6, section E ("Electronic Filings")
 * says it "does not apply the regulatory definition of day to extend the filing period for benefit requests filed
 * electronically".
 */
import { calculateI140FilingDeadline } from "./perm/calculators/i140";
import { isBusinessDay } from "./perm/dates";
import { dayNamed, dayOpens, type SaidAnswer } from "./premiumQuestion";
import { longDate, weekdayName } from "./months";
import { easternDay } from "./time";

/** The certification, and the small words that can stand between it and its day. */
const CERTIFIED = /\b(?:certifi(?:ed|cation)|(?:perm|9089|labor cert(?:ification)?|lc) (?:was |is |got |has been )?approv(?:ed|al))(?:[\s,:(-]|\b(?:date|day|on|was|is|of|as|by|dol|perm|came|dated)\b)*/gi;

export function i140WindowSaid(line: string, now: Date): SaidAnswer | null {
  if (/\b(?:premium|pp|i-?907)\b/i.test(line)) return null; // about USCIS's clock, not the filing window
  const today = easternDay(now);
  const day = dayNamed(line, today);
  if (!day || day > today) return null;
  if (![...line.matchAll(CERTIFIED)].some((m) => dayOpens(line.slice(m.index + m[0].length)))) return null;
  const last = calculateI140FilingDeadline(day);
  const on = longDate(day)!;
  const by = longDate(last)!;
  const passed = last < today;
  return {
    question: passed ? `When did the I-140 have to be filed on a PERM certified ${on}?` : `When must the I-140 be filed on a PERM certified ${on}?`,
    short: passed ? `That day has passed. The I-140 was due by ${by} on a PERM certified ${on}` : `File the I-140 by ${by} on a PERM certified ${on}`,
    full:
      `${passed ? "That day has passed. The I-140 was due by" : "By"} ${weekdayName(last)}, ${by}: 180 calendar days, counting ${on} as the first. It should match the expiration date DOL printed on the certification; if it doesn't, go by the printed one.` +
      (isBusinessDay(last) ? "" : " That isn't a business day. USCIS takes a paper filing through the end of the next business day, but gives an online one no extra day.") +
      (passed ? " Unless the I-140 was filed in time, the PERM starts over." : " After that the certification expires, and the PERM starts over."),
  };
}
