"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { PagedTable } from "@/components/ui/paged-table";
import { formatInt } from "@/lib/format";
import { formatShareOf } from "@convex/lib/format";
import { monthSpanWords, timeFrameMonths } from "@/lib/timeFrame";
import { monthYear } from "@convex/lib/months";

const monthName = (m: string) => monthYear(m) ?? m;

/**
 * Every immigrant visa category, the newest month beside the months picked (the newest 12 until then), with their
 * total in a sentence above. `counts` holds each category's visas in `months` order.
 */
export function IssuedByCategory({
  months,
  counts,
  employment,
  noun = "Category",
}: {
  months: string[];
  counts: [category: string, n: number[]][];
  employment: readonly string[];
  /** What a row is, over the first column: a category, or a visa class. */
  noun?: "Category" | "Visa class";
}) {
  const first = months[0]!;
  const newest = months[months.length - 1]!;
  const { pick, span, set } = useMonthFrame(first, newest);
  // The standing view is the 12 newest calendar months, whether or not State posted a table for each.
  const standing = timeFrameMonths({ kind: "last", months: 12 }, newest, first);
  const counted = span ?? standing;
  const sum = (n: number[], from: string, to: string) => n.reduce((a, v, i) => (months[i]! >= from && months[i]! <= to ? a + v : a), 0);
  // Every category the standing view lists stays listed, plus any the picked months add.
  const rows = counts.filter(([, n]) => sum(n, standing.from, standing.to) > 0 || sum(n, counted.from, counted.to) > 0);
  const total = rows.reduce((a, [, n]) => a + sum(n, counted.from, counted.to), 0);
  const eb = rows.reduce((a, [c, n]) => a + (employment.includes(c) ? sum(n, counted.from, counted.to) : 0), 0);
  const period = pick && !(pick.kind === "last" && pick.months === 12) ? monthSpanWords(counted).replace(/^(in|from) /, "") : "Last 12 months";
  return (
    <>
      <p className="mt-3 max-w-3xl text-lg leading-relaxed" aria-live="polite">
        {total === 0
          ? `State's tables count no immigrant visas ${monthSpanWords(counted)}.`
          : `${formatInt(total)} immigrant visas were issued ${monthSpanWords(counted)}, ${formatInt(eb)} of them (${formatShareOf(eb, total)}) employment-based.`}
      </p>{" "}
      <div className="mt-4">
        <MonthFrameBoxes
          pick={pick ?? { kind: "last", months: 12 }}
          set={(next) => set(next?.kind === "last" && next.months === 12 ? null : next)}
          first={first}
          newest={newest}
          label={`Pick the months of visas by ${noun.toLowerCase()}`}
        />
      </div>{" "}
      <PagedTable
        label={`Immigrant visas issued abroad, by ${noun.toLowerCase()}`}
        className="mt-4"
        boxClassName="border-t-2 border-[var(--object-border)] bg-card"
        tableClassName="w-full text-left text-base sm:min-w-[32rem]"
        caption={<caption className="sr-only">{`Immigrant visas issued abroad by ${noun.toLowerCase()}`}{" "}</caption>}
        headClassName="border-b-2 border-border bg-sage"
        noun={noun === "Category" ? "categories" : "visa classes"}
        columns={[
          { label: noun, className: "px-2 py-3 sm:px-4 font-bold", keys: rows.map(([c]) => c) },
          { label: monthName(newest), className: "px-2 py-3 sm:px-4 text-right font-bold", keys: rows.map(([, n]) => n[n.length - 1] ?? 0), descending: true },
          { label: period, className: "px-2 py-3 sm:px-4 text-right font-bold", keys: rows.map(([, n]) => sum(n, counted.from, counted.to)), descending: true },
        ]}
        rows={rows.map(([c, n]) => (
              <tr key={c} className="border-b border-border last:border-b-0">
                <th scope="row" className="px-2 py-3 sm:px-4 font-bold">{c}{" "}</th>
                <td className="px-2 py-3 sm:px-4 text-right tabular-nums">{formatInt(n[n.length - 1] ?? 0)}{" "}</td>
                <td className="px-2 py-3 sm:px-4 text-right tabular-nums">{formatInt(sum(n, counted.from, counted.to))}{" "}</td>
              </tr>
            ))}
      />
    </>
  );
}
