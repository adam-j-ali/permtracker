/**
 * TimelineHeader Component
 * Row of month labels for the timeline grid.
 *
 * Features:
 * - Month labels (Jan, Feb, etc.)
 * - Current month highlighted with subtle background
 * - Responsive sizing
 */

"use client";

import { format, isSameMonth } from "date-fns";
import { cn } from "@/lib/utils";

interface TimelineHeaderProps {
  /** Array of Date objects representing start of each month in the range */
  months: Date[];
  /** Today's date for highlighting current month */
  today: Date;
  /** A row of column headers inside the timeline page's grid; false where no grid surrounds it (the case page). */
  grid?: boolean;
}


export function TimelineHeader({ months, today, grid = true }: TimelineHeaderProps) {
  return (
    <div
      className={cn(
        "flex border-b-2 border-border",
        // As tall as the label column's header, with room under the month and year for the Today label.
        "h-14"
      )}
      role={grid ? "row" : undefined}
      aria-label={grid ? "Timeline month headers" : undefined}
    >
      {months.map((month, index) => {
        const isCurrentMonth = isSameMonth(month, today);
        const monthLabelFull = format(month, "MMM");
        const yearLabel = format(month, "yyyy");
        const isJanuary = month.getMonth() === 0;

        return (
          <div
            key={month.toISOString()}
            className={cn(
              "flex-1 flex flex-col items-center pt-1",
              "text-sm font-medium",
              "border-r border-border last:border-r-0",
              // Current month highlight
              isCurrentMonth && "bg-primary text-black",
              // First cell or January gets left border
              index === 0 && "border-l border-border"
            )}
            role={grid ? "columnheader" : undefined}
            aria-label={grid ? format(month, "MMMM yyyy") : undefined}
          >
            <span
              className={cn(
                "font-semibold",
                // Black on the lime highlight: green on it measured 2.54:1 (Dec 7 2026).
                isCurrentMonth ? "text-black" : "text-foreground"
              )}
            >
              {/* Three letters at every size: a month is never narrower than
                  MIN_MONTH_PX now, and one letter ("J", "J", "J") could not
                  say which month it was. */}
              {monthLabelFull}
            </span>{" "}
            {/* Show year on January or first month of range */}
            {(isJanuary || index === 0) && (
              <span className={cn("text-sm leading-none", isCurrentMonth ? "text-black" : "text-muted-foreground")}>
                {yearLabel}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
