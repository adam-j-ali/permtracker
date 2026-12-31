"use client";

import { useMemo, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { ListFilter } from "@/components/search/ListFilter";
import { PagedTable } from "@/components/ui/paged-table";
import { hasEveryWord } from "@/lib/fuzzy";

/** A crossing's row: where it is, what it answers to, and each lane's wait now as words and minutes. */
export interface CrossingRow {
  name: string;
  href: string;
  /** "Blaine, WA to Surrey": also what the search box reads. */
  place: string;
  border: string;
  car: Cell;
  walk: Cell;
  truck: Cell;
}

interface Cell {
  words: string;
  minutes: number | null;
  /** When CBP read it, on the crossing's clock. */
  at: string;
}

const inCell = (c: Cell) => (
  <>
    {c.words}{" "}
    {c.at ? <span className="block text-sm text-muted-foreground">{c.at}</span> : null}{" "}
  </>
);

/** Every land crossing, found by its name, town, state or the town across, with its waits now. */
export function CrossingList({ rows }: { rows: readonly CrossingRow[] }) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const found = useMemo(() => (q ? rows.filter((r) => hasEveryWord(q, [r.name, r.place, r.border])) : rows), [q, rows]);
  return (
    <div>
      <ListFilter label="Find a crossing" placeholder="Peace Arch or Tijuana" value={query} onChange={setQuery} found={found.length} total={rows.length} noun="crossings" />{" "}
      {found.length > 0 ? (
        <PagedTable
          key={q}
          label="Border wait times by crossing"
          className="mt-4"
          tableClassName="w-full text-left text-base"
          caption={<caption className="sr-only">The wait now at each land crossing, by lane{" "}</caption>}
          headClassName="border-b-2 border-border"
          noun="crossings"
          perPage={20}
          columns={[
            { label: "Crossing", className: "py-2 pr-3 font-bold", keys: found.map((r) => r.name) },
            { label: "Cars", className: "w-28 py-2 pr-3 font-bold", keys: found.map((r) => r.car.minutes), descending: true },
            { label: "On foot", className: "w-28 py-2 pr-3 font-bold", keys: found.map((r) => r.walk.minutes), descending: true, fold: true },
            { label: "Trucks", className: "w-28 py-2 font-bold", keys: found.map((r) => r.truck.minutes), descending: true, fold: true },
          ]}
          rows={found.map((r) => (
            <tr key={r.href} className="border-b border-border align-top">
              <th scope="row" className="py-1 pr-3 font-normal">
                <IntentLink href={r.href} prefetch={false} className="link inline-flex min-h-11 items-center font-semibold">
                  {r.name}
                </IntentLink>{" "}
                <span className="block pb-2 text-sm text-muted-foreground">{r.place}</span>{" "}
              </th>
              <td className="py-3 pr-3 tabular-nums">{inCell(r.car)}</td>
              <td className="hidden py-3 pr-3 tabular-nums sm:table-cell">{inCell(r.walk)}</td>
              <td className="hidden py-3 tabular-nums sm:table-cell">{inCell(r.truck)}</td>
            </tr>
          ))}
        />
      ) : null}
    </div>
  );
}
