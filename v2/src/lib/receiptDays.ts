/**
 * The day count on a saved receipt: how long since it was filed, or how long the decision took. The days are the
 * case's own (convex/caseReceipts.ts), counted on the Eastern calendar.
 *
 * It stops at a final decision. A status we read says that a receipt was decided and never on which day (the day kept
 * beside it is when a check first saw it), so a receipt whose status is final and whose case holds no decision day
 * shows no count: a wait that had ended would otherwise keep growing.
 */
import { longDate } from "@convex/lib/months";
import { daysBetween } from "@/lib/time";

export interface ReceiptOwnDays {
  filed: string | null;
  received: string | null;
  approved: string | null;
  denied: string | null;
}

export interface ReceiptDayCount {
  days: number;
  /** "days since filing", "days from filing to approval". */
  words: string;
  /** What it counts from, and to once it's decided. */
  span: string;
}

/** The status groups that end a receipt (src/lib/myCase/caseCards.ts ENDS). */
const FINAL_GROUPS: ReadonlySet<string> = new Set(["approved", "denied", "withdrawn", "closed", "rejected", "revoked"]);

export function receiptDayCount(own: ReceiptOwnDays | undefined, group: string | null, today: string): ReceiptDayCount | null {
  // An answer kept from before the days came with the list has none.
  if (!own) return null;
  const from = own.filed ?? own.received;
  if (!from || from > today) return null;
  const start = own.filed ? "filing" : "USCIS received it";
  const approved = own.approved && own.approved <= today ? own.approved : null;
  const denied = !approved && own.denied && own.denied <= today ? own.denied : null;
  const to = approved ?? denied;
  const say = (iso: string) => longDate(iso) ?? iso;
  if (to) {
    if (to < from) return null;
    const days = daysBetween(from, to);
    return {
      days,
      words: `${days === 1 ? "day" : "days"} from ${own.filed ? "filing" : "receipt"} to ${approved ? "approval" : "denial"}`,
      span: `${say(from)} to ${say(to)}`,
    };
  }
  if (group && FINAL_GROUPS.has(group)) return null;
  const days = daysBetween(from, today);
  return { days, words: `${days === 1 ? "day" : "days"} since ${start}`, span: `Counted from ${say(from)}` };
}
