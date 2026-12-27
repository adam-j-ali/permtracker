"use client";

import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { keepWhole } from "@/components/ui/keep-whole";
import type { LineAheadRow } from "@/lib/queueAhead";
import { cn } from "@/lib/utils";

const int = (n: number) => Math.round(n).toLocaleString("en-US");

/** A count short enough to sit over a narrow column on a phone; the tip and the screen reader carry it whole. */
const short = (n: number) => (n < 1000 ? int(n) : `${(n / 1000).toFixed(n < 9950 ? 1 : 0)}k`);

/** A row's name in two short lines under its column: "Dec" over "2025", or "Before" over "Jun 2025". */
const lines = (label: string): [string, string] => {
  const [first, ...rest] = label.split(" ");
  return [first ?? label, rest.join(" ").replace(/\b20(\d\d)$/, "'$1")];
};

/**
 * The line ahead as columns, one per filing month, the oldest (decided first) on the left and the reader's own month,
 * lime and marked "Yours", on the right. Each column's height is its count, printed over it.
 */
export function QueueBar({
  rows,
  perDay,
  behind = null,
  total: showTotal = true,
  what = "Cases",
  className = "border-t border-border px-5 py-4",
}: {
  rows: readonly LineAheadRow[];
  perDay: number | null;
  /** The whole percent of the line filed after this case (percentBehindDay), said beside the count ahead. */
  behind?: number | null;
  /** False where the count ahead is already printed above: the chart is titled by what its columns are instead. */
  total?: boolean;
  /** What stands in this line: DOL's PERM cases, or its wage requests. */
  what?: string;
  /** The frame around it: the card's footer here; the green card home sets its own. */
  className?: string;
}) {
  const total = rows.reduce((a, r) => a + r.n, 0);
  if (total <= 0) return null;
  const max = Math.max(...rows.map((r) => r.n));
  return (
    <div className={cn("@container", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {showTotal ? (
          <p className="text-sm text-muted-foreground">
            <b className="font-heading text-xl font-bold text-foreground tabular-nums">{int(total)}</b>{" "}
            {`${what.toLowerCase()} ahead of yours in line`}
            {behind !== null ? (
              <>
                , and <b className="font-semibold text-foreground tabular-nums">{behind}%</b> of the line is behind you
              </>
            ) : null}
          </p>
        ) : (
          <p className="text-base">{`${what} ahead of yours, by the month they were filed`}</p>
        )}{" "}
        {perDay && perDay > 0 ? (
          <p className="text-sm text-muted-foreground">
            DOL decides about <b className="font-semibold text-foreground tabular-nums">{int(perDay)}</b> a day
          </p>
        ) : null}
      </div>{" "}
      <ChartTips label={`${what} ahead of yours in DOL's line, by filing month`} className="mt-3">
        <ol className="flex items-end gap-1">
          {rows.map((r, i) => {
            const [top, bottom] = lines(r.label);
            const said = `${r.label}${r.own ? ", your month, filed before you" : ""}: ${int(r.n)} still in line`;
            return (
              <Fragment key={r.key}>
                {" "}
                <li data-tip={`${r.label}${r.own ? ", your month, filed before you" : ""}\n${int(r.n)} still in line`} className="min-w-0 flex-1 text-center text-sm">
                  <span className="sr-only">{said}</span>{" "}
                  <span aria-hidden="true" className="flex h-40 flex-col items-center justify-end">
                    {/* Wider than a phone's column, so there it sits above every count and never over its neighbour's. */}
                    {r.own ? <span className="mb-auto self-end @md:mb-1 border-2 border-foreground bg-primary px-1 font-bold text-primary-foreground">Yours</span> : null}{" "}
                    <span className="font-semibold tabular-nums">{short(r.n)}</span>{" "}
                    <span
                      className={cn("block w-full border-t-2", r.own ? "border-foreground bg-primary" : "border-data-warn-ink bg-chart-yellow")}
                      // 6.5rem leaves room over the tallest column for its count and the "Yours" flag.
                      style={{ height: r.n > 0 ? `max(3px, ${(r.n / max) * 6.5}rem)` : 0 }}
                    />
                  </span>{" "}
                  {/* A name wider than its column stays whole: centred on it, and the first one, the widest ("Before Dec '25"),
                      reaches left into the card's own padding on a phone, never over its neighbour. */}
                  <span
                    aria-hidden="true"
                    className={cn("mt-1 flex flex-col items-center border-t-2 border-input pt-1 leading-tight whitespace-nowrap text-muted-foreground", i === 0 && "@max-md:items-end")}
                  >
                    <span>{keepWhole(top)}</span>{" "}
                    {/* On the narrowest card "Dec '25" would cross the card's edge: the next column carries the year. */}
                    <span>{i === 0 && top === "Before" ? <>{bottom.replace(/ '\d\d$/, "")}<span className="@max-2xs:hidden">{/ '\d\d$/.exec(bottom)?.[0]}</span></> : bottom}</span>
                  </span>
                </li>
              </Fragment>
            );
          })}
        </ol>
      </ChartTips>{" "}
    </div>
  );
}
