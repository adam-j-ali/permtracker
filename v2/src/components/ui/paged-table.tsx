"use client";

import { useId, useRef, useState, type ReactNode } from "react";

import { ChoiceRow } from "@/components/ui/choice-row";
import { Pagination, usePagedRows } from "@/components/ui/pagination";
import { ScrollBox } from "@/components/ui/scroll-box";
import { cn } from "@/lib/utils";

/**
 * A table drawn on the server, shown a page at a time: 25 rows on a wide screen, 10 on a phone, with a pager and
 * a rows-per-page choice under it.
 *
 * WHY. A page that lists the 26th to the 100th of anything in one table is seventy-five rows, six phone screens,
 * and the reader came for a place in the ranking.
 *
 * EVERY ROW STAYS IN THE PAGE, AND A STYLE RULE HIDES THE ONES OFF THE CURRENT PAGE. The rows come from a server
 * component, and rows handed across that way can't be copied or re-wrapped here (they arrive as references, so a
 * first version that cloned each row to add a class silently dropped the class and the off-page rows). A rule keyed
 * to the body's id needs nothing from the rows: `nth-child` picks the page. A link in the 80th row is still in the
 * page for a crawler, as it was when the table sat whole inside a fold.
 *
 * THE SERVER DRAWS THE WIDE PAGE. It can't see the screen, so the first page's rule hides past 25 and, in a media
 * rule, past a phone's ten: the phone never paints the long page.
 */
/** One order a reader can pick for a table: what it's called, and one value a row in the rows' own order. */
export interface TableSort {
  /** The choice's words: "Median pay", "Name". */
  label: string;
  /** One value a row, as the rows were given; a row with null goes last. */
  keys: readonly (string | number | null)[];
  /** Highest, latest or last in the alphabet first. */
  descending?: boolean;
}

/** The rows' order for a sort: stable (a tie keeps the listed order), nulls last, names by the reader's alphabet. */
export function sortedOrder(sort: TableSort | null, count: number): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  if (!sort) return order;
  const sign = sort.descending ? -1 : 1;
  return order.sort((a, b) => {
    const x = sort.keys[a] ?? null;
    const y = sort.keys[b] ?? null;
    if (x === null || y === null) return x === y ? a - b : x === null ? 1 : -1;
    const by = typeof x === "number" && typeof y === "number"
      ? x - y
      : String(x).localeCompare(String(y), "en-US", { numeric: true, sensitivity: "base" });
    return by === 0 ? a - b : sign * by;
  });
}

const AS_LISTED = "listed";

export function PagedTable({
  label,
  caption,
  head,
  rows,
  noun,
  sorts,
  tableClassName,
  bodyClassName,
  boxClassName,
  className,
}: {
  /** What the scrolling box holds, read out when it takes focus. */
  label: string;
  caption?: ReactNode;
  /** The `<thead>`. */
  head: ReactNode;
  /** One `<tr>` a row, each with its key. */
  rows: ReactNode[];
  /** What a row is, plural ("law firms"), for "26 to 50 of 75 law firms". */
  noun: string;
  /**
   * Up to three orders the reader can pick above the table, beside "As listed". The rows themselves are reordered,
   * never copied or re-wrapped, so rows drawn on the server keep everything in them.
   */
  sorts?: readonly TableSort[];
  tableClassName?: string;
  /** The `<tbody>`'s own class (a monospace body, say). */
  bodyClassName?: string;
  boxClassName?: string;
  className?: string;
}) {
  const top = useRef<HTMLDivElement>(null);
  const bodyId = `paged-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const paged = usePagedRows(rows);
  const [picked, setPicked] = useState(AS_LISTED);
  const choices = (sorts ?? []).slice(0, 3);
  const sort = choices.find((c) => c.label === picked) ?? null;
  return (
    <div ref={top} className={cn("scroll-mt-24", className)}>
      <style dangerouslySetInnerHTML={{ __html: pageRule(bodyId, paged.start, paged.perPage, paged.page === 1 && !paged.picked ? paged.narrow : null) }} />
      {choices.length > 0 ? (
        <ChoiceRow
          className="mb-3 flex flex-wrap items-center gap-2"
          label="Sort by"
          labelClassName="text-sm font-bold"
          rowClassName="mt-0"
          options={[{ value: AS_LISTED, label: "As listed" }, ...choices.map((c) => ({ value: c.label, label: c.label }))]}
          value={sort ? sort.label : AS_LISTED}
          onChange={(v) => {
            setPicked(v);
            paged.setPage(1);
          }}
        />
      ) : null}
      <ScrollBox label={label} className={boxClassName}>
        <table className={tableClassName}>
          {caption}
          {head}
          <tbody id={bodyId} className={bodyClassName}>
            {sort ? sortedOrder(sort, rows.length).map((i) => rows[i]) : rows}
          </tbody>
        </table>
      </ScrollBox>{" "}
      <Pagination
        page={paged.page}
        pageCount={paged.pageCount}
        onPage={paged.setPage}
        total={rows.length}
        perPage={paged.perPage}
        noun={noun}
        label={`Pages of ${noun}`}
        scrollTo={top}
        per={paged.per}
        className="mt-4"
      />
    </div>
  );
}

/**
 * The rule that leaves one page of a list's children showing: `start` rows are skipped, `size` are shown. With
 * `phone`, the rows past that many are hidden under 640px too (the server's first page, before the screen is known).
 */
export function pageRule(id: string, start: number, size: number, phone: number | null): string {
  const before = start > 0 ? `#${id} > :nth-child(-n+${start}), ` : "";
  const rule = `${before}#${id} > :nth-child(n+${start + size + 1}) { display: none; }`;
  return phone !== null && phone < size
    ? `${rule} @media (max-width: 639px) { #${id} > :nth-child(n+${start + phone + 1}) { display: none; } }`
    : rule;
}
