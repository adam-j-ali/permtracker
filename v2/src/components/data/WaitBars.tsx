import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatDays } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * How long a wait takes, as one filled bar from day zero to the day half were done. The length is the wait, the figure
 * is printed on the row, and what the bar can't carry (the middle half, nine in ten) is in words beside it.
 * Money and counts have their own charts: this bar is for days only.
 */

/** Whose wait it is: the reader in lime, the page's subject in the strong blue, people or everyone in the soft one, another source's figure in orange, an outcome or a review stage in its own colour (rfi/stageMeta GROUP_STYLE). */
export type WaitTone = "own" | "subject" | "everyone" | "source" | "denied" | "withdrawn" | "queue" | "review" | "appeal";

// The soft fills are under 3:1 on the paper, so each bar ends in an ink cap that passes.
const FILL: Record<WaitTone, string> = {
  own: "bg-primary border-foreground",
  subject: "bg-data-info border-data-info-ink",
  everyone: "bg-chart-blue border-data-info-ink",
  source: "bg-chart-orange border-data-warn-ink",
  denied: "bg-chart-red border-data-bad-ink",
  withdrawn: "bg-chart-purple border-data-purple-ink",
  queue: "bg-chart-yellow border-data-warn-ink",
  review: "bg-chart-orange border-data-warn-ink",
  appeal: "bg-chart-red border-data-bad-ink",
};

/** One bar on a scale that ends at `top` days. The tip shows inside a ChartTips; the caller prints the figure. */
export function WaitTrack({ days, top, tone = "everyone", tip, thin = false, onTint = false, mark }: { days: number; top: number; tone?: WaitTone; tip: string; thin?: boolean; /** On the tint, where the sage track disappears. */ onTint?: boolean; /** A day on the same scale, marked with an ink tick: what these days are held against. */ mark?: number }) {
  const width = top > 0 ? Math.min(100, Math.max(1, (days / top) * 100)) : 0;
  return (
    <span aria-hidden="true" data-tip={tip} className={cn("relative block", onTint ? "bg-card" : "bg-sage", thin ? "h-2.5" : "h-4")}>
      <span className={cn("block h-full border-r-[3px]", FILL[tone])} style={{ width: `${Math.round(width * 10) / 10}%` }} />
      {mark !== undefined && top > 0 ? (
        <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 bg-foreground ring-2 ring-card" style={{ left: `${Math.min(100, (mark / top) * 100)}%` }} />
      ) : null}
    </span>
  );
}

export interface WaitBar {
  key: string;
  /** Whose wait: printed on the row. Left out where the card around the bar already says it. */
  label?: string;
  days: number;
  /** What's printed for the days when they aren't a finished wait: "299 days so far". */
  figure?: string;
  /** A line under the bar: the dates it ran. */
  note?: string;
  tone?: WaitTone;
  /** Measures something else than the rows above it: set off by a gap. */
  apart?: boolean;
  /** The readout, lines split by "\n"; by default the name and the days by which half were done. */
  tip?: string;
}

/** One bar a row on one scale, each row's name and days printed over its bar. */
export function WaitBars({ rows, label, max, className }: { rows: readonly WaitBar[]; label: string; /** Cards read side by side share one scale. */ max?: number; className?: string }) {
  const top = Math.max(max ?? 0, ...rows.map((r) => r.days));
  if (top <= 0) return null;
  return (
    <ChartTips label={label} className={className}>
      <ul className={cn("grid grid-cols-1", rows.some((r) => r.note) ? "gap-4" : "gap-2")}>
        {rows.map((r) => (
          <Fragment key={r.key}>
            {" "}
            <li className={r.apart ? "mt-4" : undefined}>
              {r.label ? (
                <span className="flex items-baseline justify-between gap-x-3 text-sm leading-snug">
                  <span className="min-w-0">{keepWhole(r.label)}</span>{" "}
                  <span className="shrink-0 font-bold tabular-nums">{r.figure ?? formatDays(r.days)}</span>
                </span>
              ) : null}{" "}
              <WaitTrack days={r.days} top={top} tone={r.tone} tip={r.tip ?? `${r.label ?? label}\nHalf done within ${formatDays(r.days)}`} />{" "}
              {r.note ? <span className="mt-0.5 block text-sm text-muted-foreground">{r.note}</span> : null}
            </li>
          </Fragment>
        ))}
      </ul>
    </ChartTips>
  );
}
