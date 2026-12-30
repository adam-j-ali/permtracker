"use client";

import { ShareViewButton } from "@/components/data/ShareViewButton";
import { TimeFrameBoxes } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { parseTimeFrame, timeFrameDays, timeFrameKey, timeFrameMonths, type TimeFrame } from "@/lib/timeFrame";

/**
 * The time frame over figures held by the month (`YYYY-MM`), for a section that has one: the pick from the address
 * (null shows the section's standing figures), the months it covers, and the boxes that change it. A second section
 * with months on the same page names its own `param`, so one pick doesn't move both.
 */
export function useMonthFrame(first: string, newest: string, param = "time") {
  const pick = parseTimeFrame(useUrlSearchParams().get(param));
  const span = pick ? timeFrameMonths(pick, newest, first) : null;
  return { pick, span, set: (next: TimeFrame | null) => patchAddress({ [param]: next ? timeFrameKey(next) : null }) };
}

export function MonthFrameBoxes({
  pick,
  set,
  first,
  newest,
  usual,
  label,
  held,
}: {
  pick: TimeFrame | null;
  set: (next: TimeFrame | null) => void;
  first: string;
  newest: string;
  /** The standing view's name, where it isn't one of the control's own choices. */
  usual?: string;
  label: string;
  /** The months that hold a figure, oldest first, where not every month does. */
  held?: readonly string[];
}) {
  const day = (month: string, edge: "from" | "to") => timeFrameDays({ kind: "month", month }, "9999-12-31", "0000-01-01")[edge];
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-end gap-3">
      <TimeFrameBoxes<TimeFrame | null> value={pick} onChange={set} today={day(newest, "to")} earliest={day(first, "from")} usual={usual} held={held} monthsOnly />
      {/* A picked time is a view of its own, so it can be sent; the standing one is just the page. */}
      {pick ? <ShareViewButton /> : null}
    </div>
  );
}
