/**
 * Asking DOL about one case again, now: offered on a PERM lookup whose case is at reconsideration or before BALCA,
 * where an answer can come any day and no posted time covers it. The server's half is ./db/caseRecheck.ts.
 */
import { clockLabel } from "@/lib/time";
import { prettyStatus } from "@/components/queue/stages";
import { getStatusMeaning } from "@/lib/permStatus";

/** Off until the Privacy Policy says a number we already hold can be sent to DOL too (policy-covers-switches.test.ts). */
export const DOL_RECHECK_OPEN: boolean = false;

/** The two appeal statuses: DOL has denied the case, and it's being looked at again. */
export function canRecheck(status: string | null | undefined): boolean {
  return !!status && getStatusMeaning(status)?.kind === "appeal";
}

export type RecheckAnswer =
  | { ok: true; status: string; moved: boolean; checkedAt: number }
  | { ok: false; reason: "not-eligible" | "budget" | "unavailable" | "none" };

/** What the check found, in a sentence, with the time DOL answered. */
export function recheckWords(a: RecheckAnswer): string {
  if (!a.ok) {
    if (a.reason === "budget") return "Today’s checks with DOL are used up. Our next daily check still covers this case.";
    if (a.reason === "none") return "DOL answered, and it has no case by this number right now.";
    if (a.reason === "not-eligible") return "This case isn’t at reconsideration or on appeal in our record any more. Reload the page to see where it is.";
    return "DOL didn’t answer. Try again in a minute.";
  }
  const at = clockLabel(a.checkedAt);
  return a.moved
    ? `DOL’s status is now ${prettyStatus(a.status)}, checked at ${at}. This page follows at our next daily check.`
    : `Still ${prettyStatus(a.status)}, checked with DOL at ${at}.`;
}
