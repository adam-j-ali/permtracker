/**
 * Cases page localStorage helpers and URL parsing utilities.
 * Extracted from CasesPageClient.tsx for cleaner separation.
 */

import { USCIS_UPDATE_FILTERS } from "@convex/lib/caseListTypes";
import { isKindFilter } from "@convex/lib/road/caseRoadView";
import { visaStatus, type VisaStatusKey } from "@convex/lib/visaStatus";
import { cleanListColumns, type ListColumn } from "@/components/cases/listColumns";
import { DEFAULT_SORT } from "@/lib/cases/caseListAddress";
import type { ViewMode } from "@/components/cases/ViewToggle";
import type {
  CaseListFilters,
  CaseListSort,
  CaseListSortField,
  SortOrder,
} from "@convex/lib/caseListTypes";
import type { CaseStatus, ProgressStatus } from "@convex/lib/dashboardTypes";

// ============================================================================
// CONSTANTS
// ============================================================================

export const DEFAULT_PAGE_SIZE = 12;
const PAGE_SIZE_STORAGE_KEY = "perm-tracker-page-size";
const VIEW_MODE_STORAGE_KEY = "perm-tracker-view-mode";
const LIST_COLUMNS_STORAGE_KEY = "perm-tracker-list-columns";
const SORT_STORAGE_KEY = "perm-tracker-sort";
const FILTERS_STORAGE_KEY = "perm-tracker-filters";
const GROUP_STORAGE_KEY = "perm-tracker-group";
export { DEFAULT_SORT };

// ============================================================================
// LOCAL STORAGE HELPERS
// ============================================================================

export function getStoredPageSize(): number {
  if (typeof window === "undefined") return DEFAULT_PAGE_SIZE;
  try {
    const stored = localStorage.getItem(PAGE_SIZE_STORAGE_KEY);
    if (stored) {
      const parsed = parseInt(stored, 10);
      if (!isNaN(parsed) && parsed > 0 && parsed <= 100) {
        return parsed;
      }
    }
  } catch {
    // localStorage unavailable (private browsing, SSR) — expected, use default
  }
  return DEFAULT_PAGE_SIZE;
}

export function setStoredPageSize(size: number): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(size));
  } catch {
    // localStorage unavailable or quota exceeded — expected, silently fail
  }
}

export function getStoredViewMode(): ViewMode {
  if (typeof window === "undefined") return "card";
  try {
    const stored = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (stored === "list" || stored === "card") {
      return stored;
    }
  } catch {
    // localStorage unavailable (private browsing, SSR) — expected, use default
  }
  return "card";
}

export function setStoredViewMode(mode: ViewMode): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
  } catch {
    // localStorage unavailable or quota exceeded — expected, silently fail
  }
}

/** The extra dates the list view shows; none until picked. */
export function getStoredListColumns(): ListColumn[] {
  if (typeof window === "undefined") return [];
  try {
    return cleanListColumns(JSON.parse(localStorage.getItem(LIST_COLUMNS_STORAGE_KEY) ?? "[]"));
  } catch {
    // Storage unavailable or its contents unreadable: no extra dates.
    return [];
  }
}

export function setStoredListColumns(columns: readonly ListColumn[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LIST_COLUMNS_STORAGE_KEY, JSON.stringify(columns));
  } catch {
    // Storage unavailable or full: the pick lasts until the page closes.
  }
}

export function getStoredSort(): CaseListSort | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = localStorage.getItem(SORT_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed && typeof parsed.sortBy === "string" && typeof parsed.sortOrder === "string") {
        return parsed as CaseListSort;
      }
    }
  } catch {
    // localStorage unavailable or corrupt data — expected, use default
  }
  return null;
}

export function setStoredSort(sort: CaseListSort): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify(sort));
  } catch {
    // localStorage unavailable or quota exceeded — expected, silently fail
  }
}

/**
 * The picked group lives in this tab alone: its name may be a client's, so it never goes in an address or stays on the
 * device. It's kept with the address it was picked at, so Back and a reload keep it and a link to another view doesn't
 * inherit it; an address with no view of its own takes it, as it takes the saved filters.
 */
export function getStoredGroup(search = ""): { group?: string } {
  if (typeof window === "undefined") return {};
  try {
    const stored = JSON.parse(sessionStorage.getItem(GROUP_STORAGE_KEY) ?? "null") as { name?: unknown; at?: unknown } | null;
    if (typeof stored?.name === "string" && (search === "" || stored.at === search)) return { group: stored.name };
  } catch {
    // Storage unavailable or unreadable: every group.
  }
  return {};
}

export function setStoredGroup(name: string | undefined, search: string): void {
  if (typeof window === "undefined") return;
  try {
    if (name) sessionStorage.setItem(GROUP_STORAGE_KEY, JSON.stringify({ name, at: search }));
    else sessionStorage.removeItem(GROUP_STORAGE_KEY);
  } catch {
    // Storage unavailable or full: the pick lasts until the list is left.
  }
}

/** The list's filters at an address: the address's own, and the tab's picked group. */
export const viewFilters = (searchParams: URLSearchParams): CaseListFilters => ({
  ...parseURLFilters(searchParams),
  ...getStoredGroup(searchParams.toString()),
});

export function getStoredFilters(): CaseListFilters | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = localStorage.getItem(FILTERS_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed && typeof parsed === "object") {
        return { ...(parsed as CaseListFilters), ...getStoredGroup() };
      }
    }
  } catch {
    // localStorage unavailable or corrupt data — expected, use default
  }
  return null;
}

export function setStoredFilters(filters: CaseListFilters): void {
  if (typeof window === "undefined") return;
  try {
    // The group stays out (setStoredGroup).
    localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify({ ...filters, group: undefined }));
  } catch {
    // localStorage unavailable or quota exceeded — expected, silently fail
  }
}

// ============================================================================
// URL PARAM PARSING
// ============================================================================

export function parseURLFilters(searchParams: URLSearchParams): CaseListFilters {
  const status = searchParams.get("status") as CaseStatus | null;
  const progressStatus = searchParams.get("progress") as ProgressStatus | null;
  const searchQuery = searchParams.get("search");
  const favoritesOnly = searchParams.get("favorites") === "true";
  const duplicatesOnly = searchParams.get("duplicates") === "true";
  // activeOnly defaults to true (Active tab is default), false only when explicitly set
  const activeOnlyParam = searchParams.get("activeOnly");
  const activeOnly = activeOnlyParam === "false" ? false : true;
  // A kind from the address only when it's one the list knows.
  const kindParam = searchParams.get("kind");
  const kind = isKindFilter(kindParam) ? kindParam : undefined;
  const visa = visaStatus(searchParams.get("visa"));
  const updates = USCIS_UPDATE_FILTERS.find((f) => f === searchParams.get("updates"));

  return {
    status: status || undefined,
    progressStatus: progressStatus || undefined,
    searchQuery: searchQuery || undefined,
    favoritesOnly: favoritesOnly || undefined,
    duplicatesOnly: duplicatesOnly || undefined,
    ...(searchParams.get("nvc") === "true" ? { atNvc: true } : {}),
    ...(visa ? { visaStatus: visa.key as VisaStatusKey } : {}),
    ...(updates ? { uscisUpdates: updates } : {}),
    activeOnly,
    ...(kind ? { kind } : {}),
  };
}

export function parseURLSort(searchParams: URLSearchParams): CaseListSort {
  const sortBy = searchParams.get("sort") as CaseListSortField | null;
  const sortOrder = searchParams.get("order") as SortOrder | null;

  return {
    sortBy: sortBy || DEFAULT_SORT.sortBy,
    sortOrder: sortOrder || DEFAULT_SORT.sortOrder,
  };
}

export function parseURLPage(searchParams: URLSearchParams): number {
  const page = searchParams.get("page");
  return page ? Math.max(1, parseInt(page, 10)) : 1;
}

// ============================================================================
// THE LIST QUERY'S ARGUMENTS
// ============================================================================

/**
 * The list's filters as a query sends them, every one of them: the list itself, "Select all" and "Export what's shown"
 * share this, so a filter can't narrow what a person sees and not what a bulk delete takes.
 */
export function caseListFilterArgs(filters: CaseListFilters) {
  return {
    status: filters.status,
    progressStatus: filters.progressStatus,
    searchQuery: filters.searchQuery,
    favoritesOnly: filters.favoritesOnly,
    duplicatesOnly: filters.duplicatesOnly,
    ...(filters.atNvc ? { atNvc: true } : {}),
    ...(filters.visaStatus ? { visaStatus: filters.visaStatus } : {}),
    ...(filters.uscisUpdates ? { uscisUpdates: filters.uscisUpdates } : {}),
    ...(filters.group ? { group: filters.group } : {}),
    activeOnly: filters.activeOnly,
    kind: filters.kind,
  };
}

/**
 * The arguments for `api.cases.listFiltered`. One builder for the case list
 * and for WarmAppQueries, which keeps the same query subscribed on every
 * signed-in page: Convex shares a subscription only when the arguments are
 * identical, so two hand-written copies would drift into two queries and the
 * warm one would warm nothing.
 */
export function caseListQueryArgs(
  filters: CaseListFilters,
  sort: CaseListSort,
  page: number,
  pageSize: number,
) {
  return {
    ...caseListFilterArgs(filters),
    sortBy: sort.sortBy,
    sortOrder: sort.sortOrder,
    page,
    pageSize,
  };
}

/**
 * What the case list asks for when it opens with no parameters in the URL:
 * the saved filters and sort (or the defaults), page 1, the saved page size.
 * The case list's own starting state is built from the same pieces.
 */
export function defaultCaseListQueryArgs() {
  const none = new URLSearchParams();
  return caseListQueryArgs(
    getStoredFilters() ?? parseURLFilters(none),
    getStoredSort() ?? parseURLSort(none),
    1,
    getStoredPageSize(),
  );
}
