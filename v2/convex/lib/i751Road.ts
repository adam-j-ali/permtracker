/**
 * Removing the conditions on a two-year green card (Form I-751), the family road's next step after a marriage-based
 * card: the 90 days to file it, as the road, the case page, the reminders and the Monday email say them. The switch
 * that keeps an I-751 road closed until its Privacy Policy line is live is I751_ROAD (./roadSwitches.ts).
 *
 * The days are the one rule the public filing window calculator uses (./perm/calculators/conditionalResidence.ts
 * i751WindowDays, i751FilingWindow): the card's date less 90 days to the day before it. 8 CFR 216.4, read again on
 * Monday, December 14 2026 through the eCFR's own API (title 8 current to December 11 2026):
 *  - (a)(1): "Within the 90-day period immediately preceding the second anniversary of the date on which the alien
 *    obtained permanent residence, the alien and the alien's spouse who filed the original immigrant visa petition or
 *    fiance/fiancee petition through which the alien obtained permanent residence must file a Petition to Remove the
 *    Conditions on Residence (Form I-751) with the Service." And: "Upon receipt of a properly filed Form I-751, the
 *    alien's conditional permanent resident status shall be extended automatically, if necessary, until such time as
 *    the director has adjudicated the petition."
 *  - (a)(6): failing to file in those 90 days ends the status, and "Form I-751 may be filed after the expiration of the
 *    90-day period only if the alien establishes to the satisfaction of the director, in writing, that there was good
 *    cause for the failure to file Form I-751 within the required time period."
 *  - (b)(1): "If satisfied that the marriage was not for the purpose of evading the immigration laws, the regional
 *    service center director may waive the interview and approve the petition." So the road's interview may never
 *    come: a decision closes it either way.
 * The second anniversary is the date under "Card expires" on the conditional card (USCIS, "When to File Your Petition
 * to Remove Conditions", the calculator's source), the day the case keeps as conditionalCardEndDate.
 *
 * Pure: the road (convex/lib/road/caseRoadView.ts), the case page, the deadline list
 * (./perm/deadlines/i751Deadlines.ts) and the Monday email read the same rules.
 */
import { WEEK_NOTE_LEAD_DAYS } from "./digestHelpers";
import { formatDays } from "./format";
import { i751FilingWindow, type I751WindowResult } from "./perm/calculators/conditionalResidence";
import { i751Filed, i751WindowOf } from "./perm/deadlines/i751Deadlines";
import { dayNumber } from "./time";

// Whether it's filed and the 90 days for the card's date: one rule, kept with the deadline list's two days.
export { i751Filed, i751WindowOf };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A case, read for its I-751 facts: any object, its other fields ignored. */
type I751Facts = object;

/** The public calculator for these 90 days, linked wherever the road says them. */
export const I751_WINDOW_PAGE = "/tools/i751-filing-window";

/** Where `today` sits against the 90 days (before, in or after them); null without the card's date or a real today. */
export function i751WindowToday(c: I751Facts, today: string): I751WindowResult | null {
  const days = i751WindowOf(c);
  if (!days) return null;
  try {
    return i751FilingWindow({ cardExpires: days.expires, today });
  } catch {
    return null;
  }
}

/** Beside the road's first step until the I-751 is filed: the day the 90 days open and the day the card ends. */
export function i751WindowEvents(c: I751Facts): { label: string; date: string }[] {
  const days = i751Filed(c) ? null : i751WindowOf(c);
  return days
    ? [
        { label: "Filing window opens", date: days.opens },
        { label: "Conditional card ends", date: days.expires },
      ]
    : [];
}

/**
 * What an I-751 case's page says under its first step until it's filed, in sentences: when the 90 days open, or how
 * many are left, or that they've passed, and the day the I-751 has to reach USCIS by. Empty without the card's date.
 * `day` writes a date the way the page does; `client` words the same days for the person managing the case.
 */
export function i751WindowLines(c: I751Facts, today: string, day: (iso: string) => string, client = false): string[] {
  if (i751Filed(c)) return [];
  const w = i751WindowToday(c, today);
  if (!w) return [];
  const whose = client ? "the client's" : "your";
  const reach = `It has to reach USCIS by ${day(w.lastDay)}, the day before ${whose} conditional green card ends on ${day(w.expires)}.`;
  const the90 = client ? "The 90 days to file the I-751" : "Your 90 days to file your I-751";
  if (w.stage === "early") {
    return [`${client ? "The I-751 can be filed" : "You can file your I-751"} from ${day(w.opens)}.`, `That's 90 days before ${whose} card ends. ${reach}`];
  }
  if (w.stage === "open") return [`${the90} are open: ${w.daysLeft ? `${formatDays(w.daysLeft)} left` : "today is the last day"}.`, reach];
  return [
    `${the90} ended on ${day(w.lastDay)}.`,
    "USCIS takes a late I-751 only with a written explanation it accepts as good cause for filing late.",
  ];
}

/**
 * What an I-751 road says this week, for the Monday email, while it isn't filed: the day the 90 days open, once it's
 * WEEK_NOTE_LEAD_DAYS off or nearer, and while they're open, the day it has to reach USCIS by. Nothing otherwise. `day`
 * writes a date the way the email does.
 */
export function i751WeekLines(c: I751Facts, today: string, day: (iso: string) => string): string[] {
  if (i751Filed(c) || !DAY.test(today)) return [];
  const w = i751WindowToday(c, today);
  if (!w) return [];
  if (w.stage === "early") {
    return dayNumber(w.opens) - dayNumber(today) <= WEEK_NOTE_LEAD_DAYS ? [`Your 90 days to file your I-751 open on ${day(w.opens)}.`] : [];
  }
  if (w.stage === "open") return [`Your 90 days to file your I-751 are open. It has to reach USCIS by ${day(w.lastDay)}.`];
  return [];
}
