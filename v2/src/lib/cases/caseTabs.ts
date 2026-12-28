/**
 * A case page's tabs, by the name each has in its address (`?tab=`): the page's own tab bar and the assistant, which
 * opens them, read this one list. No "use client": the chat route reads it too.
 */
export const CASE_TAB_IDS = ["overview", "recruitment", "eta9089", "i140", "greenCard", "documents", "notes"] as const;

export type TabId = (typeof CASE_TAB_IDS)[number];

/** True for a tab this page has, so a value read from the address can be trusted. */
export function isTabId(value: string | null | undefined): value is TabId {
  return (CASE_TAB_IDS as readonly string[]).includes(value ?? "");
}

/** A case's address, opened on a tab; the overview is the bare page. */
export function caseTabPath(caseId: string, tab: TabId): string {
  return tab === "overview" ? `/cases/${caseId}` : `/cases/${caseId}?tab=${tab}`;
}
