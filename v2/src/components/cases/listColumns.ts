/**
 * The dates a person can add to the case list's rows, off until picked and kept in this browser. Each is on the row
 * already (convex/lib/caseListHelpers.ts), worked out by convex/lib/perm: nothing is computed here. The recruitment
 * expiry and the ETA 9089 window go once the ETA 9089 is filed.
 */
import type { CaseCardDates } from "@convex/lib/caseListTypes";

export const LIST_COLUMNS = [
  { id: "recruitmentStart", label: "Recruitment began" },
  { id: "recruitmentExpires", label: "Recruitment expires" },
  { id: "etaWindowOpens", label: "ETA 9089 window opens" },
] as const satisfies readonly { id: keyof CaseCardDates; label: string }[];

export type ListColumn = (typeof LIST_COLUMNS)[number]["id"];

/** The saved picks that are still columns, each once, in the list's own order. */
export function cleanListColumns(value: unknown): ListColumn[] {
  return Array.isArray(value) ? LIST_COLUMNS.map((c) => c.id).filter((id) => value.includes(id)) : [];
}

/** The picks with one turned on or off. */
export function toggleListColumn(columns: readonly ListColumn[], id: ListColumn): ListColumn[] {
  return cleanListColumns(columns.includes(id) ? columns.filter((c) => c !== id) : [...columns, id]);
}
