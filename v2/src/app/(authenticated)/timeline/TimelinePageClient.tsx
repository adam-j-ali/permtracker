
"use client";

import { UnknownCaseCard } from "@/components/cases/GoalAsk";
import { goalUnknown } from "@/lib/myCase/road";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";
import { liveCases, visaTimelineOf, type AccountCase } from "@/lib/myCase/accountCalendar";
import { roadCaseOf } from "@/lib/myCase/roadCase";
import { caseNameOf, heldCases, type WhoseRow } from "@/lib/myCase/whose";
import { rowNameParts } from "@convex/lib/caseWhose";
import { useQuery, useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, ChartBarHorizontalIcon, ListChecksIcon, SquaresFourIcon } from "@phosphor-icons/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { onTimeline } from "@convex/lib/timelineShow";
import { currentPage, loginHrefFor } from "@/lib/auth/returnTo";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeptWhileLoading } from "@/hooks/useKeptWhileLoading";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyScreen } from "@/components/ui/empty-screen";
import { TimelineCollage } from "@/components/greenCard/PageCollages";
import { Pagination, usePagedRows } from "@/components/ui/pagination";
import { TimelineGrid } from "@/components/timeline/TimelineGrid";
import { caseDates, openingWindow } from "@/lib/timeline/fitWindow";
import { TimelineControls } from "@/components/timeline/TimelineControls";
import { TimelineLegendCompact } from "@/components/timeline/TimelineLegend";
import { CaseSelectionModal, type CaseForSelection } from "@/components/timeline/CaseSelectionModal";
import { PageHeading } from "../components/PageHeading";
import { MyTimeline } from "@/components/timeline/MyTimeline";
import { PageViewToggle, type PageViewOption } from "@/components/tools/ViewToggle";
import type { UsualFigures } from "@/lib/greenCard/stepUsual";
import { useAccountNotices } from "@/components/cases/useAccountNotices";
import { useAccountUpdates } from "@/components/cases/useAccountUpdates";
import { withAccountNotices } from "@/lib/uscis/accountNotices";
import { updatesForCase, withAccountUpdates } from "@/lib/uscis/accountUpdates";
import { updatesPoint } from "@/lib/uscis/updatesPoint";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { readerToday } from "@/lib/readerToday";
import { CaseCapNotice } from "@/components/cases/CaseCapNotice";
import { OWN_CASE_TOO } from "@/components/cases/CaseListEmptyState";
import { SharedWithYouView, useSharedCases } from "@/components/cases/shared/SharedWithYouList";
import { handleOperationError } from "@/lib/errors";
import { pushWithProgress } from "@/lib/navigationProgress";
import type { TimeRange } from "@convex/lib/timelineRange";
import { extractMilestones } from "@/lib/timeline/milestones";
import type { Stage } from "@/lib/timeline/types";
import { cn } from "@/lib/utils";

export type TimelineView = "chart" | "summary" | "steps";
const VIEWS: readonly PageViewOption<TimelineView>[] = [
  { value: "chart", label: "Every case", icon: <ChartBarHorizontalIcon weight="bold" /> },
  { value: "summary", label: "At a glance", icon: <SquaresFourIcon weight="bold" /> },
  { value: "steps", label: "Step by step", icon: <ListChecksIcon weight="bold" /> },
];

/**
 * The timeline while it loads, in the page's own frame: the controls row and
 * its count line, the grid (its real border and card), and the legend.
 * Shared with timeline/loading.tsx, which used to draw a different one.
 */
export function TimelineSkeleton() {
  return (
    <div className="flex flex-col h-full" aria-busy={true}>
      <div className="mb-4 sm:mb-6">
        {/* TimelineControls' own layout: the page heading (only the count
            waits), then zoom across the top and range and cases side by side
            on a phone, one row from sm. */}
        <div className="flex w-full flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-3">
          <PageHeading
            meta={<Skeleton as="span" variant="line" className="inline-block h-4 w-36 align-middle" />}
            title="Timeline"
          />
          <div className="grid w-full grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:flex sm:w-auto sm:items-center sm:gap-3">
            <Skeleton variant="block" className="h-11 min-[360px]:col-span-2 sm:w-56" />
            <Skeleton variant="block" className="h-11 sm:w-36" />
            <Skeleton variant="block" className="h-11 sm:w-40" />
          </div>
        </div>
      </div>
      {/* The key is static, so the skeleton draws the real one where the page does. */}
      <TimelineLegendCompact className="mb-3" />
      <div className="min-h-[160px] border-border bg-card border">
        <Skeleton variant="block" className="h-[320px] border-0" />
      </div>
    </div>
  );
}

/**
 * Every case on one chart first, on both sides. Someone waiting on their own green card has their own road (MyTimeline)
 * under the same switch, in the same place on all three: on one screen, and step by step. The address holds which one
 * is open, so a refresh and a link keep it. Until the account's side is read, the page's own loading shape. `usual`:
 * how long DOL's two steps take, read with the page.
 */
export function TimelinePageClient({ usual = null, view: asked = "chart" }: { usual?: UsualFigures | null; view?: TimelineView }) {
  const onboarding = useOnboardingOptional();
  const side = onboarding?.side ?? null;
  const [view, setView] = useState<TimelineView>(asked);
  /** The step pressed in the summary, by its row's id: the full view opens on it. */
  const [opened, setOpened] = useState<string | null>(null);
  const show = (v: TimelineView, row: string | null = null) => {
    setView(v);
    setOpened(row);
    window.history.replaceState(null, "", v === "chart" ? "/timeline" : `/timeline?view=${v}`);
  };
  useEffect(() => {
    const row = view === "steps" && opened ? document.getElementById(opened) : null;
    row?.scrollIntoView({ block: "start" });
    row?.focus({ preventScroll: true });
  }, [view, opened]);
  if (onboarding && side === null) return <TimelineSkeleton />;
  if (side === "waiting") {
    return (
      <>
        <PageViewToggle
          label="How the timeline is drawn"
          value={view}
          options={VIEWS}
          onChange={(v) => show(v)}
          className={cn("short:-mt-3 short:mb-3 short:w-84", view === "summary" ? "mb-3 sm:mb-5" : "mb-5")}
        />{" "}
        {view === "chart" ? <CaseManagerTimeline /> : <WaitingTimeline usual={usual} view={view} onOpen={(row) => show("steps", row)} />}
      </>
    );
  }
  return <CaseManagerTimeline />;
}

/** Every live case the account keeps, each its own timeline: the person's road, their other cases, then the family's. */
function WaitingTimeline({ usual, view, onOpen }: { usual: UsualFigures | null; view: "summary" | "steps"; onOpen: (rowId: string) => void }) {
  const cases = useQuery(api.cases.list, {});
  // The notices the person's own USCIS account lists, on their road's steps beside its own dates.
  const accountNotices = useAccountNotices();
  // The updates they saved from their USCIS account, each under the receipt on the step that holds it.
  const { receipts: saved, loaded } = useAccountUpdates();
  if (cases === undefined) return <TimelineSkeleton />;
  const rows = cases as unknown as AccountCase[];
  const live = liveCases(rows);
  // Someone whose only cases are closed still has their road step by step.
  const held = live.length > 0 ? live : heldCases(rows as (AccountCase & WhoseRow)[]);
  if (held.length === 0) return <CaseManagerTimeline />;
  const own = roadCaseOf(held);
  const inOrder = [...held.filter((c) => !c.householdRole), ...held.filter((c) => c.householdRole)];
  const many = held.length > 1;
  const today = readerToday();
  // A case nobody has said the purpose of has no steps to time: it's listed after the others, with its question.
  const drawn = inOrder.filter((c) => !goalUnknown(c));
  return (
    <div className="space-y-12">
      {drawn.length === 0 ? <h1 className={APP_PAGE_TITLE}>Your timeline</h1> : null}{" "}
      {drawn.map((c, i) => {
        const visa = visaTimelineOf(c, today);
        const name = caseNameOf(c as WhoseRow, held as WhoseRow[]);
        const caseData = visa ? c : withAccountUpdates(c === own ? withAccountNotices(c, accountNotices) : c, saved);
        return (
          <MyTimeline
            key={String(c._id)}
            caseData={caseData}
            today={today}
            {...(visa ? { timeline: visa } : {})}
            heading={i === 0 ? "h1" : "h2"}
            title={i === 0 ? "Your timeline" : name.title}
            titlePrivate={i > 0 && name.named}
            of={i === 0 && many ? name : null}
            plan={usual}
            view={view}
            onOpen={onOpen}
            atPoint={loaded && !visa ? updatesPoint(c as unknown as Record<string, unknown>, updatesForCase(c as unknown as Record<string, unknown>, saved), today) : null}
          />
        );
      })}{" "}
      {inOrder.filter((c) => goalUnknown(c)).map((c) => (
        <UnknownCaseCard key={String(c._id)} caseId={String(c._id)} role={c.householdRole} />
      ))}
    </div>
  );
}

function CaseManagerTimeline() {
  const router = useRouter();

  // State for case selector modal
  const [caseSelectorOpen, setCaseSelectorOpen] = useState(false);

  // State for single case filter (preview mode)
  const [filteredCaseId, setFilteredCaseId] = useState<string | null>(null);

  // State for zoom level (50-200%, default 100)
  const [zoomLevel, setZoomLevel] = useState(100);

  // Query preferences and cases
  const preferences = useQuery(api.timeline.getPreferences);
  const timeRange = preferences?.timeRange ?? 6;
  // Waits for the saved range: asking with the default 6 first meant anyone
  // who had saved a different range loaded the timeline twice, the first
  // answer thrown away.
  // A new range asks again; the timeline keeps its rows, dimmed, until the answer lands (it had gone back to
  // the whole loading screen).
  const { value: cases, refreshing } = useKeptWhileLoading(
    useQuery(api.timeline.getCasesForTimeline, preferences === undefined ? "skip" : { timeRange }),
  );

  // Query ALL cases for the selection modal (unfiltered)
  const allCasesRaw = useQuery(api.cases.list, {});
  // Only an account with no case of its own shows these, beside its empty timeline.
  const shared = useSharedCases() ?? [];

  // Mutation to update preferences
  // The range and the selection show at once; a failed save puts them back and says so.
  const updatePreferences = useMutation(api.timeline.updatePreferences).withOptimisticUpdate((store, args) => {
    const current = store.getQuery(api.timeline.getPreferences, {});
    if (!current) return;
    store.setQuery(api.timeline.getPreferences, {}, {
      ...current,
      ...(args.timeRange !== undefined ? { timeRange: args.timeRange } : {}),
    });
  });

  // Transform raw cases to CaseForSelection format
  const allCasesForSelection: CaseForSelection[] = useMemo(() => {
    if (!allCasesRaw) return [];
    const open = allCasesRaw.filter((c) => c.caseStatus !== "closed");
    return allCasesRaw.map((c) => ({
      _id: c._id,
      employerName: c.employerName,
      ...rowNameParts(c, open),
      positionTitle: c.positionTitle,
      ...(c.caseType ? { caseType: c.caseType } : {}),
      ...(c.caseBasis ? { caseBasis: c.caseBasis } : {}),
      ...(c.i485FilingDate ? { i485FilingDate: c.i485FilingDate } : {}),
      caseStatus: c.caseStatus,
      progressStatus: c.progressStatus,
      createdAt: c.createdAt,
    }));
  }, [allCasesRaw]);

  // The cases on the timeline now: each case's own switch (convex/lib/timelineShow.ts)
  const selectedIds: Set<string> = useMemo(
    () => new Set((allCasesRaw ?? []).filter((c) => onTimeline(c)).map((c) => String(c._id))),
    [allCasesRaw],
  );

  // A range picked on the page wins over the window fitted to the cases' dates (openingWindow).
  const [picked, setPicked] = useState(false);

  // Handle time range change
  const handleTimeRangeChange = useCallback(
    async (newTimeRange: TimeRange) => {
      setPicked(true);
      try {
        await updatePreferences({ timeRange: newTimeRange });
      } catch (error) {
        handleOperationError(error, {
          userMessage: "Couldn’t change the timeline's range. Try again.",
          context: { operation: "saveTimelineRange" },
        });
      }
    },
    [updatePreferences]
  );

  // Handle opening case selector
  const openCaseSelector = useCallback(() => {
    setCaseSelectorOpen(true);
  }, []);

  // Handle closing case selector
  const closeCaseSelector = useCallback(() => {
    setCaseSelectorOpen(false);
  }, []);

  // Handle saving case selection
  const handleSaveSelection = useCallback(
    async (newSelectedIds: string[]) => {
      // Exactly the cases picked are on the timeline, none included: each case's switch is set to match.
      try {
        await updatePreferences({ selectedCaseIds: newSelectedIds as Id<"cases">[] });
      } catch (error) {
        handleOperationError(error, {
          userMessage: "Couldn’t save the case selection. Try again.",
          context: { operation: "saveTimelineSelection" },
        });
        throw error;
      }
      setCaseSelectorOpen(false);
    },
    [updatePreferences]
  );

  // A picked set: some case shows, or doesn't, other than by its status (every open case and no closed one)
  const hasActiveSelection = useMemo(
    () => (allCasesRaw ?? []).some((c) => onTimeline(c) !== (c.caseStatus !== "closed")),
    [allCasesRaw],
  );

  // Every case the picker offers, closed ones included: the picker can select a
  // closed case, so counting only open ones read "Cases 36/35" (Oct 30 2026).
  const totalCaseCount = allCasesForSelection.length;

  // Filter cases to single case if in preview mode
  const displayedCases = useMemo(() => {
    if (!cases) return [];
    if (filteredCaseId) {
      return cases.filter((c) => c.id === filteredCaseId);
    }
    return cases;
  }, [cases, filteredCaseId]);

  // A short page of rows; the window, the zoom and the today line are fitted to every chosen case, so they hold
  // across pages.
  const paged = usePagedRows(displayedCases);
  const gridTop = useRef<HTMLDivElement>(null);

  // Handle clicking on case name (navigate to detail)
  const handleCaseNameClick = useCallback(
    (caseId: string) => {
      pushWithProgress(router, `/cases/${caseId}`);
    },
    [router]
  );

  // Handle clicking on row (filter to single case)
  const handleRowClick = useCallback((caseId: string) => {
    setFilteredCaseId(caseId);
  }, []);

  // Handle clearing the filter (back to all cases)
  const handleClearFilter = useCallback(() => {
    setFilteredCaseId(null);
  }, []);

  // Handle zoom level change
  const handleZoomChange = useCallback((newZoom: number) => {
    setZoomLevel(newZoom);
  }, []);

  // The window it opens on: every shown case's dates in view, unless the person picked a range here.
  const opening = useMemo(
    () => openingWindow(new Date(), timeRange, displayedCases.flatMap((c) => caseDates(c)), picked),
    [timeRange, displayedCases, picked],
  );
  const shownRange = opening.months as TimeRange;

  // Calculate effective time range based on zoom
  // 100% = base time range, 50% = double time span, 200% = half time span
  const effectiveTimeRange = useMemo(() => {
    // Base time range in months
    const baseRange = shownRange;
    // Adjust based on zoom: zoom 200% = half the months visible (more detail)
    // zoom 50% = double the months visible (more overview)
    const adjustedRange = Math.round(baseRange * (100 / zoomLevel));
    // Clamp to reasonable bounds (1-96 months: 48 zoomed out)
    return Math.max(1, Math.min(96, adjustedRange));
  }, [shownRange, zoomLevel]);

  // The legend names the steps the shown cases hold, in the road's order: a family case's I-130 and I-485 beside PERM's.
  const legendStages = useMemo(() => {
    const held = new Set(displayedCases.flatMap((c) => extractMilestones(c as never).map((m) => m.stage)));
    const order: Stage[] = ["pwd", "recruitment", "eta9089", "i130", "i140", "i485", "consular", "workVisa", "other"];
    const shown = order.filter((s) => held.has(s));
    return shown.length > 0 ? shown : undefined;
  }, [displayedCases]);

  // Calculate row height based on case count
  // Min: 52px, Max: 80px
  const rowHeight = useMemo(() => {
    const count = displayedCases.length;
    if (count <= 3) return 80; // Few cases, expand rows
    if (count <= 6) return 64; // Medium count
    if (count <= 10) return 56; // More cases
    return 52; // Many cases: a name on three lines in the phone column still fits
  }, [displayedCases.length]);

  // Redirect to login if not authenticated
  if (preferences === null) {
    pushWithProgress(router, loginHrefFor(currentPage()));
    return null;
  }

  // Loading state
  if (preferences === undefined || cases === undefined) {
    return <TimelineSkeleton />;
  }

  // Empty state
  if (cases.length === 0) {
    return (
      <div className="space-y-6">
        {/* No case at all: no range or picker, and the panel below holds the one button. */}
        {totalCaseCount > 0 ? (
        <TimelineControls
            timeRange={timeRange}
            onTimeRangeChange={handleTimeRangeChange}
            onOpenCaseSelector={openCaseSelector}
            caseCount={0}
            totalCaseCount={totalCaseCount}
            hasActiveSelection={hasActiveSelection}
          />
        ) : (
          <PageHeading title="Timeline" />
        )}

        {/* A shared case has its own timeline on its own page. */}
        {totalCaseCount === 0 && shared.length > 0 ? <SharedWithYouView items={shared} /> : null}

        {/* Empty: a title, one sentence, one action. With cases, all closed or taken off, the action is the picker. */}
        {totalCaseCount > 0 ? (
          <EmptyScreen
            picture="signpost"
            title="None of your cases are on the timeline"
            line="Closed cases leave the timeline, and any case can be taken off. Choose the ones to show."
          >
            <Button type="button" onClick={openCaseSelector}>
              Choose cases
            </Button>
          </EmptyScreen>
        ) : (
          <EmptyScreen
            picture="signpost"
            preview={<TimelineCollage />}
            title={shared.length > 0 ? OWN_CASE_TOO : "No cases yet"}
            line="Add a case and the stages and dates appear here across time."
          >
            <Link href="/cases/new" className={buttonVariants()}>
              {shared.length > 0 ? "Add a case" : "Add your first case"}
            </Link>
          </EmptyScreen>
        )}

        {/* Case Selection Modal */}
        <CaseSelectionModal
          isOpen={caseSelectorOpen}
          onClose={closeCaseSelector}
          allCases={allCasesForSelection}
          loading={allCasesRaw === undefined}
          selectedIds={selectedIds}
          onSelectionChange={handleSaveSelection}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <CaseCapNotice className="mb-4" />
      {/* Header with controls - TimelineControls handles responsive layout */}
      <div className="mb-4 sm:mb-6">
        <TimelineControls
          timeRange={shownRange}
          onTimeRangeChange={handleTimeRangeChange}
          onOpenCaseSelector={openCaseSelector}
          caseCount={cases.length}
          totalCaseCount={totalCaseCount}
          hasActiveSelection={hasActiveSelection}
          zoomLevel={zoomLevel}
          onZoomChange={handleZoomChange}
          meta={
            filteredCaseId
              ? `Viewing 1 of ${cases.length} cases`
              : `${cases.length} ${cases.length === 1 ? "case" : "cases"} displayed`
          }
        />
        {/* Back to All Cases button (shown when filtered to single case) */}
        {filteredCaseId && (
          <div className="mt-3">
            <Button variant="outline" onClick={handleClearFilter} data-testid="back-to-all-cases">
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
              Back to all cases
            </Button>
          </div>
        )}
      </div>

      {/* The grid carries its own frame and its own sideways scroll. This used
          to add a second border, shadow and scroller around it: a doubled
          frame, and two scroll containers competing for one swipe. */}
      {/* The key sits above the grid: below it, a phone reached it only after
          scrolling past every case. */}
      <TimelineLegendCompact className="mb-3" stages={legendStages} />
      <div
        ref={gridTop}
        className={cn("flex-1 min-h-[160px] scroll-mt-24", refreshing && "opacity-60 transition-opacity")}
        data-scroll-target="timeline"
        aria-busy={refreshing}
      >
        <TimelineGrid
          cases={displayedCases}
          timeRange={effectiveTimeRange}
          start={zoomLevel === 100 ? opening.start : null}
          rowHeight={rowHeight}
          onCaseNameClick={handleCaseNameClick}
          onRowClick={handleRowClick}
          onPage={paged.on}
        />
      </div>
      <Pagination
        page={paged.page}
        pageCount={paged.pageCount}
        onPage={paged.setPage}
        total={displayedCases.length}
        perPage={paged.perPage}
        per={paged.per}
        noun="cases"
        scrollTo={gridTop}
        className="mt-4 print:hidden"
      />

      {/* Case Selection Modal */}
      <CaseSelectionModal
        isOpen={caseSelectorOpen}
        onClose={closeCaseSelector}
        allCases={allCasesForSelection}
        loading={allCasesRaw === undefined}
        selectedIds={selectedIds}
        onSelectionChange={handleSaveSelection}
      />
    </div>
  );
}
