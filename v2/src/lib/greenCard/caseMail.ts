/** What the account emails about a DOL number: its follows, and whether case updates are emailed at all. */
export interface CaseMail {
  follows: readonly { caseNumber: string; confirmed: boolean; active: boolean }[];
  statusEmails?: boolean;
}

/**
 * Whether a DOL number on a case emails its changes: its own follow (on once confirmed, pending before), else the case's
 * watch when the account emails case updates. The home's row and the case page's line both read it.
 */
export function caseNumberAlert(c: { watchEnabled?: boolean | null }, number: string, mail: CaseMail | undefined): "on" | "pending" | "off" {
  const key = number.trim().toUpperCase();
  const follow = mail?.follows.find((a) => a.active && a.caseNumber.trim().toUpperCase() === key);
  if (follow) return follow.confirmed ? "on" : "pending";
  return c.watchEnabled !== false && mail?.statusEmails !== false ? "on" : "off";
}
