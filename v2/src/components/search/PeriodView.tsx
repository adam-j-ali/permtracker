"use client";

import { Fragment } from "react";

import { GROUP_FILL } from "./searchParts";
import { ChartTips } from "@/components/data/ChartTips";
import { useSecondTap } from "@/components/data/useSecondTap";
import { ChoiceRow } from "@/components/ui/choice-row";
import { formatInt } from "@/lib/format";
import { GRAIN_LABEL, GROUP_ORDER, LENS_LABEL, type SearchView } from "@/lib/search/address";
import type { SeriesPoint } from "@/lib/search/engine";
import { GRAINS, type Grain, type Period } from "@/lib/search/periods";
import type { Lens } from "@/lib/search/plan";
import { MONTH_ABBR } from "@convex/lib/months";
import { cn } from "@/lib/utils";
import type { Program } from "@/lib/search/query";
import { groupLabel } from "@/lib/search/words";
import { FoldCaret } from "@/components/data/Fold";

/**
 * The search as bars: one column per period at any grain, each split by status, counted by the day the cases were
 * filed or the day they were decided. A press on a column lists that period's cases.
 *
 * The period still in progress is drawn hatched and says "so far": its count is still growing, and a reader comparing
 * it with a whole period should see that before reading it as a drop. Every column's figures are in the tooltip and
 * in the table under the chart, which a keyboard and a screen reader read in full.
 */

/** The short name under a column: enough to place it, the full name is in its readout. */
export function tickOf(p: Period, grain: Grain): string {
  const m = Number(p.start.slice(5, 7));
  const yy = p.start.slice(2, 4);
  switch (grain) {
    case "day":
      return String(Number(p.start.slice(8, 10)));
    case "week":
      return `${MONTH_ABBR[m - 1]} ${Number(p.start.slice(8, 10))}`;
    case "month":
      return m === 1 ? `${MONTH_ABBR[0]} ’${yy}` : MONTH_ABBR[m - 1]!;
    case "quarter":
      return `Q${Math.floor((m - 1) / 3) + 1} ’${yy}`;
    case "fy":
      return `FY${p.end.slice(2, 4)}`;
    case "year":
      return p.start.slice(0, 4);
  }
}

/** Every column gets a name when there are few; past that, every nth, so the names never overlap. */
const tickEvery = (n: number) => (n <= 16 ? 1 : n <= 40 ? 3 : n <= 80 ? 6 : 12);

/** Whether column `i` of `n` gets its name: every `every`th, and the newest, with a full step clear before it. */
export function tickAt(i: number, n: number, every: number): boolean {
  const last = n - 1;
  return i === last || (i % every === 0 && last - i >= every);
}

const LENS_OPTIONS = (["filed", "decided"] as const).map((l) => ({ value: l, label: LENS_LABEL[l] }));
const GRAIN_OPTIONS = GRAINS.map((g) => ({ value: g, label: GRAIN_LABEL[g] }));

export function PeriodView({
  points,
  failed,
  view,
  onView,
  onPick,
  note,
  marked,
  programs = [],
}: {
  /** The programs picked, so each status reads in their own word. */
  programs?: readonly Program[];
  points: SeriesPoint[] | undefined;
  failed: boolean;
  view: SearchView;
  onView: (next: SearchView) => void;
  /** List one period's cases. */
  onPick: (period: Period) => void;
  /** Why the chart starts where it does, when the page chose its window. */
  note?: string;
  /** The periods a comparison reads, outlined: [base, against] by their first day. */
  marked?: { base: string; against: string } | null;
}) {
  const tap = useSecondTap();
  const busy = points === undefined && !failed;
  const shown = points ?? [];
  const max = Math.max(1, ...shown.map((p) => p.total));
  const every = tickEvery(shown.length);
  const verb = view.lens === "filed" ? "Filed in" : "Decided in";
  const wide = shown.length > 40;

  return (
    <section aria-label="Cases by period" aria-busy={busy || undefined}>
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <ChoiceRow<Lens>
          label="Count by the day each case was"
          options={LENS_OPTIONS.map((o) => ({ ...o, label: o.value === "filed" ? "Filed" : "Decided" }))}
          value={view.lens}
          onChange={(lens) => onView({ ...view, lens })}
        />{" "}
        <ChoiceRow<Grain> label="One bar per" options={GRAIN_OPTIONS} value={view.grain} onChange={(grain) => onView({ ...view, grain })} />
      </div>{" "}
      {failed ? (
        <p role="alert" className="mt-6 text-base">
          The bars couldn&apos;t be counted just now. Try again in a moment, or pick a longer period.
        </p>
      ) : shown.length === 0 && !busy ? (
        <p className="mt-6 text-base">No case in this search has a {view.lens === "filed" ? "filing" : "decision"} date to count by.</p>
      ) : (
        <figure className="m-0 mt-6">
          <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {GROUP_ORDER.map((g) => (
              <span key={g} className="inline-flex items-center gap-1.5">
                <span className={cn("size-3 border border-foreground", GROUP_FILL[g])} /> {groupLabel(g, programs)}{" "}
              </span>
            ))}
          </div>{" "}
          <div
            onPointerDownCapture={tap.land}
            onClickCapture={(e) => {
              // A column lists its period here, in place, rather than loading the page again.
              const mark = e.target instanceof Element ? e.target.closest("[data-period]") : null;
              if (!mark) return;
              // A first tap on a touch screen shows the bar's figures (ChartTips); a second tap, or a click, lists it.
              const touch = (e.nativeEvent as PointerEvent).pointerType === "touch";
              if (touch && !tap.again(mark, e.clientX)) return;
              e.stopPropagation();
              const p = shown.find((x) => x.period.start === mark.getAttribute("data-period"));
              if (p) onPick(p.period);
            }}
            onKeyDownCapture={(e) => {
              if (e.key !== "Enter") return;
              const active = e.currentTarget.querySelector("[data-tip-active][data-period]");
              const p = active ? shown.find((x) => x.period.start === active.getAttribute("data-period")) : null;
              if (!p) return;
              e.stopPropagation();
              e.preventDefault();
              onPick(p.period);
            }}
          >
            <ChartTips
              label={`${verb} each ${GRAIN_LABEL[view.grain].toLowerCase()}, by status`}
              className="mt-4"
              scroll={wide ? "overflow-x-auto pb-2" : undefined}
              startAtEnd={wide}
            >
              <div className={cn("flex h-60 items-end pt-8 sm:gap-1", wide ? "gap-px sm:min-w-max" : "gap-0.5")}>
                {shown.map((p) => {
                  const h = (p.total / max) * 100;
                  const isBase = marked?.base === p.period.start;
                  const isAgainst = marked?.against === p.period.start;
                  const tip = [
                    `${verb} ${p.label}${p.current ? ", so far" : ""}`,
                    `${formatInt(p.total)} cases`,
                    ...GROUP_ORDER.filter((g) => p.counts[g] > 0).map((g) => `${formatInt(p.counts[g])} ${groupLabel(g, programs).toLowerCase()}`),
                    "Press to list them",
                  ].join("\n");
                  return (
                    <div key={p.period.start} className={cn("relative flex h-full flex-col justify-end", wide ? "min-w-0 flex-1 sm:w-3.5 sm:flex-none" : "min-w-0 flex-1")}>
                      {p.current ? (
                        <span className="absolute -top-7 right-0 whitespace-nowrap text-sm text-soft">so far</span>
                      ) : null}
                      <div
                        data-tip={tip}
                        data-period={p.period.start}
                        className={cn(
                          "relative flex cursor-pointer flex-col-reverse border border-input",
                          isBase && "outline outline-2 outline-offset-2 outline-foreground",
                          isAgainst && "outline outline-2 outline-offset-2 outline-dashed outline-foreground",
                        )}
                        style={{ height: `${Math.max(p.total > 0 ? 2 : 0, h)}%` }}
                      >
                        {p.current ? <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-hatch text-input" /> : null}
                        {GROUP_ORDER.map((g) =>
                          p.counts[g] > 0 ? (
                            <div
                              key={g}
                              className={cn(GROUP_FILL[g], "border-t border-input last:border-t-0")}
                              style={{ height: `${(p.counts[g] / Math.max(1, p.total)) * 100}%` }}
                            />
                          ) : null,
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>{" "}
              <div aria-hidden="true" className={cn("mt-1.5 flex sm:gap-1", wide ? "gap-px sm:min-w-max" : "gap-0.5")}>
                {shown.map((p, i) => (
                  <span key={p.period.start} className={cn("text-center text-sm tabular-nums text-muted-foreground", wide ? "min-w-0 flex-1 sm:w-3.5 sm:flex-none" : "min-w-0 flex-1")}>
                    {tickAt(i, shown.length, every) ? <span className={cn("whitespace-nowrap", wide && i !== 0 && i !== shown.length - 1 && "hidden sm:inline")}>{tickOf(p.period, view.grain)}</span> : null}{" "}
                  </span>
                ))}
              </div>
            </ChartTips>
          </div>{" "}
          {note ? <figcaption className="mt-3 text-sm text-soft">{note}</figcaption> : null}
          {shown.some((p) => p.current) ? (
            <p className="mt-2 text-sm text-soft">
              The hatched bar is the period still under way: its count grows as {view.lens === "filed" ? "new filings show up in DOL's record" : "DOL decides more cases"}.
            </p>
          ) : null}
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
                      Cases{" "}
                    </th>
                    {GROUP_ORDER.map((g) => (
                      <Fragment key={g}>
                        <th scope="col" className="px-2 py-2 text-right">
                          {groupLabel(g, programs)}{" "}
                        </th>
                      </Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...shown].reverse().map((p) => (
                    <tr key={p.period.start} className="border-b border-border">
                      <th scope="row" className="px-2 py-1 text-left font-normal">
                        <button type="button" onClick={() => onPick(p.period)} className="link min-h-11 text-left">
                          {p.label}
                          {p.current ? ", so far" : ""}
                        </button>{" "}
                      </th>
                      <td className="px-2 py-1 text-right font-mono tabular-nums">{formatInt(p.total)}{" "}</td>
                      {GROUP_ORDER.map((g) => (
                        <Fragment key={g}>
                          <td className="px-2 py-1 text-right font-mono tabular-nums">{formatInt(p.counts[g])}{" "}</td>
                        </Fragment>
                      ))}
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
