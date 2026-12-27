"use client";

/**
 * The admin's Analytics tab: today's three figures, then how each has moved, the week, the road from a visit to an
 * account, who comes back, where visitors come from, how Google and AI answers find us, and folded at the foot what people use and the latest. Data is `Growth`
 * (convex/lib/growthShape.ts), one row an Eastern day; the sums are src/lib/admin/growth.ts.
 */

import { useState, type ReactNode } from "react";

import type { Growth } from "@convex/lib/growthShape";
import { Fold, FoldList } from "@/components/data/Fold";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { dailyCsv, type ChartMetric, type HourlyKey } from "@/lib/admin/growth";
import { downloadCSV } from "@/lib/admin/csvExport";
import type { GoogleSearch } from "@/lib/admin/googleSearch";
import type { GoogleDay } from "@/lib/db/googleDays";
import { easternDay } from "@/lib/time";
import { BigFigures } from "./BigFigures";
import { AlertPaths } from "./AlertPaths";
import { Funnel } from "./Funnel";
import { GooglePart } from "./GooglePart";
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
  google = [],
  googleSearch = null,
}: {
  /** Google's searches by our name, the AI answers check and the linking sites; null when they couldn't be read. */
  googleSearch?: GoogleSearch | null;
  /** Search Console's days, oldest first. */
  google?: readonly GoogleDay[];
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
  // Before the first count there's no day to read, and `now` is nothing.
  const counted = growth && growth.days.length > 0 ? growth : undefined;
  return (
    <div className="space-y-8">
      {growth === undefined ? (
        <Loading />
      ) : growth.days.length === 0 ? (
        <p className="text-base text-muted-foreground">Waiting for the first count of these figures.</p>
      ) : (
        <>
          <BigFigures growth={growth} totals={totals} picked={metric} onPick={setMetric} />
          <GrowthChart growth={growth} metric={metric} onMetric={setMetric} />
          <WeekTable growth={growth} />
          <Funnel growth={growth} />
          <AlertPaths growth={growth} />
        </>
      )}
      <WhoComesBack growth={counted} account={account} />
      {counted ? <Sources growth={counted} google={google} /> : null}
      {googleSearch ? <GooglePart search={googleSearch} /> : null}
      <FoldList>
        <Fold title="What people use" hint="The green card quiz and the chat's tools">
          <div className="space-y-8 pb-6">{uses}</div>
        </Fold>
        <Fold title="The latest" hint="Newest sign-ups and cases, and every day's figures as a file">
          <div className="space-y-4 pb-6">
            {counted ? (
              <Button
                variant="outline"
                onClick={() => downloadCSV(dailyCsv(counted), `permtracker-daily-${easternDay(counted.now)}.csv`)}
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
