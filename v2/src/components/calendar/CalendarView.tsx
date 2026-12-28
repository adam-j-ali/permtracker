/**
 * CalendarView Component
 *
 * Wraps react-big-calendar with PERM-specific configuration.
 * Displays case deadlines as calendar events with stage-based styling.
 *
 * Features:
 * - Month/Week/Day views with a custom toolbar
 * - Stage-based event coloring (PWD blue, Recruitment purple, etc.)
 * - Custom event rendering with urgency indicators
 * - Each event is a link to its case, with a summary on hover or focus (CalendarEvent); hiding a case from the
 *   calendar is in the filters
 * - Responsive: Mobile list view (<768px), full calendar (768px+)
 * - Toggle between list/calendar view on any screen size
 */

"use client";

import { eventSentence } from "@/components/cases/case-card.utils";
import { useCallback, useMemo, useState } from "react";
import {
  Calendar,
  type View,
  type Components,
} from "react-big-calendar";
import "react-big-calendar/lib/css/react-big-calendar.css";
import { format } from "date-fns";

import { TODO_TYPE, todoLabel } from "@convex/lib/todos";
import { localizer } from "@/lib/calendar/localizer";
import { splitEventTitle } from "@/lib/calendar/event-mapper";
import { dayCounts } from "@/lib/calendar/dayCounts";
import { oneEventADay } from "@/lib/calendar/oneEventADay";
import { viewSpan } from "@/lib/calendar/viewSpan";
import { usePrivacyMaskOn } from "@/components/security/PrivacyMask";
import type { CalendarEvent } from "@/lib/calendar/types";
import type { CaseStatus } from "@/lib/perm";
import { CalendarToolbar } from "./CalendarToolbar";
import { CalendarDayCountsContext, CalendarListToggleContext, CalendarOpenDayContext } from "./calendar-view-context";
import { MoreEntries, PhoneMonthDay } from "./MonthDay";
import { DayList, WeekLists } from "./DayLists";
import { CalendarMonthEvent } from "./CalendarEvent";
import { CalendarMobileList } from "./CalendarMobileList";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MOBILE_BREAKPOINT, useIsMobile } from "@/hooks/useIsMobile";
import { GridNineIcon, ListIcon } from "@phosphor-icons/react/ssr";

// ============================================================================
// Types
// ============================================================================

/**
 * What the list names each case by
 */
export interface CaseDataForList {
  employerName: string;
  /** The name its owner gave the case (convex/lib/caseLabel.ts). */
  roadName?: string;
  /** What the person's own calendar calls the case (accountCalendar.ts) */
  ownName?: string;
  beneficiaryIdentifier: string;
  positionTitle: string;
  caseStatus: CaseStatus;
}

/**
 * Map of case ID to case data for quick lookup
 */
export type CaseDataMap = Map<string, CaseDataForList>;

// ============================================================================
// Props Interface
// ============================================================================

/**
 * View mode for responsive layout
 */
type ViewMode = "calendar" | "list";

interface CalendarViewProps {
  /** Calendar events to display */
  events: CalendarEvent[];
  /** Map of case ID to case data, for the list view */
  caseDataMap?: CaseDataMap;
  /** Default view (month, week, day) */
  defaultView?: View;
  /** Initial date to display */
  defaultDate?: Date;
  /** Force a specific view mode (overrides responsive behavior) */
  forceViewMode?: ViewMode;
}


// ============================================================================
// Component
// ============================================================================

const dayWords = (d: Date) => format(d, "MMM d, yyyy");

const FORMATS = { monthHeaderFormat: "MMMM yyyy" };
/** The month is the library's; a week and a day are our own lists. */
const VIEWS = { month: true, week: WeekLists, day: DayList };
/** When an empty view is, by its first day. */
const EMPTY_SPAN: Record<keyof typeof VIEWS, (from: Date) => string> = {
  month: (from) => `in ${format(from, "MMMM")}`,
  week: (from) => `in the week of ${dayWords(from)}`,
  day: (from) => `on ${dayWords(from)}`,
};

export function CalendarView({
  events,
  caseDataMap,
  defaultView = "month",
  defaultDate = new Date(),
  forceViewMode,
}: CalendarViewProps) {
  // Controlled state for calendar navigation
  const [currentDate, setCurrentDate] = useState<Date>(defaultDate);
  const [currentView, setCurrentView] = useState<View>(defaultView);

  // A native tooltip isn't blurred: while the privacy mask is on, the grid's tooltip names only what's due.
  const masked = usePrivacyMaskOn();

  // State for user's explicit view mode preference (null = use responsive default)
  const [userViewMode, setUserViewMode] = useState<ViewMode | null>(null);

  // Handle calendar navigation (controlled)
  const handleNavigate = useCallback((newDate: Date) => {
    setCurrentDate(newDate);
  }, []);

  // A day whose square is full opens on its own
  const openDay = useCallback((day: Date) => {
    setCurrentDate(day);
    setCurrentView("day");
  }, []);

  // Handle view change (controlled)
  const handleViewChange = useCallback((newView: View) => {
    setCurrentView(newView);
  }, []);

  // Toggle between list and calendar view
  // Until the reader picks, a phone shows the list and a wider screen the
  // grid, so the toggle asks the screen which one is showing right now.
  const handleViewModeToggle = useCallback(() => {
    setUserViewMode((prev) => {
      const listShown =
        prev === "list" ||
        (prev === null && window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`).matches);
      return listShown ? "calendar" : "list";
    });
  }, []);

  // A phone's month counts what falls on each day, and a tap opens that day; everywhere else each entry is named.
  const onPhone = useIsMobile();
  const countDays = onPhone && currentView === "month";
  const counts = useMemo(() => dayCounts(events), [events]);
  // What's still open first on its day, so "+2 more" never hides a late deadline behind an ad that ran.
  const openFirst = useMemo(() => [...events].sort((a, b) => Number(a.urgency === "done") - Number(b.urgency === "done")), [events]);

  // Calendar configuration - memoized for performance
  const components = useMemo<Components<CalendarEvent, object>>(
    () => ({
      toolbar: CalendarToolbar,
      event: CalendarMonthEvent,
      showMore: MoreEntries,
      ...(onPhone ? { month: { dateHeader: PhoneMonthDay } } : {}),
    }),
    [onPhone]
  );

  // Determine effective view mode
  // Priority: forceViewMode > userViewMode > responsive default (CSS handles responsive)
  const effectiveViewMode = forceViewMode ?? userViewMode;

  // If user has explicitly chosen a view mode, show only that
  // Otherwise, use CSS-based responsive layout (list on mobile, calendar on desktop)
  const showListView = effectiveViewMode === "list";
  const showCalendarView = effectiveViewMode === "calendar";
  const useResponsiveLayout = effectiveViewMode === null;

  // A month, week or day with nothing on it opened on an empty grid while the deadlines sat months ahead: it says so and
  // offers the next one's. Only the day is named, never a case, so the screen-sharing mask has nothing to hide.
  const nextLater = useMemo(() => {
    const { from, to } = viewSpan(currentView, currentDate);
    if (events.some((e) => e.start >= from && e.start < to)) return null;
    const next = events.filter((e) => e.start >= to && !e.ask).sort((a, b) => a.start.getTime() - b.start.getTime())[0]?.start;
    return next ? { next, from } : null;
  }, [events, currentDate, currentView]);

  const listEvents = useMemo(() => oneEventADay(events), [events]);
  const list = <CalendarMobileList events={listEvents} caseDataMap={caseDataMap} daysToShow={30} />;
  const nextNote = nextLater ? (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-base">
      <p>
        {`Nothing due ${EMPTY_SPAN[currentView as keyof typeof VIEWS](nextLater.from)}. The next deadline is ${dayWords(nextLater.next)}.`}
      </p>{" "}
      <Button variant="outline" className="min-h-11" onClick={() => setCurrentDate(nextLater.next)}>
        {`Go to ${currentView === "month" ? format(nextLater.next, FORMATS.monthHeaderFormat) : dayWords(nextLater.next)}`}
      </Button>
    </div>
  ) : null;
  const grid = (
    <Calendar<CalendarEvent>
      localizer={localizer}
      events={countDays ? [] : openFirst}
      views={VIEWS}
      view={currentView}
      date={currentDate}
      onNavigate={handleNavigate}
      onView={handleViewChange}
      components={components}
      formats={FORMATS}
      selectable={false}
      tooltipAccessor={(event) => eventSentence(masked ? (event.deadlineType === TODO_TYPE ? todoLabel("") : splitEventTitle(event).what) : event.title, event)}
      style={{ minHeight: onPhone || currentView !== "month" ? undefined : 700 }}
    />
  );

  return (
    <CalendarListToggleContext.Provider value={handleViewModeToggle}>
    <CalendarOpenDayContext.Provider value={openDay}>
    <CalendarDayCountsContext.Provider value={counts}>
    <div className="w-full calendar-container" data-counting={countDays || undefined}>
      {/* View mode toggle. On desktop the calendar's toolbar carries "List"
          itself, so this row shows on phones and in list view. Until the
          reader picks, a phone is already showing the list. */}
      <div className={cn("mb-4 flex items-center justify-between gap-3", userViewMode !== "list" && "md:hidden")}>
        <p className="text-sm font-semibold">{userViewMode === "calendar" ? "By month" : "The next 30 days"}</p>{" "}
        <Button
          variant="outline"
          onClick={handleViewModeToggle}
          aria-label={userViewMode === "calendar" ? "Switch to list view" : "Switch to calendar view"}
        >
          {userViewMode === "calendar" ? (
            <>
              <ListIcon className="size-4" aria-hidden="true" />
              List
            </>
          ) : (
            <>
              <GridNineIcon className="size-4" aria-hidden="true" />
              Calendar
            </>
          )}
        </Button>
      </div>

      {/* Phones get the list by default and wider screens the grid, unless
          the reader has chosen one. */}
      {useResponsiveLayout ? (
        <>
          <div className="md:hidden">{list}</div>
          <div className="hidden md:block">
            {nextNote}
            {grid}
          </div>
        </>
      ) : showListView ? (
        list
      ) : showCalendarView ? (
        <>
          {nextNote}
          {grid}
        </>
      ) : null}

    </div>
    </CalendarDayCountsContext.Provider>
    </CalendarOpenDayContext.Provider>
    </CalendarListToggleContext.Provider>
  );
}
