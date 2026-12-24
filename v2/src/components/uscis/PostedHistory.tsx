import { Fragment } from "react";

import { ChartHit, hitSpan } from "@/components/data/ChartHit";
import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import { shortDate } from "@convex/lib/months";
import type { PostedSeries } from "@/lib/uscisPosted";

/**
 * How USCIS's posted processing time moved, one small line per posted row (a form's category at one office), every
 * posting since the row was first posted: the I-140's subtypes on the hub, one row on a form's or an office's page.
 * Each line has its own scale (a subtype at 3 months and one at 33 share no axis worth reading), so the line shows
 * direction and the numbers at either end say how far.
 *
 * Plain markup with the site's hover readout (`ChartTips`), drawn on the server or inside a client chooser alike; each
 * row says its newest figure and its change in words, so the lines add detail and carry no figure alone.
 */

const W = 220;
const H = 40;
const PAD = 4;

const months = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** How the newest posting compares with the first. "Unchanged" only when no posting between them differed either. */
export function changeSince(points: [string, number][]): string {
  const first = points[0]!;
  const change = points[points.length - 1]![1] - first[1];
  const day = shortDate(first[0]) ?? first[0];
  if (change !== 0) return `${change > 0 ? "up" : "down"} ${months(Math.abs(change))} since ${day}`;
  return points.every((p) => p[1] === first[1]) ? `unchanged since ${day}` : `the same as on ${day}`;
}

function Spark({ points, name }: { points: [string, number][]; name: string }) {
  const vals = points.map((p) => p[1]);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const span = hi - lo || 1;
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / Math.max(1, points.length - 1);
  const y = (v: number) => PAD + (H - 2 * PAD) * (1 - (v - lo) / span);
  const line = points.map((p, i) => `${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  // The line's colour says which way the wait went since the first posting, as the words beside it do.
  const moved = vals[vals.length - 1]! - vals[0]!;
  const ink = moved > 0 ? "stroke-data-bad-ink" : moved < 0 ? "stroke-data-good-ink" : "stroke-data-info-ink";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-10 w-full" role="group" aria-label={`${name}, posted months over time`}>
      <polyline points={line} fill="none" className={ink} strokeWidth={1.75} vectorEffect="non-scaling-stroke" />
      {last ? <circle cx={x(points.length - 1)} cy={y(last[1])} r={3} className="fill-primary stroke-foreground" strokeWidth={1} /> : null}
      {points.map((p, i) => (
        <ChartHit
          key={p[0]}
          tip={`${name}\nPosted ${shortDate(p[0]) ?? p[0]}: ${months(p[1])} months`}
          {...hitSpan(i, points.length, x, 0, W)}
          y={0}
          height={H}
          cx={x(i)}
          cy={y(p[1])}
          r={3}
        />
      ))}
    </svg>
  );
}

export function PostedHistory({
  series,
  label = "USCIS's posted I-140 figure over time, by subtype",
}: {
  /** `code` is printed beside the name where it means something to a reader (the I-140's E21); left out otherwise. */
  series: (PostedSeries & { code?: string; name: string })[];
  /** What the chart shows, for a screen reader; the I-140 page's own words by default. */
  label?: string;
}) {
  if (series.length === 0) return null;
  return (
    <div>
      <ChartTips label={label}>
        <ul className="divide-y divide-border border-y-2 border-border">
          {series.map((s) => {
            const last = s.points[s.points.length - 1];
            if (!last) return null;
            return (
              <Fragment key={`${s.form}|${s.subtype}|${s.office}`}>
                {" "}
                <li className="grid grid-cols-1 items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,9rem)] [&>*]:min-w-0">
                  <span className="text-base">
                    {keepWhole(s.name)}
                    {s.code ? (
                      <>
                        {" "}
                        <span className="font-mono text-sm text-muted-foreground">({s.code})</span>
                      </>
                    ) : null}
                  </span>{" "}
                  <Spark points={s.points} name={s.code ? `${s.name} (${s.code})` : s.name} />{" "}
                  <span className="text-sm tabular-nums sm:text-right">
                    <span className="font-mono font-bold">{months(last[1])} mo</span>{" "}
                    <span className="text-muted-foreground">{changeSince(s.points)}</span>
                  </span>
                </li>
              </Fragment>
            );
          })}
        </ul>
      </ChartTips>
    </div>
  );
}
