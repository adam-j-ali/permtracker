/**
 * When an H-1B petition that isn't filed yet can be, for the person's own case. The first day is the rule's: no earlier
 * than six months before the job starts (8 CFR 214.2(h)(2)(i)(J)), so April 1 for a cap job's October 1. A cap petition's
 * last day is "the filing period indicated on the relevant selection notice", which "will be at least 90 days" (8 CFR
 * 214.2(h)(8)(iii)(D)(3), read Dec 23 2026): the case doesn't hold that notice, so the day is never worked out.
 */
import { longDate } from "../months";
import { h1bPetitionFilingOpens } from "../perm/calculators/h1b";
import { h1bDeniedOn } from "../perm/workVisa";

export function h1bPetitionWindow(c: Record<string, unknown>, today: string): string[] | null {
  const start = typeof c.h1bStartDate === "string" ? c.h1bStartDate : null;
  if (!start || start <= today || c.h1bFilingDate || c.h1bReceiptNumber || c.h1bApprovalDate || h1bDeniedOn(c)) return null;
  let opens: string;
  try {
    opens = h1bPetitionFilingOpens(start);
  } catch {
    return null;
  }
  const why = `six months before the job starts on ${longDate(start)}.`;
  const first = opens > today ? `The petition can be filed from ${longDate(opens)}, ${why}` : `The petition can be filed now. The window opened ${longDate(opens)}, ${why}`;
  return start.endsWith("-10-01")
    ? [first, "If this is a cap petition, the last day to file is on the registration's selection notice. USCIS gives at least 90 days."]
    : [first];
}
