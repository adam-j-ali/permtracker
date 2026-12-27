import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { formatCompact, formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * Columns for a short series (weeks, days, readings), drawn in HTML so every
 * label stays at its CSS size on a phone, with a hover and tap readout from
 * `ChartTips` and the same numbers in a table for screen readers.
 *
 * THE SCALE is read off the left: zero at the bottom and at most four gridlines above it at round steps, so an
 * amount reads without a tap.
 *
 * A COLUMN IS A SOFT FILL WITH AN INK CAP. The soft chart colours sit near
 * 1.2:1 against the tint, under WCAG 1.4.11's 3:1 for a mark a reader needs;
 * the 2px cap in the colour's ink is what passes, the same way the pulse's
 * typical week does.
 *
 * The column marked `now` is lime (rule 3: lime marks now), hatched when it
 * is still filling, so a week in progress never reads as a drop. A period no
 * record covers is a dashed outline the chart's full height: an empty frame
 * reads as "nothing to show here", where a zero-height column reads as "none".
 * Either one, when a chart has it, is named in a key under the columns
 * (Oct 31 2026: the wait charts drew both and said what neither meant).
 */

export type ColumnTone = "yellow" | "blue" | "green";

const FILL: Record<ColumnTone, string> = {
  yellow: "bg-chart-yellow border-data-warn-ink",
  blue: "bg-chart-blue border-data-info-ink",
  green: "bg-chart-green border-data-good-ink",
};

export interface ColumnPart {
  value: number;
  /** A fill class for one part of a stacked column. */
  fill: string;
  /** The part's name ("Certified"): with one, the screen-reader table gives each part its own column. */
  label?: string;
}

export interface Column {
  key: string;
  value: number;
  /** The hover readout, lines split by "\n". */
  tip: string;
  /** The column the chart is about: today, this week. Drawn lime. */
  now?: boolean;
  /** This column's own colour, where one chart holds two kinds of period. */
  tone?: ColumnTone;
  /** Still filling (a week in progress). */
  partial?: boolean;
  /** No record covers this period: drawn as an empty dashed outline, never as zero. */
  gap?: boolean;
  /** Stacked parts, bottom first; they replace the tone. */
  parts?: ColumnPart[];
  /** The table's row label. */
  label: string;
  /** Where a click on the column goes. */
  href?: string;
  /** A short label printed above the column ("Jan ’26"), for a chart read without hovering. */
  top?: string;
  /** A value to set the column against, drawn as a short ink line across it: the same days a year earlier. */
  mark?: number;
}

/** Gridline values above zero: at most four, at round steps, whole ones for counts. The last is the chart's top. */
export function scaleTicks(max: number, whole: boolean): number[] {
  const tenth = 10 ** Math.floor(Math.log10(max / 4));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * tenth).find((s) => Math.ceil(max / s) <= 4 && (!whole || Number.isInteger(s))) ?? Math.max(1, 10 * tenth);
  return Array.from({ length: Math.ceil(max / step - 1e-9) }, (_, i) => Math.round((i + 1) * step * 1000) / 1000);
}

/** More columns than this crowd a phone: they stand a pixel apart, and their marks wait for a wider screen. */
const CROWDED = 45;
/** More than this and the columns touch, so a year of days still fits a phone's width. */
const PACKED = 100;

/** The most columns whose `top` labels have room to stand side by side: past it they print over each other. */
const TOPS_MAX = 16;

/**
 * The chart's own widths its `top` labels can wait for: the chart is a container, so a half-width tile on a computer
 * and a full one on a tablet are each judged by the room they have. `flush` holds the newest label inside the edge below it.
 */
const TOP_STEPS = [
  { rem: 20, show: "hidden @[20rem]:block", room: "@[20rem]:pt-7", flush: "@max-[20rem]:left-auto @max-[20rem]:right-0 @max-[20rem]:translate-x-0" },
  { rem: 26, show: "hidden @[26rem]:block", room: "@[26rem]:pt-7", flush: "@max-[26rem]:left-auto @max-[26rem]:right-0 @max-[26rem]:translate-x-0" },
  { rem: 32, show: "hidden @[32rem]:block", room: "@[32rem]:pt-7", flush: "@max-[32rem]:left-auto @max-[32rem]:right-0 @max-[32rem]:translate-x-0" },
  { rem: 40, show: "hidden @[40rem]:block", room: "@[40rem]:pt-7", flush: "@max-[40rem]:left-auto @max-[40rem]:right-0 @max-[40rem]:translate-x-0" },
  { rem: 48, show: "hidden @[48rem]:block", room: "@[48rem]:pt-7", flush: "@max-[48rem]:left-auto @max-[48rem]:right-0 @max-[48rem]:translate-x-0" },
  { rem: 58, show: "hidden @[58rem]:block", room: "@[58rem]:pt-7", flush: "@max-[58rem]:left-auto @max-[58rem]:right-0 @max-[58rem]:translate-x-0" },
] as const;

/** The first step wide enough for every label over its own column: nine pixels a character and six between two. Null when none is. */
function topStep(columns: readonly Column[]): (typeof TOP_STEPS)[number] | null {
  const longest = Math.max(...columns.map((c) => c.top?.length ?? 0));
  const need = (columns.length * (longest * 9 + 6)) / 16;
  return TOP_STEPS.find((s) => s.rem >= need) ?? null;
}

export interface AxisName {
  /** The column it stands under. */
  at: number;
  label: string;
}

/** The share of a phone's width one month name needs, with the space beside it. */
const NAME_ROOM = 0.17;

/** The names that fit under `count` columns side by side on a phone, the ones given first kept first. */
export function axisNames(count: number, wanted: readonly AxisName[]): AxisName[] {
  const half = NAME_ROOM / 2;
  const middle = (at: number) => Math.min(1 - half, Math.max(half, (at + 0.5) / count));
  const kept: AxisName[] = [];
  for (const w of wanted) if (kept.every((k) => Math.abs(middle(k.at) - middle(w.at)) >= NAME_ROOM)) kept.push(w);
  return kept.sort((a, b) => a.at - b.at);
}

/** Where a word over or under a column sits: over its middle, or against the chart's edge where it would run past it. */
function edgeOf(at: number, count: number): "left" | "right" | null {
  const x = (at + 0.5) / count;
  return x < 0.1 ? "left" : x > 0.9 ? "right" : null;
}

/** A share of the chart's height, to two places: more digits are page weight nobody can see. */
const pct = (n: number) => `${Math.round(n * 100) / 100}%`;

/** The line through the periods that have a value, over the middle of each one's slot; a gap breaks it. */
function linePath(columns: readonly Column[], top: number): string {
  let pen = false;
  return columns
    .flatMap((c, i) => {
      if (c.gap) {
        pen = false;
        return [];
      }
      const at = `${pen ? "L" : "M"}${Math.round(((i + 0.5) / columns.length) * 10_000) / 100} ${Math.round((1 - c.value / top) * 10_000) / 100}`;
      pen = true;
      return [at];
    })
    .join(" ");
}

export function ColumnChart({
  columns,
  tone = "blue",
  label,
  first,
  last,
  names,
  unit,
  className,
  height = "h-36 sm:h-40",
  grow = false,
  showMax = true,
  fitTops = false,
  scaleMax,
  gapKey = "No record for this period",
  partialKey = "Still filling",
  markKey = "A year earlier",
  format = formatInt,
  nameEach = false,
  lastTop = false,
  says,
  onPick,
  line = false,
}: {
  columns: readonly Column[];
  tone?: ColumnTone;
  /** What the chart shows: the keyboard announcement, the image label and the table caption. */
  label: string;
  /** The tick under the first and the last column. */
  first?: string;
  last?: string;
  /** Named columns under the chart, in place of `first` and `last` (axisNames picks the ones with room). */
  names?: readonly AxisName[];
  /** "cases", "RFIs": the table's value heading. */
  unit: string;
  className?: string;
  /** The columns' height; with `grow`, their least height. */
  height?: string;
  /** Fill the rest of a tile: the columns take whatever height the tile has left. */
  grow?: boolean;
  /** Print the largest value above the columns (off where the value isn't a count). */
  showMax?: boolean;
  /**
   * Print the `top` labels only where the chart has the width for them side by
   * side. Many narrow columns crowd their labels into one another ("84%82%");
   * below that width the hover and tap readout carries each figure instead.
   */
  fitTops?: boolean;
  /** The value a full-height column stands for, so two charts side by side share one scale. */
  scaleMax?: number;
  /** The key's words for a dashed, empty column, shown only when the chart has one. */
  gapKey?: string;
  /** The key's words for a hatched column still filling, shown only when the chart has one. */
  partialKey?: string;
  /** The key's words and the table's heading for the columns' marks, shown only when a column has one. */
  markKey?: string;
  /** How a value reads in the largest figure, the image label and the table: a count unless said. */
  format?: (value: number) => string;
  /** Print every column's label under it, for a chart of a few wide columns; `first` and `last` aren't used then. */
  nameEach?: boolean;
  /** Keep the newest column's `top` where the rest have no room, and print those from the width that has it however many columns there are. */
  lastTop?: boolean;
  /** The image label, where the range of heights says nothing: columns that all fill the scale. */
  says?: string;
  /** Opening a column (a click, a second tap, Enter) hands its key back, for a chart whose columns open into something; a control beside it does the same. */
  onPick?: (key: string) => void;
  /**
   * The same periods as one line in place of columns, for a level that moves (a median wait) where a column's height
   * would read as an amount: a period with no record breaks it, and the newest point keeps its lime.
   */
  line?: boolean;
}) {
  if (columns.length === 0) return null;
  const values = columns.filter((c) => !c.gap).map((c) => c.value);
  const max = Math.max(1, scaleMax ?? 0, ...values, ...columns.map((c) => c.mark ?? 0));
  const ticks = scaleTicks(max, [...values, max].every(Number.isInteger));
  const top = ticks.at(-1)!;
  // A long count is shortened on the axis alone ("150K"); the readout and the table say it whole.
  const onAxis = (v: number) => (format === formatInt && v >= 10_000 ? formatCompact(v) : format(v));
  const gutter = `${Math.max(...[0, ...ticks].map((v) => onAxis(v).length)) + 0.5}ch`;
  const pastAxis = { marginLeft: `calc(${gutter} + 0.5rem)` };
  const marked = columns.some((c) => c.mark !== undefined);
  // The named parts of the stacked columns, in order, each a column of the table.
  const partNames = columns.find((c) => c.parts?.every((p) => p.label))?.parts?.map((p) => p.label!) ?? [];
  const crowded = columns.length > CROWDED;
  // A ring in the card's colour keeps the line readable where it crosses a dark column.
  const markOf = (c: Column) =>
    c.mark === undefined ? null : (
      <span
        aria-hidden="true"
        className={cn("bar-line", crowded && "max-sm:hidden")}
        style={{ bottom: `calc(${pct((c.mark / top) * 100)} - 1px)` }}
      />
    );
  // One label alone (the tallest column's) has the room however many columns there are.
  const tops = columns.filter((c) => c.top).length;
  const labelled = tops === 1 || (tops > 0 && (lastTop || columns.length <= TOPS_MAX));
  const step = fitTops && tops > 1 ? topStep(columns) : null;
  const hiddenTop = !fitTops || tops <= 1 ? "" : step ? step.show : "hidden";
  // A lone label on many narrow columns is wider than its own: near an edge it's held inside the chart.
  const loneEdge = (i: number) => {
    const edge = tops === 1 && columns.length > TOPS_MAX ? edgeOf(i, columns.length) : null;
    return edge === "left" ? "left-0 translate-x-0" : edge === "right" ? "left-auto right-0 translate-x-0" : "";
  };
  // The newest column's figure stays, where a narrow column would push it past the chart's edge: it sits flush.
  const topShown = (i: number) =>
    cn(loneEdge(i), lastTop && i === columns.length - 1 ? (step ? step.flush : "left-auto right-0 translate-x-0") : hiddenTop);
  const topRoom = lastTop || !hiddenTop ? "pt-7" : step?.room;
  return (
    <div className={cn(fitTops && "@container", grow && "flex flex-1 flex-col", className)}>
      {showMax ? <p className="mb-2 text-sm tabular-nums text-muted-foreground" style={pastAxis}>{`${line ? "Highest" : "Tallest"}: ${format(max)}`}</p> : null}{" "}
      <ChartTips
        label={label}
        className={cn(grow && "flex flex-1 flex-col")}
        onOpen={
          onPick
            ? (mark) => {
                const at = [...(mark.closest('[role="img"]')?.children ?? [])].findIndex((el) => el.contains(mark));
                if (at >= 0) onPick(columns[at]!.key);
              }
            : undefined
        }
      >
        <div className={cn("mt-2 flex gap-2", height, grow && "flex-1", labelled && topRoom)}>
          <div aria-hidden="true" className="relative shrink-0 text-sm tabular-nums text-muted-foreground" style={{ width: gutter }}>
            {[0, ...ticks].map((v) => (
              <span key={v} className="absolute right-0 translate-y-1/2 whitespace-nowrap leading-none" style={{ bottom: pct((v / top) * 100) }}>
                {`${onAxis(v)} `}
              </span>
            ))}
          </div>{" "}
          <div className="relative flex min-w-0 flex-1 flex-col">
            {ticks.map((v) => (
              <span key={v} aria-hidden="true" className="pointer-events-none absolute inset-x-0 border-t border-border/35" style={{ bottom: pct((v / top) * 100) }} />
            ))}{" "}
        {line ? (
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full overflow-visible text-data-info-ink">
            <path d={linePath(columns, top)} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
        ) : null}{" "}
        <div
          className={cn("relative flex min-h-0 flex-1 items-end border-b-2 border-input", line || columns.length > PACKED ? "gap-0" : crowded ? "gap-px" : "gap-[3px]")}
          role="img"
          aria-label={says ?? `${label}: from ${format(Math.min(...values, max))} to ${format(Math.max(0, ...values))}.`}
        >
          {columns.map((c, at) => {
            if (c.gap) {
              return (
                <div
                  key={c.key}
                  data-tip={c.tip}
                  data-href={c.href}
                  data-open={c.href ? c.label : undefined}
                  className={cn("relative h-full flex-1", crowded ? "bg-muted" : "border-2 border-dashed border-input")}
                >
                  {markOf(c)}
                </div>
              );
            }
            if (line) {
              // A point shows where it's the newest, or where it has no neighbour to be drawn to.
              const drawnTo = (n?: Column) => n !== undefined && !n.gap;
              const alone = !drawnTo(columns[at - 1]) && !drawnTo(columns[at + 1]);
              return (
                <div key={c.key} data-tip={c.tip} data-href={c.href} data-open={c.href ? c.label : undefined} className="relative h-full flex-1">
                  {c.now || alone ? (
                    <span
                      aria-hidden="true"
                      className={cn("absolute left-1/2 size-3.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-foreground", c.partial ? "bg-card" : c.now ? "bg-primary" : "bg-chart-blue")}
                      style={{ bottom: pct((c.value / top) * 100) }}
                    />
                  ) : null}
                </div>
              );
            }
            const h = c.value > 0 ? Math.max(2, (c.value / top) * 100) : 0;
            if (c.parts?.length) {
              // A stacked column's label sits at the top of its whole slot, in
              // the padding above the tallest bar, so it can't run into a
              // taller neighbour the way a label on the bar's own top did.
              const bar = (
                <div
                  data-tip={c.tip}
                  data-href={c.href}
                  data-open={c.href ? c.label : undefined}
                  className={cn(
                    "col-stack",
                    c.now && "outline outline-2 outline-offset-1 outline-foreground",
                    c.partial && "outline outline-2 outline-dashed outline-offset-1 outline-foreground",
                  )}
                  style={{ height: pct(h) }}
                >
                  {c.parts.map((p, i) => (
                    <div key={i} className={p.fill} style={{ height: pct(c.value ? (p.value / c.value) * 100 : 0) }} />
                  ))}
                </div>
              );
              if (!labelled || !c.top) {
                return (
                  <div key={c.key} className="col-slot">
                    {bar}
                    {markOf(c)}
                  </div>
                );
              }
              return (
                <div key={c.key} className="col-slot">
                  <span
                    className={cn("absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap text-sm font-semibold tabular-nums text-foreground", topShown(at))}
                    aria-hidden="true"
                  >
                    {c.top}{" "}
                  </span>{" "}
                  {bar}
                  {markOf(c)}
                </div>
              );
            }
            const plain = (
              <div
                key={c.key}
                data-tip={c.tip}
                data-href={c.href}
                  data-open={c.href ? c.label : undefined}
                className={cn(
                  c.mark === undefined ? "col-part" : "relative border-t-2 w-full",
                  c.now ? "border-foreground bg-primary" : FILL[c.tone ?? tone],
                  // A whole outline around the stripes: with a top line alone, a short
                  // striped bar (and the key's small square) read as the letter Z.
                  c.partial && "border-2 border-foreground bg-hatch text-input",
                )}
                // A zero draws nothing: its top line alone read as a small count.
                style={{ height: pct(h), ...(c.value === 0 && !c.now && !c.partial ? { borderTopWidth: 0 } : {}) }}
              >
                {labelled && c.top ? (
                  <span className={cn("col-top", topShown(at))} aria-hidden="true">
                    {c.top}{" "}
                  </span>
                ) : null}
              </div>
            );
            if (c.mark === undefined) return plain;
            return (
              <div key={c.key} className="col-slot">
                {plain}
                {markOf(c)}
              </div>
            );
          })}
        </div>
          </div>
        </div>
      </ChartTips>{" "}
      {nameEach ? (
        <div aria-hidden="true" className="mt-2 flex gap-[3px] text-center text-sm font-semibold tabular-nums" style={pastAxis}>
          {columns.map((c) => (
            <Fragment key={c.key}>
              {" "}
              <span className="min-w-0 flex-1">{c.label}</span>
            </Fragment>
          ))}
        </div>
      ) : names?.length ? (
        <div aria-hidden="true" className="relative mt-2 h-5 text-sm tabular-nums text-muted-foreground" style={pastAxis}>
          {names.map((n) => {
            const edge = edgeOf(n.at, columns.length);
            return (
              <Fragment key={n.at}>
                {" "}
                <span
                  className={cn("absolute whitespace-nowrap", edge === "left" ? "left-0" : edge === "right" ? "right-0" : "-translate-x-1/2")}
                  style={edge ? undefined : { left: pct(((n.at + 0.5) / columns.length) * 100) }}
                >
                  {n.label}
                </span>
              </Fragment>
            );
          })}
        </div>
      ) : (
        <div className="mt-2 flex justify-between gap-4 text-sm tabular-nums text-muted-foreground" style={pastAxis}>
          <span>{first}</span>{" "}
          <span>{last}</span>
        </div>
      )}{" "}
      {columns.some((c) => c.gap) || columns.some((c) => c.partial) || marked ? (
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground" aria-label="Key">
          {columns.some((c) => c.gap) ? (
            <li className="flex items-start gap-2">
              <span aria-hidden="true" className={cn("mt-1 inline-block size-3.5 shrink-0", crowded ? "bg-muted" : "border-2 border-dashed border-input")} />
              {gapKey}{" "}
            </li>
          ) : null}{" "}
          {columns.some((c) => c.partial) ? (
            <li className="flex items-start gap-2">
              <span aria-hidden="true" className={cn("mt-0.5 inline-block shrink-0 border-2 border-foreground", line ? "size-3.5 rounded-full bg-card" : "size-4 bg-hatch text-input")} />
              {partialKey}{" "}
            </li>
          ) : null}{" "}
          {marked ? (
            <li className={cn("flex items-start gap-2", crowded && "max-sm:hidden")}>
              <span aria-hidden="true" className="mt-2 inline-block h-[3px] w-4 shrink-0 bg-foreground ring-1 ring-card" />
              {markKey}{" "}
            </li>
          ) : null}
        </ul>
      ) : null}
      {/* sr-only on a <table> can't shrink it below its content; a div can. */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Period{" "}</th>
              <th scope="col">{unit}{" "}</th>
              {partNames.map((n) => (
                <th key={n} scope="col">
                  {n}{" "}
                </th>
              ))}
              {marked ? <th scope="col">{markKey}{" "}</th> : null}
            </tr>
          </thead>
          <tbody>
            {columns.map((c) => (
              <Fragment key={c.key}>
                <tr>
                  <td>{keepWhole(c.label)}{" "}</td>
                  <td>{c.gap ? "No record" : `${format(c.value)}${c.partial ? " so far" : ""}`}{" "}</td>
                  {partNames.map((n, i) => (
                    <td key={n}>{c.gap ? "" : formatInt(c.parts?.[i]?.value ?? 0)}{" "}</td>
                  ))}
                  {marked ? <td>{c.mark === undefined ? "No record" : formatInt(c.mark)}{" "}</td> : null}
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
