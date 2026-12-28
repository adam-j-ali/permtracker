/**
 * A K-1 case's day to marry by, as the central deadline list carries it (extractActiveDeadlines), so the dashboard, the
 * app's calendar and the reminders name it. The day is the one rule's (../../k1Road.ts k1MarryBy): none before the day of
 * entry, once the wedding is in, or on a K-2's case. A passed day stays listed as passed until the wedding is in.
 *
 * Personal-only (perm/greenCard.ts PERSONAL_ONLY_FIELDS), and the Privacy Policy says we use a K-1 case's days to tell
 * the person the day to marry by: the reminder goes to the account alone, never to a second reminder recipient, never to
 * a calendar outside the app (no Google Calendar event, no feed row), a firm's client view or the assistant.
 *
 * @module
 */

import { isDerivative } from "../../derivative";
import { K1_MARRY_LABEL, k1MarryBy } from "../../k1Road";

export const K1_DEADLINE_TYPES = ["k1_marry_by"] as const;
export type K1DeadlineType = (typeof K1_DEADLINE_TYPES)[number];

export const K1_DEADLINE_LABELS: Record<K1DeadlineType, string> = { k1_marry_by: K1_MARRY_LABEL };

/** What the date means, in one plain line: shown in the reminder and beside the date in the app's calendar. */
export const K1_DEADLINE_NOTES: Record<K1DeadlineType, string> = {
  k1_marry_by: "It has to be the citizen who filed the I-129F. If your I-94 ends sooner, go by that day.",
};

/** Whether a deadline type is a K-1 case's. */
export function isK1DeadlineType(type: string): type is K1DeadlineType {
  return (K1_DEADLINE_TYPES as readonly string[]).includes(type);
}

/** The case's fields this day is drawn from: the day of entry and the wedding. */
export const K1_INPUT_FIELDS = ["k1EntryDate", "k1MarriageDate"] as const;
export type K1InputField = (typeof K1_INPUT_FIELDS)[number];

/** Those fields on a K-1 case's own, and nothing else: none on another kind of case or a K-2's (a derivative). */
export function k1FieldsOf(
  c: Partial<Record<K1InputField, string | null | undefined>> & { caseBasis?: unknown; derivative?: unknown; householdOf?: unknown },
): Partial<Record<K1InputField, string>> {
  const out: Partial<Record<K1InputField, string>> = {};
  if (c.caseBasis !== "k1" || isDerivative(c)) return out;
  for (const field of K1_INPUT_FIELDS) {
    const value = c[field];
    if (value) out[field] = value;
  }
  return out;
}

/** The day to marry by for the case, or undefined while there's none to give. */
export function k1DeadlineDate(c: object): string | undefined {
  return k1MarryBy(c) ?? undefined;
}
