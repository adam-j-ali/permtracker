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
 * - Range change callback for future optimization
 * - Responsive: Mobile list view (<768px), full calendar (768px+)
 * - Toggle between list/calendar view on any screen size
 */

"use client";

import { eventSentence } from "@/components/cases/case-card.utils";
import { useCallback, useMemo, useState } from "react";
import {
  Calendar,
  type View,
  type DateRange,
  type Components,
} from "react-big-calendar";
import "react-big-calendar/lib/css/react-big-calendar.css";

import { localizer } from "@/lib/calendar/localizer";
import { splitEventTitle } from "@/lib/calendar/event-mapper";
import { oneEventADay } from "@/lib/calendar/oneEventADay";
import { usePrivacyMaskOn } from "@/components/security/PrivacyMask";
import type { CalendarEvent } from "@/lib/calendar/types";
import type { CaseStatus } from "@/lib/perm";
import { CalendarToolbar } from "./CalendarToolbar";
import { CalendarListToggleContext } from "./calendar-view-context";
import { CalendarMonthEvent, CalendarEvent as CalendarEventComponent } from "./CalendarEvent";
import { CalendarMobileList } from "./CalendarMobileList";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MOBILE_BREAKPOINT } from "@/hooks/useIsMobile";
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
  /** Callback when date range changes (for future optimization) */
  onRangeChange?: (range: Date[] | { start: Date; end: Date }) => void;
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

export function CalendarView({
  events,
  caseDataMap,
  onRangeChange,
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

  // Calendar configuration - memoized for performance
  const { views, customComponents } = useMemo(
    () => ({
      views: ["month", "week", "day"] as View[],
      customComponents: {
        toolbar: CalendarToolbar,
        event: CalendarEventComponent,
        month: { event: CalendarMonthEvent },
      } as Components<CalendarEvent, object>,
    }),
    []
  );

  /**
   * Handle range change - notify parent for future optimization.
   */
  const handleRangeChange = useCallback(
    (range: Date[] | { start: Date; end: Date }) => {
      onRangeChange?.(range);
    },
    [onRangeChange]
  );

  /**
   * Format event title for display.
   * Shows deadline type and abbreviated beneficiary name.
   */
  const formats = useMemo(
    () => ({
      eventTimeRangeFormat: () => "",
      timeGutterFormat: "ha",
      dayFormat: "EEE d",
      monthHeaderFormat: "MMMM yyyy",
      dayHeaderFormat: "EEEE, MMMM d, yyyy",
      dayRangeHeaderFormat: ({ start, end }: DateRange) => {
        const startStr = start.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        });
        const endStr = end.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        });
        return `${startStr} - ${endStr}`;
      },
    }),
    []
  );

  // Determine effective view mode
  // Priority: forceViewMode > userViewMode > responsive default (CSS handles responsive)
  const effectiveViewMode = forceViewMode ?? userViewMode;

  // If user has explicitly chosen a view mode, show only that
  // Otherwise, use CSS-based responsive layout (list on mobile, calendar on desktop)
  const showListView = effectiveViewMode === "list";
  const showCalendarView = effectiveViewMode === "calendar";
  const useResponsiveLayout = effectiveViewMode === null;

  // A month with nothing due opened on an empty grid while the deadlines sat months ahead: it says so and offers the
  // month of the next one. Only the day is named, never a case, so the screen-sharing mask has nothing to hide.
  const nextLater = useMemo(() => {
    if (currentView !== "month") return null;
    const y = currentDate.getFullYear();
    const m = currentDate.getMonth();
    if (events.some((e) => e.start.getFullYear() === y && e.start.getMonth() === m)) return null;
    const monthEnd = new Date(y, m + 1, 1);
    return events.filter((e) => e.start >= monthEnd).sort((a, b) => a.start.getTime() - b.start.getTime())[0] ?? null;
  }, [events, currentDate, currentView]);

  const listEvents = useMemo(() => oneEventADay(events), [events]);
  const list = <CalendarMobileList events={listEvents} caseDataMap={caseDataMap} daysToShow={30} />;
  const nextNote = nextLater ? (
    <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-base">
      <p>
        {`Nothing due in ${currentDate.toLocaleDateString("en-US", { month: "long" })}. The next deadline is ${nextLater.start.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}.`}
      </p>{" "}
      <Button variant="outline" className="min-h-11" onClick={() => setCurrentDate(nextLater.start)}>
        {`Go to ${nextLater.start.toLocaleDateString("en-US", { month: "long", year: "numeric" })}`}
      </Button>
    </div>
  ) : null;
  const grid = (
    <Calendar<CalendarEvent>
      localizer={localizer}
      events={events}
      views={views}
      view={currentView}
      date={currentDate}
      onNavigate={handleNavigate}
      onView={handleViewChange}
      components={customComponents}
      onRangeChange={handleRangeChange}
      formats={formats}
      popup
      selectable={false}
      tooltipAccessor={(event) => eventSentence(masked ? splitEventTitle(event).what : event.title, event)}
      style={{ minHeight: 700 }}
    />
  );

  return (
    <CalendarListToggleContext.Provider value={handleViewModeToggle}>
    <div className="w-full calendar-container">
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
    </CalendarListToggleContext.Provider>
  );
}
