"use client";

/**
 * The RFI page's chart-or-table sections and its day-by-day lines, drawn on this side of the server boundary: the page's
 * data then holds the figures, once, and not every element and class of the drawings a second time. The server still
 * writes the same HTML.
 */

import { LineChart } from "@/components/numbers/LineChart";
import { StageCohortsChart, StageCohortsTable } from "@/components/rfi/StageCohorts";
import { StageLadder, StageLadderTable, type StageLadderProps } from "@/components/rfi/StageLadder";
import { DataView } from "@/components/tools/DataView";
import type { PackedSeries } from "@/components/rfi/packedSeries";
import type { StageCohort } from "@/lib/db/rfi";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

export function StageLadderView({ stages, marker }: StageLadderProps) {
  return <DataView label="Stage timing" chart={<StageLadder stages={stages} marker={marker} />} table={<StageLadderTable stages={stages} />} />;
}

export function StageCohortsView({ cohorts, statuses }: { cohorts: StageCohort[]; statuses: string[] }) {
  return (
    <DataView
      label="Stage by filing month"
      chart={<StageCohortsChart cohorts={cohorts} statuses={statuses} />}
      table={<StageCohortsTable cohorts={cohorts} statuses={statuses} />}
    />
  );
}

export function PackedLine({ series, label }: { series: PackedSeries; label: string }) {
  const start = series.from ? dayNumber(series.from) : 0;
  const points = series.values.map((value, i) => ({ date: dayFromNumber(start + series.at[i]!), value }));
  return <LineChart className="mt-3" points={points} label={label} noun="cases" surface="card" xTicks={4} />;
}
