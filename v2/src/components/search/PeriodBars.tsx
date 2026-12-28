"use client";

import { Fragment, type ReactNode } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { FoldCaret } from "@/components/data/Fold";
import { useSecondTap } from "@/components/data/useSecondTap";
import { formatInt } from "@/lib/format";
import { GRAIN_LABEL } from "@/lib/search/address";
import type { Grain, Period } from "@/lib/search/periods";
import { MONTH_ABBR } from "@convex/lib/months";
import { cn } from "@/lib/utils";

/**
 * The search as bars: one column per period at any grain, each split into its parts (the statuses, or one figure). A
 * press on a column lists that period's rows.
 *
 * The period still in progress is drawn hatched and says "so far": its count is still growing, and a reader comparing
 * it with a whole period should see that before reading it as a drop. Every column's figures are in the tooltip and in
 * the table under the chart, which a keyboard and a screen reader read in full.
 */

export interface BarPart {
  key: string;
  label: string;
  /** The class its share of a column and its legend swatch are filled with. */
  fill: string;
  n: number;
}

export interface BarPoint {
  period: Period;
  label: string;
  current: boolean;
  /** Null where a figure wasn't published for the period: no bar, and the table says so. */
  total: number | null;
  parts: readonly BarPart[];
}

/** The short name under a column: enough to place it, the full name is in its readout. */
export function tickOf(p: Period, grain: Grain, years = false): string {
  const m = Number(p.start.slice(5, 7));
  const yy = p.start.slice(2, 4);
  switch (grain) {
    case "day":
      return String(Number(p.start.slice(8, 10)));
    case "week":
      return `${MONTH_ABBR[m - 1]} ${Number(p.start.slice(8, 10))}`;
    case "month":
      // Across several years every month says its year, or the labels repeat with nothing between them.
      return years || m === 1 ? `${MONTH_ABBR[m - 1]} ’${yy}` : MONTH_ABBR[m - 1]!;
    case "quarter":
      return `Q${Math.floor((m - 1) / 3) + 1} ’${yy}`;
    case "fy":
      return `FY${p.end.slice(2, 4)}`;
    case "year":
      return p.start.slice(0, 4);
  }
}

/** The names that fit under the columns on a phone. */
const PHONE_TICKS = 6;
/** Past this many months, the labels name their year. */
const MONTHS_WITHOUT_YEAR = 24;

/** Every column gets a name when there are few; past that, every nth, so the names never overlap. */
const tickEvery = (n: number) => (n <= 16 ? 1 : n <= 40 ? 3 : n <= 80 ? 6 : Math.ceil(n / 12));

/** Whether column `i` of `n` gets its name: every `every`th, and the newest, with a full step clear before it. */
export function tickAt(i: number, n: number, every: number): boolean {
  const last = n - 1;
  return i === last || (i % every === 0 && last - i >= every);
}

export function PeriodBars({
  title,
  controls,
  points,
  failed,
  failedWords,
  emptyWords,
  legend,
  noun,
  verb,
  grain,
  onPick,
  note,
  currentNote,
  marked,
}: {
  /** The section's name, read to a screen reader. */
  title: string;
  /** The choices above the chart: the date counted by, the grain, the figure. */
  controls: ReactNode;
  points: readonly BarPoint[] | undefined;
  failed: boolean;
  failedWords: string;
  emptyWords: string;
  /** Each part's name and fill; empty for one plain series. */
  legend: readonly Omit<BarPart, "n">[];
  /** What a column counts ("cases", "Received"). */
  noun: string;
  /** How a column's period reads before its name ("Filed in"). */
  verb: string;
  grain: Grain;
  /** List one period's rows; absent where the rows can't be narrowed to it. */
  onPick?: (period: Period) => void;
  /** Why the chart starts where it does, when the page chose its window. */
  note?: string;
  /** Said under a chart with a period still under way. */
  currentNote: string;
  /** The periods a comparison reads, outlined: [base, against] by their first day. */
  marked?: { base: string; against: string } | null;
}) {
  const tap = useSecondTap();
  const busy = points === undefined && !failed;
  const shown = points ?? [];
  const max = Math.max(1, ...shown.map((p) => p.total ?? 0));
  const every = tickEvery(shown.length);
  const wide = shown.length > 40;
  // A phone has room for about six names; they're some of the wider screen's, so none moves as the screen grows.
  const phoneEvery = every * Math.max(1, Math.ceil(shown.length / every / PHONE_TICKS));
  const figure = (n: number | null) => (n === null ? "Not published" : formatInt(n));
  const split = legend.length > 1;

  return (
    <section aria-label={title} aria-busy={busy || undefined}>
      <div className="flex flex-wrap gap-x-8 gap-y-3">{controls}</div>{" "}
      {failed ? (
        <p role="alert" className="mt-6 text-base">
          {failedWords}
        </p>
      ) : shown.length === 0 && !busy ? (
        <p className="mt-6 text-base">{emptyWords}</p>
      ) : (
        <figure className="m-0 mt-6">
          {split ? (
            <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {legend.map((g) => (
                <span key={g.key} className="inline-flex items-center gap-1.5">
                  <span className={cn("size-3 border border-foreground", g.fill)} /> {g.label}{" "}
                </span>
              ))}
            </div>
          ) : null}{" "}
          <div
            onPointerDownCapture={tap.land}
            onClickCapture={(e) => {
              // A column lists its period here, in place, rather than loading the page again.
              const mark = e.target instanceof Element ? e.target.closest("[data-period]") : null;
              if (!mark || !onPick) return;
              // A first tap on a touch screen shows the bar's figures (ChartTips); a second tap, or a click, lists it.
              const touch = (e.nativeEvent as PointerEvent).pointerType === "touch";
              if (touch && !tap.again(mark, e.clientX)) return;
              e.stopPropagation();
              const p = shown.find((x) => x.period.start === mark.getAttribute("data-period"));
              if (p) onPick(p.period);
            }}
            onKeyDownCapture={(e) => {
              if (e.key !== "Enter" || !onPick) return;
              const active = e.currentTarget.querySelector("[data-tip-active][data-period]");
              const p = active ? shown.find((x) => x.period.start === active.getAttribute("data-period")) : null;
              if (!p) return;
              e.stopPropagation();
              e.preventDefault();
              onPick(p.period);
            }}
          >
            <ChartTips label={`${verb} each ${GRAIN_LABEL[grain].toLowerCase()}${split ? ", by status" : ""}`} className="mt-4">
              <div className={cn("flex h-60 items-end pt-8", wide ? "gap-px" : "gap-0.5 sm:gap-1")}>
                {shown.map((p) => {
                  const total = p.total ?? 0;
                  const h = (total / max) * 100;
                  const isBase = marked?.base === p.period.start;
                  const isAgainst = marked?.against === p.period.start;
                  const tip = [
                    `${verb} ${p.label}${p.current ? ", so far" : ""}`,
                    `${figure(p.total)} ${p.total === null ? "" : noun}`.trim(),
                    ...(split ? p.parts.filter((x) => x.n > 0).map((x) => `${formatInt(x.n)} ${x.label.toLowerCase()}`) : []),
                    ...(onPick ? ["Press to list them"] : []),
                  ].join("\n");
                  return (
                    <div key={p.period.start} className={cn("relative flex h-full flex-col justify-end", "min-w-0 flex-1")}>
                      {p.current ? (
                        <span className="absolute -top-7 right-0 whitespace-nowrap text-sm text-soft">so far</span>
                      ) : null}
                      <div
                        data-tip={tip}
                        data-period={p.period.start}
                        className={cn(
                          "relative flex flex-col-reverse border border-input",
                          onPick && "cursor-pointer",
                          isBase && "outline outline-2 outline-offset-2 outline-foreground",
                          isAgainst && "outline outline-2 outline-offset-2 outline-dashed outline-foreground",
                        )}
                        style={{ height: `${Math.max(total > 0 ? 2 : 0, h)}%` }}
                      >
                        {p.current ? <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-hatch text-input" /> : null}
                        {p.parts.map((x) =>
                          x.n > 0 ? (
                            <div key={x.key} className={cn(x.fill, "border-t border-input last:border-t-0")} style={{ height: `${(x.n / Math.max(1, total)) * 100}%` }} />
                          ) : null,
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>{" "}
              <div aria-hidden="true" className={cn("mt-1.5 flex", wide ? "gap-px" : "gap-0.5 sm:gap-1")}>
                {shown.map((p, i) => (
                  // The end columns' names run back into the chart, never past its edges.
                  <span key={p.period.start} className={cn("text-sm tabular-nums text-muted-foreground", i === shown.length - 1 ? "flex justify-end" : i === 0 ? "flex justify-start" : "text-center", "min-w-0 flex-1")}>
                    {tickAt(i, shown.length, every) ? (
                      <span className={cn("whitespace-nowrap", !tickAt(i, shown.length, phoneEvery) && "hidden sm:inline")}>
                        {tickOf(p.period, grain, shown.length > MONTHS_WITHOUT_YEAR)}
                      </span>
                    ) : null}{" "}
                  </span>
                ))}
              </div>
            </ChartTips>
          </div>{" "}
          {note ? <figcaption className="mt-3 text-sm text-soft">{note}</figcaption> : null}
          {shown.some((p) => p.current) ? <p className="mt-2 text-sm text-soft">{currentNote}</p> : null}
          <details className="group/fold mt-4">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-base font-semibold underline underline-offset-4 gap-1.5">
              The figures, one row per period
              {" "}
              <FoldCaret />
            </summary>{" "}
            <div className="scroll-box relative mt-2 max-h-96 overflow-auto" role="region" aria-label="The figures by period" tabIndex={0}>
              <table className="w-full border-collapse text-sm">
                <thead className="border-b-2 border-foreground">
                  <tr>
                    <th scope="col" className="px-2 py-2 text-left">
                      {verb}{" "}
                    </th>
                    <th scope="col" className="px-2 py-2 text-right">
                      {split ? "Cases" : noun}{" "}
                    </th>
                    {split
                      ? legend.map((g) => (
                          <Fragment key={g.key}>
                            <th scope="col" className="px-2 py-2 text-right">
                              {g.label}{" "}
                            </th>
                          </Fragment>
                        ))
                      : null}
                  </tr>
                </thead>
                <tbody>
                  {[...shown].reverse().map((p) => (
                    <tr key={p.period.start} className="border-b border-border">
                      <th scope="row" className="px-2 py-1 text-left font-normal">
                        {onPick ? (
                          <button type="button" onClick={() => onPick(p.period)} className="link min-h-11 text-left">
                            {p.label}
                            {p.current ? ", so far" : ""}
                          </button>
                        ) : (
                          `${p.label}${p.current ? ", so far" : ""}`
                        )}{" "}
                      </th>
                      <td className="px-2 py-1 text-right font-mono tabular-nums">{figure(p.total)}{" "}</td>
                      {split
                        ? p.parts.map((x) => (
                            <Fragment key={x.key}>
                              <td className="px-2 py-1 text-right font-mono tabular-nums">{formatInt(x.n)}{" "}</td>
                            </Fragment>
                          ))
                        : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </figure>
      )}
    </section>
  );
}
