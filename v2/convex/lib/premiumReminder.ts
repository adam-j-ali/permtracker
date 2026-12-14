/**
 * The premium processing reminders' rules (convex/premiumReminders.ts sends them): an email on the day USCIS must act
 * on a premium I-140, and one when that day passed with no decision or evidence request on the case, so the premium fee
 * is owed back (8 CFR 106.4(f)(4)). Both read the site's one premium clock (perm/calculators/premiumClock.ts
 * i140PremiumClock): its period counts from the day USCIS received the I-907 when premium was asked for after filing,
 * else from the receipt date (the filing date while there's none), and starts again from the answer to a request for
 * evidence.
 *
 * - **due**: the clock is running and today is its last day. Only that day: a day the run missed isn't sent late.
 * - **owed**: the clock ran out with nothing on the case, within OWED_WITHIN_DAYS of its last day. A period that ended
 *   long before the reminders began (or before the case was saved) is never announced as news.
 *
 * "Today" is USCIS's day, Eastern: the clock is USCIS's business days, whatever the reader's zone.
 *
 * Pure, so the sender, the case page and the tests share it.
 */
import { i140PremiumClock, type PremiumI140Dates } from "./perm/calculators/premiumClock";
import { petitionFormOf, type EbCategory } from "./perm/greenCard";
import { daysBetween } from "./time";

export type PremiumReminderKind = "due" | "owed";

/** Days after the clock's last day that a refund still owed is news. */
export const OWED_WITHIN_DAYS = 7;

/** What the clock counted from, for the email's words. */
export type PremiumClockFrom = "i907" | "receipt" | "filing" | "answer";

export interface PremiumReminderEvent {
  kind: PremiumReminderKind;
  /** The period's last day, "YYYY-MM-DD": the event's key, so a new period after an answer is a new event. */
  deadline: string;
  /** The period's length in business days: 15, or 45 for EB-1C or a national interest waiver. */
  days: number;
  from: PremiumClockFrom;
}

/** The case fields the rules read. */
export type PremiumReminderCase = PremiumI140Dates & { ebCategory?: string | null };

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The reminder a case is owed on `today` (Eastern), or null. */
export function premiumReminderFor(c: PremiumReminderCase, today: string): PremiumReminderEvent | null {
  if (c.i140PremiumProcessing !== true) return null;
  // An EB-4's I-360 or an EB-5's I-526 has no premium processing (8 CFR 106.4(c)).
  if (petitionFormOf({ ebCategory: (c.ebCategory ?? undefined) as EbCategory | undefined }) !== "I-140") return null;
  const clock = i140PremiumClock(c, today);
  if (!clock?.deadline) return null;
  const from: PremiumClockFrom =
    clock.restarts > 0
      ? "answer"
      : c.i140I907ReceivedDate && ISO.test(c.i140I907ReceivedDate)
        ? "i907"
        : c.i140ReceiptDate && ISO.test(c.i140ReceiptDate)
          ? "receipt"
          : "filing";
  const event = { deadline: clock.deadline, days: clock.days, from };
  if (clock.phase === "running" && clock.deadline === today) return { kind: "due", ...event };
  if (clock.phase === "owed" && daysBetween(clock.deadline, today) <= OWED_WITHIN_DAYS) return { kind: "owed", ...event };
  return null;
}

/** How to ask about a refund that hasn't come: USCIS's own line for a filed I-907 ("How Do I Request Premium Processing?"). */
export const PREMIUM_REFUND_ASK =
  "If no refund notice has come, call 866-315-5718, USCIS's line for a filed I-907, with the receipt number ready.";

/** The email's words, as the scheduled send carries them. */
export interface PremiumReminderContent extends PremiumReminderEvent {
  /** The name the greeting uses. */
  name: string;
  /** "your I-140" for someone waiting on their own case; "the I-140 for A. Person at Acme Corp" for a case manager. */
  petition: string;
  /** The case's page, "/cases/<id>". */
  href: string;
}

/** The petition in a sentence: the person's own, or the case a manager keeps (caseInSentence's words). */
export function petitionWords(side: "waiting" | "managing", caseName: string): string {
  if (side === "waiting") return "your I-140";
  return caseName ? `the I-140 for ${caseName}` : "the I-140 on your case";
}

/** What the clock counted from, in words. */
export const CLOCK_FROM_WORDS: Record<PremiumClockFrom, string> = {
  i907: "the day USCIS received the I-907",
  receipt: "the receipt date",
  filing: "the filing date",
  answer: "the day the answer to USCIS's request for evidence went back",
};

export function premiumReminderSubject(c: Pick<PremiumReminderContent, "kind" | "petition">): string {
  return c.kind === "due"
    ? `Premium processing: USCIS acts on ${c.petition} by today`
    : `Premium processing: the fee may be owed back on ${c.petition}`;
}
