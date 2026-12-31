"use client";

/**
 * CaseFilterBar
 *
 * The case list's controls in two rows: which cases (Active, Completed,
 * Closed, All), then the search (debounced 300ms), one Filters panel (stage,
 * progress, duplicates only, waiting on NVC) and one Sort panel (the order and how many a
 * page shows). Each panel stays open while you choose and closes on Done,
 * a press outside or Escape.
 */

import { USCIS_UPDATE_FILTERS, type UscisUpdateFilter } from "@convex/lib/caseListTypes";
import { Fragment, useState, useEffect, useId, useRef } from "react";
import { ArrowDownIcon, ArrowUpIcon, CaretDownIcon, FunnelSimpleIcon, MagnifyingGlassIcon as Search } from "@phosphor-icons/react";
import { formatCaseStatus, formatProgressStatus } from "@convex/lib/notificationHelpers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { choiceVariants } from "@/components/ui/choice";
import { ChoiceRow } from "@/components/ui/choice-row";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type {
  CaseListFilters,
  CaseListSort,
  CaseListSortField,
} from "@convex/lib/caseListTypes";
import type { CaseStatus, ProgressStatus } from "@convex/lib/dashboardTypes";
import { keepWhole } from "@/components/ui/keep-whole";
import { CASE_TYPES, CASE_TYPE_LABELS, WORK_VISA_CASES_OPEN } from "@convex/lib/perm/workVisa";
import type { CaseKindFilter } from "@convex/lib/road/caseRoadView";
import { WORK_VISA_STAGE_NAME } from "@/lib/timeline/types";
import { visaStatusLabel } from "@convex/lib/visaLooks";
import { VISA_STATUSES, type VisaStatusKey } from "@convex/lib/visaStatus";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { groupKey } from "@convex/lib/groups";
import { OWN_CLICK_UNREAD } from "@/components/search/useOwnNumbers";
import { FIELD_BOX } from "@/lib/fieldBox";

// ============================================================================
// TYPES
// ============================================================================

export interface CaseFilterBarProps {
  filters: CaseListFilters;
  sort: CaseListSort;
  onFiltersChange: (filters: CaseListFilters) => void;
  onSortChange: (sort: CaseListSort) => void;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  /** Whether a case may be a CW-1 case yet (convex/lib/cw1Cases.ts), so the kinds offer it. */
  cw1Open?: boolean;
  /** How many of the account's open cases sit at each stage; unread, no stage is offered in one tap. */
  stages?: Partial<Record<CaseStatus | "workVisa" | "otherKinds", { count: number }>>;
  /** The account's visa statuses, one a case (convex/visaStatus.ts `mine`): the filter offers the ones its cases have. */
  visas?: readonly { status: VisaStatusKey }[];
  /** Whether any case has a saved or shown USCIS account: then the last update sorts and filters. */
  hasUpdates?: boolean;
  /** The account's groups with their counts (convex/groups.ts); with none, and none picked, no group row. */
  groups?: readonly { name: string; count: number }[];
}

type ShowByTab = "active" | "completed" | "closed" | "all";

// ============================================================================
// LABEL MAPS
// ============================================================================

/** The stages a filter can pick (closed and complete have their own tabs). */
const STAGES: readonly CaseStatus[] = ["pwd", "recruitment", "eta9089", "i130", "i140", "i485", "consular"];
const PROGRESS: readonly ProgressStatus[] = ["working", "waiting_intake", "waiting_period", "filed", "approved", "under_review", "rfi_rfe"];

const TABS: ReadonlyArray<{ id: ShowByTab; label: string }> = [
  { id: "active", label: "Active" },
  { id: "completed", label: "Completed" },
  { id: "closed", label: "Closed" },
  { id: "all", label: "All" },
];

const SORT_FIELD_LABELS: Record<CaseListSortField, string> = {
  deadline: "Next deadline",
  updated: "Recently updated",
  favorites: "Bookmarks first",
  employer: "Employer name",
  status: "Stage",
  pwdFiled: "PWD filed",
  etaFiled: "ETA 9089 filed",
  i140Filed: "I-140 filed",
  uscisUpdate: "Last USCIS update",
  custom: "Custom order",
};

const UPDATE_FILTER_LABELS: Record<UscisUpdateFilter, string> = { week: "This week", month: "Last 30 days", none: "None saved" };

const PAGE_SIZE_OPTIONS = [6, 12, 24, 50] as const;

/** The kinds that sit at no green card stage, each with the dashboard's count of them. */
const KIND_CHIPS = [
  { kind: "work-visa", label: WORK_VISA_STAGE_NAME, counted: "workVisa" },
  { kind: "own-road", label: "Other cases", counted: "otherKinds" },
] as const satisfies readonly { kind: CaseKindFilter; label: string; counted: string }[];

const PANEL_LEGEND = "text-sm font-bold text-muted-foreground";

/** One choice in a panel's list: a real radio button with its whole 44px row to press. */
function RadioRow({
  name,
  value,
  checked,
  onPick,
  label,
}: {
  name: string;
  value: string;
  checked: boolean;
  onPick: () => void;
  label: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 px-1 text-base hover:bg-accent">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onPick}
        className="size-5 shrink-0 accent-primary"
      />{" "}
      <span className={checked ? "font-semibold" : undefined}>{keepWhole(label)}</span>
    </label>
  );
}

// ============================================================================
// HELPERS
// ============================================================================

/**
 * Derive the initial tab selection from filter state.
 * Ensures tab matches URL params on initial mount.
 */
const deriveTabFromFilters = (f: CaseListFilters): ShowByTab => {
  if (f.status === "closed") return "closed";
  if (f.status === "complete") return "completed";
  // If activeOnly is explicitly false with no status filters, show "all"
  if (f.activeOnly === false && !f.status && !f.progressStatus) return "all";
  return "active";
};

// ============================================================================
// COMPONENT
// ============================================================================

export function CaseFilterBar({
  filters,
  sort,
  onFiltersChange,
  onSortChange,
  pageSize,
  onPageSizeChange,
  cw1Open = false,
  stages,
  visas,
  hasUpdates = false,
  groups = [],
}: CaseFilterBarProps) {
  // ============================================================================
  // STATE
  // ============================================================================

  // Active tab state (derived from filters on mount, synced via effect)
  const [activeTab, setActiveTab] = useState<ShowByTab>(() => deriveTabFromFilters(filters));

  // Search input local state (for debouncing)
  const [searchInput, setSearchInput] = useState(filters.searchQuery ?? "");

  const uid = useId();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  // Refs for stable access in debounce effect (avoids dependency array issues)
  const filtersRef = useRef(filters);
  const onFiltersChangeRef = useRef(onFiltersChange);

  // Update refs in effect to avoid updating during render
  useEffect(() => {
    filtersRef.current = filters;
    onFiltersChangeRef.current = onFiltersChange;
  });

  // ============================================================================
  // SYNC TAB WITH FILTERS
  // ============================================================================

  // Sync activeTab when filters change from URL or external source
  useEffect(() => {
    // Completed = the green card received
    if (filters.status === "complete") {
      setActiveTab("completed");
    } else if (filters.status === "closed") {
      setActiveTab("closed");
    } else if (!filters.status && !filters.progressStatus) {
      // Check activeOnly to determine if "active" or "all"
      if (filters.activeOnly === false) {
        setActiveTab("all");
      } else {
        // activeOnly true or undefined = Active tab (default view)
        setActiveTab("active");
      }
    }
    // If specific status is set but not complete/closed, don’t change tab (user is filtering within active)
  }, [filters.status, filters.progressStatus, filters.activeOnly]);

  // ============================================================================
  // DEBOUNCED SEARCH
  // ============================================================================

  // Debounce search input (300ms) - uses refs to avoid dependency array triggering re-runs
  useEffect(() => {
    // Only trigger if search value actually changed from what’s in filters
    const currentSearch = filtersRef.current.searchQuery ?? "";
    if (searchInput === currentSearch) {
      return; // No change, don’t trigger update
    }

    const timer = setTimeout(() => {
      onFiltersChangeRef.current({
        ...filtersRef.current,
        searchQuery: searchInput || undefined, // Use undefined for empty string
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [searchInput]); // Only depends on searchInput - refs provide stable access to other values

  // ============================================================================
  // TAB HANDLERS
  // ============================================================================

  const handleTabClick = (tab: ShowByTab) => {
    setActiveTab(tab);

    switch (tab) {
      case "active":
        // Active = show all non-closed, non-completed cases
        // Uses activeOnly filter to exclude closed and complete (the green card received)
        onFiltersChange({
          ...filters,
          status: undefined,
          progressStatus: undefined,
          activeOnly: true,
        });
        break;
      case "completed":
        // Completed = the green card received
        onFiltersChange({
          ...filters,
          status: "complete",
          progressStatus: undefined,
          activeOnly: false,
        });
        break;
      case "closed":
        // Closed/Archived = closed status
        onFiltersChange({
          ...filters,
          status: "closed",
          progressStatus: undefined,
          activeOnly: false,
        });
        break;
      case "all":
        // All = clear status filters, show everything
        onFiltersChange({
          ...filters,
          status: undefined,
          progressStatus: undefined,
          activeOnly: false,
        });
        break;
    }
  };

  // ============================================================================
  // DROPDOWN HANDLERS
  // ============================================================================

  const handleCaseStatusChange = (status: CaseStatus | "all") => {
    onFiltersChange({
      ...filters,
      status: status === "all" ? undefined : status,
    });
  };

  const handleKindChange = (kind: CaseKindFilter | "all") => {
    onFiltersChange({ ...filters, kind: kind === "all" ? undefined : kind });
  };

  const handleProgressStatusChange = (status: ProgressStatus | "all") => {
    onFiltersChange({
      ...filters,
      progressStatus: status === "all" ? undefined : status,
    });
  };

  const handleSortChange = (sortBy: CaseListSortField) => {
    // Determine default sort order for each field
    let sortOrder: "asc" | "desc" = "asc";
    if (sortBy === "updated" || sortBy === "deadline" || sortBy === "uscisUpdate") {
      sortOrder = "desc"; // Recently updated / deadline should show most urgent first
    }

    onSortChange({
      sortBy,
      sortOrder,
    });
  };

  const handleSortOrderToggle = () => {
    onSortChange({
      sortBy: sort.sortBy,
      sortOrder: sort.sortOrder === "asc" ? "desc" : "asc",
    });
  };

  // ============================================================================
  // RENDER
  // ============================================================================

  // The Completed and Closed toggles set the stage themselves; only a stage
  // chosen in the menu counts as a filter there.
  const tabSetsStatus = activeTab === "completed" || activeTab === "closed";
  const stageValue = filters.status && !tabSetsStatus ? filters.status : "all";
  const progressValue = filters.progressStatus ?? "all";
  const activeFilters =
    (filters.status && !tabSetsStatus ? 1 : 0) +
    (filters.progressStatus && activeTab !== "completed" ? 1 : 0) +
    (filters.duplicatesOnly ? 1 : 0) +
    (filters.atNvc ? 1 : 0) +
    (filters.visaStatus ? 1 : 0) +
    (filters.uscisUpdates ? 1 : 0) +
    (filters.kind ? 1 : 0);

  // The visa statuses the account's cases have, in State's order, and the one picked even once no case has it.
  const visaKeys = VISA_STATUSES.map((s) => s.key as VisaStatusKey)
    .map((key) => ({ key, n: (visas ?? []).filter((x) => x.status === key).length }))
    .filter(({ key, n }) => n > 0 || filters.visaStatus === key);

  // The picked group stays offered once no case is in it, so it can be put back to every group.
  const picked = filters.group;
  const groupChoices = picked && !groups.some((g) => groupKey(g.name) === groupKey(picked)) ? [...groups, { name: picked, count: 0 }] : groups;

  // One tap each, over filters the list already reads and keeps in its address. Pressing a lit chip clears it.
  // A stage or progress chip is left out where the tab already sets the stage.
  const quickChips = [
    {
      id: "favorites",
      label: "Bookmarked",
      on: Boolean(filters.favoritesOnly),
      toggle: () => onFiltersChange({ ...filters, favoritesOnly: filters.favoritesOnly ? undefined : true }),
    },
    ...(tabSetsStatus
      ? []
      : [
          // A stage with no case in it would open an empty list, so it's offered only while it's the one picked.
          ...STAGES.filter((st) => (stages?.[st]?.count ?? 0) > 0 || stageValue === st).map((st) => ({
            id: st,
            label: formatCaseStatus(st),
            count: stages?.[st]?.count,
            on: stageValue === st,
            toggle: () => handleCaseStatusChange(stageValue === st ? "all" : st),
          })),
          ...KIND_CHIPS.filter(({ kind, counted }) => (stages?.[counted]?.count ?? 0) > 0 || filters.kind === kind).map(({ kind, label, counted }) => ({
            id: kind,
            label,
            count: stages?.[counted]?.count,
            on: filters.kind === kind,
            toggle: () => handleKindChange(filters.kind === kind ? "all" : kind),
          })),
          {
            id: "rfi_rfe",
            label: formatProgressStatus("rfi_rfe"),
            on: progressValue === "rfi_rfe",
            toggle: () => handleProgressStatusChange(progressValue === "rfi_rfe" ? "all" : "rfi_rfe"),
          },
        ]),
  ];

  return (
    <div data-testid="case-filter-bar" className="space-y-3">
      {/* First things first: the search, then which cases, then the list. On a phone the search has the row to
          itself, so its hint reads whole, and Filters, Sort and the order share the row under it. */}
      <div className="flex flex-wrap items-center gap-2">
        <div data-testid="search-input-container" className="relative min-w-0 flex-1 basis-full sm:basis-64">
          {/* Every recent search, the app's own included; the page opens a search from `search` in its address. */}
          <RecentSearchesField record="filter" scope="app" field="search" value={searchInput} onRestore={setSearchInput}>
            <Input
              maxLength={SEARCH_TEXT_MAX}
              type="search"
              aria-label="Search cases"
              autoComplete="off"
              data-private
              placeholder="Name, job or case number"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-11 pl-10 text-base"
            />
            <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          </RecentSearchesField>
        </div>

        {/* A panel that stays open while you choose: a menu closed on every pick, so setting a stage and a
            progress took two trips. The count says how many are on as you go; Done closes it. */}
        <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" className="h-11 max-sm:flex-1" aria-label={activeFilters ? `Filters, ${activeFilters} on` : "Filters"}>
              <FunnelSimpleIcon aria-hidden="true" />
              Filters
              {activeFilters ? <span className="tabular-nums text-muted-foreground">{activeFilters}</span> : null}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            collisionPadding={8}
            aria-label="Filters"
            className="max-h-[var(--radix-popover-content-available-height)] w-[min(20rem,calc(100vw-1rem))] overflow-y-auto border-2 border-border p-4"
          >
            {/* Closed and Completed are stages themselves: a stage picked here would replace the tab's and list
                other cases under its name, so on those tabs the panel says so in place of the choice. */}
            {tabSetsStatus ? (
              <p className="text-sm text-soft">
                The {activeTab === "closed" ? "Closed" : "Completed"} tab sets the stage. Pick All to filter by stage.
              </p>
            ) : (
              <fieldset>
                <legend className={PANEL_LEGEND}>Stage</legend>{" "}
                <div className="mt-1">
                  <RadioRow
                    name={`${uid}-stage`}
                    value="all"
                    checked={stageValue === "all"}
                    onPick={() => handleCaseStatusChange("all")}
                    label="Any stage"
                  />
                  {STAGES.map((st) => (
                    <Fragment key={st}>
                      {" "}
                      <RadioRow
                        name={`${uid}-stage`}
                        value={st}
                        checked={stageValue === st}
                        onPick={() => handleCaseStatusChange(st)}
                        label={formatCaseStatus(st)}
                      />
                    </Fragment>
                  ))}
                </div>
              </fieldset>
            )}{" "}
            {/* The kind of case (convex/lib/perm/workVisa.ts): a stage above reads green card cases only. */}
            {WORK_VISA_CASES_OPEN ? (
              <fieldset>
                <legend className={PANEL_LEGEND}>Kind of case</legend>{" "}
                <div className="mt-1">
                  <RadioRow
                    name={`${uid}-kind`}
                    value="all"
                    checked={!filters.kind}
                    onPick={() => handleKindChange("all")}
                    label="Any kind"
                  />{" "}
                  <RadioRow
                    name={`${uid}-kind`}
                    value="work-visa"
                    checked={filters.kind === "work-visa"}
                    onPick={() => handleKindChange("work-visa")}
                    label="Any H-1B or H-2"
                  />{" "}
                  <RadioRow
                    name={`${uid}-kind`}
                    value="own-road"
                    checked={filters.kind === "own-road"}
                    onPick={() => handleKindChange("own-road")}
                    label="Asylum, TPS, DACA, O-1 and other roads"
                  />
                  {CASE_TYPES.filter((k) => k !== "cw1" || cw1Open || filters.kind === k).map((k) => (
                    <Fragment key={k}>
                      {" "}
                      <RadioRow
                        name={`${uid}-kind`}
                        value={k}
                        checked={filters.kind === k}
                        onPick={() => handleKindChange(k)}
                        label={CASE_TYPE_LABELS[k]}
                      />
                    </Fragment>
                  ))}
                </div>
              </fieldset>
            ) : null}{" "}
            {/* Completed is the cases whose green card arrived: one progress, so none to pick. */}
            {activeTab === "completed" ? null : (
              <fieldset className="mt-4">
                <legend className={PANEL_LEGEND}>Progress</legend>{" "}
                <div className="mt-1">
                  <RadioRow
                    name={`${uid}-progress`}
                    value="all"
                    checked={progressValue === "all"}
                    onPick={() => handleProgressStatusChange("all")}
                    label="Any progress"
                  />
                  {PROGRESS.map((pr) => (
                    <Fragment key={pr}>
                      {" "}
                      <RadioRow
                        name={`${uid}-progress`}
                        value={pr}
                        checked={progressValue === pr}
                        onPick={() => handleProgressStatusChange(pr)}
                        label={formatProgressStatus(pr)}
                      />
                    </Fragment>
                  ))}
                </div>
              </fieldset>
            )}{" "}
            {hasUpdates || filters.uscisUpdates ? (
              <fieldset className="mt-4">
                <legend className={PANEL_LEGEND}>USCIS updates</legend>{" "}
                <div className="mt-1">
                  <RadioRow name={`${uid}-updates`} value="all" checked={!filters.uscisUpdates} onPick={() => onFiltersChange({ ...filters, uscisUpdates: undefined })} label="Any" />
                  {USCIS_UPDATE_FILTERS.map((key) => (
                    <Fragment key={key}>
                      {" "}
                      <RadioRow
                        name={`${uid}-updates`}
                        value={key}
                        checked={filters.uscisUpdates === key}
                        onPick={() => onFiltersChange({ ...filters, uscisUpdates: key })}
                        label={UPDATE_FILTER_LABELS[key]}
                      />
                    </Fragment>
                  ))}
                </div>
              </fieldset>
            ) : null}{" "}
            {/* State's status page: offered once a case keeps a status from it, one row for each its cases have. */}
            {visaKeys.length ? (
              <fieldset className="mt-4">
                <legend className={PANEL_LEGEND}>Visa status (CEAC)</legend>{" "}
                <div className="mt-1">
                  <RadioRow name={`${uid}-visa`} value="all" checked={!filters.visaStatus} onPick={() => onFiltersChange({ ...filters, visaStatus: undefined })} label="Any visa status" />
                  {visaKeys.map(({ key, n }) => (
                    <Fragment key={key}>
                      {" "}
                      <RadioRow
                        name={`${uid}-visa`}
                        value={key}
                        checked={filters.visaStatus === key}
                        onPick={() => onFiltersChange({ ...filters, visaStatus: key })}
                        label={`${visaStatusLabel(key)} (${n})`}
                      />
                    </Fragment>
                  ))}
                </div>
              </fieldset>
            ) : null}{" "}
            <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 border-t-2 border-border pt-3 text-base">
              <input
                type="checkbox"
                checked={Boolean(filters.duplicatesOnly)}
                onChange={(e) => onFiltersChange({ ...filters, duplicatesOnly: e.target.checked })}
                className="size-5 shrink-0 accent-primary"
              />{" "}
              Duplicates only
            </label>{" "}
            {/* Offered once a case is at the consulate's stage, or while it's the one picked. */}
            {(stages?.consular?.count ?? 0) > 0 || filters.atNvc ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
                <input
                  type="checkbox"
                  checked={Boolean(filters.atNvc)}
                  onChange={(e) => onFiltersChange({ ...filters, atNvc: e.target.checked || undefined })}
                  className="size-5 shrink-0 accent-primary"
                />{" "}
                Waiting on the National Visa Center
              </label>
            ) : null}{" "}
            <div className="mt-4 flex items-center justify-between gap-3 border-t-2 border-border pt-3">
              <p role="status" className="text-sm text-soft">
                {activeFilters ? `${activeFilters} on` : "None on"}
              </p>{" "}
              <Button type="button" onClick={() => setFiltersOpen(false)}>
                Done
              </Button>
            </div>
          </PopoverContent>
        </Popover>

        <div className="flex items-center gap-1 max-sm:flex-1">
          {/* The order and how many a page shows, in one panel that stays open, the page size one tap. */}
          <Popover open={sortOpen} onOpenChange={setSortOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-11 max-sm:flex-1" aria-label={`Sort: ${SORT_FIELD_LABELS[sort.sortBy]}`}>
                <span className="truncate">
                  Sort<span className="hidden sm:inline">: {SORT_FIELD_LABELS[sort.sortBy]}</span>
                </span>
                <CaretDownIcon className="size-4" aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              collisionPadding={8}
              aria-label="Sort"
              className="max-h-[var(--radix-popover-content-available-height)] w-[min(18rem,calc(100vw-1rem))] overflow-y-auto border-2 border-border p-4"
            >
              <fieldset>
                <legend className={PANEL_LEGEND}>Order by</legend>{" "}
                <div className="mt-1">
                  {(Object.keys(SORT_FIELD_LABELS) as CaseListSortField[]).filter((f) => f !== "uscisUpdate" || hasUpdates || sort.sortBy === f).map((field) => (
                    <Fragment key={field}>
                      <RadioRow
                        name={`${uid}-sort`}
                        value={field}
                        checked={sort.sortBy === field}
                        onPick={() => handleSortChange(field)}
                        label={SORT_FIELD_LABELS[field]}
                      />{" "}
                    </Fragment>
                  ))}
                </div>
              </fieldset>{" "}
              <ChoiceRow
                className="mt-4"
                label="Per page"
                labelClassName={PANEL_LEGEND}
                options={PAGE_SIZE_OPTIONS.map((size) => ({ value: String(size), label: String(size), ariaLabel: `${size} per page` }))}
                value={String(pageSize)}
                onChange={(v) => onPageSizeChange(Number(v))}
              />{" "}
              <div className="mt-4 flex justify-end border-t-2 border-border pt-3">
                <Button type="button" onClick={() => setSortOpen(false)}>
                  Done
                </Button>
              </div>
            </PopoverContent>
          </Popover>
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            onClick={handleSortOrderToggle}
            aria-label={`Sort order: ${sort.sortOrder === "asc" ? "Ascending" : "Descending"}`}
            title={sort.sortOrder === "asc" ? "Ascending" : "Descending"}
          >
            {sort.sortOrder === "asc" ? <ArrowUpIcon className="size-4" /> : <ArrowDownIcon className="size-4" />}
          </Button>
        </div>
      </div>

      {/* One row at every width. On a phone the four share the row, "Completed" taking half as much again as the
          others, which is the room its word needs at 320px. */}
      <div className="flex gap-1.5 sm:flex-wrap sm:gap-2" role="group" aria-label="Which cases">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={activeTab === t.id}
            onClick={() => handleTabClick(t.id)}
            className={cn(
              choiceVariants({ on: activeTab === t.id }),
              "min-h-11 justify-center px-1 max-sm:min-w-0 sm:px-4",
              t.id === "completed" ? "max-sm:flex-[1.5]" : "max-sm:flex-1",
            )}
          >
            {keepWhole(t.label)}
          </button>
        ))}
      </div>

      {groupChoices.length > 0 ? (
        <label className={cn("flex items-center gap-2 text-sm font-bold text-muted-foreground", OWN_CLICK_UNREAD)}>
          Group{" "}
          <select
            className={cn(FIELD_BOX, "flex-1 font-normal text-foreground sm:max-w-xs")}
            value={picked ? (groupChoices.find((g) => groupKey(g.name) === groupKey(picked))?.name ?? "") : ""}
            onChange={(e) => onFiltersChange({ ...filters, group: e.target.value || undefined })}
            data-private
          >
            <option value="">All groups</option>
            {groupChoices.map((g) => (
              <option key={g.name} value={g.name}>{`${g.name} (${g.count})`}</option>
            ))}
          </select>
        </label>
      ) : null}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Quick filters">
        {quickChips.map((c) => (
          <Fragment key={c.id}>
            <button type="button" aria-pressed={c.on} onClick={c.toggle} className={cn(choiceVariants({ on: c.on }), "px-3")}>
              {keepWhole(c.label)}
              {"count" in c && c.count ? <span className="ml-1.5 tabular-nums opacity-80">{c.count}</span> : null}
            </button>{" "}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
