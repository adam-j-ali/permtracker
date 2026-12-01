/**
 * Which of a saved case's dates count in the public figures for an account that switched on "Count my cases in the
 * public figures" (Settings; convex/caseFigures.ts hands them to the hourly merge).
 *
 * The dates through the I-140 count since Nov 20 2026, as the Privacy Policy's "Cases You Choose to Count in the
 * Public Figures" lists them. The steps after it (the I-485, the work permit, the travel document, the consulate's
 * interview, the card) are a new use of dates people saved under the old text, so they count only once the policy
 * names them AND only for an account that accepted that version: LATER_DATES_COUNTED goes on in the same commit as the
 * policy's text, POLICY_CONSENT_VERSION moves to LATER_DATES_VERSION with its one-line summary, and
 * src/lib/__tests__/policy-covers-switches.test.ts fails a switch that's on without them.
 */

import { needsConsent } from "./policyConsent";

export const LATER_DATES_COUNTED = false;

/** The policy version that names the later dates: the policy page's date when its text ships, set with the switch. */
export const LATER_DATES_VERSION = "2026-12-02";

/** Whether an account's later dates count: the switch on, and that version or a newer one accepted. */
export function countsLaterDates(acceptedVersion: string | null | undefined, on: boolean = LATER_DATES_COUNTED): boolean {
  return on && !needsConsent(acceptedVersion, LATER_DATES_VERSION);
}

/** The case fields the later steps read (the cases table's own names). */
export const LATER_DATE_FIELDS = [
  "i485FilingDate",
  "i485ReceiptDate",
  "i485BiometricsDate",
  "i485InterviewDate",
  "i485ApprovalDate",
  "i485DenialDate",
  "eadApprovalDate",
  "apApprovalDate",
  "consularInterviewDate",
  "cardReceivedDate",
] as const;

export type LaterDateField = (typeof LATER_DATE_FIELDS)[number];

/** A case's later dates, only those it has. */
export function laterDates(c: Partial<Record<LaterDateField, string>>): Partial<Record<LaterDateField, string>> {
  const out: Partial<Record<LaterDateField, string>> = {};
  for (const f of LATER_DATE_FIELDS) {
    const d = c[f];
    if (typeof d === "string" && d !== "") out[f] = d;
  }
  return out;
}
