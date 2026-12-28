import type { CaseListFilters, CaseListSort, CaseListSortField } from "@convex/lib/caseListTypes";

/**
 * The case list's view as an address: its filters, its order and its page, each left out at its default. The one
 * writer for the list itself and for the assistant, read back by parseURLFilters, parseURLSort and parseURLPage
 * (src/app/(authenticated)/cases/cases-storage.ts). No "use client": the chat route builds addresses with it too.
 */

/** The full list on a waiting account, beside its own cases (casesView.ts). */
export const ALL_CASES_PARAM = "all";

/** What the list can open with: the import box, or the menu that exports the cases shown. */
export const OPEN_PARAM = "open";
export const LIST_PANELS = ["import", "export"] as const;
export type ListPanel = (typeof LIST_PANELS)[number];

/** The list's group filter. A name a client detail may be in, so analytics takes it out of addresses (analyticsRedact.ts). */
export const GROUP_PARAM = "casegroup";

export const DEFAULT_SORT: CaseListSort = { sortBy: "deadline", sortOrder: "asc" };

/** What the list can be ordered by, for the assistant. "custom" is the order a person dragged, theirs alone to pick. */
export const LIST_SORTS = ["deadline", "updated", "employer", "status", "pwdFiled", "etaFiled", "i140Filed", "favorites"] as const satisfies readonly CaseListSortField[];

export function caseListParams(filters: CaseListFilters, sort: CaseListSort = DEFAULT_SORT, page = 1): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.progressStatus) params.set("progress", filters.progressStatus);
  if (filters.searchQuery) params.set("search", filters.searchQuery);
  if (filters.favoritesOnly) params.set("favorites", "true");
  if (filters.duplicatesOnly) params.set("duplicates", "true");
  if (filters.atNvc) params.set("nvc", "true");
  if (filters.visaStatus) params.set("visa", filters.visaStatus);
  if (filters.kind) params.set("kind", filters.kind);
  if (filters.group) params.set(GROUP_PARAM, filters.group);
  // True is the default: only the All tab is written.
  if (filters.activeOnly === false) params.set("activeOnly", "false");
  if (sort.sortBy !== DEFAULT_SORT.sortBy) params.set("sort", sort.sortBy);
  if (sort.sortOrder !== DEFAULT_SORT.sortOrder) params.set("order", sort.sortOrder);
  if (page > 1) params.set("page", String(page));
  return params;
}

/** A view of the case list, as the assistant asks for it. */
export interface ListView extends Omit<CaseListFilters, "activeOnly" | "group"> {
  sortBy?: CaseListSortField;
  sortOrder?: CaseListSort["sortOrder"];
  /** Closed and completed cases too; a closed or complete stage asks for them by itself. */
  includeClosed?: boolean;
  open?: ListPanel;
}

/**
 * The address that opens the list on a view. It always says whether closed cases are in, since an address with nothing
 * in it leaves the list on its last view; and it opens the full list, which a waiting account sees only by asking.
 */
export function caseListHref(view: ListView): string {
  const { sortBy = DEFAULT_SORT.sortBy, sortOrder = DEFAULT_SORT.sortOrder, includeClosed, open, ...filters } = view;
  const every = includeClosed === true || view.status === "closed" || view.status === "complete";
  const params = caseListParams(filters, { sortBy, sortOrder });
  params.set("activeOnly", every ? "false" : "true");
  params.set(ALL_CASES_PARAM, "1");
  if (open) params.set(OPEN_PARAM, open);
  return `/cases?${params}`;
}
