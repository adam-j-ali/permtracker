"use client";

import { Fragment, useId, useRef, useState, type ReactNode } from "react";

import { ChoiceRow } from "@/components/ui/choice-row";
import { keepWhole } from "@/components/ui/keep-whole";
import { LIST_SIZE_OPTIONS, Pagination, useNarrowScreen, usePagedRows, useQueryString, writeQuery } from "@/components/ui/pagination";
import { PhoneSortBox, sortWords } from "@/components/ui/phone-table";
import { SortMark } from "@/components/ui/sort-mark";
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

/**
 * One column of a table that draws its own header: its words, and, when it sorts, one value a row. Every column whose
 * rows carry a value it can be ordered by gives `keys`, so the reader can sort on any of them.
 */
export interface PagedColumn {
  /** The header's words. */
  label: ReactNode;
  /** The header cell's class: its padding and alignment (`text-right` for a figure). */
  className?: string;
  /** One value a row, in the rows' own order; a row with null goes last either way. A column without keys doesn't sort. */
  keys?: readonly (string | number | null)[];
  /** Highest, latest or last in the alphabet first on the first press: figures and dates. */
  descending?: boolean;
  /** The column's name in the address, for a table that keeps its sort there (`sortParam`). */
  key?: string;
  /**
   * A phone has no room for it: its header leaves below `sm` and the Sort box takes over. The caller hides the cells
   * and prints their figures under the row's name (FoldedFigures).
   */
  fold?: boolean;
  /** The Sort box's words for it, where `label` isn't a plain string. */
  sortLabel?: string;
  /** Its keys are dates, so the Sort box says newest and oldest. */
  date?: boolean;
}

/** The sort a header press asks for: a column and its direction, or null for the rows as listed. */
export type HeaderSort = { index: number; desc: boolean } | null;

/**
 * A press on a header: a new column opens in its own direction, a second press turns it around, and a third goes
 * back to the rows as listed (the table's own order, often a ranking no column holds alone).
 */
export function nextHeaderSort(current: HeaderSort, index: number, columns: readonly PagedColumn[]): HeaderSort {
  const first = Boolean(columns[index]?.descending);
  if (!current || current.index !== index) return { index, desc: first };
  return current.desc === first ? { index, desc: !first } : null;
}

/**
 * The header sort of a table, in the table or, with `sortParam`, in the address (`?firms=pay&firms-dir=asc`), so a
 * reload, a shared link and Back keep it. A column needs its `key` to be named there; an address naming a column the
 * table doesn't have opens the rows as listed. `onChange` runs on each press (a pager going back to page 1).
 */
export function useHeaderSort(
  columns: readonly PagedColumn[] | undefined,
  sortParam: string | undefined,
  onChange?: () => void,
): { header: HeaderSort; press: (index: number) => void; pick: (next: HeaderSort) => void } {
  const [own, setOwn] = useState<HeaderSort>(null);
  const addressText = useQueryString();
  let header: HeaderSort = own;
  if (sortParam) {
    const p = new URLSearchParams(addressText);
    const index = (columns ?? []).findIndex((c) => c.keys && c.key && c.key === p.get(sortParam));
    const dir = p.get(`${sortParam}-dir`);
    header =
      index < 0 ? null : { index, desc: dir === "asc" ? false : dir === "desc" ? true : Boolean(columns![index]!.descending) };
  }
  const pick = (next: HeaderSort) => {
    if (!columns) return;
    onChange?.();
    if (!sortParam) {
      setOwn(next);
      return;
    }
    const col = next ? columns[next.index] : undefined;
    writeQuery({
      [sortParam]: col?.key ?? null,
      [`${sortParam}-dir`]: next && col && next.desc !== Boolean(col.descending) ? (next.desc ? "desc" : "asc") : null,
    });
  };
  const press = (index: number) => {
    if (columns) pick(nextHeaderSort(header, index, columns));
  };
  return { header, press, pick };
}

/** The phone's Sort box for a table drawn from `columns`: every column that sorts, both ways, and the listed order. */
export function ColumnsSortBox({
  columns,
  header,
  onPick,
  className,
}: {
  columns: readonly PagedColumn[];
  header: HeaderSort;
  onPick: (next: HeaderSort) => void;
  className?: string;
}) {
  const options = columns.flatMap((c, i) => {
    if (!c.keys) return [];
    const label = c.sortLabel ?? (typeof c.label === "string" ? c.label : (c.key ?? ""));
    const kind = c.date ? "date" : c.keys.some((k) => typeof k === "number") ? "number" : "text";
    const first = Boolean(c.descending);
    return [first, !first].map((desc) => ({ value: `${i}:${desc ? "desc" : "asc"}`, words: sortWords(label, desc, kind) }));
  });
  // A short table's headers don't sort: a box holding "As listed" alone would change nothing.
  if (options.length === 0) return null;
  return (
    <PhoneSortBox
      className={className}
      value={header ? `${header.index}:${header.desc ? "desc" : "asc"}` : AS_LISTED}
      onChange={(value) => {
        const [index, dir] = value.split(":");
        onPick(value === AS_LISTED ? null : { index: Number(index), desc: dir === "desc" });
      }}
      options={[{ value: AS_LISTED, words: "As listed" }, ...options]}
    />
  );
}

/**
 * A table's header row, drawn from its columns: a column with keys is a button that sorts on a press, and its header
 * cell carries `aria-sort`, which a screen reader announces; a 44px target, and a caret that shows the direction.
 */
export function ColumnsHead({
  columns,
  header,
  onPress,
  className,
}: {
  columns: readonly PagedColumn[];
  header: HeaderSort;
  onPress: (index: number) => void;
  className?: string;
}) {
  return (
    <thead className={className}>
      <tr>
        {columns.map((c, i) => {
          const on = header?.index === i;
          return (
            <Fragment key={c.key ?? i}>
              <th
                scope="col"
                aria-sort={c.keys ? (on ? (header.desc ? "descending" : "ascending") : "none") : undefined}
                className={c.fold ? cn(c.className, "hidden sm:table-cell") : c.className}
              >
                {c.keys ? (
                  <button
                    type="button"
                    onClick={() => onPress(i)}
                    className={cn(
                      "inline-flex min-h-11 min-w-11 items-center gap-1 text-left font-[inherit] underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-primary",
                      on && "underline",
                    )}
                  >
                    {keepWhole(c.label)}
                    <SortMark dir={on ? (header.desc ? "desc" : "asc") : null} />
                  </button>
                ) : (
                  keepWhole(c.label)
                )}{" "}
              </th>
            </Fragment>
          );
        })}
      </tr>
    </thead>
  );
}

export function PagedTable({
  label,
  caption,
  head,
  columns,
  headClassName,
  sortParam,
  rows,
  pinned,
  foot,
  noun,
  pagerLabel,
  sorts,
  drawPageOnly,
  unpaged,
  perPage,
  phonePerPage,
  tableClassName,
  bodyClassName,
  bodyId: givenBodyId,
  boxClassName,
  className,
}: {
  /** What the scrolling box holds, read out when it takes focus. */
  label: string;
  caption?: ReactNode;
  /** The `<thead>`, for a table that draws its own; `columns` draws one with a sort on every column that has keys. */
  head?: ReactNode;
  /** The header, drawn here: each column with keys sorts on a press of its name (a button, with `aria-sort`). */
  columns?: readonly PagedColumn[];
  /** The `<thead>`'s class, with `columns`. */
  headClassName?: string;
  /**
   * Keep the header sort in the address under this name (`?firms=pay&firms-dir=asc`), so a reload, a shared link and
   * Back keep it. Each column needs its `key`. Left out, the sort lives in the table.
   */
  sortParam?: string;
  /** One `<tr>` a row, each with its key. */
  rows: ReactNode[];
  /** Rows above the list (a total over every row): always shown, never sorted and never paged away. */
  pinned?: ReactNode;
  /** The same below the list: a total that reads last. */
  foot?: ReactNode;
  /** The pager's name where a page has several lists of the same things ("Pages of <pagerLabel>"). */
  pagerLabel?: string;
  /** What a row is, plural ("law firms"), for "26 to 50 of 75 law firms". */
  noun: string;
  /**
   * Up to three orders the reader can pick above the table, beside "As listed", for a table with its own `head`. The
   * rows themselves are reordered, never copied or re-wrapped, so rows drawn on the server keep everything in them.
   */
  sorts?: readonly TableSort[];
  /**
   * Draw the page shown and no other row, for a long table of facts the browser already holds (a client component's
   * rows), where drawing them all weighs the page down. Leave it out where an off-page row holds a link to be found.
   */
  drawPageOnly?: boolean;
  /** Every row at once and no pager, for a short table where a row's own note travels with it (one entry, two `<tr>`s). */
  unpaged?: boolean;
  /** Rows a page on a wide screen until the reader picks a size, for a short table above other things (25 otherwise). */
  perPage?: number;
  /** Rows a page on a phone until the reader picks a size (10 otherwise), for rows several lines tall there. */
  phonePerPage?: number;
  tableClassName?: string;
  /** The `<tbody>`'s own class (a monospace body, say). */
  bodyClassName?: string;
  /** The `<tbody>`'s id, for an outside pager (ListPages) on an `unpaged` table; drawn here otherwise. */
  bodyId?: string;
  boxClassName?: string;
  className?: string;
}) {
  const top = useRef<HTMLDivElement>(null);
  const ownBodyId = `paged-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const bodyId = givenBodyId ?? ownBodyId;
  const narrowScreen = useNarrowScreen();
  const paged = usePagedRows(rows, {
    wide: perPage,
    narrow: phonePerPage,
    options: phonePerPage ? [...new Set([phonePerPage, ...LIST_SIZE_OPTIONS])].sort((a, b) => a - b) : undefined,
  });
  // A size only a phone has is offered on a phone alone: a wide screen's choices stay as they were.
  const phoneOnly = LIST_SIZE_OPTIONS.some((n) => n === phonePerPage) ? undefined : phonePerPage;
  const offered = narrowScreen ? paged.per.options : paged.per.options.filter((n) => n !== phoneOnly);
  const [picked, setPicked] = useState(AS_LISTED);
  const choices = columns ? [] : (sorts ?? []).slice(0, 3);
  const chosen = choices.find((c) => c.label === picked) ?? null;

  // THE HEADER SORT, in the table or in the address.
  const { header, press: pressHeader, pick } = useHeaderSort(columns, sortParam, () => paged.setPage(1));
  const headerKeys = header && columns ? columns[header.index]?.keys : undefined;
  const sort: TableSort | null = headerKeys ? { label: "", keys: headerKeys, descending: header?.desc } : chosen;

  const ordered = sort ? sortedOrder(sort, rows.length).map((i) => rows[i]) : rows;
  const skipped = drawPageOnly ? 0 : paged.start;

  return (
    <div ref={top} className={cn("scroll-mt-24", className)}>
      {unpaged ? null : (
        <style dangerouslySetInnerHTML={{ __html: pageRule(bodyId, skipped, paged.perPage, paged.page === 1 && !paged.picked ? paged.narrow : null) }} />
      )}
      {choices.length > 0 ? (
        <ChoiceRow
          className="mb-3 flex flex-wrap items-center gap-2"
          label="Sort by"
          labelClassName="text-sm font-bold"
          rowClassName="mt-0"
          options={[{ value: AS_LISTED, label: "As listed" }, ...choices.map((c) => ({ value: c.label, label: c.label }))]}
          value={chosen ? chosen.label : AS_LISTED}
          onChange={(v) => {
            setPicked(v);
            paged.setPage(1);
          }}
        />
      ) : null}
      {columns?.some((c) => c.fold) ? <ColumnsSortBox columns={columns} header={header} onPick={pick} className="mb-3" /> : null}{" "}
      <ScrollBox cue label={label} className={boxClassName}>
        <table className={tableClassName}>
          {caption}
          {columns ? (
            <ColumnsHead columns={columns} header={header} onPress={pressHeader} className={headClassName} />
          ) : (
            head
          )}
          {pinned ? <tbody className={bodyClassName}>{pinned}</tbody> : null}
          <tbody id={bodyId} className={bodyClassName}>
            {drawPageOnly ? ordered.slice(paged.start, paged.start + paged.perPage) : ordered}
          </tbody>
          {foot ? <tfoot className={bodyClassName}>{foot}</tfoot> : null}
        </table>
      </ScrollBox>{" "}
      {unpaged ? null : (
        <Pagination
          page={paged.page}
          pageCount={paged.pageCount}
          onPage={paged.setPage}
          total={rows.length}
          perPage={paged.perPage}
          noun={noun}
          label={`Pages of ${pagerLabel ?? noun}`}
          scrollTo={top}
          per={{ ...paged.per, options: offered }}
          className="mt-4"
        />
      )}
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
