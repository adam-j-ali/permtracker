
"use client";

import { roadCaseOf, visaCaseOf } from "@/lib/myCase/roadCase";
import { whoseCaseTitle } from "@convex/lib/caseLabel";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { ownRoadShortName } from "@/lib/caseRoadView";
import { ownVisaTimeline } from "@/lib/myCase/timeline";
import { useQuery, useMutation } from "convex/react";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { ArrowLeftIcon, PathIcon } from "@phosphor-icons/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { onTimeline } from "@convex/lib/timelineShow";
import { currentPage, loginHrefFor } from "@/lib/auth/returnTo";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeptWhileLoading } from "@/hooks/useKeptWhileLoading";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { TimelineGrid } from "@/components/timeline/TimelineGrid";
import { caseDates, openingWindow } from "@/lib/timeline/fitWindow";
import { TimelineControls } from "@/components/timeline/TimelineControls";
import { TimelineLegendCompact } from "@/components/timeline/TimelineLegend";
import { CaseSelectionModal, type CaseForSelection } from "@/components/timeline/CaseSelectionModal";
import { PageHeading } from "../components/PageHeading";
import { MyTimeline } from "@/components/timeline/MyTimeline";
import { useAccountNotices } from "@/components/cases/useAccountNotices";
import { useAccountUpdates } from "@/components/cases/useAccountUpdates";
import { withAccountNotices } from "@/lib/uscis/accountNotices";
import { withAccountUpdates } from "@/lib/uscis/accountUpdates";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { readerToday } from "@/lib/readerToday";
import { CaseCapNotice } from "@/components/cases/CaseCapNotice";
import { handleOperationError } from "@/lib/errors";
import { pushWithProgress } from "@/lib/navigationProgress";
import type { TimeRange } from "@convex/lib/timelineRange";
import { extractMilestones } from "@/lib/timeline/milestones";
import type { Stage } from "@/lib/timeline/types";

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
 * Every case on one chart first, on both sides. Someone waiting on their own green card has their own road by date
 * (MyTimeline) one tap away, and a way back to the chart from it. Until the account's side is read, the page's own
 * loading shape.
 */
export function TimelinePageClient() {
  const onboarding = useOnboardingOptional();
  const side = onboarding?.side ?? null;
  const [everyCase, setEveryCase] = useState(true);
  if (onboarding && side === null) return <TimelineSkeleton />;
  if (side === "waiting" && !everyCase) return <WaitingTimeline onShowAll={() => setEveryCase(true)} />;
  if (side === "waiting") {
    return (
      <>
        <p className="mb-4">
          <button type="button" onClick={() => setEveryCase(false)} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
            <PathIcon className="size-5" weight="bold" aria-hidden="true" /> Your road, step by step
          </button>
        </p>
        <CaseManagerTimeline />
      </>
    );
  }
  return <CaseManagerTimeline />;
}

/** The person's own road (their oldest case that's theirs: not the sample, not a family member's), or every case. */
function WaitingTimeline({ onShowAll }: { onShowAll: () => void }) {
  const cases = useQuery(api.cases.list, {});
  // The notices the person's own USCIS account lists, on their road's steps beside its own dates.
  const accountNotices = useAccountNotices();
  // The updates they saved from their USCIS account, each under the receipt on the step that holds it.
  const { receipts: saved } = useAccountUpdates();
  if (cases === undefined) return <TimelineSkeleton />;
  const rows = cases as unknown as (Record<string, unknown> & { _creationTime: number })[];
  // The road by its mark (never the H-1B, never a family member's or a duplicate); the person's own H-1B beside it.
  const own = roadCaseOf(rows);
  const visa = visaCaseOf(rows);
  // A TPS or DACA case of the person's own beside a green card road (myRoad.add): each its own timeline under the road's.
  const beside = rows.filter((c) => c !== own && hasNoGreenCard(c) && c.ownCase === true && c.isSample !== true && !c.householdRole && !c.duplicateOf);
  // Each family member's road under the person's own, titled as theirs.
  const family = rows.filter((c) => c.householdRole && c.isSample !== true && !c.duplicateOf);
  if (!own && !visa && family.length === 0) return <CaseManagerTimeline />;
  const today = readerToday();
  return (
    <div className="space-y-12">
      {own ? <MyTimeline caseData={withAccountUpdates(withAccountNotices(own, accountNotices), saved)} today={today} onShowAll={onShowAll} /> : null}{" "}
      {own
        ? beside.map((c) => <MyTimeline key={String(c._id)} caseData={withAccountUpdates(c, saved)} today={today} heading="h2" title={`Your ${ownRoadShortName(c.caseBasis) ?? "case"}`} />)
        : null}{" "}
      {visa ? (
        <MyTimeline caseData={visa} today={today} timeline={ownVisaTimeline(visa, today)} heading={own ? "h2" : "h1"} title={own ? "Your H-1B" : "Your timeline"} onShowAll={own ? undefined : onShowAll} />
      ) : null}{" "}
      {family.map((c, i) => {
        const first = !own && !visa && i === 0;
        return (
          <MyTimeline
            key={String(c._id)}
            caseData={withAccountUpdates(c, saved)}
            today={today}
            heading={first ? "h1" : "h2"}
            title={whoseCaseTitle(c as Parameters<typeof whoseCaseTitle>[0]) ?? "Your family's case"}
            onShowAll={first ? onShowAll : undefined}
          />
        );
      })}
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
    return allCasesRaw.map((c) => ({
      _id: c._id,
      employerName: c.employerName,
      ...(c.householdRole ? { roadName: whoseCaseTitle(c) ?? "" } : c.roadName ? { roadName: c.roadName } : {}),
      positionTitle: c.positionTitle,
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
    const order: Stage[] = ["pwd", "recruitment", "eta9089", "i130", "i140", "i485", "consular"];
    const shown = order.filter((s) => held.has(s));
    return shown.length > 0 ? shown : undefined;
  }, [displayedCases]);

  // Calculate row height based on case count
  // Min: 48px, Max: 80px
  const rowHeight = useMemo(() => {
    const count = displayedCases.length;
    if (count <= 3) return 80; // Few cases, expand rows
    if (count <= 6) return 64; // Medium count
    if (count <= 10) return 56; // More cases
    return 48; // Many cases, compress rows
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
        <TimelineControls
            timeRange={timeRange}
            onTimeRangeChange={handleTimeRangeChange}
            onOpenCaseSelector={openCaseSelector}
            caseCount={0}
            totalCaseCount={totalCaseCount}
            hasActiveSelection={hasActiveSelection}
          />

        {/* Empty: a title, one sentence, one action. With cases, all closed or taken off, the action is the picker. */}
        {totalCaseCount > 0 ? (
          <div className="bg-tint px-4 py-12 text-center">
            <h2 className="font-heading text-xl font-bold">None of your cases are on the timeline</h2>{" "}
            <p className="mx-auto mt-2 max-w-md text-muted-foreground">
              Closed cases leave it, and any case can be taken off. Choose the ones to show.
            </p>
            <Button type="button" className="mt-5" onClick={openCaseSelector}>
              Choose cases
            </Button>
          </div>
        ) : (
          <div className="bg-tint px-4 py-12 text-center">
            <h2 className="font-heading text-xl font-bold">No cases to display</h2>{" "}
            <p className="mx-auto mt-2 max-w-md text-muted-foreground">
              Add a case and its stages and dates appear here across time.
            </p>
            <Link href="/cases/new" className={buttonVariants({ className: "mt-5" })}>
              Add your first case
            </Link>
          </div>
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
        className={refreshing ? "flex-1 min-h-[160px] opacity-60 transition-opacity" : "flex-1 min-h-[160px]"}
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
        />
      </div>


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
