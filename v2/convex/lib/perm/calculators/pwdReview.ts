import { addDays, format, parseISO } from "date-fns";

import { PWD_REVIEW_FIELDS, type DolReviewFacts } from "../../dolReviewSteps";
import { isValidISODate } from "../dates";
import { PWD_REVIEW_DAYS } from "../deadlines/dolReviewDeadlines";
import { eta9089Filed, type FiledInput } from "../filed";

/**
 * The last day to ask DOL to review a prevailing wage determination. 20 CFR 656.41(a), read on December 23 2026: "Any
 * employer desiring review of a PWD made by a CO must make a request for such review within 30 days of the date from
 * when the PWD was issued." The rule says nothing of a weekend or a holiday, so the 30th day is never moved.
 *
 * Counted from the determination's own day, while no review has begun. What follows a review is the central list's
 * (deadlines/dolReviewDeadlines.ts).
 *
 * @module
 */
export type PwdReviewInput = FiledInput & DolReviewFacts & { pwdDeterminationDate?: string | null; caseStatus?: string | null };

/** That day, while it's still ahead (or today) and the PERM isn't filed on the wage; null otherwise. */
export function pwdReviewDue(c: PwdReviewInput, today: string): string | null {
  const issued = c.pwdDeterminationDate;
  if (!issued || !isValidISODate(issued) || issued > today || c.caseStatus === "closed" || eta9089Filed(c)) return null;
  if (PWD_REVIEW_FIELDS.some((f) => c[f])) return null;
  const due = format(addDays(parseISO(issued), PWD_REVIEW_DAYS), "yyyy-MM-dd");
  return today <= due ? due : null;
}
