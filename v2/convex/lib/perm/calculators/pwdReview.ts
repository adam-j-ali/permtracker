import { addDays, format, parseISO } from "date-fns";

import { isValidISODate } from "../dates";
import { eta9089Filed, type FiledInput } from "../filed";

/**
 * The last day to ask DOL to review a prevailing wage determination. 20 CFR 656.41(a), read on December 23 2026: "Any
 * employer desiring review of a PWD made by a CO must make a request for such review within 30 days of the date from
 * when the PWD was issued." The rule says nothing of a weekend or a holiday, so the 30th day is never moved.
 *
 * Counted from the determination's own day, the only one a case holds. The next step, BALCA within 30 days of the
 * director's decision (656.41(d)), has no day on the case to count from.
 *
 * @module
 */
export const PWD_REVIEW_DAYS = 30;

export type PwdReviewInput = FiledInput & { pwdDeterminationDate?: string | null; caseStatus?: string | null };

/** That day, while it's still ahead (or today) and the PERM isn't filed on the wage; null otherwise. */
export function pwdReviewDue(c: PwdReviewInput, today: string): string | null {
  const issued = c.pwdDeterminationDate;
  if (!issued || !isValidISODate(issued) || issued > today || c.caseStatus === "closed" || eta9089Filed(c)) return null;
  const due = format(addDays(parseISO(issued), PWD_REVIEW_DAYS), "yyyy-MM-dd");
  return today <= due ? due : null;
}
