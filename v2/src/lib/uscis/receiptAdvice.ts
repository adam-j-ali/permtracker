/**
 * What a typed receipt says to do now. The status alone has a line (`whatToDo`); USCIS's own day for it ("On March 12,
 * 2026, we denied your ...") says more for three of them: the last day to have a denial looked at again, the last day an
 * answer to USCIS can be due, and a card that should have come by now. The days and the rules they're read from are
 * convex/lib/perm/calculators/motionDeadline.ts, deniedFiling.ts and rfeDeadline.ts.
 */
import { longDate } from "@convex/lib/months";
import { MOTION_DAYS, MOTION_MAIL_DAYS, motionDeadline } from "@convex/lib/perm/calculators/motionDeadline";
import { latestResponseDay } from "@convex/lib/perm/calculators/rfeDeadline";
import { daysBetween } from "@convex/lib/time";
import { denialReviewOf, whatToDoFor, type DenialReview } from "@/lib/uscis/formNext";
import { uscisStatusTitle } from "@/lib/uscis/statusGroups";

interface SeenStatus {
  form: string | null;
  status: string;
  usc_on?: string | null;
}

/** Only this wording: a termination, a revocation (15 days for an immigrant petition) and the rest have their own rules. */
const DENIED = "Case Was Denied";
/** What the dated line says can be asked; a form with no such thing, or another count, keeps its own words. */
const ASKS: Partial<Record<DenialReview, string>> = {
  appeal: "appeal or file a motion",
  motion: "file a motion",
  letter: "file a motion, or an appeal if the letter allows one,",
  hearing: "ask for a hearing (Form N-336)",
};

/** Null when the status, the form or a missing day leaves nothing exact to say. */
function denialLine(seen: SeenStatus, today: string): string | null {
  if (seen.status !== DENIED || !seen.form) return null;
  const what = ASKS[denialReviewOf(seen.form)];
  if (!what) return null;
  const last = motionDeadline(seen.usc_on);
  if (!last) return null;
  const mailed = last.dueIfMailed;
  if (today > mailed)
    return `The ${MOTION_DAYS} days to ${what} ended on ${longDate(mailed)}. An immigration attorney can say what's still open, such as filing again.`;
  return (
    `The last day to ${what} is ${longDate(last.due)}` +
    (mailed === last.due ? "" : `, or ${longDate(mailed)} if USCIS mailed the decision`) +
    `: ${MOTION_DAYS} days from the date USCIS gives, plus ${MOTION_MAIL_DAYS} for the mail. ` +
    "The decision letter says which one your case has and why USCIS said no, so take the letter to an immigration attorney now."
  );
}

const INTENT_TO_DENY = "Notice of Intent to Deny Was Sent";
const ASKED = new Set([
  INTENT_TO_DENY,
  "Request for Additional Evidence Was Sent",
  "Request for Initial Evidence Was Sent",
  "Request for Initial and Additional Evidence Was Mailed",
]);

/** The notice prints the deadline; this is the latest one the rules allow. */
function answerLine(seen: SeenStatus, today: string): string | null {
  if (!seen.usc_on || !ASKED.has(seen.status)) return null;
  const last = latestResponseDay(seen.usc_on, seen.status === INTENT_TO_DENY ? "deny" : null, seen.form);
  if (!last) return null;
  if (today > last)
    return (
      `The latest day an answer could be due was ${longDate(last)}. If you answered, contact the USCIS Contact Center to ` +
      "make sure the reply is on file. If you didn't, ask an immigration attorney now: USCIS can deny a case when no answer came."
    );
  return (
    `Answer by the deadline printed on the notice, which can't be later than ${longDate(last)}, and USCIS must have your reply ` +
    "by then. The case waits until the answer arrives."
  );
}

const CARD_ON_ITS_WAY = new Set([
  "Card Is Being Produced",
  "New Card Is Being Produced",
  "Card Was Produced",
  "Card Was Mailed To Me",
  "Card Was Picked Up By The United States Postal Service",
]);
const CARD_DUE_DAYS = 30;

/** These statuses mostly stay a case's last one for good, so an old one doesn't mean the card is lost. */
function lateCardLine(seen: SeenStatus, today: string): string | null {
  if (!seen.usc_on || !CARD_ON_ITS_WAY.has(seen.status) || daysBetween(seen.usc_on, today) <= CARD_DUE_DAYS) return null;
  return (
    "Nothing, if the card came: this often stays the last status. If no card came, look up the USPS tracking number in your " +
    "USCIS online account and check your address there, then contact the USCIS Contact Center."
  );
}

/** What to do now, or null for a wording in none of our groups. */
export function receiptAdvice(seen: SeenStatus, today: string): string | null {
  const title = uscisStatusTitle(seen.status);
  return denialLine(seen, today) ?? answerLine(seen, today) ?? lateCardLine(seen, today) ?? (title ? whatToDoFor(seen.form, title) : null);
}
