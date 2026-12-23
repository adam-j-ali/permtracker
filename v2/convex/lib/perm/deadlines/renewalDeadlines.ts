/**
 * A green card case's work permit and travel document dates: the first day a renewal of the work permit (EAD) can be
 * filed, the day the work permit card expires, and the day the travel document (advance parole) expires.
 *
 * They belong to a pending I-485, on any basis or category (a family case and an EB-1 case file the I-485 too): filed
 * (or its receipt notice in), and neither approved nor denied, on an open case. A withdrawn case is closed, and a case
 * whose card has arrived is complete, so neither has them.
 *
 * The renewal's first day is a day to act from (calculators/eadRenewal.ts): once it has passed the window is open, so
 * no list shows it as late and no reminder is sent for it, as with every filing's opening. An expiry that has passed
 * stays listed as passed, like a PWD's, until a new card's day is entered or the I-485 is decided. The travel document
 * has no renewal window: USCIS states none.
 *
 * The central deadline list (extractActiveDeadlines) reads this, so the dashboard, both calendars, the reminders and
 * the weekly summary list these dates by these names. None of them is a step, and none counts in a public figure.
 *
 * @module
 */

import { isValidISODate } from "../dates";
import { i485Filed, type FiledInput } from "../filed";
import { EAD_RENEWAL_NOTE, eadRenewalOpens } from "../calculators/eadRenewal";

export const RENEWAL_DEADLINE_TYPES = ["ead_renewal_opens", "ead_expiration", "ap_expiration"] as const;
export type RenewalDeadlineType = (typeof RENEWAL_DEADLINE_TYPES)[number];

/** What each date is called wherever it's listed: the dashboard, the calendars and the reminders. */
export const RENEWAL_DEADLINE_LABELS: Record<RenewalDeadlineType, string> = {
  ead_renewal_opens: "Work permit renewal opens",
  ead_expiration: "Work permit card expires",
  ap_expiration: "Travel document expires",
};

/** Why a date falls where it does, in a sentence, for the kinds that need one: shown beside it in the calendars. */
export const RENEWAL_DEADLINE_NOTES: Partial<Record<RenewalDeadlineType, string>> = {
  ead_renewal_opens: EAD_RENEWAL_NOTE,
};

/**
 * The day a filing may first go in: a day to act from, never one a person can miss. Unlike a filing window an attorney
 * opens, the person files this renewal themselves, so the reminders name it (REMINDED_OPENINGS).
 */
export const RENEWAL_OPENINGS: ReadonlySet<RenewalDeadlineType> = new Set<RenewalDeadlineType>(["ead_renewal_opens"]);

/** Openings the reminder emails name, before the day: a filing the person makes themselves. */
export const REMINDED_OPENINGS: ReadonlySet<RenewalDeadlineType> = new Set<RenewalDeadlineType>(["ead_renewal_opens"]);

/** Whether a deadline type is one of the work permit's or the travel document's. */
export function isRenewalDeadlineType(type: string): type is RenewalDeadlineType {
  return (RENEWAL_DEADLINE_TYPES as readonly string[]).includes(type);
}

/** The case's fields these dates are drawn from: the I-485's filing and decision, and the two cards' ends. */
export const RENEWAL_INPUT_FIELDS = [
  "i485FilingDate",
  "i485ReceiptDate",
  "i485ApprovalDate",
  "i485DenialDate",
  "eadExpirationDate",
  "apExpirationDate",
] as const;
export type RenewalInputField = (typeof RENEWAL_INPUT_FIELDS)[number];

/** Those fields as a case or a page holds them: each optional, an empty string or a null meaning no date. */
export type RenewalDeadlineCase = Partial<Record<RenewalInputField, string | null>>;

/**
 * Each of those fields the case holds a value in, and nothing else: a case without them gives the deadline rules no
 * new key, so what they read for it stays as it was.
 */
export function renewalFieldsOf(c: RenewalDeadlineCase): Partial<Record<RenewalInputField, string>> {
  const out: Partial<Record<RenewalInputField, string>> = {};
  for (const field of RENEWAL_INPUT_FIELDS) {
    const value = c[field];
    if (value) out[field] = value;
  }
  return out;
}

/**
 * Where the I-485 stands, as these dates read it: an approval wins over a denial, as it does for the stage. Filed is by
 * its day, its receipt or a receipt that rides on it (filed.ts), so a case holding only a number is reminded too.
 */
export type I485Standing = "not-filed" | "pending" | "approved" | "denied";

export function i485Standing(c: RenewalDeadlineCase & FiledInput): I485Standing {
  if (c.i485ApprovalDate) return "approved";
  if (c.i485DenialDate) return "denied";
  if (i485Filed(c)) return "pending";
  return "not-filed";
}

/** The day a kind falls on for the case, or undefined while the date it's drawn from is missing or isn't a real day. */
export function renewalDeadlineDate(type: RenewalDeadlineType, c: RenewalDeadlineCase): string | undefined {
  switch (type) {
    case "ead_renewal_opens":
      return isValidISODate(c.eadExpirationDate) ? eadRenewalOpens(c.eadExpirationDate) : undefined;
    case "ead_expiration":
      return c.eadExpirationDate || undefined;
    case "ap_expiration":
      return c.apExpirationDate || undefined;
  }
}
