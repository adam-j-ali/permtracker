"use client";

import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import type { LineAheadRow } from "@/lib/queueAhead";
import { cn } from "@/lib/utils";

const int = (n: number) => Math.round(n).toLocaleString("en-US");

/**
 * The line ahead as one queue: the front of the line on the left (the oldest
 * months, decided first) and the reader's own month, lime, at the right end.
 * Each filing month is a segment as wide as its count; the per-month list is
 * in the fold for anyone who wants the figures.
 */
export function QueueBar({
  rows,
  perDay,
  behind = null,
  className = "border-t border-border px-5 py-4",
}: {
  rows: readonly LineAheadRow[];
  perDay: number | null;
  /** The whole percent of the line filed after this case (percentBehindDay), said beside the count ahead. */
  behind?: number | null;
  /** The frame around it: the card's footer here; the green card home sets its own. */
  className?: string;
}) {
  const total = rows.reduce((a, r) => a + r.n, 0);
  if (total <= 0) return null;
  const own = rows.find((r) => r.own);
  return (
    <div className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-muted-foreground">
          <b className="font-heading text-xl font-bold text-foreground tabular-nums">{int(total)}</b>{" "}
          cases ahead of yours in line
          {behind !== null ? (
            <>
              , and <b className="font-semibold text-foreground tabular-nums">{behind}%</b> of the line is behind you
            </>
          ) : null}
        </p>{" "}
        {perDay && perDay > 0 ? (
          <p className="text-sm text-muted-foreground">
            DOL decides about <b className="font-semibold text-foreground tabular-nums">{int(perDay)}</b> a day
          </p>
        ) : null}
      </div>{" "}
      <ChartTips label="Cases ahead of yours in DOL's line, by filing month" className="mt-3 @container">
        <div className="flex h-9 border border-input bg-card">
          {rows.map((r) => {
            const share = r.n / total;
            return (
              <Fragment key={r.key}>
                {" "}
                <span
                  data-tip={`${r.label}${r.own ? ", your month, filed before you" : ""}\n${int(r.n)} still in line`}
                  className={cn(
                    "flex h-full min-w-0 items-center overflow-hidden border-r border-foreground/50 px-2 text-sm text-black last:border-r-0",
                    r.own ? "bg-primary" : "bg-chart-green",
                  )}
                  style={{ width: `${share * 100}%`, minWidth: r.n > 0 ? 3 : 0 }}
                >
                  {/* Named in place only where the name fits whole: a wide segment always, a middling one on a wide bar,
                      the count only beside a wide segment's name on a wide bar. The tip and the fold carry the rest. */}
                  {share >= 0.16 ? (
                    <span className={cn("whitespace-nowrap", share < 0.28 && "hidden @lg:inline")}>
                      <b className="font-semibold">{keepWhole(r.label)}</b>{" "}
                      {share >= 0.28 ? <span className="hidden tabular-nums @lg:inline">{int(r.n)}</span> : null}
                    </span>
                  ) : null}
                </span>
              </Fragment>
            );
          })}
        </div>
      </ChartTips>{" "}
      <div className="mt-1.5 flex justify-between gap-3 text-sm text-muted-foreground">
        <span>Front of the line</span>{" "}
        <span className="text-right">{own ? `Your month, ${own.label}` : "Behind these"}</span>
      </div>
    </div>
  );
}
