/**
 * TimelineGrid Component
 * Gantt-chart style grid showing case stages across time.
 *
 * Features:
 * - Fixed sticky left sidebar with case labels
 * - Scrollable right section with timeline bars
 * - Month headers row at top
 * - Overflow handling for horizontal scrolling
 * - Responsive design
 * - Staggered row entrance animations
 * - Click-to-navigate on case name
 * - Click-to-filter on row
 * - Dynamic row heights
 */

"use client";

import { caseDates, timelineStart } from "@/lib/timeline/fitWindow";
import { useMemo, useRef } from "react";
import {
  endOfMonth,
  addMonths,
  eachMonthOfInterval,
} from "date-fns";
import { cn } from "@/lib/utils";
import type { CaseStatus, GreenCardDates, ProgressStatus } from "@/lib/perm";
import { SIDEBAR_WIDTH_CLASSES, SIDEBAR_WIDTHS } from "@/lib/timeline/constants";
import { MIN_MONTH_PX } from "@/lib/timeline/positioning";
import { localDay } from "@/lib/readerToday";
import { useScrollToToday } from "@/lib/timeline/useScrollToToday";
import { TimelineHeader } from "./TimelineHeader";
import { TimelineRow } from "./TimelineRow";
import type { Id } from "@convex/_generated/dataModel";
import type { CaseType } from "@convex/lib/perm/workVisa";

// ============================================================================
// Types
// ============================================================================

interface TimelineRfiRfeEntry {
  id: string;
  title?: string;
  description?: string;
  notes?: string;
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
  createdAt: number;
}

interface TimelineCaseData extends GreenCardDates {
  id: Id<"cases">;
  employerName: string;
  /** The name its owner gave the case (convex/lib/caseLabel.ts). */
  roadName?: string;
  /** The client, and DOL's case number on a case with no name and no employer to go by (convex/lib/caseWhose.ts). */
  beneficiaryIdentifier?: string;
  caseNumber?: string;
  /** The kind of case, which names one with no employer. */
  caseType?: CaseType;
  positionTitle: string;
  caseStatus: CaseStatus;
  progressStatus: ProgressStatus;
  // PWD dates
  pwdFilingDate?: string;
  pwdDeterminationDate?: string;
  pwdExpirationDate?: string;
  // Recruitment dates
  jobOrderStartDate?: string;
  jobOrderEndDate?: string;
  sundayAdFirstDate?: string;
  sundayAdSecondDate?: string;
  sundayAdSecondInJournal?: boolean;
  noSundayPaper?: boolean;
  additionalRecruitmentStartDate?: string;
  additionalRecruitmentEndDate?: string;
  noticeOfFilingStartDate?: string;
  noticeOfFilingEndDate?: string;
  // ETA 9089 dates
  eta9089FilingDate?: string;
  eta9089AuditDate?: string;
  eta9089CertificationDate?: string;
  eta9089ExpirationDate?: string;
  eta9089DenialDate?: string;
  eta9089ReconsiderationDate?: string;
  eta9089ReconsiderationDeniedDate?: string;
  eta9089BalcaRequestDate?: string;
  // I-140 dates
  i140FilingDate?: string;
  i140ReceiptDate?: string;
  i140ApprovalDate?: string;
  i140DenialDate?: string;
  // RFI/RFE entries
  rfiEntries: TimelineRfiRfeEntry[];
  rfeEntries: TimelineRfiRfeEntry[];
}

interface TimelineGridProps {
  cases: TimelineCaseData[];
  timeRange: number;
  /** Dynamic row height based on case count (52-80px) */
  rowHeight?: number;
  /** Callback when case name is clicked (navigate to detail) */
  onCaseNameClick?: (caseId: string) => void;
  /** Callback when row is clicked (filter to single case) */
  onRowClick?: (caseId: string) => void;
  /** The window's first month when the page fitted it to the cases' dates (openingWindow); otherwise timelineStart. */
  start?: Date | null;
  /** Whether case `i` is on the page shown. The others stay in the grid, unseen on screen, so a print holds every case. */
  onPage?: (i: number) => boolean;
}

// ============================================================================
// Main Component
// ============================================================================

export function TimelineGrid({
  cases,
  timeRange,
  rowHeight = 52,
  onCaseNameClick,
  onRowClick,
  start: fitted = null,
  onPage,
}: TimelineGridProps) {
  // The window: centered on today, unless that leaves every case's dates outside it (src/lib/timeline/fitWindow.ts).
  const dates = useMemo(() => cases.flatMap(caseDates), [cases]);
  const { startDate, endDate, months, today } = useMemo(() => {
    const now = new Date();
    const todayDate = now;
    const start = fitted ?? timelineStart(now, timeRange, dates);
    const end = endOfMonth(addMonths(start, timeRange - 1));

    // Generate array of month start dates
    const monthArray = eachMonthOfInterval({ start, end });

    return {
      startDate: start,
      endDate: end,
      months: monthArray,
      today: todayDate,
    };
  }, [timeRange, dates, fitted]);

  // The grid opens scrolled so today is in view on a narrow screen; before, a
  // phone opened on the oldest months with today off to the right.
  const scrollRef = useRef<HTMLDivElement>(null);
  const day = localDay(today);
  useScrollToToday(scrollRef, startDate, endDate, today, !dates.some((d) => d > day));

  if (cases.length === 0) {
    return (
      <div
        className={cn(
          "flex items-center justify-center",
          "min-h-[200px] p-8",
          "bg-muted/30 border-dashed border-border border"
        )}
      >
        <div className="text-center">
          <p className="text-lg font-medium text-muted-foreground">
            No cases to display
          </p>{" "}
          <p className="text-sm text-muted-foreground mt-1">
            Choose cases with the filter to see them on the timeline
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "border-border border",
        "bg-card shadow-hard",
        // The label column's width, for anything that must sit beside it
        // (the sticky "no dates" note, the scroll-to-today offset).
        "[--tl-label:120px] sm:[--tl-label:180px] md:[--tl-label:250px]"
        // Note: No overflow-hidden here - allows tooltips to escape vertically
      )}
      role="grid"
      aria-label={`Timeline showing ${cases.length} cases over ${timeRange} months`}
    >
      {/* Scrollable container - overflow-x-auto handles horizontal scroll */}
      <div ref={scrollRef} className="overflow-x-auto overscroll-x-none overflow-y-visible">
        {/* Every month at least MIN_MONTH_PX wide, so a label and a marker fit.
            A flat 600px minimum gave 24 months 19px each on a phone: one-letter
            labels and markers covering each other. Wider screens still fill. */}
        <div style={{ minWidth: `calc(var(--tl-label) + ${months.length * MIN_MONTH_PX}px)` }}>
          {/* Header Row */}
          <div className="flex sticky top-0 z-30 bg-card">
            {/* Sidebar header, as tall as the months beside it: a line of room under them for the Today label */}
            <div
              className={cn(
                "sticky left-0 z-40",
                "flex items-center px-2 sm:px-3",
                "bg-card border-r border-b-2 border-border",
                "h-14",
                SIDEBAR_WIDTH_CLASSES
              )}
            >
              <span className="text-sm font-bold text-foreground">
                Case
              </span>
            </div>

            {/* Month Headers */}
            <div className="flex-1">
              <TimelineHeader months={months} today={today} />
            </div>
          </div>

          <div role="rowgroup" className="relative">
            {cases.map((caseData, i) => (
              <div key={caseData.id} className={onPage && !onPage(i) ? "hidden print:block" : undefined}>
                <TimelineRow
                  caseData={caseData}
                  startDate={startDate}
                  endDate={endDate}
                  months={months}
                  today={day}
                  rowHeight={rowHeight}
                  onCaseNameClick={onCaseNameClick}
                  onRowClick={onRowClick}
                />
              </div>
            ))}

            {/* Today indicator line - positioned within the row group */}
            <TodayIndicator startDate={startDate} endDate={endDate} today={today} />
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// Today Indicator Component
// ============================================================================

interface TodayIndicatorProps {
  startDate: Date;
  endDate: Date;
  today: Date;
  /**
   * The label column's width when it is the same at every breakpoint (the case
   * page's stage lanes). Omitted, the timeline's responsive widths are used.
   */
  labelWidth?: number;
}

/** The Today line and its label, in ink: red means denied on this site, and today is no status. Shared by the timeline and the case page. */
export function TodayIndicator({ startDate, endDate, today, labelWidth }: TodayIndicatorProps) {
  // Calculate position as percentage within the timeline area
  if (today < startDate || today > endDate) {
    return null;
  }

  const totalMs = endDate.getTime() - startDate.getTime();
  const todayMs = today.getTime() - startDate.getTime();
  const positionPercent = (todayMs / totalMs) * 100;

  const createIndicatorStyle = (sidebarWidth: number) => ({
    left: `calc(${sidebarWidth}px + (100% - ${sidebarWidth}px) * ${positionPercent / 100})`,
  });

  const labelBaseClasses = "font-heading text-sm font-bold text-background bg-foreground px-1.5 py-0.5 whitespace-nowrap border-2 border-border shadow-hard-sm";

  return (
    <>
      {/* Responsive indicators for each breakpoint */}
      {(labelWidth !== undefined
        ? [{ width: labelWidth, className: "" }]
        : [
            { width: SIDEBAR_WIDTHS.mobile, className: "sm:hidden" },
            { width: SIDEBAR_WIDTHS.tablet, className: "hidden sm:block md:hidden" },
            { width: SIDEBAR_WIDTHS.desktop, className: "hidden md:block" },
          ]
      ).map(({ width, className }, i) => (
        <div key={i}>
          <div
            className={`absolute top-0 bottom-0 w-0.5 bg-foreground pointer-events-none z-20 ${className}`}
            style={createIndicatorStyle(width)}
            aria-hidden="true"
          />
          <div
            className={`absolute z-30 pointer-events-none -top-3 ${className}`}
            style={{ ...createIndicatorStyle(width), transform: "translateX(-50%)" }}
          >
            <span className={labelBaseClasses}>Today</span>
          </div>
        </div>
      ))}
    </>
  );
}

// Re-export types for consumers
export type { TimelineCaseData, TimelineRfiRfeEntry };
