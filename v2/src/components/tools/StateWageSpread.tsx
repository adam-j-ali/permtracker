"use client";

import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { Pagination, usePagedRows } from "@/components/ui/pagination";
import { PagedTable } from "@/components/ui/paged-table";
import { FoldedFigures } from "@/components/ui/phone-table";
import { SplitLadderNote } from "@/components/wages/SplitLadderNote";
import { formatDollars, formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Ladder } from "@/lib/wageLadder";
import { FoldCaret } from "@/components/data/Fold";

/** One state's offered wages: the count, the average and the percentiles (the 10th and 90th when the row has them). */
export interface StateSpreadRow {
  state: string;
  n: number;
  avg: number | null;
  p5: number | null;
  p10?: number | null;
  p25: number | null;
  p50: number | null;
  p75: number | null;
  p90?: number | null;
  p95: number | null;
}

// A phone's table shows the state, the count and the median; the rest print under the state.
const FOLDED = new Set(["5th", "10th", "25th", "75th", "90th", "95th", "Average"]);
// Fifteen states keep one page's shared scale readable; a phone shows ten.
const SIZES = { wide: 15, narrow: 10, options: [10, 15, 30, 60] } as const;
/** Tails and bands only from this many cases: under it the ends move with a handful of filings. */
const SPREAD_MIN = 100;
const TERRITORIES = new Set(["PR", "GU", "VI", "AS", "MP"]);
/** The rows counted in words: DC and the territories aren't states, so they're never counted as them. */
function placesWords(rows: readonly StateSpreadRow[]): string {
  if (rows.some((r) => TERRITORIES.has(r.state))) return `${formatInt(rows.length)} states and territories`;
  if (rows.some((r) => r.state === "DC")) return `${formatInt(rows.length - 1)} states and DC`;
  return `${formatInt(rows.length)} states`;
}
const usd = (n: number | null | undefined) => (n === null || n === undefined ? "n/a" : formatDollars(n));
/** An axis end, short enough for a phone: $17k, $506k. */
const short = (n: number) => `$${Math.round(n / 1000).toLocaleString("en-US")}k`;

/**
 * Every state's offered wages on one shared scale, a page at a time, busiest first: the light band from the 5th to the
 * 95th percentile, the darker one from the 25th to the 75th, ticks at the 10th and 90th, and the median's mark. The
 * wages page's one state chart since Nov 25 2026, when the explorer's "By worksite state" and the "Every state on one
 * axis" chapter were merged keeping everything either showed. It follows the explorer's filters.
 */
export function StateWageSpread({ rows, nounPlural, minCases }: { rows: StateSpreadRow[]; nounPlural: string; minCases: number }) {
  const drawable = rows.filter((r) => r.p50 !== null);
  const paged = usePagedRows(drawable, SIZES);
  if (drawable.length === 0) return null;
  const tens = rows.some((r) => r.p10 != null || r.p90 != null);
  const shown = paged.shown;
  const spread = (r: StateSpreadRow) => r.n >= SPREAD_MIN && r.p5 !== null && r.p95 !== null;
  // One scale for the page's states: across every page, one state's 95th near $500,000 squeezed the rest into a
  // third of the width (Nov 25 2026). The table holds every figure on any page.
  const lo = Math.min(...shown.map((r) => (spread(r) ? (r.p5 as number) : (r.p50 as number))));
  const hi = Math.max(...shown.map((r) => (spread(r) ? (r.p95 as number) : (r.p50 as number))));
  const span = Math.max(1, hi - lo);
  const x = (v: number) => `${((v - lo) / span) * 100}%`;
  const w = (a: number, b: number) => `${((b - a) / span) * 100}%`;
  const ladders: Ladder[] = rows
    .filter((r) => r.n >= SPREAD_MIN)
    .map((r) => ({
      label: r.state, key: r.state, count: r.n, p5: r.p5, p10: r.p10 ?? null, p25: r.p25, p50: r.p50,
      p75: r.p75, p90: r.p90 ?? null, p95: r.p95, mean: r.avg,
    }));
  const columns = ["State", "Cases", "5th", ...(tens ? ["10th"] : []), "25th", "Median", "75th", ...(tens ? ["90th"] : []), "95th", "Average"];
  return (
    <div id="by-state" className="mt-10 scroll-mt-24">
      <h3 className="font-heading text-xl font-bold">Every state on one axis</h3>{" "}
      <p className="mt-2 text-base text-muted-foreground">
        States with at least {minCases} matching {nounPlural}, most first, each page on one shared scale. The light band runs from
        the 5th to the 95th percentile, the darker one from the 25th to the 75th, and the dark mark is the median.
        {tens ? " Small ticks mark the 10th and 90th." : ""}
      </p>{" "}
      <SplitLadderNote ladders={ladders} className="mt-3" />
      <ChartTips label={`Offered wages by worksite state, page ${paged.page} of ${paged.pageCount}`} className="mt-5">
        <ol className="space-y-1.5">
          {shown.map((r) => {
            const ends = spread(r);
            const tip = [
              r.state,
              `${formatInt(r.n)} ${nounPlural}`,
              `Median ${usd(r.p50)}, average ${usd(r.avg)}`,
              ends ? `25th ${usd(r.p25)}, 75th ${usd(r.p75)}` : null,
              ends && r.p10 != null && r.p90 != null ? `10th ${usd(r.p10)}, 90th ${usd(r.p90)}` : null,
              ends ? `5th ${usd(r.p5)}, 95th ${usd(r.p95)}` : null,
            ]
              .filter(Boolean)
              .join("\n");
            return (
              <Fragment key={r.state}>
                <li data-tip={tip} className="grid grid-cols-[2.5rem_minmax(0,1fr)_5.5rem] items-center gap-3 [&>*]:min-w-0">
                  <span className="font-mono text-sm font-bold">{r.state}</span>{" "}
                  <span className="relative block h-5">
                    {ends ? (
                      <span aria-hidden="true" className="absolute inset-y-1 border border-data-good-ink bg-chart-green"
                        style={{ left: x(r.p5 as number), width: w(r.p5 as number, r.p95 as number) }} />
                    ) : null}
                    {ends && r.p25 !== null && r.p75 !== null ? (
                      <span aria-hidden="true" className="absolute inset-y-0 bg-data-good-ink/60"
                        style={{ left: x(r.p25), width: w(r.p25, r.p75) }} />
                    ) : null}
                    {ends && r.p10 != null ? (
                      <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-data-good-ink" style={{ left: x(r.p10) }} />
                    ) : null}
                    {ends && r.p90 != null ? (
                      <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-data-good-ink" style={{ left: x(r.p90) }} />
                    ) : null}
                    <span aria-hidden="true" className="absolute inset-y-0 w-1.5 -translate-x-1/2 bg-foreground ring-1 ring-background"
                      style={{ left: x(r.p50 as number) }} />
                  </span>{" "}
                  <span className="text-right text-sm font-bold tabular-nums">{usd(r.p50)}</span>
                </li>{" "}
              </Fragment>
            );
          })}
        </ol>
        <div aria-hidden="true" className="mt-2 grid grid-cols-[2.5rem_minmax(0,1fr)_5.5rem] gap-3 text-sm tabular-nums text-muted-foreground [&>*]:min-w-0">
          <span />{" "}
          <span className="flex justify-between gap-2">
            <span>{short(lo)}</span>{" "}
            <span>{short(hi)}</span>
          </span>{" "}
          <span className="text-right">median</span>
        </div>
        {drawable.some((r) => !spread(r)) ? (
          <p className="mt-2 text-sm text-muted-foreground">
            A state with fewer than {SPREAD_MIN} {nounPlural} shows its median alone.
          </p>
        ) : null}
      </ChartTips>{" "}
      <Pagination
        className="mt-3"
        page={paged.page}
        pageCount={paged.pageCount}
        onPage={paged.setPage}
        total={drawable.length}
        perPage={paged.per.per}
        per={paged.per}
        noun="states"
        label="State wage pages"
      />{" "}
      <details className="group/fold mt-5 border-t-2 border-[var(--object-border)]">
        <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-bold gap-1.5">
          {`All ${placesWords(rows)}, as a table`}
          {" "}
          <FoldCaret />
        </summary>
        <PagedTable
          label="Every state, as a table"
          noun="states"
          bodyClassName="[&>tr:nth-child(even)]:bg-sage"
          boxClassName="border-t border-border"
          tableClassName="w-full text-left text-sm sm:min-w-[44rem]"
          sortParam="wage-states"
          headClassName="dark border-b border-black bg-[#141414] text-foreground"
          columns={columns.map((h, i) => {
            // A percentile a state has too few cases to print sorts last, as the "n/a" it shows.
            const ends = (r: (typeof rows)[number]) => r.n >= SPREAD_MIN;
            const keyOf: Record<string, (r: (typeof rows)[number]) => string | number | null> = {
              State: (r) => r.state,
              Cases: (r) => r.n,
              "5th": (r) => (ends(r) ? r.p5 : null),
              "10th": (r) => (ends(r) ? (r.p10 ?? null) : null),
              "25th": (r) => r.p25,
              Median: (r) => r.p50,
              "75th": (r) => r.p75,
              "90th": (r) => (ends(r) ? (r.p90 ?? null) : null),
              "95th": (r) => (ends(r) ? r.p95 : null),
              Average: (r) => r.avg,
            };
            const get = keyOf[h];
            return {
              key: h.toLowerCase(),
              label: h,
              className: cn("px-3 py-2 text-sm font-bold max-sm:px-2", i > 0 && "text-right"),
              keys: get ? rows.map(get) : undefined,
              descending: i > 0,
              fold: FOLDED.has(h),
            };
          })}
          rows={rows.map((r) => {
            const ends = r.n >= SPREAD_MIN;
            const cells = [
              formatInt(r.n),
              ends ? usd(r.p5) : "n/a",
              ...(tens ? [ends ? usd(r.p10) : "n/a"] : []),
              usd(r.p25),
              usd(r.p50),
              usd(r.p75),
              ...(tens ? [ends ? usd(r.p90) : "n/a"] : []),
              ends ? usd(r.p95) : "n/a",
              usd(r.avg),
            ];
            return (
              <tr key={r.state} className="border-t-2 border-border">
                <th scope="row" className="px-3 py-2 font-bold max-sm:w-full max-sm:px-2 max-sm:align-top">
                  {r.state}{" "}
                  <FoldedFigures
                    wrap
                    items={cells.flatMap((c, j) => (FOLDED.has(columns[j + 1]!) ? [{ key: columns[j + 1]!, label: columns[j + 1]!, value: c }] : []))}
                  />
                </th>
                {cells.map((c, j) => (
                  <td
                    key={columns[j + 1]}
                    className={cn(
                      "px-3 py-2 text-right tabular-nums max-sm:px-2 max-sm:align-top",
                      columns[j + 1] === "Median" && "font-bold",
                      FOLDED.has(columns[j + 1]!) && "hidden sm:table-cell",
                    )}
                  >
                    {c}{" "}
                  </td>
                ))}
              </tr>
            );
          })}
          className="pb-4"
        />
      </details>
    </div>
  );
}
