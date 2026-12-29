"use client";

import { useMemo, useState, type ReactNode } from "react";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { plainText } from "@/components/data/MoreText";
import { ListFilter } from "@/components/search/ListFilter";
import { Pagination, usePagedRows } from "@/components/ui/pagination";
import { hasEveryWord } from "@/lib/fuzzy";

/**
 * A search box over a server-drawn list of bar rows. The list in the page (the children, every row of it) stays as it is
 * and steps aside while a search is on; the rows that match are drawn in the same shape, on the whole list's one scale,
 * a page at a time. A row is found by any part of its name, its second line or its `find` words.
 */
export function BarRowsSearch({
  rows,
  label,
  placeholder,
  noun,
  listLabel,
  children,
}: {
  /** Every row of the list the children draw, with any more words it's found by (a state's name). */
  rows: readonly (BarRow & { find?: string })[];
  /** What the box searches, as its visible name. */
  label: string;
  placeholder: string;
  /** Plural ("facilities"). */
  noun: string;
  /** What the matching rows show, for a screen reader. */
  listLabel: string;
  children: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const found = useMemo(
    () => (q ? rows.filter((r) => hasEveryWord(q, [`${plainText(r.label)} ${plainText(r.sub)} ${r.find ?? ""}`])) : []),
    [q, rows],
  );
  const max = useMemo(() => Math.max(0, ...rows.map((r) => r.value ?? 0)), [rows]);
  const pg = usePagedRows(found, { wide: 25, narrow: 10 });
  const search = (value: string) => {
    setQuery(value);
    pg.setPage(1);
  };

  return (
    <div>
      <ListFilter label={label} placeholder={placeholder} value={query} onChange={search} found={found.length} total={rows.length} noun={noun} className="mt-5 max-w-xl" />{" "}
      <div hidden={q !== ""}>{children}</div>
      {q && found.length > 0 ? (
        <>
          <BarRows inline rows={pg.shown} max={max} label={listLabel} className="mt-5" />{" "}
          <Pagination
            page={pg.page}
            pageCount={pg.pageCount}
            onPage={pg.setPage}
            total={found.length}
            perPage={pg.perPage}
            noun={noun}
            label={`Pages of matching ${noun}`}
            per={pg.per}
            className="mt-5"
          />
        </>
      ) : null}
    </div>
  );
}
