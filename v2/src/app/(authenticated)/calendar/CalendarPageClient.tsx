
"use client";

import { calendarCaseWords, liveCases, sharedCalendarRow, sharedCaseName, type AccountCase, type CalendarCaseWords } from "@/lib/myCase/accountCalendar";
import { sharedCasePath } from "@convex/lib/clientCaseLinks";
import { isCaseComplete } from "@convex/lib/perm/statusTypes";
import { BackToMine } from "@/components/layout/BackToMine";
import { personThenJob } from "@convex/lib/caseLabel";
import { caseTypeOf } from "@convex/lib/perm/workVisa";
import { hasGreenCardDates } from "@convex/lib/perm/greenCard";
import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { CalendarIcon as CalendarIcon, PlusIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { caseToCalendarEvents } from "@/lib/calendar/event-mapper";
import { oneEventADay } from "@/lib/calendar/oneEventADay";
import { RECORDED_EVENT_TYPES, type DeadlineType } from "@/lib/calendar/types";
import { toCalendarCaseData } from "@/lib/calendar/fromQuery";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeptWhileLoading } from "@/hooks/useKeptWhileLoading";
import { Button } from "@/components/ui/button";
import { CalendarView, type CaseDataMap, CalendarFilters } from "@/components/calendar";
import type { CaseForSelection } from "@/components/timeline";
import { PageHeading } from "../components/PageHeading";
import { GoogleSyncLink } from "@/components/calendar/GoogleSyncLink";
import { MyCalendar } from "@/components/calendar/MyCalendar";
import { NextDue } from "@/components/calendar/NextDue";
import AddCaseButton from "@/components/dashboard/AddCaseButton";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { readerToday } from "@/lib/readerToday";
import { CaseCapNotice } from "@/components/cases/CaseCapNotice";
import { useSaveCalendarPreferences } from "@/hooks/useSaveCalendarPreferences";

// The event pill and the react-big-calendar theming
import "@/app/calendar.css";
import { pushWithProgress } from "@/lib/navigationProgress";
import { CARD_TITLE } from "@/lib/pageTitle";

// ============================================================================
// Loading Skeleton
// ============================================================================

/**
 * The calendar while its events load, in the page's own order: heading, the
 * filter row, then the calendar (a grid from md, the list below it, as the
 * real view switches). Shared with calendar/loading.tsx, which used to draw
 * its own version, so a click showed two skeletons before the page.
 */
export function CalendarSkeleton() {
  return (
    <div className="flex flex-col h-full" aria-busy={true}>
      {/* Header: the real title; only the count under it waits. */}
      <div className="mb-4">
        <PageHeading
          meta={<Skeleton as="span" variant="line" className="inline-block h-4 w-56 align-middle" />}
          title="Calendar"
        />
      </div>

      {/* What's late and due next, first on a computer: its line, then three. */}
      <div className="mb-6 hidden md:block">
        <Skeleton variant="line" className="my-3 h-7 w-96" />
        <div className="grid grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} variant="block" className="h-[156px]" />
          ))}
        </div>
      </div>

      {/* Filter row: the real one is a bordered box around a row of 44px
          controls, 80px in all (measured on production, Sep 30 2026). */}
      <div className="mb-4 bg-tint p-4 border-2 border-border">
        <Skeleton variant="block" className="h-11" />
      </div>

      {/* Phones get the list view, as the real calendar does. */}
      <div className="space-y-3 md:hidden">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} variant="block" className="h-16" />
        ))}
      </div>

      <div className="hidden min-h-[870px] flex-col md:flex">

      {/* Toolbar skeleton */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-4">
        <div className="flex items-center gap-2">
          <Skeleton variant="block" className="w-20 h-10" />
          <Skeleton variant="block" className="w-24 h-10" />
          <Skeleton variant="block" className="w-20 h-10" />
        </div>
        <Skeleton variant="line" className="w-40 h-8" />
        <div className="flex items-center gap-2">
          <Skeleton variant="block" className="w-20 h-10" />
          <Skeleton variant="block" className="w-20 h-10" />
          <Skeleton variant="block" className="w-20 h-10" />
        </div>
      </div>

      {/* Calendar grid skeleton, the real calendar's 700px minimum */}
      <div className="min-h-[700px] flex-1 border-border bg-card border">
        {/* Month header row */}
        <div className="grid grid-cols-7 border-b-2 border-border bg-muted">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
            <div
              key={day}
              className="p-3 text-center border-r border-border last:border-r-0"
            >
              <Skeleton variant="line" className="w-8 h-5 mx-auto" />
            </div>
          ))}
        </div>

        {/* Calendar weeks */}
        {Array.from({ length: 5 }).map((_, weekIndex) => (
          <div
            key={weekIndex}
            className="grid grid-cols-7 border-b border-border last:border-b-0"
          >
            {Array.from({ length: 7 }).map((_, dayIndex) => (
              <div
                key={dayIndex}
                className="min-h-[148px] p-2 border-r border-border last:border-r-0"
              >
                <Skeleton variant="line" className="w-6 h-5 mb-2" />
                {/* Random event placeholders */}
                {(weekIndex + dayIndex) % 3 === 0 && (
                  <Skeleton variant="block" className="w-full h-6 mb-1" />
                )}
                {(weekIndex + dayIndex) % 5 === 0 && (
                  <Skeleton variant="block" className="w-full h-6" />
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}

// ============================================================================
// Nothing to draw
// ============================================================================

/**
 * What takes the calendar's place when there's nothing to draw. The heading and
 * the filter row stay above it, because the way back from "everything hidden"
 * or "every case closed" is a control in that row.
 */
function NothingToShow({
  title,
  line,
  children,
}: {
  title: string;
  line: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center bg-tint px-4 py-16 border-2 shadow-hard border-border">
      <div className="max-w-md text-center">
        <div className="mb-4 inline-block bg-background p-4 border-2 shadow-hard border-border">
          <CalendarIcon className="size-12 text-muted-foreground" aria-hidden="true" />
        </div>
        <h2 className={`mb-2 ${CARD_TITLE}`}>{title}</h2>{" "}
        <p className="mb-6 text-muted-foreground">{line}</p>{" "}
        <div className="flex flex-wrap items-center justify-center gap-3">{children}</div>
      </div>
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

/**
 * Someone waiting on their own green card sees their own appointments and milestones (MyCalendar), with every deadline
 * on the calendar a link away; a case manager sees the calendar, as always.
 */
export function CalendarPageClient() {
  const onboarding = useOnboardingOptional();
  const side = onboarding?.side ?? null;
  const [everyDeadline, setEveryDeadline] = useState(false);
  if (onboarding && side === null) return <CalendarSkeleton />;
  if (side === "waiting" && !everyDeadline) return <WaitingCalendar onShowAll={() => setEveryDeadline(true)} />;
  if (side === "waiting") {
    return (
      <>
        <BackToMine label="Back to your calendar" onBack={() => setEveryDeadline(false)} />
        <WaitingEveryDeadline />
      </>
    );
  }
  return <CaseManagerCalendar />;
}

/** Every live case the account keeps, by date (accountCalendar), or every deadline when there's none. */
function WaitingCalendar({ onShowAll }: { onShowAll: () => void }) {
  const cases = useQuery(api.cases.list, {});
  const calendarRows = useQuery(api.calendar.getCalendarEvents, {});
  const profile = useQuery(api.users.currentUserProfile);
  const shared = useQuery(api.clientCaseLinks.sharedDates, {});
  if (cases === undefined || calendarRows === undefined || shared === undefined) return <CalendarSkeleton />;
  const rows = cases as unknown as AccountCase[];
  if (liveCases(rows).length === 0 && !shared.some((s) => s.case.caseStatus !== "closed")) return <CaseManagerCalendar />;
  return <MyCalendar cases={rows} calendarRows={calendarRows} shared={shared} today={readerToday()} onShowAll={onShowAll} sync={<GoogleSyncLink profile={profile} quiet />} />;
}

/** Every deadline for someone waiting: the same calendar, each case named as their own calendar names it. */
function WaitingEveryDeadline() {
  const cases = useQuery(api.cases.list, {});
  const words = useMemo(() => calendarCaseWords((cases ?? []) as unknown as AccountCase[]), [cases]);
  return <CaseManagerCalendar words={words} />;
}

function CaseManagerCalendar({ words }: { words?: ReadonlyMap<string, CalendarCaseWords> }) {
  const router = useRouter();

  // What this person chose to see: hidden cases and date kinds, completed and closed cases. Kept in their account.
  const preferences = useQuery(api.calendar.getCalendarPreferences);
  const savePreferences = useSaveCalendarPreferences();
  const showCompleted = preferences?.showCompleted ?? false;
  const showClosed = preferences?.showClosed ?? false;
  // A save that fails has already put the choice back and said so.
  const choose = (args: Parameters<typeof savePreferences>[0]) => void savePreferences(args).catch(() => undefined);

  // Query calendar events (cases with deadline fields)
  // Ticking "show completed" or "show closed" asks again; the calendar keeps its events, dimmed, until the
  // new answer lands, where it had gone back to the whole loading screen.
  const { value: calendarCases, refreshing } = useKeptWhileLoading(
    useQuery(api.calendar.getCalendarEvents, {
      showCompleted,
      showClosed,
    }),
  );

  // The cases a firm shares with this account, by the same two choices. Each opens its shared page.
  const shared = useQuery(api.clientCaseLinks.sharedDates, {});
  const sharedShown = useMemo(
    () => (shared ?? []).filter((s) => (showCompleted || !isCaseComplete(s.case)) && (showClosed || s.case.caseStatus !== "closed")),
    [shared, showCompleted, showClosed],
  );

  // Nothing open: whether there's a closed or completed case to offer, or no case at all. Asked only then.
  const showingAll = showCompleted && showClosed;
  const everyCase = useQuery(
    api.calendar.getCalendarEvents,
    calendarCases?.length === 0 && !showingAll ? { showCompleted: true, showClosed: true } : "skip",
  );

  // Query user profile to check Google Calendar connection status
  const userProfile = useQuery(api.users.currentUserProfile);

  // Transform cases for case selection modal (all cases, not filtered)
  const allCasesForSelection: CaseForSelection[] = useMemo(() => {
    if (!calendarCases) return [];
    return calendarCases.map((c, index) => ({
      _id: String(c.id),
      employerName: c.employerName,
      // Named as its events are: the owner's name for it, its own pages' name, or the client.
      ...(c.roadName ? { roadName: c.roadName } : words?.get(String(c.id))?.ownName ? { roadName: words.get(String(c.id))!.ownName } : {}),
      ...(c.beneficiaryIdentifier && !c.employerName ? { beneficiaryIdentifier: c.beneficiaryIdentifier } : {}),
      positionTitle: c.positionTitle,
      ...(c.caseType ? { caseType: c.caseType } : {}),
      ...(c.caseBasis ? { caseBasis: c.caseBasis } : {}),
      ...(c.i485FilingDate ? { i485FilingDate: c.i485FilingDate } : {}),
      caseStatus: c.caseStatus,
      progressStatus: c.progressStatus,
      createdAt: index, // Not available in calendar query, use index as stable fallback for sorting
    }));
  }, [calendarCases, words]);

  // Transform cases to calendar events and apply filters
  const { events, caseDataMap } = useMemo(() => {
    if (!calendarCases || !preferences)
      return { events: [], caseDataMap: new Map() };

    // Filter out hidden cases
    const hiddenCaseIds = new Set(preferences.hiddenCases.map(String));
    const hiddenTypes = new Set(preferences.hiddenDeadlineTypes);

    // Build the case data map the list reads each case's name from
    const dataMap: CaseDataMap = new Map();

    // Transform each case to calendar events
    const sharedWords = new Map(
      sharedShown.map((s) => [s.linkId as string, { ownName: sharedCaseName(s), href: sharedCasePath(s.linkId) }]),
    );
    const allEvents = [...calendarCases, ...sharedShown.map(sharedCalendarRow)].flatMap((caseData) => {
      const own: CalendarCaseWords | undefined = sharedWords.get(String(caseData.id)) ?? words?.get(String(caseData.id));

      // Skip hidden cases
      if (hiddenCaseIds.has(String(caseData.id))) {
        return [];
      }

      // Add to the case data map
      dataMap.set(caseData.id, {
        employerName: caseData.employerName,
        ...(caseData.roadName ? { roadName: caseData.roadName } : {}),
        beneficiaryIdentifier: caseData.beneficiaryIdentifier,
        positionTitle: caseData.positionTitle,
        caseStatus: caseData.caseStatus,
        ...(own?.ownName ? { ownName: own.ownName } : {}),
      });

      // Every field the row carries, as the event mapper reads it
      const calendarCaseData = toCalendarCaseData(caseData);

      // Someone waiting knows whose case it is, and a shared one says who shares it: theirs carry those names. A firm's
      // carries the person, so two cases at one employer are told apart.
      const whose = own ?? { person: personThenJob(caseData)[0] };
      return caseToCalendarEvents(calendarCaseData).map((event) => ({ ...event, ...whose }));
    });

    // Filter out hidden deadline types
    const filteredEvents = allEvents.filter(
      (event) => !hiddenTypes.has(event.deadlineType)
    );

    return { events: filteredEvents, caseDataMap: dataMap };
  }, [calendarCases, sharedShown, preferences, words]);

  // The header counts deadlines only; recorded dates (a filed PWD, a placed
  // ad) sit on the calendar too but are not something still to meet.
  // Two a case meets on one day count once, as on the dashboard.
  const deadlines = useMemo(() => oneEventADay(events.filter((e) => !RECORDED_EVENT_TYPES.has(e.deadlineType))), [events]);
  const openDeadlines = deadlines.length;

  // Null once the session is over: SessionKeeper takes the page to sign-in and says why.
  if (calendarCases === null || preferences === null) {
    return null;
  }

  // Loading state
  if (calendarCases === undefined || preferences === undefined || shared === undefined) {
    return <CalendarSkeleton />;
  }

  // What's hidden by the person's own choices, which "Show everything" clears.
  const somethingHidden = preferences.hiddenCases.length > 0 || preferences.hiddenDeadlineTypes.length > 0;

  // No case at all: the panel below holds the one button, and there's nothing to filter or sync yet.
  const caseCount = calendarCases.length + sharedShown.length;
  const noCase = calendarCases.length === 0 && shared.length === 0 && (showingAll || everyCase?.length === 0);

  return (
    <div
      data-tour="calendar-view"
      className="flex flex-col h-full"
    >
      <CaseCapNotice className="mb-4" />

      {/* Header: the title first, and Google Calendar beside it: the offer to connect, or once connected whether
          the events are synced. Only once the profile has loaded (a connected account had briefly been asked to
          connect). */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <PageHeading
          meta={caseCount === 0 ? undefined : `${openDeadlines} deadline${openDeadlines !== 1 ? "s" : ""} across ${caseCount} case${caseCount !== 1 ? "s" : ""}`}
          title="Calendar"
        />
        {/* On a phone the button to add a case stays beside the title, as on every other page, and Google's goes under. */}
        <div className="contents sm:flex sm:flex-wrap sm:items-center sm:gap-3">
        {noCase && !userProfile?.googleCalendarConnected ? null : <GoogleSyncLink profile={userProfile} className="max-sm:order-last" />}
        {noCase ? null : <AddCaseButton />}
        </div>
      </div>

      <NextDue deadlines={deadlines} />

      {/* Filters */}
      {noCase ? null : (
        <div className="mb-4">
          <CalendarFilters
            allCases={allCasesForSelection}
            hiddenCases={preferences.hiddenCases}
            hiddenDeadlineTypes={preferences.hiddenDeadlineTypes as DeadlineType[]}
            showCompleted={showCompleted}
            onShowCompletedChange={(value) => choose({ showCompleted: value })}
            showClosed={showClosed}
            onShowClosedChange={(value) => choose({ showClosed: value })}
            hasWorkVisa={(calendarCases ?? []).some((c) => caseTypeOf(c) !== "green-card")}
            hasGreenCardStage={(calendarCases ?? []).some((c) => hasGreenCardDates(c))}
          />
        </div>
      )}

      {/* Calendar, or what to do when there's nothing on it */}
      {caseCount === 0 ? (
        noCase ? (
          <NothingToShow title="No cases yet" line="Add a case with its dates and each deadline appears here, coloured by stage.">
            <Button onClick={() => pushWithProgress(router, "/cases/new")}>
              <PlusIcon className="mr-2 size-4" aria-hidden="true" />
              Add your first case
            </Button>
          </NothingToShow>
        ) : everyCase === undefined ? null : (
          <NothingToShow
            title="No open deadlines"
            line="No open case has a deadline to show. Closed and completed cases are left out until you ask for them."
          >
            <Button
              onClick={() => choose({ showCompleted: true, showClosed: true })}
            >
              Show all cases
            </Button>{" "}
            <Button variant="outline" onClick={() => pushWithProgress(router, "/cases/new")}>
              <PlusIcon className="mr-2 size-4" aria-hidden="true" />
              Add a case
            </Button>
          </NothingToShow>
        )
      ) : events.length === 0 ? (
        somethingHidden ? (
          <NothingToShow title="Everything is hidden" line="Every case or deadline type on this calendar is switched off in the filters above.">
            <Button
              onClick={() => choose({ hiddenCases: [], hiddenDeadlineTypes: [] })}
            >
              Show everything
            </Button>
          </NothingToShow>
        ) : (
          <NothingToShow title="No dates yet" line="These cases have no milestone dates. Add dates to a case and its deadlines appear here.">
            <Button onClick={() => pushWithProgress(router, "/cases")}>Open your cases</Button>
          </NothingToShow>
        )
      ) : (
        <div className={refreshing ? "flex-1 opacity-60 transition-opacity" : "flex-1"} aria-busy={refreshing}>
          <CalendarView events={events} defaultView="month" caseDataMap={caseDataMap} />
        </div>
      )}
    </div>
  );
}
