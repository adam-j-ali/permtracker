/** The anchor of a case page's own account updates (AccountUpdateList scrolls to it once they've loaded). */
export const UPDATES_HASH = "#your-account-updates";

/** Where pressing a notification about a case goes. */
export function casePathFor(n: { caseId: string; opensAt?: "updates" }): string {
  return `/cases/${n.caseId}${n.opensAt === "updates" ? UPDATES_HASH : ""}`;
}
