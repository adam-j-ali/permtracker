import { Fragment, type ReactNode } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { cn } from "@/lib/utils";
import { monthIndex } from "@convex/lib/months";

/** The years named under the bars, so they fit a phone. */
const MAX_YEARS = 6;
const share = (part: number, whole: number) => `${Math.min(100, Math.max(0, (100 * part) / whole))}%`;

export interface RangeRow {
  key: string;
  name: string;
  /** The month named beside the bar. */
  value: string;
  /** The bar's first and last month, and the month marked on it; no bar without the first and the mark, open-ended without the last. */
  from: string | null;
  to: string | null;
  mark: string | null;
  note: ReactNode;
  tip: string;
  /** The bar's fill. */
  tone?: string;
}

/** Spans of months on one scale that starts at `start`, a bar a row, with every month printed beside its bar. */
export function RangeBars({ rows, start: startMonth, label }: { rows: readonly RangeRow[]; start: string; label: string }) {
  const start = monthIndex(startMonth);
  const ends = rows.flatMap((r) => [r.to, r.mark].flatMap((m) => (m ? [monthIndex(m)] : [])));
  const whole = Math.max(12, ...ends.map((e) => e - start)) + 1;
  const years = Array.from({ length: Math.floor((start + whole) / 12) - Math.floor(start / 12) }, (_, i) => Math.floor(start / 12) + 1 + i);
  const every = Math.ceil(years.length / MAX_YEARS);
  const at = (month: string | null) => (month ? monthIndex(month) - start : null);
  return (
    <ChartTips label={label}>
      <ul className="space-y-5">
        {rows.map((r) => {
          const [from, mark, to] = [at(r.from), at(r.mark), at(r.to)];
          return (
            <Fragment key={r.key}>
              {" "}
              <li data-tip={r.tip}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="text-base">{r.name}</span>{" "}
                  <span className="font-heading text-lg font-bold tabular-nums">{r.value}</span>
                </div>{" "}
                <div aria-hidden="true" className="relative mt-1.5 h-6 border-2 border-border bg-sage">
                  {from !== null && mark !== null ? (
                    <>
                      <span
                        className={cn("absolute inset-y-0", r.tone ?? "bg-chart-blue")}
                        style={{ left: share(from, whole), width: share((to ?? whole) - from + 1, whole) }}
                      />
                      <span className="absolute -inset-y-1 w-1 bg-foreground" style={{ left: share(mark + 0.5, whole) }} />
                    </>
                  ) : null}
                </div>{" "}
                <p className="mt-1 text-sm text-muted-foreground">{r.note}</p>
              </li>
            </Fragment>
          );
        })}
      </ul>{" "}
      <div aria-hidden="true" className="relative mt-2 h-6 border-t-2 border-border text-sm tabular-nums">
        {years.map((y, i) =>
          i % every === 0 ? (
            <span key={y} className="absolute top-0.5 -translate-x-1/2" style={{ left: share(y * 12 - start, whole) }}>
              {y}
            </span>
          ) : null,
        )}
      </div>
    </ChartTips>
  );
}
