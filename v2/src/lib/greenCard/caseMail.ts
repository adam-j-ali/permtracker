import { dolNumberKey } from "@convex/lib/dolCaseNumber";
import { watchedNumberOf, type WatchedField } from "@convex/lib/watchedNumber";

/** What the account emails about a DOL number: its follows, and whether case updates are emailed at all. */
export interface CaseMail {
  follows: readonly { caseNumber: string; confirmed: boolean; active: boolean }[];
  statusEmails?: boolean;
}

/** A case as its watch reads it: its switch, and the fields that say which number the watch follows. */
export type MailedCase = { watchEnabled?: boolean | null } & Partial<Record<WatchedField, unknown>>;

/** Whether an account emails its saved cases' DOL updates: email on, status updates on, and the watch on (absent is on). */
export function emailsCaseUpdates(p: { emailNotificationsEnabled?: boolean; emailStatusUpdates?: boolean; watchSavedCases?: boolean }): boolean {
  return p.emailNotificationsEnabled !== false && p.emailStatusUpdates !== false && p.watchSavedCases !== false;
}

/**
 * Whether a DOL number on a case emails its changes: its own follow (on once confirmed, pending before), else the case's
 * watch when the account emails case updates. The watch follows one number a case (watchedNumberOf), so a wage request
 * whose PERM is filed has no email left unless it's followed by itself.
 */
export function caseNumberAlert(c: MailedCase, number: string, mail: CaseMail | undefined): "on" | "pending" | "off" {
  const key = dolNumberKey(number);
  const follow = mail?.follows.find((a) => a.active && dolNumberKey(a.caseNumber) === key);
  if (follow) return follow.confirmed ? "on" : "pending";
  return watchedNumberOf(c) === key && c.watchEnabled !== false && mail?.statusEmails !== false ? "on" : "off";
}
