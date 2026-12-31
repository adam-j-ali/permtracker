"use client";

import { BackToMine } from "@/components/layout/BackToMine";
import dynamic from "next/dynamic";
import { useQuery, useMutation, useConvex } from "convex/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState, useEffect, useTransition } from "react";
import { MyCasesList, type MyCaseCard } from "@/components/cases/MyCasesList";
import { ADD_CASE } from "@/components/dashboard/AddCaseButton";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { ArrowsDownUpIcon, BracketsCurlyIcon, CaretDownIcon, CheckSquareIcon, FileCsvIcon, IdentificationCardIcon, ListNumbersIcon, PlusIcon, UploadSimpleIcon, WarningIcon as AlertTriangle } from "@phosphor-icons/react";
import {
  DndContext,
  DragOverlay,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
} from "@dnd-kit/sortable";
import { restrictToWindowEdges } from "@dnd-kit/modifiers";
import { analytics } from "@/lib/analytics";
import { BULK_CHANGE_BATCH, BULK_DELETE_BATCH, inBatches } from "@/lib/cases/bulkBatches";
import { toast } from "@/lib/toast";
import { captureError } from "@/lib/sentry";
import { handleOperationError } from "@/lib/errors";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { duplicateParts } from "@convex/lib/caseLabel";
import { carriedList } from "@/lib/import/carriedList";
import { toImportCaseArgs } from "@/lib/import/importArgs";
import { usePageContextUpdater } from "@/lib/ai/page-context";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SortableCaseCard } from "@/components/cases/SortableCaseCard";
import { CaseCard } from "@/components/cases/CaseCard";
import { CaseFilterBar } from "@/components/cases/CaseFilterBar";
import { PageHeading } from "../components/PageHeading";
import { CasePagination } from "@/components/cases/CasePagination";
import { SelectionBar } from "@/components/cases/SelectionBar";
import { ImportModal } from "@/components/cases/ImportModal";
import { AddByNumberDialog } from "@/components/cases/AddByNumberDialog";
import { ViewToggle, type ViewMode } from "@/components/cases/ViewToggle";
import { CaseListView } from "@/components/cases/CaseListView";
import { ListColumnsMenu } from "@/components/cases/ListColumnsMenu";
import type { ListColumn } from "@/components/cases/listColumns";
import { onCaseArrowKeys } from "@/components/cases/caseArrowKeys";
import { CaseCapNotice } from "@/components/cases/CaseCapNotice";
import { CaseListEmptyState } from "@/components/cases/CaseListEmptyState";
import { SharedWithYouList } from "@/components/cases/shared/SharedWithYouList";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { useNavigationLoading } from "@/hooks/useNavigationLoading";
import { CasesLoadingSkeleton, NewUserEmptyState } from "./components";
import { sortCases } from "@convex/lib/caseListHelpers";
import { compareByCustomOrder, orderAfterDrag, orderLookup } from "@/lib/cases/customOrder";
import { CASE_DELETE_WARNING, caseDeleteWarning } from "@/lib/cases/deleteWarning";
import {
  exportFullCasesJSON,
  exportFullCasesCSV,
  type FullCaseData,
} from "@/lib/export";
import type {
  CaseCardData,
  CaseListFilters,
  CaseListSort,
} from "@convex/lib/caseListTypes";
import {
  DEFAULT_SORT,
  getStoredPageSize,
  setStoredPageSize,
  getStoredViewMode,
  setStoredViewMode,
  getStoredListColumns,
  setStoredListColumns,
  getStoredSort,
  setStoredSort,
  getStoredFilters,
  setStoredFilters,
  viewFilters,
  setStoredGroup,
  parseURLSort,
  parseURLPage,
  caseListFilterArgs,
  caseListQueryArgs,
} from "./cases-storage";
import { pushWithProgress } from "@/lib/navigationProgress";
import { useCw1CasesOpen } from "@/hooks/useCw1CasesOpen";
import { useCaseDeletedToast } from "@/hooks/useCaseDeletedToast";
import { useWorksAsColleague } from "@/hooks/useTeamPlace";
import { teamName, useTeamPeople } from "@/hooks/useTeamPeople";
import { AddToGroupMenu } from "@/components/groups/AddToGroupMenu";
import { useGroupNames } from "@/components/groups/useGroups";
import { givenTo, PersonMenu } from "@/components/team/PersonMenu";
import { NOBODY } from "@convex/lib/team";
import { ALL_CASES_PARAM, OPEN_PARAM, caseListHref, caseListParams } from "@/lib/cases/caseListAddress";
import { rememberCasesView, useListParams } from "@/lib/cases/casesView";
import { plainError } from "@/lib/caseWriteErrors";

/** The panels an address can open on the full list. */
const PANELS: ReadonlySet<string> = new Set(["import", "export"]);

const AccountPasteDialog = dynamic(() => import("@/components/cases/AccountPasteDialog"), { ssr: false });

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * Someone waiting on their own green card sees their roads (MyCasesList), with every case in a list a link away; a case
 * manager sees the list, as always.
 */
export function CasesPageClient() {
  const onboarding = useOnboardingOptional();
  const side = onboarding?.side ?? null;
  const router = useRouter();
  // The full list is its own address (?all=1), so Back from a case opened there returns to it (Dec 10 2026: it lived
  // in the page's memory, and every way back landed on the person's own cases). The case page's way back reads it too.
  const params = useSearchParams();
  // ?open=import or ?open=export (the assistant's way here) opens the full list's own panel, on either side.
  const everyCase = params.get(ALL_CASES_PARAM) === "1" || PANELS.has(params.get(OPEN_PARAM) ?? "");
  useEffect(() => {
    if (side === "waiting") rememberCasesView(everyCase ? "all" : "mine");
  }, [side, everyCase]);
  // Every case means every case: the closed ones too, and never the filters left on at the last visit.
  const setEveryCase = (all: boolean) => pushWithProgress(router, all ? caseListHref({ includeClosed: true }) : "/cases", { scroll: false });
  // While the side and the cases load, the list's own skeleton (the route's loading.tsx), never a blank page.
  if (onboarding && side === null) return <CasesLoadingSkeleton />;
  if (side === "waiting" && !everyCase) return <WaitingCases onShowAll={() => setEveryCase(true)} />;
  if (side === "waiting") {
    return (
      <>
        <BackToMine label="Back to your cases" onBack={() => setEveryCase(false)} />
        <CaseManagerCases />
      </>
    );
  }
  return <CaseManagerCases />;
}

/** The person's own roads: theirs first, then a spouse's or child's; the list when they keep none. */
function WaitingCases({ onShowAll }: { onShowAll: () => void }) {
  const cases = useQuery(api.cases.list, {});
  if (cases === undefined) return <CasesLoadingSkeleton />;
  const roads = [...cases]
    .filter((c) => c.isSample !== true && !("duplicateOf" in c && c.duplicateOf))
    .sort((a, b) => Number(!!("householdRole" in a && a.householdRole)) - Number(!!("householdRole" in b && b.householdRole)) || a._creationTime - b._creationTime);
  if (roads.length === 0) return <CaseManagerCases />;
  return <MyCasesList cases={roads as unknown as MyCaseCard[]} onShowAll={onShowAll} />;
}

function CaseManagerCases() {
  const router = useRouter();
  // The waiting side reaches this list too (every case, or no road yet): the firm's offers are for case managers.
  const onboarding = useOnboardingOptional();
  const managing = onboarding?.side !== "waiting";
  // On a firm's cases, deleting, bulk changes, import and a USCIS account's paste stay with the account holder.
  const colleague = useWorksAsColleague();
  const team = useTeamPeople();
  const assignCases = useMutation(api.teamCases.assign);
  const showEveryone = useMutation(api.teamCases.show);
  const searchParams = useListParams();

  // ============================================================================
  // URL STATE
  // ============================================================================

  // URL params win; with none, the saved filters and sort are the starting
  // state. Read in the initializers, not in an effect after mount: the effect
  // version sent the default query first, threw its answer away and asked
  // again, so the list loaded twice. Safe for hydration because the first
  // render, on the server and in the browser alike, is the loading skeleton,
  // which does not depend on either value (page size and view already work
  // this way).
  const hasURLParams = searchParams.toString().length > 0;
  const [filters, setFilters] = useState<CaseListFilters>(() =>
    hasURLParams ? viewFilters(searchParams) : getStoredFilters() ?? viewFilters(searchParams)
  );
  const [sort, setSort] = useState<CaseListSort>(() =>
    hasURLParams ? parseURLSort(searchParams) : getStoredSort() ?? parseURLSort(searchParams)
  );
  const [currentPage, setCurrentPage] = useState(() =>
    parseURLPage(searchParams)
  );
  const [pageSize, setPageSize] = useState(() => getStoredPageSize());
  const [viewMode, setViewMode] = useState<ViewMode>(() => getStoredViewMode());
  const [listColumns, setListColumns] = useState<ListColumn[]>(() => getStoredListColumns());

  // ============================================================================
  // VIEW MODE HANDLER
  // ============================================================================

  const handleViewModeChange = useCallback((mode: ViewMode) => {
    setViewMode(mode);
    setStoredViewMode(mode);
  }, []);

  const handleListColumnsChange = useCallback((columns: ListColumn[]) => {
    setListColumns(columns);
    setStoredListColumns(columns);
  }, []);

  // ============================================================================
  // SELECTION MODE STATE
  // ============================================================================

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedCaseIds, setSelectedCaseIds] = useState<Set<string>>(new Set());

  // ============================================================================
  // IMPORT MODAL STATE
  // ============================================================================

  const [importModalOpen, setImportModalOpen] = useState(false);
  // Setup asks for the cases itself, so the import window stays shut under it and the tour. After them it opens by
  // itself only for a list checked on the attorney page that wasn't added there (src/lib/import/carriedList.ts).
  const setupOpen = Boolean(onboarding?.showWizard || onboarding?.showTour);
  useEffect(() => {
    setImportModalOpen(!setupOpen && managing && !colleague && carriedList.read() !== null);
  }, [setupOpen, managing, colleague]);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  // ?open=import or ?open=export, how the assistant brings someone here. Taken out of the address once it's open, so a
  // reload or Back doesn't open it again. The person still picks the file, or presses the download.
  const panel = searchParams.get(OPEN_PARAM);
  useEffect(() => {
    if (panel !== "import" && panel !== "export") return;
    if (panel === "import") setImportModalOpen(!setupOpen);
    else setExportMenuOpen(true);
    const rest = new URLSearchParams(window.location.search);
    rest.delete(OPEN_PARAM);
    // The waiting side's own cases have no such panel: it stays on the full list it was brought to.
    if (!managing) rest.set(ALL_CASES_PARAM, "1");
    window.history.replaceState(null, "", `/cases${rest.size > 0 ? `?${rest}` : ""}`);
  }, [panel, managing, setupOpen]);
  // A client's USCIS account, pasted or dropped, saved on the cases picked for it. Offered once a client's case may take it.
  const cw1Open = useCw1CasesOpen();
  const pasteOpen = useQuery(api.uscisAccountReads.pasteClientIsOpen) === true && !colleague;
  const [accountOpen, setAccountOpen] = useState(false);
  const [byNumberOpen, setByNumberOpen] = useState(false);

  // ============================================================================
  // BULK OPERATION STATE
  // ============================================================================

  const [bulkOperationLoading, setBulkOperationLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    type: "delete" | "archive" | "reopen" | null;
    count: number;
  }>({
    open: false,
    type: null,
    count: 0,
  });

  // ============================================================================
  // SINGLE CASE CONFIRMATION STATE
  // ============================================================================

  const [singleCaseConfirm, setSingleCaseConfirm] = useState<{
    open: boolean;
    type: "delete" | "archive" | null;
    caseId: string | null;
    caseName: string;
  }>({
    open: false,
    type: null,
    caseId: null,
    caseName: "",
  });
  const [singleCaseLoading, setSingleCaseLoading] = useState(false);

  // ============================================================================
  // LOADING STATES
  // ============================================================================

  const { isNavigating: isAddingCase, navigateTo: navigateToAddCase } = useNavigationLoading();

  // Track initial load to prevent skeleton flash on filter changes
  const [hasInitiallyLoaded, setHasInitiallyLoaded] = useState(false);
  const [isPending, startTransition] = useTransition();

  // ============================================================================
  // DRAG AND DROP STATE
  // ============================================================================

  // Custom order state (local reordering before save)
  const [localOrder, setLocalOrder] = useState<string[]>([]);
  // Active drag item ID — drives DragOverlay rendering
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  // Convex queries and mutations
  // How many cases each stage holds, the dashboard's own count: the one-tap filters offer only stages with a case.
  const stages = useQuery(api.dashboard.getSummary);
  const visas = useQuery(api.visaStatus.mine);
  // Whether any case has a saved or shown USCIS account: only then is the last update offered as a sort and a filter.
  const lastUpdates = useQuery(api.firmUpdates.lastUpdatesForFirm);
  const hasUpdates = (lastUpdates?.length ?? 0) > 0;
  const groups = useGroupNames();
  const customOrderData = useQuery(api.userCaseOrder.getCaseOrder);
  const saveCaseOrderMutation = useMutation(api.userCaseOrder.saveCaseOrder);
  const importCasesMutation = useMutation(api.cases.importCases);
  const bulkRemoveMutation = useMutation(api.cases.bulkRemove);
  const bulkUpdateStatusMutation = useMutation(api.cases.bulkUpdateStatus);
  const bulkUpdateCalendarSyncMutation = useMutation(api.cases.bulkUpdateCalendarSync);
  const removeMutation = useMutation(api.cases.remove);
  const sayDeleted = useCaseDeletedToast();
  const updateMutation = useMutation(api.cases.update);
  const isCalendarConnected = !!useQuery(api.googleAuth.isGoogleCalendarConnected);
  const convex = useConvex();

  // Drag sensors — PointerSensor for mouse, TouchSensor for mobile (with
  // hold delay to discriminate scroll from drag), KeyboardSensor for a11y.
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // 8px movement required to start drag (prevents accidental drags)
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 200, // 200ms hold before drag starts — lets scroll pass through
        tolerance: 5, // 5px movement tolerance during delay
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  // ============================================================================
  // SYNC URL PARAMS ON MOUNT (only update if values actually changed)
  // ============================================================================

  useEffect(() => {
    // When URL has no params (e.g., navigating to /cases via nav link),
    // skip syncing from URL — let localStorage restoration handle state.
    if (searchParams.toString().length === 0) return;

    const urlFilters = viewFilters(searchParams);
    const urlSort = parseURLSort(searchParams);
    const urlPage = parseURLPage(searchParams);

    // Only update state if values actually differ (prevents unnecessary re-renders)
    setFilters((prev) => {
      if (
        prev.status === urlFilters.status &&
        prev.progressStatus === urlFilters.progressStatus &&
        prev.searchQuery === urlFilters.searchQuery &&
        prev.favoritesOnly === urlFilters.favoritesOnly &&
        prev.duplicatesOnly === urlFilters.duplicatesOnly &&
        prev.atNvc === urlFilters.atNvc &&
        prev.uscisUpdates === urlFilters.uscisUpdates &&
        prev.visaStatus === urlFilters.visaStatus &&
        prev.activeOnly === urlFilters.activeOnly &&
        prev.kind === urlFilters.kind &&
        prev.group === urlFilters.group
      ) {
        return prev; // No change, return same reference
      }
      return urlFilters;
    });

    setSort((prev) => {
      if (prev.sortBy === urlSort.sortBy && prev.sortOrder === urlSort.sortOrder) {
        return prev;
      }
      return urlSort;
    });

    setCurrentPage((prev) => (prev === urlPage ? prev : urlPage));
  }, [searchParams]);

  // ============================================================================
  // UPDATE URL PARAMS
  // ============================================================================

  const updateURL = useCallback(
    (newFilters: CaseListFilters, newSort: CaseListSort, newPage: number) => {
      const params = caseListParams(newFilters, newSort, newPage);
      // The waiting side's full list keeps its own address while its filters change.
      if (window.location.search.includes(`${ALL_CASES_PARAM}=1`)) params.set(ALL_CASES_PARAM, "1");
      setStoredGroup(newFilters.group, params.toString());
      const newURL = params.toString() ? `?${params.toString()}` : "/cases";
      pushWithProgress(router, newURL, { scroll: false });
    },
    [router]
  );

  // ============================================================================
  // HANDLERS
  // ============================================================================

  const handleFiltersChange = useCallback(
    (newFilters: CaseListFilters) => {
      // Use transition to keep old content visible while loading new results
      startTransition(() => {
        setFilters(newFilters);
        setStoredFilters(newFilters); // Persist to localStorage
        setCurrentPage(1); // Reset to page 1 on filter change
        setLocalOrder([]); // Clear drag order when changing filters
        updateURL(newFilters, sort, 1);
      });
    },
    [sort, updateURL]
  );

  const handleSortChange = useCallback(
    (newSort: CaseListSort) => {
      setSort(newSort);
      setStoredSort(newSort); // Persist to localStorage
      setCurrentPage(1); // Reset to page 1 on sort change
      setLocalOrder([]); // Clear drag order when changing sort
      updateURL(filters, newSort, 1);
    },
    [filters, updateURL]
  );

  const handlePageChange = useCallback(
    (page: number) => {
      setCurrentPage(page);
      updateURL(filters, sort, page);
    },
    [filters, sort, updateURL]
  );

  const handlePageSizeChange = useCallback(
    (size: number) => {
      setPageSize(size);
      setStoredPageSize(size); // Persist to localStorage
      setCurrentPage(1); // Reset to page 1 on page size change
      updateURL(filters, sort, 1);
    },
    [filters, sort, updateURL]
  );

  // ============================================================================
  // DATA FETCHING (Server-side filtering, sorting, and pagination)
  // ============================================================================

  // Send all parameters to server - server handles everything
  // Built by the same function WarmAppQueries uses, so returning to this page
  // with the saved filters finds the query already subscribed and answered.
  const caseListDataRaw = useQuery(
    api.cases.listFiltered,
    caseListQueryArgs(filters, sort, currentPage, pageSize),
  );

  // Cache the last successful result to prevent skeleton flash during re-fetches
  const [cachedCaseListData, setCachedCaseListData] = useState(caseListDataRaw);

  // Update cache when new data arrives
  useEffect(() => {
    if (caseListDataRaw !== undefined) {
      setCachedCaseListData(caseListDataRaw);
      setHasInitiallyLoaded(true);
    }
  }, [caseListDataRaw]);

  // Use cached data when query is loading (prevents skeleton flash)
  const caseListData = caseListDataRaw ?? (hasInitiallyLoaded ? cachedCaseListData : undefined);
  const isRefetching = caseListDataRaw === undefined && hasInitiallyLoaded;

  // Apply client-side ordering when user has dragged (localOrder) or using custom sort
  const processedCases = useMemo(() => {
    if (!caseListData) return [];

    const cases = [...caseListData.cases];

    // If user just dragged (localOrder set), apply that order immediately
    // This keeps the visual reorder without switching sort modes
    if (localOrder.length > 0) {
      const order = orderLookup(localOrder);
      // A case that isn't in localOrder keeps the server's order.
      cases.sort((a, b) => compareByCustomOrder(order, a._id, b._id) || 0);
      return cases;
    }

    // If custom sort mode, apply saved custom order
    if (sort.sortBy === "custom" && customOrderData?.caseIds?.length) {
      const order = orderLookup(customOrderData.caseIds);
      cases.sort((a, b) => {
        const placed = compareByCustomOrder(order, a._id, b._id);
        if (placed !== undefined) return placed;
        // Fallback for new cases not in custom order — sort them using the
        // base sort method that was active when custom order was saved.
        const baseSortBy = customOrderData.baseSortMethod || "deadline";
        const baseSortOrder = customOrderData.baseSortOrder || "asc";
        const sorted = sortCases([a, b], baseSortBy, baseSortOrder);
        return sorted[0]?._id === a._id ? -1 : 1;
      });
      return cases;
    }

    // Otherwise, server already sorted correctly
    return cases;
  }, [caseListData, sort.sortBy, localOrder, customOrderData]);

  // Check if any selected cases are closed (enables the Reopen button)
  const hasClosedCases = useMemo(() => {
    if (selectedCaseIds.size === 0) return false;
    return processedCases.some(
      (c) => selectedCaseIds.has(c._id) && c.caseStatus === "closed"
    );
  }, [selectedCaseIds, processedCases]);

  // ============================================================================
  // PAGE CONTEXT (for chat AI awareness)
  // ============================================================================

  const { setPageData } = usePageContextUpdater();

  // Update page context when visible cases or selection changes
  useEffect(() => {
    setPageData({
      visibleCaseIds: processedCases.map((c) => c._id),
      selectedCaseIds: Array.from(selectedCaseIds),
      filters: {
        status: filters.status || undefined,
        progressStatus: filters.progressStatus || undefined,
        searchText: filters.searchQuery || undefined,
        favoritesOnly: filters.favoritesOnly || undefined,
      },
      pagination: {
        page: currentPage,
        pageSize: pageSize,
        totalCount: caseListData?.pagination?.totalCount,
      },
    });
  }, [
    processedCases,
    selectedCaseIds,
    filters,
    currentPage,
    pageSize,
    caseListData?.pagination?.totalCount,
    setPageData,
  ]);

  // ============================================================================
  // DRAG HANDLERS
  // ============================================================================

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  }, []);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      setActiveDragId(null);
      const { active, over } = event;

      if (!over || active.id === over.id) {
        return;
      }

      // Get current case IDs from processed cases
      const currentIds = processedCases.map((c) => c._id);
      const activeId = String(active.id);
      const overId = String(over.id);
      const oldIndex = currentIds.findIndex((id) => id === activeId);
      const newIndex = currentIds.findIndex((id) => id === overId);

      if (oldIndex === -1 || newIndex === -1) {
        console.warn(
          `[CasesPage] Drag target not found: activeId=${activeId} (${oldIndex}), overId=${overId} (${newIndex})`
        );
        return;
      }

      // Reorder locally - this will immediately update the display
      const newOrder = arrayMove(currentIds, oldIndex, newIndex);
      setLocalOrder(newOrder);

      // Save to Convex (auto-save) - save current sort as base for custom order
      try {
        // The whole list in the order it stood in, with this page's cases in their new places.
        const whole = await convex.query(api.cases.listFiltered, { sortBy: sort.sortBy, sortOrder: sort.sortOrder, pageSize: 0 });
        await saveCaseOrderMutation({
          caseIds: orderAfterDrag(whole.cases.map((c) => c._id), newOrder) as Id<"cases">[],
          filters: {
            status: filters.status,
            progressStatus: filters.progressStatus,
            searchQuery: filters.searchQuery,
            favoritesOnly: filters.favoritesOnly,
          },
          // What a case added later sorts by: a drag on a dragged list keeps what the list was first dragged over.
          baseSortMethod:
            sort.sortBy === "custom"
              ? (customOrderData?.baseSortMethod ?? "deadline")
              : sort.sortBy === "favorites"
                ? "deadline"
                : sort.sortBy,
          baseSortOrder: sort.sortBy === "custom" ? (customOrderData?.baseSortOrder ?? "asc") : sort.sortOrder,
        });

        // Clear local order so the server's reactive query takes over,
        // preventing stale local state from masking future server updates.
        setLocalOrder([]);
        // The saved order shows only under "Custom order". A drop made under another sort turns the sort to it,
        // or the list would go on showing the other sort and the card would snap back.
        if (sort.sortBy !== "custom") {
          // On the same page: every case is where it was, but for the drag.
          const dragged: CaseListSort = { sortBy: "custom", sortOrder: sort.sortOrder };
          setSort(dragged);
          setStoredSort(dragged);
          updateURL(filters, dragged, currentPage);
        }
        toast.success("Order saved");
      } catch (error) {
        handleOperationError(error, {
          userMessage: "Couldn’t save the order. Try again.",
        });
        setLocalOrder([]); // Reset on error
      }
    },
    [
      processedCases,
      saveCaseOrderMutation,
      filters,
      sort,
      convex,
      customOrderData,
      currentPage,
      updateURL,
    ]
  );

  // Reset overlay on drag cancel (Escape key or context lost).
  // localOrder is only mutated in handleDragEnd, so no revert needed here.
  const handleDragCancel = useCallback(() => {
    setActiveDragId(null);
  }, []);

  // ============================================================================
  // SELECTION HANDLERS
  // ============================================================================

  const handleToggleSelectionMode = useCallback(() => {
    setSelectionMode((prev) => !prev);
    // Clear selections when exiting selection mode
    if (selectionMode) {
      setSelectedCaseIds(new Set());
    }
  }, [selectionMode]);

  const handleSelectCase = useCallback((id: string) => {
    setSelectedCaseIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleSelectAll = useCallback(async () => {
    try {
      // Fetch ALL case IDs matching current filters (not just current page)
      const allIds = await convex.query(api.cases.listFilteredIds, caseListFilterArgs(filters));
      setSelectedCaseIds(new Set(allIds));
    } catch (error) {
      console.error("Failed to fetch all case IDs:", error);
      captureError(error);
      // Fallback to current page if query fails
      const currentPageIds = processedCases.map((c) => c._id);
      setSelectedCaseIds(new Set(currentPageIds));
      toast.error("Couldn’t select all cases. Selected current page only.");
    }
  }, [convex, filters, processedCases]);

  const handleDeselectAll = useCallback(() => {
    setSelectedCaseIds(new Set());
  }, []);

  // One export path for the menu and the selection bar: fetch the full cases,
  // write the file, say how many went out.
  const exportCases = useCallback(async (
    ids: import("@convex/_generated/dataModel").Id<"cases">[],
    format: "csv" | "json",
  ) => {
    if (ids.length === 0) {
      toast.error("No cases to export");
      return;
    }
    const label = format === "csv" ? "CSV" : "JSON";
    setExportLoading(true);
    try {
      const fullCases = await convex.query(api.cases.listByIds, { ids });
      if (fullCases.length === 0) {
        toast.error("Couldn’t load the cases to export");
        return;
      }
      const saved = new Map(lastUpdates?.map((u) => [u.caseId, u.savedOn]));
      const rows = (fullCases as FullCaseData[]).map((c) => ({ ...c, lastUscisUpdate: saved.get(c._id as (typeof fullCases)[number]["_id"]) ?? undefined }));
      if (format === "csv") exportFullCasesCSV(rows);
      else exportFullCasesJSON(rows);
      analytics.capture("cases_exported", { format, count: fullCases.length });
      toast.success(`Exported ${fullCases.length} case${fullCases.length === 1 ? "" : "s"} as ${label}`);
    } catch (error) {
      console.error(`Failed to export ${label}:`, error);
      captureError(error);
      toast.error(plainError(error, `Couldn’t export ${label}. Try again in a minute.`));
    } finally {
      setExportLoading(false);
    }
  }, [convex, lastUpdates]);

  const handleExportCSV = useCallback(
    () => exportCases(Array.from(selectedCaseIds) as import("@convex/_generated/dataModel").Id<"cases">[], "csv"),
    [exportCases, selectedCaseIds],
  );
  const handleExportJSON = useCallback(
    () => exportCases(Array.from(selectedCaseIds) as import("@convex/_generated/dataModel").Id<"cases">[], "json"),
    [exportCases, selectedCaseIds],
  );

  // The Import / export menu exports what the list shows: every case matching
  // the current filters and search, not just this page.
  const handleExportShown = useCallback(async (format: "csv" | "json") => {
    try {
      const ids = await convex.query(api.cases.listFilteredIds, caseListFilterArgs(filters));
      await exportCases(ids, format);
    } catch (error) {
      captureError(error);
      toast.error("Couldn’t gather the cases to export");
    }
  }, [convex, filters, exportCases]);

  const handleBulkDelete = useCallback(() => {
    setConfirmDialog({
      open: true,
      type: "delete",
      count: selectedCaseIds.size,
    });
  }, [selectedCaseIds.size]);

  const handleBulkArchive = useCallback(() => {
    setConfirmDialog({
      open: true,
      type: "archive",
      count: selectedCaseIds.size,
    });
  }, [selectedCaseIds.size]);

  const handleBulkReopen = useCallback(() => {
    setConfirmDialog({
      open: true,
      type: "reopen",
      count: selectedCaseIds.size,
    });
  }, [selectedCaseIds.size]);

  const handleBulkCalendarSync = useCallback(
    async (enable: boolean) => {
      if (selectedCaseIds.size === 0) return;

      setBulkOperationLoading(true);
      const ids = Array.from(selectedCaseIds) as import("@convex/_generated/dataModel").Id<"cases">[];

      try {
        const result = await inBatches(ids, BULK_CHANGE_BATCH, (batch) => bulkUpdateCalendarSyncMutation({ ids: batch, calendarSyncEnabled: enable }));

        const action = enable ? "synced" : "unsynced";
        if (result.successCount > 0) {
          toast.success(
            `${result.successCount} case${result.successCount !== 1 ? "s" : ""} ${action}`
          );
        }
        if (result.failedCount > 0) {
          toast.error(
            `Couldn’t ${enable ? "sync" : "unsync"} ${result.failedCount} case${result.failedCount !== 1 ? "s" : ""}. Try again.`
          );
        }

        // Clear selection after successful operation
        setSelectedCaseIds(new Set());
        setSelectionMode(false);
      } catch (error) {
        handleOperationError(error, {
          userMessage: `Couldn’t ${enable ? "sync" : "unsync"} the cases. Try again.`,
        });
      } finally {
        setBulkOperationLoading(false);
      }
    },
    [selectedCaseIds, bulkUpdateCalendarSyncMutation]
  );

  const handleGive = async (to: Id<"users"> | null) => {
    if (!team || selectedCaseIds.size === 0) return;
    setBulkOperationLoading(true);
    try {
      const { given } = await assignCases({ ids: [...selectedCaseIds] as Id<"cases">[], to });
      const name = teamName(team, to);
      const count = `${given} ${given === 1 ? "case" : "cases"}`;
      toast.success(name === null ? `Nobody has ${count === "1 case" ? "that case" : `those ${count}`} now.` : name === "You" ? `You have ${count} more.` : `${count} given to ${name}.`);
      setSelectedCaseIds(new Set());
      setSelectionMode(false);
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn't give the cases. Try again." });
    } finally {
      setBulkOperationLoading(false);
    }
  };

  const handleConfirmBulkAction = useCallback(async () => {
    if (!confirmDialog.type) return;

    setBulkOperationLoading(true);
    const ids = Array.from(selectedCaseIds) as import("@convex/_generated/dataModel").Id<"cases">[];

    try {
      if (confirmDialog.type === "delete") {
        const result = await inBatches(ids, BULK_DELETE_BATCH, (batch) => bulkRemoveMutation({ ids: batch }));
        if (result.successCount > 0) {
          analytics.capture("case_deleted", { count: result.successCount, bulk: true });
          sayDeleted(result.answers.flatMap((r) => r.deletedIds));
        }
        if (result.failedCount > 0) {
          toast.error(`Couldn’t delete ${result.failedCount} case${result.failedCount !== 1 ? "s" : ""}. Try again.`);
        }
      } else if (confirmDialog.type === "archive") {
        const result = await inBatches(ids, BULK_CHANGE_BATCH, (batch) => bulkUpdateStatusMutation({ ids: batch, status: "closed" }));
        if (result.successCount > 0) {
          analytics.capture("case_archived", { count: result.successCount, bulk: true });
          toast.success(`Closed ${result.successCount} case${result.successCount !== 1 ? "s" : ""}`);
        }
        if (result.unchangedCount) {
          toast.info(`${result.unchangedCount} case${result.unchangedCount !== 1 ? "s were" : " was"} already closed`);
        }
        if (result.failedCount > 0) {
          toast.error(`Couldn’t close ${result.failedCount} case${result.failedCount !== 1 ? "s" : ""}. Try again.`);
        }
      } else if (confirmDialog.type === "reopen") {
        // Reopening puts each case at the stage its dates support (the server
        // reads "pwd" on a closed case as "reopen"), as reopening one case does.
        const result = await inBatches(ids, BULK_CHANGE_BATCH, (batch) => bulkUpdateStatusMutation({ ids: batch, status: "pwd" }));
        if (result.successCount > 0) {
          toast.success(`Reopened ${result.successCount} case${result.successCount !== 1 ? "s" : ""}`);
        }
        if (result.failedCount > 0) {
          toast.error(`Couldn’t reopen ${result.failedCount} case${result.failedCount !== 1 ? "s" : ""}. Try again.`);
        }
      }

      // Clear selection and close dialog
      setSelectedCaseIds(new Set());
      setConfirmDialog({ open: false, type: null, count: 0 });
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t change the selected cases. Try again.",
      });
    } finally {
      setBulkOperationLoading(false);
    }
  }, [confirmDialog.type, selectedCaseIds, bulkRemoveMutation, bulkUpdateStatusMutation, sayDeleted]);

  const handleCancelConfirmDialog = useCallback(() => {
    setConfirmDialog({ open: false, type: null, count: 0 });
  }, []);

  // ============================================================================
  // SINGLE CASE DELETE/ARCHIVE HANDLERS
  // ============================================================================

  const handleSingleCaseDeleteRequest = useCallback((caseId: string, caseName: string) => {
    setSingleCaseConfirm({
      open: true,
      type: "delete",
      caseId,
      caseName,
    });
  }, []);

  const handleSingleCaseArchiveRequest = useCallback((caseId: string, caseName: string) => {
    setSingleCaseConfirm({
      open: true,
      type: "archive",
      caseId,
      caseName,
    });
  }, []);

  const handleConfirmSingleCaseAction = useCallback(async () => {
    if (!singleCaseConfirm.type || !singleCaseConfirm.caseId) return;

    setSingleCaseLoading(true);
    const caseId = singleCaseConfirm.caseId as import("@convex/_generated/dataModel").Id<"cases">;

    try {
      if (singleCaseConfirm.type === "delete") {
        await removeMutation({ id: caseId });
        analytics.capture("case_deleted", { case_id: caseId, bulk: false });
        sayDeleted([caseId]);
      } else if (singleCaseConfirm.type === "archive") {
        await updateMutation({ id: caseId, caseStatus: "closed" });
        analytics.capture("case_archived", { case_id: caseId, bulk: false });
        toast.success("Case closed");
      }

      // Close dialog
      setSingleCaseConfirm({ open: false, type: null, caseId: null, caseName: "" });
    } catch (error) {
      console.error("Single case operation failed:", error);
      captureError(error);
      toast.error(
        singleCaseConfirm.type === "delete"
          ? "Couldn’t delete the case. Try again."
          : "Couldn’t close the case. Try again."
      );
    } finally {
      setSingleCaseLoading(false);
    }
  }, [singleCaseConfirm, removeMutation, updateMutation, sayDeleted]);

  const handleCancelSingleCaseConfirm = useCallback(() => {
    setSingleCaseConfirm({ open: false, type: null, caseId: null, caseName: "" });
  }, []);

  const handleAddCase = useCallback(() => {
    navigateToAddCase("/cases/new");
  }, [navigateToAddCase]);

  // Check for duplicates before import
  const handleCheckDuplicates = useCallback(
    // Asked with what the import itself sends, so both find the same cases.
    (cases: Partial<CaseCardData>[]) =>
      convex.query(api.cases.checkDuplicates, { cases: cases.map((c) => duplicateParts(toImportCaseArgs(c as Record<string, unknown>))) }),
    [convex]
  );

  const handleImport = useCallback(
    async (
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      cases: Record<string, any>[],
      resolutions?: Record<string, "skip" | "replace">
    ) => {
      try {
        const casesToImport = cases.map(toImportCaseArgs);

        const result = await importCasesMutation({ cases: casesToImport, resolutions });

        // Build success message
        const parts: string[] = [];
        if (result.importedCount > 0) {
          parts.push(`${result.importedCount} imported`);
        }
        if (result.replacedCount > 0) {
          parts.push(`${result.replacedCount} replaced`);
        }
        if (result.skippedCount > 0) {
          parts.push(`${result.skippedCount} skipped`);
        }

        // Show toast without validation warning count (modal will handle that)
        analytics.capture("cases_imported", {
          imported_count: result.importedCount,
          replaced_count: result.replacedCount,
          skipped_count: result.skippedCount,
        });
        const title = `Import complete: ${parts.join(", ")}`;
        // Absent from a server a release behind.
        const replaced = result.replaced ?? [];
        if (replaced.length > 0) sayDeleted(replaced.map((r) => r.was), { title, by: replaced.map((r) => r.now) });
        else toast.success(title);

        // Return result so ImportModal can display validation warnings
        return {
          importedCount: result.importedCount,
          replacedCount: result.replacedCount,
          skippedCount: result.skippedCount,
          validationWarnings: result.validationWarnings,
        };
      } catch (error) {
        handleOperationError(error, {
          userMessage: "Couldn’t import the cases. Try again.",
        });
        throw error;
      }
    },
    [importCasesMutation, sayDeleted]
  );

  // ============================================================================
  // PAGINATION (from server response)
  // ============================================================================

  const totalCount = caseListData?.pagination.totalCount || 0;
  const totalPages = caseListData?.pagination.totalPages || 1;
  // Server already paginated - processedCases IS the current page
  const paginatedCases = processedCases;

  // The case currently being dragged — used to render the DragOverlay content.
  const activeDragCase = useMemo(
    () => (activeDragId ? paginatedCases.find((c) => c._id === activeDragId) || null : null),
    [activeDragId, paginatedCases]
  );

  // ============================================================================
  // LOADING STATE
  // ============================================================================

  // The menu sits at the foot of the list: opened for someone, it's brought into view with it.
  const listShown = caseListData !== undefined;
  useEffect(() => {
    if (exportMenuOpen && listShown) document.getElementById("cases-import-export")?.scrollIntoView({ block: "nearest" });
  }, [exportMenuOpen, listShown]);

  if (caseListData === undefined) {
    return <CasesLoadingSkeleton />;
  }

  // Moving cases in and out: at the foot of the list, beside the pager.
  const importExport = colleague ? (
    <Button variant="outline" className="h-11 w-full md:w-auto" onClick={() => setByNumberOpen(true)}>
      <ListNumbersIcon className="size-4" aria-hidden="true" />
      Add cases by number
    </Button>
  ) : (
    <DropdownMenu modal={false} open={exportMenuOpen} onOpenChange={setExportMenuOpen}>
      <DropdownMenuTrigger asChild>
        <Button id="cases-import-export" variant="outline" className="h-11 w-full md:w-auto" loading={exportLoading} loadingText="Exporting...">
          <ArrowsDownUpIcon className="max-sm:hidden" aria-hidden="true" />
          Import / export
          <CaretDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuItem onSelect={() => setByNumberOpen(true)} className="min-h-11 gap-2">
          <ListNumbersIcon className="size-4" aria-hidden="true" />
          Add cases by number
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setImportModalOpen(true)} className="min-h-11 gap-2">
          <UploadSimpleIcon className="size-4" aria-hidden="true" />
          Import cases (Excel, CSV or JSON)
        </DropdownMenuItem>
        {pasteOpen ? (
          <DropdownMenuItem onSelect={() => setAccountOpen(true)} className="min-h-11 gap-2">
            <IdentificationCardIcon className="size-4" aria-hidden="true" />
            Add from a USCIS account
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-sm font-normal text-muted-foreground">
          {totalCount === 0
            ? "No cases shown to export"
            : `Export the ${totalCount} case${totalCount === 1 ? "" : "s"} shown`}
        </DropdownMenuLabel>
        <DropdownMenuItem
          disabled={totalCount === 0}
          onSelect={() => void handleExportShown("csv")}
          className="min-h-11 gap-2"
        >
          <FileCsvIcon className="size-4" aria-hidden="true" />
          As a spreadsheet (CSV)
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={totalCount === 0}
          onSelect={() => void handleExportShown("json")}
          className="min-h-11 gap-2"
        >
          <BracketsCurlyIcon className="size-4" aria-hidden="true" />
          As a backup file (JSON)
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  // ============================================================================
  // EMPTY STATES
  // ============================================================================

  // No cases at all (truly new user) — use totalUnfilteredCount to distinguish
  // "new user with 0 cases" from "has cases but filters (incl. activeOnly) hide them all"
  if (caseListData.pagination.totalUnfilteredCount === 0) {
    // The tour points at this page's list; an account with no cases still gets the step (Oct 26 2026).
    return (
      <div data-tour="cases-list">
        <NewUserEmptyState onAddCase={handleAddCase} isAddingCase={isAddingCase} colleague={colleague} onImport={colleague ? undefined : () => setImportModalOpen(true)} onAddByNumber={managing ? () => setByNumberOpen(true) : undefined} waiting={!managing} />
        {/* The panel holds the other ways in, and there's nothing to export yet. */}
        {pasteOpen ? (
          <div className="mt-4 flex justify-center">
            <Button variant="outline" className="h-11 w-full md:w-auto" onClick={() => setAccountOpen(true)}>
              <IdentificationCardIcon className="size-4" aria-hidden="true" />
              Add from a USCIS account
            </Button>
          </div>
        ) : null}
        {accountOpen ? <AccountPasteDialog onClose={() => setAccountOpen(false)} /> : null}
        {/* An account with no cases yet can bring its cases in: the moment someone with a spreadsheet arrives. */}
        <ImportModal
          open={importModalOpen}
          onOpenChange={setImportModalOpen}
          onImport={handleImport}
          checkDuplicates={handleCheckDuplicates}
        />
        <AddByNumberDialog open={byNumberOpen} onOpenChange={setByNumberOpen} />
      </div>
    );
  }

  // No cases match the filters: the same page with the empty state in the list's place. The filter bar stays the
  // same element, so a search that empties the list keeps the box, its focus and what's being typed.
  const noResults = processedCases.length === 0;
  const clearFilters = () => {
    setFilters({});
    setStoredFilters({}); // Persist cleared filters to localStorage
    setSort(DEFAULT_SORT);
    setStoredSort(DEFAULT_SORT); // Persist cleared sort to localStorage
    setCurrentPage(1);
    setLocalOrder([]);
    updateURL({}, DEFAULT_SORT, 1);
  };

  // ============================================================================
  // RENDER
  // ============================================================================

  return (
    // Room under the list for the selection bar when it shows (it publishes its height).
    <div data-tour="cases-list" className="space-y-6 pb-[var(--bottom-bar-h,0px)]">
      {/* Page Header - responsive: stacks on mobile, horizontal on desktop */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        {/* The view switch lines up with the title, not with title and count together. */}
        <div className="flex items-start gap-3">
          <div>
            <PageHeading
              meta={noResults ? "No cases match your filters" : `${totalCount} ${totalCount === 1 ? "case" : "cases"}`}
              title="Cases"
            />
          </div>
          <ViewToggle view={viewMode} onChange={handleViewModeChange} />
          {viewMode === "list" ? <ListColumnsMenu columns={listColumns} onChange={handleListColumnsChange} /> : null}
        </div>
        {/* Phone: the primary action first with Select beside it on one row, so the first case sits a row higher.
            Import and export live at the foot of the list. */}
        <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0 md:flex md:flex-wrap md:items-center">
          {colleague ? null : (
            <Button
              variant="outline"
              className="h-11 max-md:h-12"
              aria-pressed={selectionMode}
              onClick={handleToggleSelectionMode}
              aria-label={selectionMode ? "Done selecting" : "Select cases"}
            >
              <CheckSquareIcon className="max-sm:hidden" />
              {selectionMode ? "Done selecting" : "Select"}
            </Button>
          )}
          <Button
            size="lg"
            className="order-first md:order-none"
            onClick={handleAddCase}
            loading={isAddingCase}
            loadingText="Adding..."
          >
            <PlusIcon aria-hidden="true" />
            {ADD_CASE}
          </Button>
        </div>
      </div>

      <CaseCapNotice truncated={caseListData.pagination.truncated} />

      {/* A firm with only a few cases in: the faster way to the rest (Dec 14 2026: managing accounts add one or two, none
          their caseload). Gone once five are in. */}
      {managing && caseListData.pagination.totalUnfilteredCount < 5 ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-2 border-border bg-card p-4">
          <p className="min-w-0 flex-1 basis-64 text-base">
            Have more cases? Paste their DOL case numbers and each one fills in from DOL&apos;s record.
          </p>{" "}
          <Button variant="outline" className="h-11" onClick={() => setByNumberOpen(true)}>
            <ListNumbersIcon className="max-sm:hidden" aria-hidden="true" />
            Add cases by number
          </Button>
        </div>
      ) : null}

      {/* Cases another account keeps for this one and shared with it, read-only (nothing when there are none). */}
      {colleague ? null : (
        <ErrorBoundary fallback={<></>}>
          <SharedWithYouList />
        </ErrorBoundary>
      )}

      {/* Filter Bar */}
      <CaseFilterBar
        filters={filters}
        sort={sort}
        onFiltersChange={handleFiltersChange}
        onSortChange={handleSortChange}
        pageSize={pageSize}
        onPageSizeChange={handlePageSizeChange}
        cw1Open={cw1Open}
        stages={stages}
        visas={visas}
        hasUpdates={hasUpdates}
        groups={managing ? groups : undefined}
      />

      {/* Case Cards/List View, or the empty state when the filters match nothing */}
      {noResults ? (
        <CaseListEmptyState
          type="no-results"
          onClearFilters={clearFilters}
          closedTab={filters.status === "closed"}
          whose={team && team.show !== null ? { words: teamName(team, team.show === NOBODY ? null : team.show), onShowAll: () => void showEveryone({ who: null }) } : undefined}
        />
      ) : (
      <div
        className="transition-opacity duration-150"
        style={{ opacity: isRefetching || isPending ? 0.6 : 1 }}
      >
        <div key={viewMode}>
            {viewMode === "card" ? (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                onDragCancel={handleDragCancel}
              >
                <SortableContext
                  items={paginatedCases.map((c) => c._id)}
                  strategy={rectSortingStrategy}
                >
                  {/* Each folder its own height: stretched to its row, a folder kept open on its dates made its two
                      neighbours tall empty slabs. A little more room between rows for the tabs. */}
                  <div className="grid grid-cols-1 items-start gap-x-6 gap-y-8 md:grid-cols-2 lg:grid-cols-3" onKeyDown={onCaseArrowKeys}>
                    {paginatedCases.map((caseData) => (
                      <SortableCaseCard
                        key={caseData._id}
                        case={caseData}
                        selectionMode={selectionMode}
                        isSelected={selectedCaseIds.has(caseData._id)}
                        onSelect={handleSelectCase}
                        onDeleteRequest={colleague ? undefined : handleSingleCaseDeleteRequest}
                        onArchiveRequest={handleSingleCaseArchiveRequest}
                      />
                    ))}
                  </div>
                </SortableContext>
                <DragOverlay
                  modifiers={[restrictToWindowEdges]}
                  dropAnimation={{
                    duration: 200,
                    easing: "ease-out",
                  }}
                  zIndex={50}
                >
                  {activeDragCase && (
                    <div className="pointer-events-none shadow-overlay">
                      <CaseCard case={activeDragCase} />
                    </div>
                  )}
                </DragOverlay>
              </DndContext>
            ) : (
              <CaseListView
                cases={paginatedCases}
                columns={listColumns}
                sortBy={sort.sortBy}
                selectionMode={selectionMode}
                selectedCaseIds={selectedCaseIds}
                onSelect={handleSelectCase}
                onDeleteRequest={colleague ? undefined : handleSingleCaseDeleteRequest}
                onArchiveRequest={handleSingleCaseArchiveRequest}
              />
            )}
        </div>
      </div>
      )}

      {/* The foot of the list: the pager, and beside it moving cases in and out. */}
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
        {totalPages > 1 && (
          <div className="min-w-0 md:flex-[1_1_36rem]">
            <CasePagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalCount={totalCount}
              pageSize={pageSize}
              onPageChange={handlePageChange}
              onPageSizeChange={handlePageSizeChange}
            />
          </div>
        )}
        <div className="md:ml-auto">{importExport}</div>
      </div>

      {/* Selection Bar (fixed at bottom) */}
      {selectionMode && !colleague && (
        <SelectionBar
          selectedCount={selectedCaseIds.size}
          totalCount={totalCount}
          onSelectAll={handleSelectAll}
          onDeselectAll={handleDeselectAll}
          onExportCSV={handleExportCSV}
          onExportJSON={handleExportJSON}
          onBulkDelete={handleBulkDelete}
          onBulkArchive={handleBulkArchive}
          onBulkReopen={handleBulkReopen}
          onCancel={handleToggleSelectionMode}
          hasClosedCases={hasClosedCases}
          isLoading={bulkOperationLoading || exportLoading}
          onBulkCalendarSync={handleBulkCalendarSync}
          isCalendarConnected={isCalendarConnected}
          giveMenu={
            <>
              {team ? (
                <PersonMenu team={team} onPick={(who) => void handleGive(givenTo(who))} last="Nobody" busy={bulkOperationLoading} className="max-md:w-full">
                  Give to
                </PersonMenu>
              ) : null}
              {managing ? <AddToGroupMenu ids={[...selectedCaseIds] as Id<"cases">[]} onDone={handleToggleSelectionMode} className="max-md:w-full" /> : null}
            </>
          }
        />
      )}

      {/* Import Modal */}
      {accountOpen ? <AccountPasteDialog onClose={() => setAccountOpen(false)} /> : null}
      <ImportModal
        open={importModalOpen}
        onOpenChange={setImportModalOpen}
        onImport={handleImport}
        checkDuplicates={handleCheckDuplicates}
      />
      <AddByNumberDialog open={byNumberOpen} onOpenChange={setByNumberOpen} />

      {/* Bulk Action Confirmation Dialog */}
      <Dialog open={confirmDialog.open} onOpenChange={(open) => !open && handleCancelConfirmDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className={`size-5 ${confirmDialog.type === "delete" ? "text-destructive" : "text-primary"}`} />
              {confirmDialog.type === "delete" && "Delete cases"}
              {confirmDialog.type === "archive" && "Close cases"}
              {confirmDialog.type === "reopen" && "Reopen cases"}
            </DialogTitle>
            <DialogDescription>
              {confirmDialog.type === "delete" && (
                <>
                  Delete {confirmDialog.count} case{confirmDialog.count !== 1 ? "s" : ""}? {caseDeleteWarning(confirmDialog.count)}
                </>
              )}
              {confirmDialog.type === "archive" && (
                <>
                  Are you sure you want to close {confirmDialog.count} case{confirmDialog.count !== 1 ? "s" : ""}?
                  Closed cases can be reopened later.
                </>
              )}
              {confirmDialog.type === "reopen" && (
                <>
                  Are you sure you want to reopen {confirmDialog.count} case{confirmDialog.count !== 1 ? "s" : ""}?
                  Each case goes back to the stage its dates support.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={handleCancelConfirmDialog}
              disabled={bulkOperationLoading}
            >
              Cancel
            </Button>
            <Button
              variant={confirmDialog.type === "delete" ? "destructive" : "default"}
              onClick={handleConfirmBulkAction}
              loading={bulkOperationLoading}
              loadingText={
                confirmDialog.type === "delete" ? "Deleting..." :
                confirmDialog.type === "archive" ? "Closing..." : "Reopening..."
              }
            >
              {confirmDialog.type === "delete" && "Delete"}
              {confirmDialog.type === "archive" && "Close"}
              {confirmDialog.type === "reopen" && "Reopen"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Single Case Confirmation Dialog */}
      <Dialog open={singleCaseConfirm.open} onOpenChange={(open) => !open && handleCancelSingleCaseConfirm()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className={`size-5 ${singleCaseConfirm.type === "delete" ? "text-destructive" : "text-primary"}`} />
              {singleCaseConfirm.type === "delete" ? "Delete case" : "Close case"}
            </DialogTitle>
            <DialogDescription>
              {singleCaseConfirm.type === "delete" ? (
                <>
                  Delete &quot;<span data-private>{singleCaseConfirm.caseName}</span>&quot;? {CASE_DELETE_WARNING}
                </>
              ) : (
                <>
                  Are you sure you want to close &quot;<span data-private>{singleCaseConfirm.caseName}</span>&quot;?
                  Closed cases can be reopened later.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={handleCancelSingleCaseConfirm}
              disabled={singleCaseLoading}
            >
              Cancel
            </Button>
            <Button
              variant={singleCaseConfirm.type === "delete" ? "destructive" : "default"}
              onClick={handleConfirmSingleCaseAction}
              loading={singleCaseLoading}
              loadingText={singleCaseConfirm.type === "delete" ? "Deleting..." : "Closing..."}
            >
              {singleCaseConfirm.type === "delete" ? "Delete" : "Close"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
