"use client";

import { Fragment, useMemo, useRef, type ReactNode } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { ColumnsHead, ColumnsSortBox, sortedOrder, useHeaderSort, type PagedColumn } from "@/components/ui/paged-table";
import { FoldedFigures } from "@/components/ui/phone-table";
import { Pagination, usePagedRows, useQueryString, writeQuery } from "@/components/ui/pagination";
import { ScrollBox } from "@/components/ui/scroll-box";
import { cn } from "@/lib/utils";
import { MONTH_ABBR } from "@convex/lib/months";
import { FIELD_BOX } from "@/lib/fieldBox";

/**
 * Every case people reported at an office, a page at a time: 25 rows on a wide screen, 10 on a phone, with the pager
 * and the rows-per-page choice under it, a sort on every column and a filter on the columns a reader narrows by.
 *
 * WHY NOT `PagedTable`. That keeps every row in the page and hides the rest with a style rule, which suits a list of a
 * hundred. The National Benefits Center holds over 1,500 reported cases, and drawn whole they were 3.49 MB of HTML on
 * Nov 20 2026 (each row twice: the HTML, and the data the browser hydrates from), past the 2 MB Googlebot reads. Here
 * each case arrives as its cells' text, and only the page on screen is drawn; the rows hold no links, so nothing a
 * crawler follows is lost.
 *
 * EVERY CASE IS SORTED AND FILTERED, never the page on screen: the browser holds every case's cells. A date column
 * sorts by the day its cells print ("Mar 4, 2023"), and a cell that prints no day ("Not given", "Not yet", "Current")
 * goes last either way. The sort and the filters live in the address under `param`, so a link keeps them.
 */
export interface CaseColumn {
  /** The column's name in the address. */
  key: string;
  label: ReactNode;
  /** How the column sorts: by its words, or by the day its cells print. */
  sort: "text" | "date";
  /** Newest or last first on the first press. */
  descending?: boolean;
  /** Offer a filter on this column's values (a category, a country). */
  filter?: string;
  /** A phone has no room for it: it prints under the first column there, and the Sort box sorts by it. */
  fold?: boolean;
  /** Its name in words, for the Sort box and the folded line, where `label` isn't a plain string. */
  sortLabel?: string;
}

const DAY_CELL = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/;

/** "Mar 4, 2023" back to "2023-03-04", the inverse of shortDate; null for a cell that prints no day. */
export function cellDay(cell: string): string | null {
  const m = DAY_CELL.exec(cell);
  const month = m ? MONTH_ABBR.indexOf(m[1] as (typeof MONTH_ABBR)[number]) : -1;
  if (!m || month < 0) return null;
  return `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[2]!.padStart(2, "0")}`;
}

const SELECT =
  `w-full ${FIELD_BOX}`;

export function OfficeCaseTable({
  label,
  columns,
  rows,
  noun,
  cellClassName,
  headClassName,
  thClassName,
  param = "cases",
}: {
  /** What the scrolling box holds, read out when it takes focus. */
  label: string;
  columns: readonly CaseColumn[];
  /** One case a row, its cells' text in the columns' order. */
  rows: readonly (readonly string[])[];
  /** What a row is, plural, for "26 to 50 of 1,568 cases". */
  noun: string;
  cellClassName: string;
  headClassName?: string;
  thClassName: string;
  /** The word the table's sort and filters go under in the address. */
  param?: string;
}) {
  const top = useRef<HTMLDivElement>(null);
  const address = new URLSearchParams(useQueryString());
  const filterParam = (key: string) => `${param}-${key}`;
  const picked = columns.map((c) => (c.filter ? (address.get(filterParam(c.key)) ?? "") : ""));
  const pickedSig = picked.join("\u0000");

  // Each filter's values across every case, A to Z.
  const options = useMemo(
    () =>
      columns.map((c, j) => (c.filter ? [...new Set(rows.map((r) => r[j] ?? ""))].filter(Boolean).sort((a, b) => a.localeCompare(b)) : [])),
    [columns, rows],
  );
  const kept = useMemo(() => {
    const want = pickedSig.split("\u0000");
    return rows.filter((r) => want.every((v, j) => !v || r[j] === v));
  }, [rows, pickedSig]);

  const sortColumns: PagedColumn[] = useMemo(
    () =>
      columns.map((c, j) => ({
        key: c.key,
        label: c.label,
        className: thClassName,
        descending: c.descending,
        fold: c.fold,
        sortLabel: c.sortLabel,
        date: c.sort === "date",
        keys: kept.map((r) => (c.sort === "date" ? cellDay(r[j] ?? "") : (r[j] ?? null))),
      })),
    [columns, kept, thClassName],
  );
  const paged = usePagedRows(kept);
  const { header, press, pick } = useHeaderSort(sortColumns, param, () => paged.setPage(1));
  const sortKeys = header ? sortColumns[header.index]?.keys : undefined;
  const ordered = sortKeys
    ? sortedOrder({ label: "", keys: sortKeys, descending: header?.desc }, kept.length).map((i) => kept[i]!)
    : kept;
  const shown = ordered.slice(paged.start, paged.start + paged.perPage);
  const filters = columns.map((c, j) => ({ c, j })).filter(({ c }) => c.filter);
  const folded = columns.map((c, j) => ({ c, j })).filter(({ c }) => c.fold);

  return (
    <div ref={top} className="mt-4 scroll-mt-24">
      {filters.length > 0 ? (
        <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
          {filters.map(({ c, j }) => (
            <Fragment key={c.key}>
              <label className="flex flex-col gap-1 text-sm font-bold">
                {keepWhole(c.filter!)}{" "}
                <select
                  value={picked[j]}
                  onChange={(e) => {
                    paged.setPage(1);
                    writeQuery({ [filterParam(c.key)]: e.target.value || null });
                  }}
                  className={SELECT}
                >
                  <option value="">{"All "}</option>
                  {options[j]!.map((o) => (
                    <option key={o} value={o}>{`${o} `}</option>
                  ))}
                </select>
              </label>{" "}
            </Fragment>
          ))}
        </div>
      ) : null}
      {folded.length ? <ColumnsSortBox columns={sortColumns} header={header} onPick={pick} className="mb-3" /> : null}{" "}
      {kept.length < rows.length ? (
        <p role="status" className="mb-2 text-sm text-muted-foreground">
          {`${kept.length.toLocaleString("en-US")} of ${rows.length.toLocaleString("en-US")} ${noun} match`}
        </p>
      ) : null}
      <ScrollBox label={label}>
        <table data-table="every-case">
          <ColumnsHead columns={sortColumns} header={header} onPress={press} className={headClassName} />
          <tbody>
            {shown.map((cells, i) => (
              <tr key={paged.start + i} className={cn("border-b border-border", paged.hide(i))}>
                {cells.map((cell, j) => (
                  <td
                    key={j}
                    className={cn(
                      cellClassName,
                      // The end columns hold the longest words (the kind of case, where it was reported), so they wrap.
                      "first:whitespace-normal last:whitespace-normal",
                      columns[j]?.fold && "hidden sm:table-cell",
                      folded.length > 0 && "max-sm:align-top",
                      // The first column holds the folded lines, so it takes the spare width and may wrap.
                      folded.length > 0 && j === 0 && "max-sm:w-full max-sm:whitespace-normal",
                    )}
                  >
                    {keepWhole(cell)}{" "}
                    {folded.length > 0 && j === 0 ? (
                      // A detail nobody gave isn't a line of its own on a phone.
                      <FoldedFigures
                        items={folded.map(({ c, j: at }) => ({
                          key: c.key,
                          label: c.sortLabel ?? String(c.label),
                          value: cells[at] === "Not given" ? null : keepWhole(cells[at]),
                        }))}
                      />
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
            {kept.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-6 text-center text-muted-foreground">
                  No reported case matches those filters.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </ScrollBox>{" "}
      <Pagination
        page={paged.page}
        pageCount={paged.pageCount}
        onPage={paged.setPage}
        total={kept.length}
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
