"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { filingMonths, filingPace, STARTS_FROM } from "@/lib/employerStarts";
import { formatMonthShort } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { monthSpanWords, timeFrameMonths } from "@/lib/timeFrame";
import { cn } from "@/lib/utils";
import { longDate, monthYear, shiftMonth } from "@convex/lib/months";
import { CARD_TITLE } from "@/lib/pageTitle";

/** The first month with a year of filings before it. */
const FIRST_MONTH = `${STARTS_FROM + 1}-01`;

/**
 * An employer's PERM applications month by month, the picked months in green, with their count beside the same months a
 * year earlier. Counts only, never a percent or a word on what they mean.
 */
export function FilingPace({
  months,
  thisMonth,
  newestFiled,
  className,
}: {
  months: Record<string, number>;
  /** The month still running, `YYYY-MM`: it isn't whole, so it isn't counted. */
  thisMonth: string;
  /** The day its newest application was filed: the answer when neither stretch holds one. */
  newestFiled: string;
  className?: string;
}) {
  const newest = shiftMonth(thisMonth, -1);
  const { pick, set } = useMonthFrame(FIRST_MONTH, newest, "pace");
  const span = timeFrameMonths(pick ?? { kind: "last", months: 6 }, newest, FIRST_MONTH);
  const { now, before, cut } = filingPace(months, span);
  const none = now.n + before.n === 0;
  const columns = filingMonths(months, { from: before.from, to: newest }).map(({ month, n }) => {
    const name = monthYear(month) ?? month;
    return { key: month, value: n, label: name, tone: month >= now.from && month <= now.to ? ("green" as const) : undefined, tip: `${name}\n${formatInt(n)} filed` };
  });
  return (
    <section aria-labelledby="pace-h" className={cn("border-2 border-border bg-card p-5 shadow-hard sm:p-6", className)}>
      <h2 id="pace-h" className={CARD_TITLE}>
        Is this employer still filing?
      </h2>{" "}
      <p aria-live="polite" className="mt-2 max-w-2xl text-base leading-relaxed">
        {none
          ? `It filed no PERM applications ${monthSpanWords(now)}, or in the same months a year earlier. The newest we have was filed ${longDate(newestFiled) ?? newestFiled}.`
          : `It filed ${formatInt(now.n)} PERM ${now.n === 1 ? "application" : "applications"} ${monthSpanWords(now)}, against ${formatInt(before.n)} ${monthSpanWords(before)}.`}
      </p>{" "}
      {columns.some((c) => c.value > 0) ? (
        <ColumnChartClient
          className="mt-4"
          columns={columns}
          label="PERM applications filed each month"
          unit="filed"
          first={formatMonthShort(columns[0]!.key) ?? undefined}
          last={formatMonthShort(newest) ?? undefined}
          height="h-32 sm:h-40"
        />
      ) : null}{" "}
      <div className="mt-4">
        <MonthFrameBoxes pick={pick} set={set} first={FIRST_MONTH} newest={newest} usual="Last 6 months" label="Pick the months to compare" />
      </div>{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        {`Counted by the month each was filed, whole months only${cut ? ". The longest stretch compared is 12 months" : ""}.`}
      </p>
    </section>
  );
}
