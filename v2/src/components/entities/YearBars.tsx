import { type CSSProperties, Fragment } from "react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { ChartTips } from "@/components/data/ChartTips";
import { MoreText, firstSentence, plainText, wordCount } from "@/components/data/MoreText";
import { formatInt } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { FoldCaret } from "@/components/data/Fold";

/**
 * PERM decisions by fiscal year as stacked bars, with a legend, a note and
 * every figure in a collapsed table (for a screen reader and a crawler).
 * Shared by employer pages and the city, industry and country pages.
 *
 * Bars rather than a line: each year is a count of decisions DOL made, and a
 * year with none is a real zero worth seeing as a gap, not a point to draw
 * through.
 */

export interface YearCount {
  fy: number;
  certified: number;
  denied: number;
  withdrawn: number;
}

// Soft chart colours by outcome (round 3, Oct 15 2026: no grey in charts):
// certified green, denied red, withdrawn (the employer's own step) purple.
const TONE = {
  certified: "bg-chart-green",
  denied: "bg-chart-red",
  withdrawn: "bg-chart-purple",
} as const;

/** What a year's bar says on hover: the year, its total, then each outcome. */
export function yearTip(y: YearCount): string {
  const total = y.certified + y.denied + y.withdrawn;
  return `FY${y.fy}\n${formatInt(total)} decided\n${formatInt(y.certified)} certified\n${formatInt(y.denied)} denied\n${formatInt(y.withdrawn)} withdrawn`;
}

/** Every year from the first to the last, a missing year as zero. */
export function fillYears(years: YearCount[]): YearCount[] {
  if (years.length === 0) return [];
  const first = years[0]!.fy;
  const last = years[years.length - 1]!.fy;
  const byFy = new Map(years.map((y) => [y.fy, y]));
  const out: YearCount[] = [];
  for (let fy = first; fy <= last; fy++) {
    out.push(byFy.get(fy) ?? { fy, certified: 0, denied: 0, withdrawn: 0 });
  }
  return out;
}

export function YearBars({
  years,
  note,
  label = "PERM decisions by fiscal year",
  noun = "Decisions",
}: {
  years: YearCount[];
  note?: ReactNode;
  /** What the chart counts, for its hover tips and screen readers. */
  label?: string;
  /** The aria label's first word ("Decisions", "H-1B LCAs"). */
  noun?: string;
}) {
  const series = fillYears(years);
  if (series.length === 0) return null;
  const first = series[0]!.fy;
  const last = series[series.length - 1]!.fy;
  const totals = series.map((y) => y.certified + y.denied + y.withdrawn);
  const max = Math.max(...totals, 1);
  const total = totals.reduce((a, b) => a + b, 0);
  // Up to 12 years, every bar carries its year and its total; past that, every other year is named.
  const labelled = series.length <= 12;
  // About 44px a year on a computer, where a long run scrolls from its newest end. A phone fits every year, and past
  // seven leaves the totals off the bars (the tips and the table have them) and names only the first and last.
  const crowded = series.length > 7;
  const minWidth = Math.max(240, series.length * 44);
  return (
    <div className="border-2 border-border bg-sage p-5">
      <ChartTips label={label} scroll="" startAtEnd>
        <div
          className="flex h-44 items-end gap-0.5 border-b-2 border-border sm:min-w-[var(--years)] sm:gap-1.5"
          style={{ "--years": `${minWidth}px` } as CSSProperties}
          role="img"
          aria-label={`${noun} by fiscal year, FY${first} to FY${last}, ${formatInt(total)} in all. Every figure is in the table after this chart.`}
        >
          {series.map((y, i) => {
            const t = totals[i]!;
            return (
              <span
                key={y.fy}
                className="flex h-full flex-1 flex-col justify-end"
                data-tip={yearTip(y)}
              >
                {/* Each year's total sits on its bar while the years are few enough to read them; the table has every figure. */}
                {labelled && t > 0 ? (
                  <span aria-hidden="true" className={cn("mb-1 text-center font-mono text-sm font-bold tabular-nums", crowded && "hidden sm:block")}>
                    {`${formatInt(t)} `}
                  </span>
                ) : null}
                {/* A share of the room left under the figures, so bars keep their proportions: taking the room off each
                    bar instead drew 360 beside 1,733 a ninth as tall, not a fifth, and anything under a sixth as nothing. */}
                <span className="flex w-full flex-col-reverse" style={{ height: `calc((100% - ${labelled ? "1.75rem" : "0px"}) * ${t / max})` }}>
                  {(["certified", "denied", "withdrawn"] as const).map((k) =>
                    y[k] > 0 ? (
                      <span
                        key={k}
                        className={cn("block w-full", TONE[k])}
                        style={{ height: `${(y[k] / Math.max(t, 1)) * 100}%` }}
                      />
                    ) : null,
                  )}
                </span>
              </span>
            );
          })}
        </div>
        <div className="mt-2 flex gap-0.5 sm:min-w-[var(--years)] sm:gap-1.5" style={{ "--years": `${minWidth}px` } as CSSProperties} aria-hidden="true">
          {/* On a phone a crowded year is narrower than its label. The last one spills leftward, so it never widens the
              scroll area: a wider one opens scrolled to the end and cuts the first year. */}
          {series.map((y) => (
            <span
              key={y.fy}
              className={cn(
                "min-w-0 flex-1 whitespace-nowrap text-center font-mono text-sm tabular-nums text-muted-foreground",
                crowded && y.fy === last && "flex justify-end sm:block",
              )}
            >
              {/* The space sits inside the label, so the axis never reads as one run. */}
              {labelled || (y.fy - first) % 2 === 0 || y.fy === last ? (
                <span className={crowded && y.fy !== first && y.fy !== last ? "hidden sm:inline" : undefined}>{`FY${String(y.fy).slice(2)} `}</span>
              ) : (
                " "
              )}
            </span>
          ))}
        </div>
      </ChartTips>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {(["certified", "denied", "withdrawn"] as const).map((k) => (
          <Fragment key={k}>
            {" "}
            <li className="flex items-center gap-2">
              <span className={cn("h-3 w-3 border-input border", TONE[k])} aria-hidden="true" />{" "}
              <span className="font-bold capitalize">{k}</span>
            </li>
          </Fragment>
        ))}
      </ul>{" "}
      {note ? (
        wordCount(note) > 28 ? (
          <MoreText gist={firstSentence(plainText(note))} size="sm" className="mt-4 border-t border-border/40 pt-2">
            <p className="text-sm leading-relaxed text-muted-foreground">{note}</p>
          </MoreText>
        ) : (
          <p className="mt-4 border-t border-border/40 pt-3 text-sm leading-relaxed text-muted-foreground">{note}</p>
        )
      ) : null}{" "}
      <details className="group/fold mt-3 text-sm">
        <summary className="inline-flex min-h-[44px] cursor-pointer items-center font-bold gap-1.5">Every year as a table{" "}<FoldCaret /></summary>
        <ScrollBox label="Every year as a table" className="mt-3">
          <table className="w-full min-w-[360px] border-collapse text-left tabular-nums">
            <thead>
              <tr className="border-b-2 border-border">
                <th className="py-1.5 pr-4 font-bold">Fiscal year{" "}</th>
                <th className="py-1.5 pr-4 text-right font-bold">Certified{" "}</th>
                <th className="py-1.5 pr-4 text-right font-bold">Denied{" "}</th>
                <th className="py-1.5 text-right font-bold">Withdrawn{" "}</th>
              </tr>
            </thead>
            <tbody>
              {series.map((y) => (
                <tr key={y.fy} className="border-b border-border/30">
                  <td className="py-1 pr-4">FY{y.fy}{" "}</td>
                  <td className="py-1 pr-4 text-right">{formatInt(y.certified)}{" "}</td>
                  <td className="py-1 pr-4 text-right">{formatInt(y.denied)}{" "}</td>
                  <td className="py-1 text-right">{formatInt(y.withdrawn)}{" "}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>
      </details>
    </div>
  );
}
