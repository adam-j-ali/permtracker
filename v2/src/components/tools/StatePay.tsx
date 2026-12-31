"use client";

import { PagedTable } from "@/components/ui/paged-table";
import { FoldedFigures } from "@/components/ui/phone-table";
import { SplitLadderNote } from "@/components/wages/SplitLadderNote";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Ladder } from "@/lib/wageLadder";
import { FoldCaret } from "@/components/data/Fold";
import { stateName } from "@/lib/usStateNames";

import { StatePayList } from "./StatePayList";
import { formatDollarsOrNa } from "@convex/lib/format";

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
/** The tails only from this many cases: under it the ends move with a handful of filings. */
const SPREAD_MIN = 100;
const TERRITORIES = new Set(["PR", "GU", "VI", "AS", "MP"]);
/** The rows counted in words: DC and the territories aren't states, so they're never counted as them. */
function placesWords(rows: readonly StateSpreadRow[]): string {
  if (rows.some((r) => TERRITORIES.has(r.state))) return `${formatInt(rows.length)} states and territories`;
  if (rows.some((r) => r.state === "DC")) return `${formatInt(rows.length - 1)} states and DC`;
  return `${formatInt(rows.length)} states`;
}

/**
 * What each state pays under the explorer's filters: a bar a state, and every percentile in the table under it (a tail
 * only from SPREAD_MIN cases). The bars and the table hold the same states.
 */
export function StatePay({ rows, nounPlural, minCases }: { rows: StateSpreadRow[]; nounPlural: string; minCases: number }) {
  if (!rows.some((r) => r.p50 !== null)) return null;
  const tens = rows.some((r) => r.p10 != null || r.p90 != null);
  const ladders: Ladder[] = rows.map((r) => {
    const ends = r.n >= SPREAD_MIN;
    return {
      label: stateName(r.state), key: r.state, count: r.n, p25: r.p25, p50: r.p50, p75: r.p75, mean: r.avg,
      p5: ends ? r.p5 : null, p10: ends ? (r.p10 ?? null) : null, p90: ends ? (r.p90 ?? null) : null, p95: ends ? r.p95 : null,
    };
  });
  const columns = ["State", "Cases", "5th", ...(tens ? ["10th"] : []), "25th", "Median", "75th", ...(tens ? ["90th"] : []), "95th", "Average"];
  return (
    <div id="by-state" className="mt-10 scroll-mt-24">
      <h3 className="font-heading text-xl font-bold">What each state pays</h3>{" "}
      <p className="mt-2 text-base text-muted-foreground">{`States with at least ${minCases} matching ${nounPlural}.`}</p>{" "}
      <div className="mt-4">
        <StatePayList states={ladders} unit={nounPlural} />
      </div>{" "}
      <div className="mt-5">
        <SplitLadderNote ladders={ladders} />
      </div>{" "}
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
              className: cn("px-2 py-2 text-sm font-bold", i > 0 && "text-right"),
              keys: get ? rows.map(get) : undefined,
              descending: i > 0,
              fold: FOLDED.has(h),
            };
          })}
          rows={rows.map((r) => {
            const ends = r.n >= SPREAD_MIN;
            const cells = [
              formatInt(r.n),
              ends ? formatDollarsOrNa(r.p5) : "n/a",
              ...(tens ? [ends ? formatDollarsOrNa(r.p10) : "n/a"] : []),
              formatDollarsOrNa(r.p25),
              formatDollarsOrNa(r.p50),
              formatDollarsOrNa(r.p75),
              ...(tens ? [ends ? formatDollarsOrNa(r.p90) : "n/a"] : []),
              ends ? formatDollarsOrNa(r.p95) : "n/a",
              formatDollarsOrNa(r.avg),
            ];
            return (
              <tr key={r.state} className="border-t-2 border-border">
                <th scope="row" className="px-2 py-2 font-bold max-sm:w-full max-sm:align-top">
                  {r.state}{" "}
                  <FoldedFigures across
                    wrap
                    items={cells.flatMap((c, j) => (FOLDED.has(columns[j + 1]!) ? [{ key: columns[j + 1]!, label: columns[j + 1]!, value: c }] : []))}
                  />
                </th>
                {cells.map((c, j) => (
                  <td
                    key={columns[j + 1]}
                    className={cn(
                      "px-2 py-2 text-right tabular-nums max-sm:align-top",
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
