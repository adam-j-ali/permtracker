"use client";

import type { CSSProperties } from "react";

import { formatDays, formatInt } from "@/lib/format";
import type { ReportedBins } from "@/lib/reportedSummary";
import { cn } from "@/lib/utils";

/** The most columns whose counts have room side by side on a phone. */
const COUNTS_FIT = 10;

/** A bucket of days in words: "30 to 44 days", the last one "150 days or more". */
const bucket = (bins: ReportedBins, i: number) =>
  i === bins.counts.length - 1 ? `${formatDays(i * bins.width)} or more` : `${formatInt(i * bins.width)} to ${formatDays((i + 1) * bins.width - 1)}`;

/**
 * The shortest run of buckets holding half of everyone, the fullest one when two are as short: where most cases sit,
 * without a tie between two columns deciding it.
 */
export function busiestHalf(counts: readonly number[]): { from: number; to: number; n: number } | null {
  const total = counts.reduce((a, n) => a + n, 0);
  if (total <= 0) return null;
  for (let len = 1; len <= counts.length; len++) {
    let best: { from: number; to: number; n: number } | null = null;
    for (let from = 0; from + len <= counts.length; from++) {
      const n = counts.slice(from, from + len).reduce((a, x) => a + x, 0);
      if (n * 2 >= total && n > (best?.n ?? 0)) best = { from, to: from + len - 1, n };
    }
    if (best) return best;
  }
  return null;
}

/**
 * How many took how long, as columns: the span most cases sit in said first and drawn darker, every column's count
 * printed on it (past COUNTS_FIT of them, the tallest's and the last one's). Drawn inside a ChartTips. Null without anyone. A client part, so a page of fifty steps sends
 * each one's counts and not its drawn columns a second time (180 KB of the timelines page).
 */
export function DaysColumns({ bins, noun = "cases" }: { bins: ReportedBins | null | undefined; noun?: string }) {
  const half = bins ? busiestHalf(bins.counts) : null;
  if (!bins || !half || bins.counts.length < 3) return null;
  const total = bins.counts.reduce((a, n) => a + n, 0);
  const most = Math.max(...bins.counts);
  const at = bins.counts.indexOf(most);
  const last = bins.counts.length - 1;
  // Past COUNTS_FIT, the last column's count prints only where the tallest one's leaves it room.
  const counted = (i: number) => bins.counts.length <= COUNTS_FIT || i === at || (i === last && last - at > 2);
  const span = half.to === last ? `${formatDays(half.from * bins.width)} or more` : `${formatInt(half.from * bins.width)} to ${formatDays((half.to + 1) * bins.width - 1)}`;
  return (
    <>
      <p className="font-bold text-foreground">{`${formatInt(half.n)} of ${formatInt(total)} ${noun} took ${span}`}</p>{" "}
      <div aria-hidden="true" className="max-w-xl pt-6">
        <div className="flex h-24 items-end gap-[3px] border-b-2 border-input">
          {/* One element a column: the bar is drawn by the column itself at --h, and its count is the column's own words. */}
          {bins.counts.map((n, i) => (
            <span
              key={i}
              data-tip={`${bucket(bins, i)}\n${formatInt(n)} of ${formatInt(total)} ${noun}`}
              className={cn("day-col", n > 0 && "day-col-bar", i >= half.from && i <= half.to && "day-col-most")}
              style={n > 0 ? ({ "--h": `${Math.max(3, Math.round((n / most) * 100))}%` } as CSSProperties) : undefined}
            >
              {n > 0 && counted(i) ? `${formatInt(n)} ` : null}
            </span>
          ))}
        </div>{" "}
        <div className="mt-1 flex justify-between tabular-nums">
          <span>Day 0</span> <span>{`${formatInt(last * bins.width)} days or more`}</span>
        </div>
      </div>
    </>
  );
}
