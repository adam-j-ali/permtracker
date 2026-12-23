"use client";

import { useSyncExternalStore } from "react";

import { formatInt } from "@/lib/format";
import { shortDate } from "@convex/lib/months";

import { ChartHit, type HitRow } from "./ChartHit";

/**
 * The hover columns of a chart with hundreds of points, drawn by the browser from compact rows (`hitRow`).
 *
 * A `ChartHit` drawn on the server costs each point twice: its markup in the HTML, and the same tree again in the
 * page's data for the browser. The weekly decisions chart's 1,003 weeks cost /perm-decision-activity 0.83 MB that
 * way (Nov 23 2026). Here each point arrives as four numbers and its tip, and the columns are drawn once the page
 * has started. A tooltip needs the browser anyway (`ChartTips`), so nothing a reader can use before then is missing,
 * and the chart's summary is its own `aria-label`. A chart of a few dozen points keeps `ChartHit` on the server.
 */

const never = () => () => {};

// False on the server and while hydrating, true once the page has started: the server's HTML and the first render
// agree, then the columns follow.
const useStarted = () => useSyncExternalStore(never, () => true, () => false);

export function ChartHitRows({ rows, y, height }: { rows: readonly HitRow[]; y: number; height: number }) {
  if (!useStarted()) return null;
  return (
    <>
      {rows.map(([x, width, cx, cy, tip], i) => (
        <ChartHit key={i} tip={tip} x={x} width={width} y={y} height={height} cx={cx} cy={cy} />
      ))}
    </>
  );
}

/** A week's column as data: its places, its Monday, what DOL decided, and which of `sources` counted it. */
export type WeekRow = readonly [
  x: number,
  width: number,
  cx: number,
  cy: number,
  week: string,
  total: number,
  certified: number,
  denied: number,
  withdrawn: number,
  source: number,
];

/** The weekly chart's columns, each tip written here so the words and the source's name aren't sent once a week. */
export function WeekHitRows({ rows, sources, y, height }: { rows: readonly WeekRow[]; sources: readonly string[]; y: number; height: number }) {
  if (!useStarted()) return null;
  return (
    <>
      {rows.map(([x, width, cx, cy, week, total, certified, denied, withdrawn, source], i) => (
        <ChartHit
          key={i}
          tip={`Week of ${shortDate(week) ?? week}\n${formatInt(total)} decided\n${formatInt(certified)} certified\n${formatInt(denied)} denied\n${formatInt(withdrawn)} withdrawn\n${sources[source]}`}
          x={x}
          width={width}
          y={y}
          height={height}
          cx={cx}
          cy={cy}
        />
      ))}
    </>
  );
}
