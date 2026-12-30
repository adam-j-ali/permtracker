"use client";

import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { PagedTable } from "@/components/ui/paged-table";
import { formatAsOf, formatMonth, formatMonthShort } from "@/lib/dolFormat";
import { dayNumber } from "@/lib/time";
import { cn } from "@/lib/utils";
import { monthIndex } from "@convex/lib/months";
import { DataView } from "./DataView";

/** A header cell of this table. */
const READING_HEAD = "px-3 py-2 text-sm font-bold";

/**
 * Where DOL's PERM queue stood each time DOL said so: a line through its own readings, the filing month it was deciding
 * against the day it published it, with four points named and the newest in lime. The first line says how many months
 * of filings DOL got through and how long it took. The table is the archive: DOL overwrites its page.
 * Drawn by the client from the readings (and still in the server's HTML): drawn on the server, the chart and its
 * table travelled twice, as HTML and as the page's data.
 */

export interface QueueReading {
  /** The day DOL published it (or, rebuilt from its files, the first of the month decided in). */
  asOf: string;
  /** The filing month it was deciding, "YYYY-MM". */
  frontierMonth: string;
}

const plural = (n: number, one: string) => `${n} ${one}${Math.abs(n) === 1 ? "" : "s"}`;

/** Whole months from one day to another, to the nearest: Aug 14 to Oct 21 a year later is 14. */
function monthsApart(from: string, to: string): number {
  return Math.round(monthIndex(to) - monthIndex(from) + (Number(to.slice(8, 10)) - Number(from.slice(8, 10))) / 30);
}

/** "DOL cleared 20 months of filings in 14 months.": null when the line didn't move or the readings are under a month apart. */
export function queueCleared(first: QueueReading, last: QueueReading): string | null {
  const cleared = monthIndex(last.frontierMonth) - monthIndex(first.frontierMonth);
  const took = monthsApart(first.asOf, last.asOf);
  return cleared > 0 && took > 0 ? `DOL cleared ${plural(cleared, "month")} of filings in ${plural(took, "month")}.` : null;
}

/** The readings to name on the line: the first, the last, and the ones nearest a third and two thirds of the way in time. */
export function namedReadings(sorted: readonly QueueReading[]): Set<number> {
  const last = sorted.length - 1;
  const at = (i: number) => dayNumber(sorted[i]!.asOf);
  const near = (share: number) => {
    const want = at(0) + (at(last) - at(0)) * share;
    return sorted.reduce((best, _, i) => (Math.abs(at(i) - want) < Math.abs(at(best) - want) ? i : best), 0);
  };
  // Two in the middle only where they sit well apart from each other and from both ends.
  const span = Math.max(1, at(last) - at(0));
  const middle = [near(1 / 3), near(2 / 3)].filter((i) => (at(i) - at(0)) / span > 0.22 && (at(last) - at(i)) / span > 0.22);
  return new Set([0, ...middle, last]);
}

/** Past this many readings the small dots run together on a phone, so the line stands alone; each still has its tip. */
const DOTTED = 30;

const round = (n: number) => Math.round(n * 100) / 100;

export function QueueReadings({ points, className }: { points: readonly QueueReading[]; className?: string }) {
  const sorted = [...points].sort((a, b) => a.asOf.localeCompare(b.asOf));
  const first = sorted[0];
  const last = sorted.at(-1);
  if (!first || !last || sorted.length < 2) return null;
  const table = <QueueMonthsTable points={sorted} kind="readings" />;
  const months = sorted.map((p) => monthIndex(p.frontierMonth));
  const lo = Math.min(...months);
  const hi = Math.max(...months);
  const span = dayNumber(last.asOf) - dayNumber(first.asOf);
  const says = queueCleared(first, last);
  // A line that didn't move is said by its table.
  if (hi === lo || span <= 0 || !says) return <div className={className}>{table}</div>;

  // Shares of the plot, so the same marks fit any width.
  const x = (p: QueueReading) => round(((dayNumber(p.asOf) - dayNumber(first.asOf)) / span) * 100);
  const y = (p: QueueReading) => round(((hi - monthIndex(p.frontierMonth)) / (hi - lo)) * 100);
  const line = sorted.map((p) => `${x(p)},${y(p)}`).join(" ");
  const named = namedReadings(sorted);
  const short = (p: QueueReading) => formatMonthShort(p.frontierMonth) ?? p.frontierMonth;
  const day = (iso: string) => formatAsOf(iso) ?? iso;

  return (
    <div className={className}>
      <p className="text-lg font-bold" data-answer="">{`${says.slice(0, -1)}, from ${day(first.asOf)} to ${day(last.asOf)}.`}</p>{" "}
      <p className="mt-1 text-base text-soft">
        {`It went from deciding ${formatMonth(first.frontierMonth)} filings to ${formatMonth(last.frontierMonth)} ones.`}
      </p>{" "}
      <DataView
        className="mt-4"
        label="DOL's queue readings"
        chart={
          <div className="max-w-3xl">
            <ChartTips label="The filing month DOL was deciding at each of its readings">
              <div className="border-b-2 border-input bg-tint px-3 pb-10 pt-9">
                <div className="relative h-56 sm:h-64">
                  <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
                    <polygon points={`0,100 ${line} 100,100`} fill="var(--chart-blue)" fillOpacity="0.45" />
                    <polyline points={line} fill="none" stroke="var(--data-info)" strokeWidth="4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                  </svg>
                  {sorted.map((p, i) => {
                    const end = p === last;
                    return (
                      <Fragment key={p.asOf}>
                        {" "}
                        {/* The mark's box is bigger than its dot, so a finger finds it. */}
                        <span
                          data-tip={`${day(p.asOf)}\nDeciding ${formatMonth(p.frontierMonth)} filings`}
                          className="point-at"
                          style={{ left: `${x(p)}%`, top: `${y(p)}%` }}
                        >
                          {end || named.has(i) || sorted.length <= DOTTED ? (
                            <span
                              aria-hidden="true"
                              className={cn(
                                "block rounded-full border-2",
                                end ? "size-4 border-foreground bg-primary" : named.has(i) ? "size-3.5 border-data-info-ink bg-card" : "size-2 border-data-info-ink bg-data-info",
                              )}
                            />
                          ) : null}
                        </span>
                        {named.has(i) ? (
                          <span
                            className={cn(
                              "pointer-events-none absolute whitespace-nowrap text-sm font-bold tabular-nums",
                              // Under the line's start, over the line everywhere else: the sides the line leaves empty.
                              i === 0 ? "translate-y-3" : end ? "-translate-x-full -translate-y-8" : "-translate-x-[calc(100%+4px)] -translate-y-6",
                            )}
                            style={{ left: `${x(p)}%`, top: `${y(p)}%` }}
                          >
                            {`${short(p)} `}
                          </span>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </div>
              </div>
            </ChartTips>{" "}
            <div className="mt-2 flex justify-between gap-4 px-3 text-sm text-soft">
              <span>{`Read ${day(first.asOf)}`}</span>{" "}
              <span className="text-right">{`Read ${day(last.asOf)}`}</span>
            </div>
          </div>
        }
        table={table}
      />
    </div>
  );
}

const TABLE_COPY = {
  readings: {
    caption: "Every DOL analyst-review queue reading on record, with the date DOL published it and how far the queue moved since the previous reading",
    date: "DOL published",
    month: "Working filings from",
  },
  rebuilt: {
    caption: "For each month of PERM determinations in DOL's disclosure files, the filing month at their median, and how far it moved from the month before",
    date: "Decided in",
    month: "Median filing month",
  },
} as const;

/** The archive as rows, newest first, each move measured from the row before it. `rebuilt` rows are months, never DOL's own readings. */
export function QueueMonthsTable({ points, kind }: { points: readonly QueueReading[]; kind: keyof typeof TABLE_COPY }) {
  const copy = TABLE_COPY[kind];
  const sorted = [...points].sort((a, b) => a.asOf.localeCompare(b.asOf));
  if (sorted.length < 2) return null;
  const readings = kind === "readings";
  const newestFirst = sorted
    .map((p, i) => {
      const before = sorted[i - 1];
      return {
        ...p,
        moved: before ? monthIndex(p.frontierMonth) - monthIndex(before.frontierMonth) : null,
        days: before ? dayNumber(p.asOf) - dayNumber(before.asOf) : null,
      };
    })
    .reverse();
  return (
    <PagedTable
      label={copy.caption}
      tableClassName="w-full border-t-2 border-[var(--object-border)] text-left text-sm sm:min-w-[560px]"
      caption={<caption className="sr-only">{copy.caption}</caption>}
      headClassName="dark border-b border-black bg-[#141414] text-foreground"
      bodyClassName="bg-card"
      noun="months"
      columns={[
        { label: copy.date, className: READING_HEAD, keys: newestFirst.map((p) => p.asOf), date: true, descending: true },
        { label: copy.month, className: READING_HEAD, keys: newestFirst.map((p) => p.frontierMonth), date: true, descending: true },
        { label: "Moved", className: `${READING_HEAD} text-right`, keys: newestFirst.map((p) => p.moved), descending: true },
        ...(readings ? [{ label: "Days since last", className: `${READING_HEAD} text-right`, keys: newestFirst.map((p) => p.days), descending: true, fold: true }] : []),
      ]}
      rows={newestFirst.map((p) => (
        <tr key={p.asOf} className="border-t border-border/40">
          <td className="px-3 py-2.5 tabular-nums">{readings ? (formatAsOf(p.asOf) ?? p.asOf) : (formatMonth(p.asOf.slice(0, 7)) ?? p.asOf)} </td>
          <td className="px-3 py-2.5 font-bold">{formatMonth(p.frontierMonth) ?? p.frontierMonth} </td>
          <td className="cell-r">{p.moved === null ? "first" : p.moved === 0 ? "no change" : `${p.moved > 0 ? "+" : ""}${plural(p.moved, "month")}`} </td>
          {readings ? <td className="cell-w">{p.days} </td> : null}
        </tr>
      ))}
    />
  );
}
