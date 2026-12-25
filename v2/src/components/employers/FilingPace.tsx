"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { filingPace, STARTS_FROM } from "@/lib/employerStarts";
import { formatInt } from "@/lib/format";
import { monthSpanWords, timeFrameMonths } from "@/lib/timeFrame";
import { cn } from "@/lib/utils";
import { longDate, monthYear, shiftMonth } from "@convex/lib/months";
import { CARD_TITLE } from "@/lib/pageTitle";

/** The first month with a year of filings before it. */
const FIRST_MONTH = `${STARTS_FROM + 1}-01`;

const named = ({ from, to }: { from: string; to: string }) =>
  from === to ? (monthYear(from) ?? from) : `${monthYear(from) ?? from} to ${monthYear(to) ?? to}`;

/**
 * An employer's PERM applications in the newest whole months beside the same months a year earlier: two counts and
 * a bar each. Counts only, never a percent or a word on what they mean.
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
  const max = Math.max(now.n, before.n);
  const none = max === 0;
  return (
    <section aria-labelledby="pace-h" className={cn("border-2 border-border bg-card p-5 shadow-hard sm:p-6", className)}>
      <h2 id="pace-h" className={CARD_TITLE}>
        Is this employer still filing?
      </h2>{" "}
      <p aria-live="polite" className="mt-2 max-w-2xl text-base leading-relaxed">
        {none
          ? `It filed no PERM applications ${monthSpanWords(now)}, or in the same months a year earlier. The newest we hold was filed ${longDate(newestFiled) ?? newestFiled}.`
          : `It filed ${formatInt(now.n)} PERM ${now.n === 1 ? "application" : "applications"} ${monthSpanWords(now)}, against ${formatInt(before.n)} ${monthSpanWords(before)}.`}
      </p>{" "}
      {none ? null : <ul className="mt-4 max-w-2xl space-y-3">
        {[now, before].map((row, i) => (
          <li key={row.from}>
            <span className="block text-sm text-muted-foreground">{named(row)}</span>{" "}
            <span className="flex items-center gap-3">
              <span className="w-[6ch] shrink-0 text-right font-mono text-base font-bold tabular-nums">{formatInt(row.n)}</span>{" "}
              <span aria-hidden="true" className="block h-2.5 w-full bg-sage">
                {row.n > 0 ? (
                  <span data-bar className={cn("block h-full", i === 0 ? "bg-data-info" : "bg-chart-blue")} style={{ width: `${(row.n / max) * 100}%` }} />
                ) : null}
              </span>
            </span>{" "}
          </li>
        ))}
      </ul>}{" "}
      <div className="mt-4">
        <MonthFrameBoxes pick={pick} set={set} first={FIRST_MONTH} newest={newest} usual="Last 6 months" label="Pick the months to compare" />
      </div>{" "}
      <p className="mt-3 text-sm text-muted-foreground">
        {`Counted by the month each was filed, whole months only${cut ? ". The longest stretch compared is 12 months" : ""}.`}
      </p>
    </section>
  );
}
