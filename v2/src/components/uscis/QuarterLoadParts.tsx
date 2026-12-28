import type { ReactNode } from "react";

import { PagedTable, type PagedColumn } from "@/components/ui/paged-table";

/** What the quarterly-file sections share: the empty pick and a plain table. */
export const NO_QUARTER = "USCIS's file ends no quarter in those months. Pick others.";

// Which columns a phone leaves out; the caller prints their figures under the row's name (FoldedFigures).
const PHONE = {
  /** Keeps the name and the first two figures. */
  two: "max-sm:[&_tr>*:nth-child(n+4)]:hidden max-sm:[&_tr>*]:align-top",
  /** Keeps the name and the last figure, a total. */
  total: "max-sm:[&_tr>*:nth-child(n+2):not(:last-child)]:hidden max-sm:[&_tr>*]:align-top",
};

/** A shorter table is read whole at a glance, so its headers don't sort. */
const SORT_FROM_ROWS = 8;

/**
 * `textColumns`: how many columns from the left hold words; the headings after them sit over numbers, at the right.
 * `keys`: one list a column (one value a row, in `rows` order), so a table of eight rows or more sorts by its headers.
 * The first column is the period or the name; `dates` says its keys are months.
 */
export function QuarterTable({
  label,
  head,
  rows,
  keys,
  dates = false,
  textColumns = 1,
  bodyId,
  phone,
}: {
  label: string;
  head: string[];
  rows: ReactNode[];
  keys?: readonly (readonly (string | number | null)[])[];
  dates?: boolean;
  textColumns?: number;
  bodyId?: string;
  phone?: keyof typeof PHONE;
}) {
  // Two or three columns fit the narrowest phone with every number in view; only a wider table scrolls.
  const narrow = head.length <= 3;
  const sorts = rows.length >= SORT_FROM_ROWS;
  const folded = (i: number) => (phone === "two" ? i >= 3 : phone === "total" ? i >= 1 && i < head.length - 1 : false);
  const columns: PagedColumn[] = head.map((h, i) => ({
    label: h,
    className: `px-2 py-2 text-sm font-bold sm:px-3 ${i >= textColumns ? "text-right" : ""} ${h.length > 16 ? (phone ? "sm:min-w-36" : "min-w-36") : ""}`,
    keys: sorts ? keys?.[i] : undefined,
    descending: i >= textColumns || (i === 0 && dates),
    date: i === 0 && dates,
    fold: folded(i),
  }));
  return (
    <PagedTable
      label={label}
      caption={<caption className="sr-only">{label}</caption>}
      columns={columns}
      headClassName="border-b-2 border-border"
      rows={rows}
      noun="rows"
      unpaged
      tableClassName={`w-full border-collapse text-left text-base ${phone ? `${narrow ? "" : "sm:min-w-[420px]"} ${PHONE[phone]}` : narrow ? "" : "min-w-[420px]"}`}
      bodyClassName="bg-card"
      bodyId={bodyId}
      boxClassName="border-2 border-border"
      className="mt-4"
    />
  );
}
