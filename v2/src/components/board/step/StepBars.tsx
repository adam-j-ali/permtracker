"use client";

import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { FoldedFigures } from "@/components/ui/phone-table";
import { formatInt } from "@/lib/format";
import type { StepMeasure } from "@/lib/step/schemes";
import type { BarState, StepBar } from "@/lib/step/summary";
import { cn } from "@/lib/utils";

/**
 * A step page's picture of a pick: one column per day, week, month or year, split into its measures in the site's
 * status colours, each with a short ink line where the compared period's column stood. Every kind of empty column
 * looks different and is named in the key, so none reads as a zero: a day DOL didn't work is a low dotted stub, a
 * day nobody counted a dashed frame, a day not published yet a dotted frame. Today's column is hatched and says
 * "so far". A press on a column (a click, a second tap, or Enter) makes its period the pick: `hrefFor` names where.
 *
 * Drawn in HTML, so every label keeps its size on a phone; ChartTips gives the hover, tap and arrow-key readouts.
 */

const EMPTY: Partial<Record<BarState, string>> = {
  off: "DOL didn't work",
  missing: "Not counted",
  "not-published": "Not published yet",
  "not-read": "Not counted yet today",
};

/** How many ticks fit: every column with few, every nth past that. */
const tickEvery = (n: number) => (n <= 16 ? 1 : n <= 32 ? 2 : n <= 60 ? 5 : 10);

export function StepBars({
  bars,
  measures,
  label,
  markKey,
  soFarWords,
  hrefFor,
}: {
  bars: readonly StepBar[];
  measures: readonly StepMeasure[];
  /** What the picture shows: the keyboard's announcement and the table's caption. */
  label: string;
  /** The marks' words in the key: "Oct 2026, working day for working day". */
  markKey: string | null;
  /** "so far, as of 9:41 AM ET", for today's column. */
  soFarWords: string | null;
  hrefFor: (bar: StepBar) => string;
}) {
  if (bars.length === 0) return null;
  const max = Math.max(1, ...bars.map((b) => b.total), ...bars.map((b) => b.mark ?? 0));
  const every = tickEvery(bars.length);
  const wide = bars.length > 40;
  const has = (s: BarState) => bars.some((b) => b.state === s);
  const marked = bars.some((b) => b.mark !== null);

  const tipOf = (b: StepBar): string => {
    const lines = [b.label];
    if (EMPTY[b.state] && !b.values) lines.push(EMPTY[b.state]!);
    else {
      const so = b.state === "so-far" || b.state === "partial" ? (b.state === "so-far" && soFarWords ? `, ${soFarWords}` : ", so far") : "";
      lines.push(`${formatInt(b.total)} in all${so}`);
      if (measures.length > 1 && b.values) measures.forEach((m, i) => lines.push(`${formatInt(b.values![i] ?? 0)} ${m.label.toLowerCase()}`));
      if (b.state === "off") lines.push(EMPTY.off!);
    }
    if (b.mark !== null && b.markLabel) lines.push(`${b.markLabel}: ${formatInt(b.mark)}`);
    return lines.join("\n");
  };

  return (
    <div>
      <p className="text-sm tabular-nums text-muted-foreground">{formatInt(max)}</p>{" "}
      <ChartTips label={label} className="mt-1" scroll={wide ? "pb-2" : undefined} startAtEnd={wide}>
        <div className={cn("flex h-48 items-end border-b-2 border-input sm:h-56", wide ? "gap-px sm:min-w-max sm:gap-[3px]" : "gap-[3px]")}>
          {bars.map((b) => {
            const h = b.values && b.total > 0 ? Math.max(2, (b.total / max) * 100) : 0;
            const mark =
              b.mark === null ? null : (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 z-10 h-[3px] bg-foreground ring-1 ring-card"
                  style={{ bottom: `calc(${(b.mark / max) * 100}% - 1px)` }}
                />
              );
            const common = {
              "data-tip": tipOf(b),
              "data-href": hrefFor(b),
              "data-bar": b.key,
            };
            const slot = cn("relative flex h-full items-end", wide ? "min-w-0 flex-1 sm:w-3 sm:flex-none" : "min-w-[3px] flex-1");
            if (!b.values || (b.state === "off" && b.total === 0)) {
              const frame =
                b.state === "off"
                  ? "h-1/5 border-2 border-dotted border-input"
                  : b.state === "missing"
                    ? "h-full border-2 border-dashed border-input"
                    : "h-full border-2 border-dotted border-muted-foreground";
              return (
                <div key={b.key} {...common} className={slot}>
                  <span className={cn("block w-full", frame, b.picked && "outline outline-2 outline-offset-2 outline-foreground")} />
                  {mark}
                </div>
              );
            }
            const partial = b.state === "so-far" || b.state === "partial";
            return (
              <div key={b.key} {...common} className={slot}>
                <span
                  className={cn(
                    "relative flex w-full flex-col-reverse border-t-2 border-foreground",
                    partial && "border-2 border-dashed",
                    b.picked && "outline outline-2 outline-offset-2 outline-foreground",
                  )}
                  style={{ height: `${h}%` }}
                >
                  {measures.map((m, i) => (
                    <span key={m.key} className={m.fill} style={{ height: `${b.total ? ((b.values![i] ?? 0) / b.total) * 100 : 0}%` }} />
                  ))}
                  {partial ? <span aria-hidden="true" className="absolute inset-0 bg-hatch text-card/70" /> : null}
                </span>
                {mark}
              </div>
            );
          })}
        </div>
        <div aria-hidden="true" className={cn("mt-1 flex text-sm tabular-nums text-muted-foreground", wide ? "gap-px sm:min-w-max sm:gap-[3px]" : "gap-[3px]")}>
          {bars.map((b, i) => (
            <span key={b.key} className={cn("block overflow-visible whitespace-nowrap text-center", wide ? "min-w-0 flex-1 sm:w-3 sm:flex-none" : "min-w-[3px] flex-1")}>
              {/* Every `every`th name on a wide screen, half as many on a phone, so names never run together. */}
              {i % every === 0 ? <span className={(wide ? i === 0 : i % (every * 2) === 0) ? undefined : "hidden sm:inline"}>{b.tick}</span> : null}{" "}
            </span>
          ))}
        </div>
      </ChartTips>{" "}
      <ul aria-label="Key" className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
        {measures.length > 1
          ? measures.map((m) => (
              <Fragment key={m.key}>
                <li className="flex items-center gap-2">
                  <span aria-hidden="true" className={cn("inline-block size-3.5 shrink-0 border border-foreground", m.fill)} />
                  {m.label}{" "}
                </li>{" "}
              </Fragment>
            ))
          : null}
        {marked && markKey ? (
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="inline-block h-[3px] w-4 shrink-0 bg-foreground ring-1 ring-card" />
            {markKey}{" "}
          </li>
        ) : null}{" "}
        {has("so-far") || has("partial") ? (
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="relative inline-block size-3.5 shrink-0 border-2 border-dashed border-foreground bg-hatch text-input" />
            {has("so-far") && soFarWords ? `Today, ${soFarWords}` : "Still being counted"}{" "}
          </li>
        ) : null}{" "}
        {has("off") ? (
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="inline-block h-1.5 w-3.5 shrink-0 border-2 border-dotted border-input" />
            {EMPTY.off}{" "}
          </li>
        ) : null}{" "}
        {has("missing") ? (
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="inline-block size-3.5 shrink-0 border-2 border-dashed border-input" />
            Not counted: no record holds it{" "}
          </li>
        ) : null}{" "}
        {has("not-published") || has("not-read") ? (
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="inline-block size-3.5 shrink-0 border-2 border-dotted border-muted-foreground" />
            {EMPTY["not-published"]}{" "}
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** The picture's numbers as a table: each column's period, its measures, its total and the compared column. */
export function StepTable({
  bars,
  measures,
  caption,
  markHead,
}: {
  bars: readonly StepBar[];
  measures: readonly StepMeasure[];
  caption: string;
  markHead: string | null;
}) {
  const marked = bars.some((b) => b.mark !== null);
  // A phone shows the period and its count in all; each measure and the compared column print under the period.
  const several = measures.length > 1;
  return (
    <table className="w-full border-collapse text-left text-sm tabular-nums sm:min-w-[32rem]">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b-2 border-foreground">
          <th scope="col" className="py-2 pr-3 font-semibold">
            Period{" "}
          </th>
          {measures.map((m) => (
            <th key={m.key} scope="col" className={cn("py-2 pr-3 text-right font-semibold", several && "hidden sm:table-cell")}>
              {m.label}{" "}
            </th>
          ))}
          {measures.length > 1 ? (
            <th scope="col" className="whitespace-nowrap py-2 pr-3 text-right font-semibold">
              In all{" "}
            </th>
          ) : null}
          {marked && markHead ? (
            <th scope="col" className="hidden py-2 text-right font-semibold sm:table-cell">
              {markHead}{" "}
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {bars.map((b) => (
          <tr key={b.key} className="border-b border-border max-sm:align-top">
            <th scope="row" className="py-1.5 pr-3 font-normal max-sm:w-full">
              {b.label}
              {b.state === "so-far" || b.state === "partial" ? ", so far" : ""}{" "}
              <FoldedFigures
                wrap
                items={[
                  ...(several && b.values ? measures.map((m, i) => ({ key: m.key, label: m.label, value: formatInt(b.values![i] ?? 0) })) : []),
                  { key: "mark", label: markHead ?? "", value: marked && markHead && b.mark !== null ? formatInt(b.mark) : "" },
                ]}
              />
            </th>
            {b.values ? (
              measures.map((m, i) => (
                <td key={m.key} className={cn("py-1.5 pr-3 text-right", several && "hidden sm:table-cell")}>
                  {formatInt(b.values![i] ?? 0)}{" "}
                </td>
              ))
            ) : (
              <>
                <td className="py-1.5 text-right text-muted-foreground sm:hidden">{EMPTY[b.state] ?? "Not counted"}{" "}</td>
                <td colSpan={measures.length + (several ? 1 : 0)} className="hidden py-1.5 pr-3 text-right text-muted-foreground sm:table-cell">
                  {EMPTY[b.state] ?? "Not counted"}{" "}
                </td>
              </>
            )}
            {b.values && several ? <td className="py-1.5 pr-3 text-right font-semibold">{formatInt(b.total)}{" "}</td> : null}
            {marked && markHead ? (
              <td className="hidden py-1.5 text-right sm:table-cell">{b.mark === null ? "" : formatInt(b.mark)}{" "}</td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
