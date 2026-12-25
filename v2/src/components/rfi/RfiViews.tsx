"use client";

/**
 * The RFI page's chart-or-table sections and its day-by-day lines, drawn on this side of the server boundary: the page's
 * data then holds the figures, once, and not every element and class of the drawings a second time. The server still
 * writes the same HTML.
 */

import { LineChart } from "@/components/numbers/LineChart";
import { StageAges, StageAgesTable, type StageAgesProps } from "@/components/rfi/StageAges";
import { StageMonths, StageMonthsTable } from "@/components/rfi/StageMonths";
import { DataView } from "@/components/tools/DataView";
import type { PackedSeries } from "@/components/rfi/packedSeries";
import type { StageCohort } from "@/lib/db/rfi";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

export function StageAgesView({ stages, dolAverage }: StageAgesProps) {
  return <DataView label="Stage timing" chart={<StageAges stages={stages} dolAverage={dolAverage} />} table={<StageAgesTable stages={stages} />} />;
}

export function StageMonthsView({ cohorts, statuses, now }: { cohorts: StageCohort[]; statuses: string[]; now: string | null }) {
  return (
    <DataView
      label="Stage by filing month"
      chart={<StageMonths cohorts={cohorts} statuses={statuses} now={now} />}
      table={<StageMonthsTable cohorts={cohorts} statuses={statuses} />}
    />
  );
}

export function PackedLine({ series, label }: { series: PackedSeries; label: string }) {
  const start = series.from ? dayNumber(series.from) : 0;
  const points = series.values.map((value, i) => ({ date: dayFromNumber(start + series.at[i]!), value }));
  return <LineChart className="mt-3" points={points} label={label} noun="cases" surface="card" xTicks={4} />;
}
