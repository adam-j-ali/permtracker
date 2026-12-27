/**
 * New things an email alert may tell about a follow made before the Privacy Policy named them: a new date on the same
 * USCIS status, and the application that may follow a seasonal wage request or job order.
 *
 * Section 19 of the policy: a new use of information already given waits until the person agrees. So by email each one
 * covers a follow confirmed after the text's day, and an older follow only once its address said yes. Browser and
 * Telegram follows made with no account or address are outside that section, and never come through here.
 *
 * The question rides on an alert the address gets anyway, as one line with a link, at most OFFERS_MAX times and never
 * after a yes. The link opens a page with a button (`/prefs/also` in convex/http.ts): mail scanners open every link, so
 * opening it alone agrees to nothing. Answers are kept like the policy's own (`policyConsents`): by the address's
 * one-way code, never the address.
 */
import { v, type Infer } from "convex/values";

import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { stepAfter, stepOf } from "../../src/lib/stepAfter";
import { actionUrl } from "./links";
import { consentKey } from "./policyConsentStore";
import { owedChange } from "./receiptDates";
import { RECEIPT_DATE_ALERT_OPEN } from "./receiptDateOpen";
import { easternDay } from "./time";
import { makeUnsubscribeToken } from "./unsubscribeToken";

export const alertUseValidator = v.union(v.literal("receiptDate"), v.literal("seasonalNext"));
export type AlertUse = Infer<typeof alertUseValidator>;

export const isAlertUse = (u: unknown): u is AlertUse => u === "receiptDate" || u === "seasonalNext";

/** How many emails may carry the question to one address. */
export const OFFERS_MAX = 2;

/** The purpose a question's link is signed for: a link for one use never answers the other. */
export const alertUsePurpose = (use: AlertUse): `alert-use:${string}` => `alert-use:${use}`;

/**
 * Whether a follow was confirmed after the day the policy's text naming both uses went live (`ALERT_USES_TEXT_DAY`, an
 * Eastern day, set once it has). Unset or mistyped, no follow counts as agreed by its date.
 */
export function confirmedUnderText(confirmedAt: number | undefined): boolean {
  const day = process.env.ALERT_USES_TEXT_DAY ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(day) && confirmedAt !== undefined && easternDay(confirmedAt) > day;
}

/** The address's row for a use: how often it was asked, and when it said yes. */
export async function alertUseRow(ctx: Pick<QueryCtx, "db">, email: string, use: AlertUse): Promise<Doc<"alertUseConsents"> | null> {
  const key = await consentKey(email);
  return await ctx.db
    .query("alertUseConsents")
    .withIndex("by_key_use", (q) => q.eq("key", key).eq("use", use))
    .first();
}

/** Whether this follow may be emailed about the new use. */
export async function emailCovered(ctx: Pick<QueryCtx, "db">, follow: { email: string; confirmedAt?: number }, use: AlertUse): Promise<boolean> {
  return confirmedUnderText(follow.confirmedAt) || (await alertUseRow(ctx, follow.email, use))?.agreedAt !== undefined;
}

/** `owedChange`, with a new date owed only to a watch it covers. */
export async function owedByEmail(
  ctx: Pick<QueryCtx, "db">,
  watch: Pick<Doc<"uscisWatches">, "email" | "confirmedAt" | "lastAlertedStatus" | "lastAlertedOn">,
  held: Pick<Doc<"uscisReceipts">, "status" | "uscisOn">,
): Promise<"status" | "date" | null> {
  const change = owedChange(watch, held);
  return change === "date" && !(await emailCovered(ctx, watch, "receiptDate")) ? null : change;
}

/** Whether a follow on this DOL number may be emailed about the filing after it. A PERM's has been in the policy all along. */
export async function nextFilingCovered(ctx: Pick<QueryCtx, "db">, follow: { email: string; confirmedAt?: number; caseNumber: string }): Promise<boolean> {
  return stepOf(follow.caseNumber)?.id === "perm" || (await emailCovered(ctx, follow, "seasonalNext"));
}

/** Whether the use's switch is on. For the application after a filing, also whether this filing has one. */
export function alertUseOpen(use: AlertUse, caseNumber?: string): boolean {
  if (use === "receiptDate") return RECEIPT_DATE_ALERT_OPEN;
  const step = caseNumber === undefined ? null : stepAfter(caseNumber);
  return step !== null && step.id !== "perm";
}

/**
 * Whether an alert may carry the question at all. Its own switch, so both notices can start for new follows while the
 * older ones are neither told nor asked.
 */
const asksByEmail = (): boolean => process.env.ALERT_USES_ASK_OPEN === "on";

/**
 * Take one of the address's OFFERS_MAX questions for the email about to be built: true when it may carry one. Counted
 * before the send, so no crash or second run asks a third time. None while the asking itself is off.
 */
export async function takeOffer(ctx: Pick<MutationCtx, "db">, email: string, use: AlertUse): Promise<boolean> {
  if (!asksByEmail()) return false;
  const row = await alertUseRow(ctx, email, use);
  if (row && (row.agreedAt !== undefined || row.shown >= OFFERS_MAX)) return false;
  if (row) await ctx.db.patch(row._id, { shown: row.shown + 1, shownAt: Date.now() });
  else await ctx.db.insert("alertUseConsents", { key: await consentKey(email), use, shown: 1, shownAt: Date.now() });
  return true;
}

/** The line an alert carries: the question, then the link's words. */
export interface AlertUseOffer {
  text: string;
  link: string;
  href: string;
}
const LINK_WORDS = "yes, tell me";

export async function alertUseOffer(email: string, use: AlertUse, secret: string, caseNumber?: string): Promise<AlertUseOffer> {
  const token = await makeUnsubscribeToken(email, secret, alertUsePurpose(use));
  const step = caseNumber ? stepOf(caseNumber) : null;
  return {
    text: use === "receiptDate" ? "Also tell me when USCIS moves the date on the same status:" : `Also tell me when ${step!.next} that may follow this ${step!.first} shows up:`,
    link: LINK_WORDS,
    href: `${actionUrl("/prefs/also", token)}&use=${use}`,
  };
}

/** The question in an email's plain text. */
export const offerText = (offer: AlertUseOffer | null): string[] => (offer ? ["", `${offer.text} ${offer.link}: ${offer.href}`] : []);

/** What the page behind the link asks, and what it says once it's answered. */
export const ALERT_USE_PAGE: Readonly<Record<AlertUse, { title: string; ask: string; done: string }>> = {
  receiptDate: {
    title: "Email you about new dates too?",
    ask: "USCIS prints a date with most statuses, and sometimes moves it while the status stays the same. We'd email you each time it's a later one, for every receipt you follow.",
    done: "We'll email you when USCIS puts a later date on a receipt you follow, from here on.",
  },
  seasonalNext: {
    title: "Email you about the application that comes next?",
    ask: "Once DOL issues an H-2B or CW-1 wage you follow, and from the day an H-2A job order you follow is filed, we'd look in DOL's published records for the application that may follow it, and email you about each one we find.",
    done: "We'll email you when an application that may follow a wage request or job order you follow shows up.",
  },
};
