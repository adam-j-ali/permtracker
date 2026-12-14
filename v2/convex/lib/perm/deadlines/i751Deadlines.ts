/**
 * An I-751 case's two days ahead (../../i751Road.ts): the first of the 90 days to file the I-751 that removes the
 * conditions on a two-year green card, and the day that conditional card ends. Both are the one rule's days
 * (../calculators/conditionalResidence.ts i751WindowDays, 8 CFR 216.4(a)(1)).
 *
 * They hold on an open I-751 case until the I-751 is filed (its receipt or its filing day saved): from then the status
 * is extended while USCIS decides (216.4(a)(1): "Upon receipt of a properly filed Form I-751, the alien's conditional
 * permanent resident status shall be extended automatically"), so neither is a day to act on. The opening is a day to
 * act from: once it has passed the window is open, so no list shows it as late, but the reminders name it before it
 * comes, since the person files the I-751 themselves (as a work permit renewal's opening, ./renewalDeadlines.ts). The
 * card's end, once passed, stays listed as passed until the I-751 is filed: a real miss (216.4(a)(6)).
 *
 * The central deadline list (extractActiveDeadlines) reads this, so the dashboard, both calendars, the reminders and
 * the weekly summary list these dates by these names. Personal-only (perm/greenCard.ts PERSONAL_ONLY_FIELDS): never a
 * second reminder recipient, a firm's client view or a public figure.
 *
 * @module
 */

import { i751WindowDays, type I751WindowResult } from "../calculators/conditionalResidence";

export const I751_DEADLINE_TYPES = ["i751_window_opens", "conditional_card_ends"] as const;
export type I751DeadlineType = (typeof I751_DEADLINE_TYPES)[number];

/** What each date is called wherever it's listed: the dashboard, the calendars and the reminders. */
export const I751_DEADLINE_LABELS: Record<I751DeadlineType, string> = {
  i751_window_opens: "I-751 filing window opens",
  conditional_card_ends: "Conditional green card ends",
};

/** What the date means, in one plain line: shown in the reminder and beside the date in the calendars. */
export const I751_DEADLINE_NOTES: Record<I751DeadlineType, string> = {
  i751_window_opens: "Your 90 days to file your I-751 start. It has to reach USCIS before your conditional green card ends.",
  conditional_card_ends: "Your I-751 has to reach USCIS before this day. Once it's filed, your status is extended while USCIS decides.",
};

/** The opening the reminders name before it comes: the person files the I-751 themselves. */
export const I751_OPENINGS: ReadonlySet<I751DeadlineType> = new Set<I751DeadlineType>(["i751_window_opens"]);

/** Whether a deadline type is one of an I-751 case's. */
export function isI751DeadlineType(type: string): type is I751DeadlineType {
  return (I751_DEADLINE_TYPES as readonly string[]).includes(type);
}

/** The case's fields these dates are drawn from: the I-751's receipt and filing day, and the card's end. */
export const I751_INPUT_FIELDS = ["i751ReceiptNumber", "i751FilingDate", "conditionalCardEndDate"] as const;
export type I751InputField = (typeof I751_INPUT_FIELDS)[number];

/** Those fields as a case or a page holds them: each optional, an empty string or a null meaning none. */
export type I751DeadlineCase = Partial<Record<I751InputField, string | null>> & { caseBasis?: unknown };

/** Each of those fields the case holds a value in, and nothing else, so a case without them reads as it did. */
export function i751FieldsOf(c: Partial<Record<I751InputField, string | null | undefined>>): Partial<Record<I751InputField, string>> {
  const out: Partial<Record<I751InputField, string>> = {};
  for (const field of I751_INPUT_FIELDS) {
    const value = c[field];
    if (value) out[field] = value;
  }
  return out;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The I-751 is filed: its receipt or its filing day is saved. */
export function i751Filed(c: object): boolean {
  const { i751ReceiptNumber: receipt, i751FilingDate: filed } = c as { i751ReceiptNumber?: unknown; i751FilingDate?: unknown };
  return (typeof receipt === "string" && receipt.trim() !== "") || (typeof filed === "string" && DAY.test(filed));
}

/** The 90 days for the card's date the case keeps, whatever day it is; null without a real day. */
export function i751WindowOf(c: object): Pick<I751WindowResult, "opens" | "lastDay" | "expires"> | null {
  const ends = (c as { conditionalCardEndDate?: unknown }).conditionalCardEndDate;
  if (typeof ends !== "string" || !DAY.test(ends)) return null;
  try {
    return i751WindowDays(ends);
  } catch {
    // A saved day that isn't a real calendar day dates nothing.
    return null;
  }
}

/** Whether the two days hold for the case: an I-751 case not yet filed. */
export function i751DeadlinesHold(c: I751DeadlineCase): boolean {
  return c.caseBasis === "i751" && !i751Filed(c);
}

/** The day a kind falls on for the case, or undefined while the card's date is missing or isn't a real day. */
export function i751DeadlineDate(type: I751DeadlineType, c: I751DeadlineCase): string | undefined {
  const days = i751WindowOf(c);
  if (!days) return undefined;
  return type === "i751_window_opens" ? days.opens : days.expires;
}
