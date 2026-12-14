import { addDaysToISO } from "../../convex/lib/dateValidation";
import { longDate, weekdayName } from "../../convex/lib/months";

/**
 * The holds of October 8, 2026, and the first checkpoint the regulation sets for a suspension.
 *
 * WHAT IS KNOWN. On that day DOL's own case record moved the pending PERM cases of several large employers to
 * APPLICATION ON HOLD, as this site's daily record dates them. DOL hasn't named the rule it used. Law firms point to
 * 20 CFR 656.31(b), whose paragraph (b)(2) says a suspension "may last initially for up to 180 days" and that "no
 * later than 180 days after the suspension began" the National Certifying Officer may resume processing or extend it.
 *
 * WHAT THE DATE IS. A checkpoint counted from the day the holds began. It promises no end: the regulation lets DOL
 * extend the suspension then. The guide for people whose employer was suspended prints the same day, and
 * `octoberHolds.test.ts` holds the two together.
 */

/** The day DOL's case record put the pending cases of several large employers on hold. */
export const OCTOBER_HOLDS_DAY = "2026-10-08";

/** 20 CFR 656.31(b)(2): a suspension "may last initially for up to 180 days". */
export const SUSPENSION_FIRST_DAYS = 180;

/** The section on eCFR, the official current text. */
export const SUSPENSION_RULE_URL = "https://www.ecfr.gov/current/title-20/chapter-V/part-656/subpart-C/section-656.31";

/** "Tuesday, April 6, 2027": the 180th day after a suspension began, as 656.31(b)(2) counts it. */
export function suspensionCheckpoint(began: string): string {
  const day = addDaysToISO(began, SUSPENSION_FIRST_DAYS);
  return `${weekdayName(day)}, ${longDate(day)}`;
}
