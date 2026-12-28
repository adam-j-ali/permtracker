/**
 * What a typed receipt says under a denial: the last day to have USCIS look again, counted from the day USCIS's own words
 * give ("On March 12, 2026, we denied your ..."). The days and the rules they're read from are
 * convex/lib/perm/calculators/motionDeadline.ts and deniedFiling.ts.
 */
import { longDate } from "@convex/lib/months";
import { MOTION_DAYS, MOTION_MAIL_DAYS, motionDeadline } from "@convex/lib/perm/calculators/motionDeadline";

/** Only this wording: a termination, a revocation (15 days for an immigrant petition) and the rest have their own rules. */
const DENIED = "Case Was Denied";
/** DACA has no appeal and no motion (8 CFR 236.23(c)(3)); an asylum office's no goes to a judge. */
const NOTHING_TO_FILE = new Set(["I-821D", "I-589"]);

/** The line, or null when the status, the form or a missing day leaves nothing exact to say. */
export function denialLine(
  seen: { form: string | null; status: string; usc_on?: string | null },
  today: string,
): string | null {
  if (seen.status !== DENIED || !seen.form || NOTHING_TO_FILE.has(seen.form)) return null;
  const last = motionDeadline(seen.usc_on);
  if (!last) return null;
  const what = seen.form === "N-400" ? "ask for a hearing (Form N-336)" : "appeal or file a motion";
  const mailed = last.dueIfMailed;
  if (today > mailed)
    return `The ${MOTION_DAYS} days to ${what} ended on ${longDate(mailed)}. An immigration attorney can say what's still open, such as filing again.`;
  return (
    `The last day to ${what} is ${longDate(last.due)}` +
    (mailed === last.due ? "" : `, or ${longDate(mailed)} if USCIS mailed the decision`) +
    `: ${MOTION_DAYS} days from the date USCIS gives, plus ${MOTION_MAIL_DAYS} for the mail. ` +
    "The decision letter says which one your case has and why USCIS said no, so take it to an immigration attorney now."
  );
}
