/**
 * An EB-5 investor's next step after the card: the I-829 that removes its conditions. 8 CFR 216.6(a)(1)(i) (eCFR,
 * December 17 2026, read December 22 2026): "The investor must file within the 90-day period preceding the second
 * anniversary of the date on which the investor acquired conditional permanent residence", and a properly filed petition
 * extends the status "until such time as USCIS has adjudicated the petition". The same 90 days as the I-751's, so the
 * same arithmetic (convex/lib/perm/calculators/conditionalResidence.ts).
 *
 * Residence starts the day the I-485 is approved, or the day of entry on the immigrant visa: both already on the case.
 * The case doesn't hold an I-829, so from the anniversary on it says nothing: it can't tell whether one was filed.
 */
import { addYears, format, parseISO } from "date-fns";

import { i751WindowDays } from "@convex/lib/perm/calculators/conditionalResidence";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface InvestorWindow {
  /** The day conditional residence began. */
  since: string;
  opens: string;
  lastDay: string;
  state: "ahead" | "open";
}

export function investorConditionsWindow(c: Readonly<Record<string, unknown>>, today: string): InvestorWindow | null {
  if (c.ebCategory !== "EB-5") return null;
  const day = (field: string) => (typeof c[field] === "string" && DAY.test(c[field]) ? c[field] : null);
  const since = day("i485ApprovalDate") ?? day("usEntryDate");
  if (!since) return null;
  const days = i751WindowDays(format(addYears(parseISO(since), 2), "yyyy-MM-dd"));
  if (today > days.lastDay) return null;
  return { since, opens: days.opens, lastDay: days.lastDay, state: today < days.opens ? "ahead" : "open" };
}

/** What the card step says, one sentence each. `day` writes a date the way the page does. */
export function investorConditionsLines(w: InvestorWindow, day: (iso: string) => string): string[] {
  return [
    w.state === "open"
      ? `The I-829 to remove the card's conditions has to reach USCIS by ${day(w.lastDay)}.`
      : `An EB-5 green card is conditional for two years. The I-829 to remove the conditions can be filed from ${day(w.opens)} through ${day(w.lastDay)}.`,
    `That's the 90 days before the second anniversary of ${day(w.since)}, the day residence began on this case. The date under Card expires is the one to go by if it differs.`,
    "Once the I-829 is properly filed, the status is extended while USCIS decides.",
  ];
}
