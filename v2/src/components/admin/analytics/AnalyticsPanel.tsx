"use client";

/**
 * The admin's Analytics tab: today's three figures, then how each has moved, the week, the road from a visit to an
 * account, who comes back, where visitors come from, and folded at the foot what people use and the latest. Data is `Growth`
 * (convex/lib/growthShape.ts), one row an Eastern day; the sums are src/lib/admin/growth.ts.
 */

import { useState, type ReactNode } from "react";

import type { Growth } from "@convex/lib/growthShape";
import { Fold, FoldList } from "@/components/data/Fold";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dailyCsv, type ChartMetric, type HourlyKey } from "@/lib/admin/growth";
import { downloadCSV } from "@/lib/admin/csvExport";
import { easternDay } from "@/lib/time";
import { BigFigures } from "./BigFigures";
import { Funnel } from "./Funnel";
import { GrowthChart } from "./GrowthChart";
import { Sources } from "./Sources";
import { WeekTable } from "./WeekTable";
import { WhoComesBack, type AccountStanding } from "./WhoComesBack";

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

export function AnalyticsPanel({
  growth,
  totals = {},
  account,
  uses,
  latest,
}: {
  /** Undefined while the daily rows load. */
  growth: Growth | undefined;
  totals?: Partial<Record<HourlyKey, number>>;
  account: AccountStanding;
  /** What people use, folded. */
  uses: ReactNode;
  /** The newest sign-ups and cases, folded. */
  latest: ReactNode;
}) {
  const [metric, setMetric] = useState<ChartMetric>("accounts");
  return (
    <div className="space-y-8">
      {growth === undefined ? (
        <Loading />
      ) : (
        <>
          <BigFigures growth={growth} totals={totals} picked={metric} onPick={setMetric} />
          <GrowthChart growth={growth} metric={metric} onMetric={setMetric} />
          <WeekTable growth={growth} />
          <Funnel growth={growth} />
        </>
      )}
      <WhoComesBack growth={growth} account={account} />
      {growth ? <Sources growth={growth} /> : null}
      <FoldList>
        <Fold title="What people use" hint="The green card quiz and the chat's tools">
          <div className="space-y-8 pb-6">{uses}</div>
        </Fold>
        <Fold title="The latest" hint="Newest sign-ups and cases, and every day's figures as a file">
          <div className="space-y-4 pb-6">
            {growth ? (
              <Button
                variant="outline"
                onClick={() => downloadCSV(dailyCsv(growth), `permtracker-daily-${easternDay(growth.now)}.csv`)}
              >
                Download the daily figures (CSV)
              </Button>
            ) : null}{" "}
            {latest}
          </div>
        </Fold>
      </FoldList>
    </div>
  );
}
