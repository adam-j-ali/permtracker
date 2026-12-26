"use client";

/**
 * The admin's Analytics tab: today's three figures, then how each has moved. Data is `Growth`
 * (convex/lib/growthShape.ts), one row an Eastern day; the sums are src/lib/admin/growth.ts.
 */

import { useState } from "react";

import type { Growth } from "@convex/lib/growthShape";
import { Skeleton } from "@/components/ui/skeleton";
import type { ChartMetric, HourlyKey } from "@/lib/admin/growth";
import { BigFigures } from "./BigFigures";
import { GrowthChart } from "./GrowthChart";

/** The page's own shape while the rows load. */
function Loading() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading the figures">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
      <Skeleton className="h-[28rem]" />
    </div>
  );
}

export function AnalyticsPanel({ growth, totals = {} }: { growth: Growth | undefined; totals?: Partial<Record<HourlyKey, number>> }) {
  const [metric, setMetric] = useState<ChartMetric>("accounts");
  if (growth === undefined) return <Loading />;
  return (
    <div className="space-y-8">
      <BigFigures growth={growth} totals={totals} picked={metric} onPick={setMetric} />
      <GrowthChart growth={growth} metric={metric} onMetric={setMetric} />
    </div>
  );
}
