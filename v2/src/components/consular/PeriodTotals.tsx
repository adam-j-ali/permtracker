"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { formatInt } from "@/lib/format";
import { monthSpanWords, timeFrameMonths } from "@/lib/timeFrame";

/**
 * The total column of a table of visas by month: the newest 12 months until a reader picks others. The pick lives in
 * the address, so every table of these months on the page counts the same ones.
 */
function usePeriod(months: string[]) {
  const first = months[0]!;
  const newest = months[months.length - 1]!;
  const { pick, set } = useMonthFrame(first, newest);
  const frame = pick ?? { kind: "last" as const, months: 12 as const };
  const { from, to } = timeFrameMonths(frame, newest, first);
  const sum = (n: number[]) => n.reduce((a, v, i) => (months[i]! >= from && months[i]! <= to ? a + v : a), 0);
  const head = frame.kind !== "last" ? "Picked months" : frame.months === 1 ? "1 month" : `${frame.months} months`;
  return { first, newest, frame, set, from, to, sum, head };
}

/** The employment total over the months picked, named, above the boxes that pick them. */
export function PeriodPick({ months, counts }: { months: string[]; counts: number[][] }) {
  const { first, newest, frame, set, from, to, sum } = usePeriod(months);
  const total = counts.reduce((a, n) => a + sum(n), 0);
  return (
    <div className="mb-4">
      <p className="max-w-3xl text-lg leading-relaxed" aria-live="polite">
        {total === 0
          ? `State's tables count no employment visas ${monthSpanWords({ from, to })}.`
          : `${formatInt(total)} employment visas were issued ${monthSpanWords({ from, to })}.`}
      </p>{" "}
      <div className="mt-3">
        <MonthFrameBoxes
          pick={frame}
          set={(next) => set(next?.kind === "last" && next.months === 12 ? null : next)}
          first={first}
          newest={newest}
          label="Pick the months of employment visas"
        />
      </div>
    </div>
  );
}

export function PeriodHead({ months }: { months: string[] }) {
  return <>{usePeriod(months).head}</>;
}

export function PeriodCell({ months, n }: { months: string[]; n: number[] }) {
  return <>{formatInt(usePeriod(months).sum(n))}</>;
}
