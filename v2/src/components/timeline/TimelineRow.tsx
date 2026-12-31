/**
 * TimelineRow Component
 * Individual case row in the timeline grid.
 *
 * Features:
 * - Sticky left sidebar with the case's heading over its person and job (truncated)
 * - Scrollable right section with timeline bars
 * - Milestone markers and range bars
 * - Hover effect with primary color tint
 * - Responsive sidebar widths
 * - Click on case name to navigate to detail page
 * - Click on row to filter to single case
 * - Dynamic row height support
 */

"use client";

import Link from "next/link";
import { parseISO } from "date-fns";
import { CalendarPlusIcon } from "@phosphor-icons/react/ssr";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { CaseStatus, GreenCardDates, ProgressStatus } from "@/lib/perm";
import { extractMilestones, extractRangeBars, extractStepSpans } from "@/lib/timeline/milestones";
import {
  calculatePosition,
  calculateRangePosition,
  groupMarkers,
  groupPosition,
} from "@/lib/timeline/positioning";
import { SIDEBAR_WIDTH_CLASSES, Z_INDEX } from "@/lib/timeline/constants";
import type { Milestone, RangeBar, CaseWithDates } from "@/lib/timeline/types";
import type { Id } from "@convex/_generated/dataModel";
import type { CaseType } from "@convex/lib/perm/workVisa";
import { TimelineMilestoneMarker } from "./TimelineMilestoneMarker";
import { TimelineRangeBar } from "./TimelineRangeBar";
import { caseTitle } from "@convex/lib/caseLabel";
import { CaseWho, hasWho } from "@/components/cases/CaseWho";
import { requestsWithAuditAnswer } from "@convex/lib/perm/deadlines/auditAnswer";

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
  eta9089AuditDueDate?: string;
  eta9089AuditResponseDate?: string;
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

interface TimelineRowProps {
  caseData: TimelineCaseData;
  startDate: Date;
  endDate: Date;
  months: Date[];
  /** The reader's day (YYYY-MM-DD), where a step still waiting ends for now. */
  today: string;
  /** Dynamic row height (52-80px) */
  rowHeight?: number;
  /** Callback when case name is clicked (navigate to detail) */
  onCaseNameClick?: (caseId: string) => void;
  /** Callback when row is clicked (filter to single case) */
  onRowClick?: (caseId: string) => void;
  /** Callback when a milestone is clicked for navigation */
  onNavigate?: (caseId: string) => void;
}

/** Half of a band, where two steps wait at once: an I-140 and the I-485 filed with it. */
const HALF_BAND_PX = 7;

/** How a row draws a bar: a step solid, on the band's upper or lower half while another step runs beside it. */
function bandOf(bar: RangeBar, steps: readonly RangeBar[], rowHeight: number): { solid?: boolean; centerY?: number; className?: string } {
  if (!steps.includes(bar)) return {};
  const beside = steps.find((s) => s !== bar && s.startDate < bar.endDate && bar.startDate < s.endDate);
  if (!beside) return { solid: true };
  const offset = steps.indexOf(bar) < steps.indexOf(beside) ? -HALF_BAND_PX / 2 : HALF_BAND_PX / 2;
  return { solid: true, centerY: rowHeight / 2 + offset, className: "h-[7px]" };
}

// ============================================================================
// Main Component
// ============================================================================

export function TimelineRow({
  caseData,
  startDate,
  endDate,
  months,
  today,
  rowHeight = 52,
  onCaseNameClick,
  onRowClick,
  onNavigate,
}: TimelineRowProps) {
  // Handle click on case name (navigate to detail)
  const handleCaseNameClick = (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent row click
    if (onCaseNameClick) {
      onCaseNameClick(caseData.id);
    }
  };

  // Handle click on row (filter to single case)
  const handleRowClick = () => {
    if (onRowClick) {
      onRowClick(caseData.id);
    }
  };

  // Every date the case holds; an answered audit reads as its request answered.
  const caseWithDates: CaseWithDates = { ...caseData, _id: undefined, rfiEntries: requestsWithAuditAnswer(caseData) } as CaseWithDates;

  // Extract milestones and range bars
  const milestones = extractMilestones(caseWithDates);
  // Each step at DOL or USCIS from its filing to its decision, or to today, over the lighter periods something is valid
  // for. Recruitment's own postings are periods already.
  const steps = extractStepSpans(caseWithDates, today).filter((s) => s.stage !== "recruitment");
  const rangeBars = [...extractRangeBars(caseWithDates), ...steps];

  // Calculate visible milestones with positions
  const visibleMilestones = milestones
    .map((milestone) => {
      const date = parseISO(milestone.date);
      const position = calculatePosition(date, startDate, endDate);
      return { milestone, position };
    })
    .filter(
      (item): item is { milestone: Milestone; position: number } =>
        item.position !== null
    );

  const markerPositions = visibleMilestones.map((item) => item.position);
  const markerGroups = groupMarkers(markerPositions, months.length);

  // Calculate visible range bars with positions
  const visibleRangeBars = rangeBars
    .map((rangeBar) => {
      const start = parseISO(rangeBar.startDate);
      const end = parseISO(rangeBar.endDate);
      const positions = calculateRangePosition(start, end, startDate, endDate);

      if (!positions) return null;

      return { rangeBar, ...positions };
    })
    .filter(
      (
        item
      ): item is {
        rangeBar: RangeBar;
        startPosition: number;
        endPosition: number;
      } => item !== null
    );

  // Compute row height style
  const heightStyle = { height: `${rowHeight}px`, minHeight: `${rowHeight}px` };

  return (
    <div
      className={cn(
        // Dynamic height based on rowHeight prop
        "flex relative",
        "border-b border-border",
        "group transition-colors duration-150",
        "hover:bg-accent",
        // Alternating row background
        "bg-transparent",
        // Cursor pointer when row click is enabled
        onRowClick && "cursor-pointer"
      )}
      style={heightStyle}
      role="row"
      onClick={handleRowClick}
      data-testid={`timeline-row-${caseData.id}`}
    >
      {/* Sticky Sidebar - Case Label */}
      <div
        className={cn(
          "sticky left-0",
          "flex flex-col justify-center px-3",
          "bg-card border-r border-border",
          SIDEBAR_WIDTH_CLASSES,
          // Match row hover (theme-aware)
          "group-hover:bg-accent"
        )}
        style={{ zIndex: Z_INDEX.stickyLabel }}
        role="rowheader"
      >
        {/* Case name - clickable to navigate */}
        <button
          type="button"
          onClick={handleCaseNameClick}
          className={cn(
            // A row with no line under it has room for the whole name: two lines, three in a phone's narrow column. With one,
            // a computer's wide column holds the name on a line and a phone's takes two.
            hasWho(caseData) ? "truncate leading-tight max-sm:line-clamp-2 max-sm:whitespace-normal max-sm:leading-[1.2]" : "line-clamp-2 leading-tight max-sm:line-clamp-3 max-sm:leading-[1.2]",
            "font-semibold text-sm text-foreground text-left",
            // The whole cell is the button, so a finger can't miss it.
            "after:absolute after:inset-0",
            "hover:text-primary-text hover:underline transition-colors",
            "cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/50"
          )}
          data-testid={`timeline-case-name-${caseData.id}`}
          data-private
          title={caseTitle(caseData)}
        >
          {caseTitle(caseData)}
        </button>
        <div className="truncate text-sm text-muted-foreground leading-tight" title={caseData.positionTitle || undefined}>
          <CaseWho c={caseData} />
        </div>
      </div>

      {/* Timeline content. No z-index of its own, on purpose: its bars and
          markers then stack against the sticky label column one by one
          (Z_INDEX.stickyLabel), and pass under it when the grid scrolls. */}
      <div className="flex-1 relative" role="gridcell">
        {/* Month grid lines */}
        <div className="absolute inset-0 flex">
          {months.map((month) => (
            <div
              key={month.toISOString()}
              className={cn(
                "flex-1",
                "border-r border-border/60 last:border-r-0"
              )}
            />
          ))}
        </div>

        {/* Range Bars Layer */}
        {visibleRangeBars.map((item) => (
          <TimelineRangeBar
            key={`${item.rangeBar.field}-${item.rangeBar.startDate}`}
            rangeBar={item.rangeBar}
            startPosition={item.startPosition}
            endPosition={item.endPosition}
            {...bandOf(item.rangeBar, steps, rowHeight)}
          />
        ))}

        {/* A case with nothing in this range says so, instead of a blank row.
            Sticky just right of the label column, so it stays in view however
            far the grid is scrolled (centred in a scrolled grid it sat under
            the names or off screen). */}
        {visibleMilestones.length === 0 && visibleRangeBars.length === 0 && (
          // z-[25]: over the Today line (20), under its label (30) and the
          // sticky names (35). Short enough for the ~180px of months a phone
          // shows beside the names; "No dates in this range yet" ran off the
          // edge there.
          <div className="absolute inset-0 z-[25] flex items-center">
            {milestones.length === 0 && rangeBars.length === 0 ? (
              // The case holds no date at all, so the row offers the way to add them.
              <Link
                href={`/cases/${caseData.id}/edit`}
                onClick={(e) => e.stopPropagation()}
                className={cn(buttonVariants({ size: "sm" }), "sticky left-[calc(var(--tl-label,120px)+12px)] ml-3 min-h-11 whitespace-nowrap")}
              >
                <CalendarPlusIcon weight="bold" aria-hidden="true" />
                Add dates
              </Link>
            ) : (
              <span className="sticky left-[calc(var(--tl-label,120px)+12px)] ml-3 whitespace-nowrap border-2 border-dashed border-muted-foreground/50 bg-card px-2 py-0.5 text-sm text-muted-foreground">
                {/* Below 360px wide the months beside the names are ~134px. */}
                No dates<span className="hidden min-[360px]:inline"> in range</span>
              </span>
            )}
          </div>
        )}

        {/* Milestone Markers Layer: dates too close to tell apart share one
            square that says how many it holds (see groupMarkers). */}
        {markerGroups.map((group) => {
          const [first, ...rest] = group.map((j) => visibleMilestones[j]!.milestone);
          return (
            <TimelineMilestoneMarker
              key={`${first!.field}-${first!.date}`}
              milestone={first!}
              position={groupPosition(markerPositions, group)}
              caseId={caseData.id}
              onNavigate={onNavigate}
              grouped={rest}
            />
          );
        })}
      </div>
    </div>
  );
}
