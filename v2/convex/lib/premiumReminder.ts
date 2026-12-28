/**
 * The premium processing reminders' rules (convex/premiumReminders.ts sends them): an email on the day USCIS must act
 * on a case with premium processing, and one when that day passed with no decision or evidence request on the case, so
 * the premium fee is owed back (8 CFR 106.4(f)(4)). Both read the case's one premium clock, whichever form it's on
 * (perm/calculators/casePremium.ts): an I-140's, an O-1's, an H-1B's, an H-2B's or an OPT work permit's. An I-140's
 * period counts from the day USCIS received the I-907 when premium was asked for after filing, else from the receipt
 * date (the filing date while there's none), and every period starts again from the answer to a request for evidence.
 *
 * - **due**: the clock is running and today is its last day. Only that day: a day the run missed isn't sent late.
 * - **owed**: the clock ran out with nothing on the case, within OWED_WITHIN_DAYS of its last day. A period that ended
 *   long before the reminders began (or before the case was saved) is never announced as news.
 *
 * "Today" is USCIS's day, Eastern: the clock is USCIS's business days, whatever the reader's zone.
 *
 * Pure, so the sender, the case page and the tests share it.
 */
import {
  casePremium,
  premiumFormOf,
  premiumNoun,
  type CasePremiumFacts,
  type CasePremiumKind,
  type PremiumCountedFrom,
} from "./perm/calculators/casePremium";
import { petitionFormOf } from "./perm/greenCard";
import { premiumEventKind } from "./perm/calculators/premiumClock";
import { daysBetween, easternDay } from "./time";

/** One read of the case's receipt on USCIS's Case Status page: the status title, its group, when it was read. */
export interface UscisRead {
  status: string;
  group: string;
  checkedAt: number;
}

/**
 * The read of USCIS's own page that backs an "owed" email, or null. The dates saved on a case never do on their own:
 * many people don't type in an approval or a request for evidence, so a case showing neither proves nothing, and an
 * email saying a refund is owed when USCIS acted in time would be false. Only a read made after the period's last day
 * (an Eastern day later) whose status is still plainly waiting, and isn't a premium stop or the refund itself, backs
 * one. With none, no "owed" email goes: the day-of email already named the day.
 */
export function uscisShowsNoAction(reads: readonly UscisRead[], deadline: string, on: CasePremiumKind = "i140"): UscisRead | null {
  const newest = reads.filter((r) => easternDay(r.checkedAt) > deadline).sort((a, b) => b.checkedAt - a.checkedAt)[0];
  if (!newest || newest.group !== "waiting") return null;
  const kind = premiumEventKind(premiumFormOf(on), newest.status, newest.group);
  return kind === "stop" || kind === "refund" || kind === "decided" ? null : newest;
}

export type PremiumReminderKind = "due" | "owed";

/** Days after the clock's last day that a refund still owed is news. */
export const OWED_WITHIN_DAYS = 7;

export interface PremiumReminderEvent {
  kind: PremiumReminderKind;
  /** What the clock is on: an I-140, or another kind of case (sent only while PREMIUM_FORMS_OPEN is on). */
  on: CasePremiumKind;
  /** A petition's own form when it isn't the I-140 (petitionFormOf), which names it in the email. */
  form?: "I-360" | "I-526";
  /** The period's last day, "YYYY-MM-DD": the event's key, so a new period after an answer is a new event. */
  deadline: string;
  /** The period's length in business days: 15 for a petition (45 for EB-1C or a national interest waiver), 30 for an I-765. */
  days: number;
  /** What the clock counted from, for the email's words. */
  from: PremiumCountedFrom;
}

/** The reminder a case is owed on `today` (Eastern), or null. */
export function premiumReminderFor(c: CasePremiumFacts, today: string): PremiumReminderEvent | null {
  const premium = casePremium(c, today);
  const clock = premium?.clock;
  if (!premium || !clock?.deadline) return null;
  const petition = premium.kind === "i140" ? petitionFormOf(c as Parameters<typeof petitionFormOf>[0]) : "I-140";
  const event = { on: premium.kind, ...(petition !== "I-140" ? { form: petition } : {}), deadline: clock.deadline, days: clock.days, from: premium.from };
  if (clock.phase === "running" && clock.deadline === today) return { kind: "due", ...event };
  if (clock.phase === "owed" && daysBetween(clock.deadline, today) <= OWED_WITHIN_DAYS) return { kind: "owed", ...event };
  return null;
}

/** How to ask about a refund that hasn't come: USCIS's own line for a filed I-907 ("How Do I Request Premium Processing?"). */
export const PREMIUM_REFUND_ASK =
  "If no refund notice has come, call 866-315-5718, USCIS's line for a filed I-907, with the receipt number ready.";

/** Whether a count runs from the petition's own day, which holds only when premium was asked for with it. */
export const fromThePetition = (from: PremiumCountedFrom | null): from is "receipt" | "filing" => from === "receipt" || from === "filing";

/** How to put such a count right when premium was asked for after the petition was filed. */
export const LATER_I907 =
  "If premium processing was asked for after filing, add the day USCIS received the I-907 to the case and the count runs from it.";

/** The email's words, as the scheduled send carries them. */
export interface PremiumReminderContent extends PremiumReminderEvent {
  /** The name the greeting uses. */
  name: string;
  /** "your O-1 petition" for someone waiting on their own case; "the H-1B petition for A. Person at Acme Corp" for a case manager. */
  petition: string;
  /** The case's page, "/cases/<id>". */
  href: string;
  /** "owed" only: the Eastern day we last read the receipt on USCIS's Case Status page, still waiting. */
  readOn?: string;
}

/** The petition in a sentence: the person's own, or the case a manager keeps (caseInSentence's words). */
export function petitionWords(side: "waiting" | "managing", caseName: string, on: CasePremiumKind = "i140", form?: PremiumReminderEvent["form"]): string {
  const noun = form ?? premiumNoun(on);
  if (side === "waiting") return `your ${noun}`;
  return caseName ? `the ${noun} for ${caseName}` : `the ${noun} on your case`;
}

/** The Settings switch each kind's premium emails follow: an H-1B or H-2 case's dates have their own. */
export function premiumReminderSwitch(on: CasePremiumKind): "emailDeadlineReminderI140" | "emailDeadlineReminderWorkVisa" {
  return on === "h1b" || on === "h2b" ? "emailDeadlineReminderWorkVisa" : "emailDeadlineReminderI140";
}

/** What the clock counted from, in words. */
export const CLOCK_FROM_WORDS: Record<PremiumCountedFrom, string> = {
  i907: "the day USCIS received the I-907",
  receipt: "the receipt date",
  filing: "the filing date",
  clock: "the day USCIS's premium clock started",
  answer: "the day the answer to USCIS's request for evidence went back",
};

export function premiumReminderSubject(c: Pick<PremiumReminderContent, "kind" | "petition">): string {
  return c.kind === "due"
    ? `Premium processing: USCIS acts on ${c.petition} by today`
    : `Premium processing: the fee may be owed back on ${c.petition}`;
}
