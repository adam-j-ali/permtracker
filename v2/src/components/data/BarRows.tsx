import { Fragment, type ReactNode } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { EmptyState } from "@/components/data/EmptyState";
import { plainText } from "@/components/data/MoreText";
import { PendingLink } from "@/components/ui/pending-link";
import { formatShareOf } from "@/lib/format";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * Server-rendered bar rows and a stacked bar, for the USCIS quarterly pages.
 *
 * No chart library and no client JS: each row is a label, a length and the
 * figure, in the served HTML, which is what an answer engine reads and what a
 * phone paints first. A length says "which one is biggest" faster than a
 * column of numbers the eye has to compare, and the number is still there for
 * anyone who wants it.
 *
 * A NULL IS NOT A SMALL NUMBER. USCIS withholds a cell of 1 to 9 as "D"; the
 * row keeps its place, draws no bar and says "withheld", because a bar of
 * zero would rank an office with a handful of cases below one with none.
 */

export interface BarRow {
  key: string;
  label: ReactNode;
  /** A second, quieter line under the label. */
  sub?: ReactNode;
  /** The bar's length; null draws no bar and prints "withheld", or `nullText`. */
  value: number | null;
  /** What a row without a value says, where "withheld" isn't true ("No figure" for State's NA). */
  nullText?: string;
  /** The figure as printed beside the bar. */
  text: string;
  /**
   * The bar's colour (round 3, Oct 15 2026: no black or grey in charts).
   * `primary` lime is the subject; `blue` a second series or a benchmark
   * ("every employer"); `yellow` waiting or pending; `green` done. `ink` is
   * the old name for the second series and draws blue.
   */
  tone?: "primary" | "info" | "ink" | "blue" | "yellow" | "green" | "red" | "purple" | "orange";
  /**
   * The hover detail, lines split by "\n". Defaults to the row's own label,
   * figure and sub-line, so every page using the rows gets a tooltip.
   */
  tip?: string;
  /** Where a click on the row goes (ChartTips opens it). */
  href?: string;
}

/** What a bar row says on hover: its label, its figure, then its sub-line. */
export function barRowTip(r: BarRow): string {
  if (r.tip) return r.tip;
  const sub = plainText(r.sub).trim();
  return [plainText(r.label).trim(), r.value === null ? (r.nullText ?? "withheld") : r.text, sub].filter(Boolean).join("\n");
}

const BAR_TONE: Record<NonNullable<BarRow["tone"]>, string> = {
  primary: "bg-primary",
  /** The page's own subject, against everyone in the soft blue. */
  info: "bg-data-info",
  ink: "bg-chart-blue",
  blue: "bg-chart-blue",
  yellow: "bg-chart-yellow",
  green: "bg-chart-green",
  /** Denied, and only that. */
  red: "bg-chart-red",
  purple: "bg-chart-purple",
  orange: "bg-chart-orange",
};

/** The figure a row prints beside its bar. */
function figureText(r: BarRow): string {
  return r.value === null ? (r.nullText ?? "withheld") : r.text;
}

export function BarRows({
  rows,
  max,
  label = "Bar chart",
  className,
  inline = false,
  id,
  line,
}: {
  rows: readonly BarRow[];
  /** A figure every bar is read against (an average): a mark across each track at its value, named under the list. */
  line?: { value: number; label: string };
  /**
   * Each row on one line from 640px: the name and its note, the bar, the
   * figure. For a list that fills a wide column, where a name above each bar
   * left the figures far from their bars.
   */
  inline?: boolean;
  /** What the bars show, for the keyboard focus announcement. */
  label?: string;
  /** The value that fills the bar; defaults to the largest value present. */
  max?: number;
  className?: string;
  /** The list's id, for a pager (ListPages) to page its rows by: the bars keep one scale across the pages. */
  id?: string;
}) {
  const top = max ?? Math.max(0, ...rows.map((r) => r.value ?? 0));
  // Inline rows are separate grids, so each figure column is as wide as its own text and a short figure
  // lengthens its track. One width for every figure (the longest, in the monospace face's own ch) keeps every
  // track the same length, so the bars compare.
  const figureCh = Math.max(0, ...rows.map((r) => figureText(r).length));
  const mark = line && top > 0 ? (
    <span aria-hidden="true" className="absolute -inset-y-1 w-0.5 bg-foreground" style={{ left: `${Math.min(100, (line.value / top) * 100)}%` }} />
  ) : null;
  return (
    <ChartTips label={label} className={className}>
    <ol id={id} className="space-y-3">
      {rows.map((r) => {
        // A zero draws no bar: the 1% floor is for a small count that would vanish, and on a zero it read as one.
        const width = r.value === null || r.value <= 0 || top <= 0 ? 0 : Math.max(1, (r.value / top) * 100);
        return (
          <Fragment key={r.key}>{" "}
          {inline ? (
            <li
              data-tip={barRowTip(r)}
              data-href={r.href}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[minmax(10rem,22rem)_minmax(0,1fr)_auto] sm:gap-x-6"
            >
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <p className="text-base font-semibold leading-snug [&_a]:py-3 sm:[&_a]:py-0 max-sm:has-[a]:pb-3">{keepWhole(r.label)}</p>{" "}
                {r.sub ? <p className="text-sm text-muted-foreground">{keepWhole(r.sub)}</p> : null}
              </div>{" "}
              <div className="relative h-2.5 w-full bg-sage" aria-hidden="true">
                {r.value !== null ? (
                  <div className={cn("h-full", BAR_TONE[r.tone ?? "primary"])} style={{ width: `${width}%` }} />
                ) : null}
                {mark}
              </div>{" "}
              <span
                className="min-w-[6rem] whitespace-nowrap text-right font-mono text-base font-bold tabular-nums"
                style={{ width: `${figureCh}ch` }}
              >
                {figureText(r)}
              </span>
            </li>
          ) : (
          <li data-tip={barRowTip(r)} data-href={r.href}>
            {/* The figure sits on its label's line, flush right, and the bar runs the full width under both:
                every track is the same length, so the bars compare, and no figure floats away from its row. */}
            <div className="flex items-baseline justify-between gap-x-4">
              <p className="min-w-0 text-base font-semibold leading-snug [&_a]:py-3 sm:[&_a]:py-0 max-sm:has-[a]:pb-3">{keepWhole(r.label)}</p>{" "}
              <span className="shrink-0 whitespace-nowrap text-right font-mono text-sm font-bold tabular-nums sm:text-base">
                {figureText(r)}
              </span>
            </div>{" "}
            {r.sub ? <p className="text-sm text-muted-foreground">{keepWhole(r.sub)}</p> : null}
            <div className="relative mt-1.5 h-2.5 w-full bg-sage" aria-hidden="true">
              {r.value !== null ? (
                <div
                  className={cn("h-full", BAR_TONE[r.tone ?? "primary"])}
                  style={{ width: `${width}%` }}
                />
              ) : null}
              {mark}
            </div>
          </li>
          )}
          </Fragment>
        );
      })}
    </ol>{" "}
    {line ? (
      <p className="mt-3 flex items-center gap-1.5 text-sm text-muted-foreground">
        <span aria-hidden="true" className="inline-block h-3 w-0.5 bg-foreground" />
        {line.label}
      </p>
    ) : null}
    </ChartTips>
  );
}

export interface StackSegment {
  key: string;
  label: string;
  value: number;
  /** Where the segment's name in the legend goes: the rows it counts. */
  href?: string;
}

/** The five grounds the stacked bar uses, in segment order: soft colours, no
 *  black or grey (round 3, Oct 15 2026). The legend carries the figures. */
export const STACK_TONES = ["bg-primary", "bg-chart-blue", "bg-chart-yellow", "bg-chart-orange", "bg-chart-sage"] as const;

/**
 * One bar split into parts, with a legend that carries the figures. The bar
 * is decoration (aria-hidden); the legend is the data.
 */
export function StackedBar({
  segments,
  total,
  label = "Stacked bar",
  tones = STACK_TONES,
  className,
}: {
  segments: readonly StackSegment[];
  /** What the bar shows, for the keyboard focus announcement. */
  label?: string;
  /** The bar's full length; defaults to the sum of the segments. */
  total?: number;
  /** One fill per segment, in order. A bar of outcomes passes the status colours (approved green, denied red), the
   *  site's one status code; anything else keeps the five soft grounds. */
  tones?: readonly string[];
  className?: string;
}) {
  const sum = total ?? segments.reduce((a, s) => a + s.value, 0);
  return (
    <div className={className}>
      <ChartTips label={label}>
      <div className="flex h-4 w-full overflow-hidden border border-border/40 bg-sage" aria-hidden="true">
        {segments.map((s, i) => (
          <div
            key={s.key}
            data-href={s.href}
            data-tip={`${s.label}\n${s.value.toLocaleString("en-US")}${sum > 0 ? `\n${formatShareOf(s.value, sum)} of ${sum.toLocaleString("en-US")} in all` : ""}`}
            className={cn("h-full", tones[i % tones.length])}
            style={{ width: sum > 0 ? `${(s.value / sum) * 100}%` : "0%" }}
          />
        ))}
      </div>
      </ChartTips>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {segments.map((s, i) => (
          <Fragment key={s.key}>{" "}
          <li className="flex items-center gap-1.5">
            <span className={cn("inline-block h-3 w-3 shrink-0", tones[i % tones.length])} aria-hidden="true" />{" "}
            {s.href ? (
              <PendingLink href={s.href} className="link inline-flex min-h-11 items-center">{keepWhole(s.label)}</PendingLink>
            ) : (
              <span className="text-soft">{keepWhole(s.label)}</span>
            )}{" "}
            <span className="font-mono font-bold tabular-nums">{s.value.toLocaleString("en-US")}</span>{" "}
            {/* The site's one share rule: 25 of 6,087 is "0.4%", never a "0%" the count doesn't have. A zero's count says it. */}
            {sum > 0 && s.value > 0 ? (
              <span className="text-muted-foreground">({formatShareOf(s.value, sum)})</span>
            ) : null}
          </li>
          </Fragment>
        ))}
      </ul>
    </div>
  );
}

/** The empty state every USCIS quarterly page shares: the file has not arrived. The site's one empty box. */
export function QuarterlyEmpty({ file, children }: { file: string; children?: ReactNode }) {
  return (
    <EmptyState title="USCIS's quarterly figures will show here" picture="bars" className="mt-8">
      <p>
        USCIS&apos;s quarterly file ({file}) hasn&apos;t been read into this site&apos;s record yet. The file itself is on{" "}
        <a
          href="https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data"
          target="_blank"
          rel="noopener noreferrer"
          className="link"
        >
          USCIS&apos;s immigration and citizenship data page
        </a>
        .
      </p>{" "}
      {children}
    </EmptyState>
  );
}
