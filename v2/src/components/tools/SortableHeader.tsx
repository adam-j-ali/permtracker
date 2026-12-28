"use client";

import { Fragment } from "react";

import type { SortColumn, SortState } from "@/lib/tableSort";
import { SortMark } from "@/components/ui/sort-mark";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhoneSortBox, sortWords } from "@/components/ui/phone-table";

/**
 * A phone's Sort box beside a SortableHeader with folded columns. It asks through the same `onSort` a header press
 * does, so it offers each column in its own first direction, and the sorted column's other one.
 */
export function SortableSortBox<T>({ columns, sort, onSort, className }: { columns: SortColumn<T>[]; sort: SortState; onSort: (key: string) => void; className?: string }) {
  const words = (c: SortColumn<T>, desc: boolean) => sortWords(c.label, desc, /^(seen|filed|decided)$/.test(c.key) ? "date" : c.numeric || c.key === "wage" ? "number" : "text");
  const options = columns.flatMap((c) => {
    const first = Boolean(c.descFirst);
    if (c.key !== sort.key) return [{ value: c.key, words: words(c, first) }];
    return [sort.dir === -1, sort.dir !== -1].map((desc, i) => ({ value: i ? `${c.key}:flip` : c.key, words: words(c, desc) }));
  });
  return (
    <PhoneSortBox
      className={className}
      value={sort.key}
      onChange={(value) => onSort(value.replace(":flip", ""))}
      options={options}
    />
  );
}

/**
 * The header row of a sortable table, on this site's inverted header bar.
 *
 * NOT `text-primary` FOR THE ACTIVE OR HOVER STATE. The bar is `bg-foreground`,
 * which is near-black in light and near-WHITE in dark, while the brand lime
 * holds still at #2ecc40 - so a lime label measures about 2:1 in dark mode.
 * Underline and the caret are the emphasis that survives the flip. This is the
 * same defect the ink card on /tools already carries a comment about.
 *
 * `aria-sort` goes on the `th`, not the button: a screen reader announces the
 * column's state from the header cell.
 *
 * `disabled` exists for a caller whose rows are still a TRUNCATED sample.
 * Sorting a slice puts a confident-looking order over data the reader cannot
 * see the rest of, so the change feed turns the headers off until the whole
 * day has landed rather than reordering the first page of it.
 */
export function SortableHeader<T>({
  columns,
  sort,
  onSort,
  leading,
  disabled = false,
}: {
  columns: SortColumn<T>[];
  sort: SortState;
  onSort: (key: string) => void;
  /** Columns rendered before the sortable ones, e.g. the case number. */
  leading?: string[];
  /** Turn sorting off while the rows on screen are only part of the set. */
  disabled?: boolean;
}) {
  return (
    <thead className="dark border-b border-black bg-[#141414] text-foreground">
      <tr>
        {(leading ?? []).map((h) => (
          <Fragment key={h}>
            <th
              scope="col"
              className="whitespace-nowrap px-3 py-3 text-sm font-bold"
            >
              {h}{" "}
            </th>
          </Fragment>
        ))}
        {columns.map((c) => {
          const active = sort.key === c.key;
          return (
            <Fragment key={c.key}>
              <th
                scope="col"
                aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                className={"p-0 text-sm font-bold " + (c.fold === "always" ? "hidden " : c.fold === "narrow" ? "max-[359px]:hidden " : c.fold === "tablet" ? "max-xl:hidden " : c.fold ? "max-sm:hidden " : "") + (c.numeric ? "align-bottom" : "whitespace-nowrap")}
              >
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onSort(c.key)}
                  className={
                    "flex min-h-[44px] w-full items-center gap-1 px-3 py-3 max-sm:px-2 underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:no-underline disabled:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary " +
                    (c.numeric ? "flex-row-reverse text-right " : "text-left ") +
                    (active ? "underline" : "")
                  }
                >
                  <span className="[overflow-wrap:normal] [word-break:normal]">{keepWhole(c.label)}</span>
                  <SortMark dir={active ? (sort.dir === 1 ? "asc" : "desc") : null} />
                </button>{" "}
            </th>
            </Fragment>
          );
        })}
      </tr>
    </thead>
  );
}
