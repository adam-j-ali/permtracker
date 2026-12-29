"use client";

import { useRef, useState, type ReactNode } from "react";

import { ChoiceRow } from "@/components/ui/choice-row";
import { Pagination, usePagedRows } from "@/components/ui/pagination";
import { ScrollBox } from "@/components/ui/scroll-box";
import { cn } from "@/lib/utils";

export interface TableGroup<Row> {
  /** The button that shows these columns on a phone. */
  label: string;
  columns: ReadonlyArray<{ label: string; of: (row: Row) => ReactNode }>;
}

/**
 * A table of more columns than a phone holds: there it shows one group of them at a time, picked by a button, so
 * nothing runs off the side. With the room for it, every column stands side by side. The rows come a page at a time.
 */
export function GroupedTable<Row extends { key: string }>({
  label,
  first,
  noun,
  groups,
  rows,
  nameOf,
}: {
  label: string;
  /** The first column's heading. */
  first: string;
  /** What the rows are, plural, for the pager: "weeks". */
  noun: string;
  groups: ReadonlyArray<TableGroup<Row>>;
  rows: readonly Row[];
  /** What a row is, in its first cell. */
  nameOf: (row: Row) => ReactNode;
}) {
  const [picked, setPicked] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const pg = usePagedRows(rows);
  const cells = groups.flatMap((g, at) => g.columns.map((c) => ({ ...c, shown: at === picked ? "" : "max-lg:hidden" })));
  return (
    <div ref={top} className="scroll-mt-24">
      <ChoiceRow
        label="Which figures"
        hideLabel
        options={groups.map((g, i) => ({ value: `${i}`, label: g.label }))}
        value={`${picked}`}
        onChange={(v) => setPicked(Number(v))}
        className="mb-3 lg:hidden"
        rowClassName="grid grid-cols-3 [&>button]:justify-center [&>button]:px-1 [&>button]:text-center [&>button]:text-sm [&>button]:leading-tight"
      />{" "}
      <ScrollBox label={label}>
        <table className="pin-first w-full border-collapse text-left text-sm lg:min-w-[56rem]">
          <thead>
            <tr className="border-b-2 border-border align-bottom">
              <th scope="col" className="py-2 pr-2 font-bold">
                {`${first} `}
              </th>
              {cells.map((c) => (
                <th key={c.label} scope="col" className={cn("py-2 pl-2 text-right font-bold", c.shown)}>
                  {`${c.label} `}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pg.shown.map((row) => (
              <tr key={row.key} className="border-b border-border/40">
                <th scope="row" className="py-2 pr-2 font-normal">
                  {nameOf(row)}{" "}
                </th>
                {cells.map((c) => (
                  <td key={c.label} className={cn("py-2 pl-2 text-right tabular-nums", c.shown)}>
                    {c.of(row)}{" "}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollBox>{" "}
      <Pagination
        page={pg.page}
        pageCount={pg.pageCount}
        onPage={pg.setPage}
        total={rows.length}
        perPage={pg.perPage}
        noun={noun}
        label={label}
        scrollTo={top}
        per={pg.per}
        className="mt-4"
      />
    </div>
  );
}
