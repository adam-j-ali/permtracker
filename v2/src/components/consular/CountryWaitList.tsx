"use client";

import { useMemo, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { ListFilter } from "@/components/search/ListFilter";
import { PagedTable } from "@/components/ui/paged-table";
import { hasEveryWord } from "@/lib/fuzzy";

/** A country's row: where its page is, and the shortest wait for a visitor and a work visa among its consulates. */
export interface CountryWaitRow {
  country: string;
  href: string;
  posts: number;
  visitor: { words: string; days: number | null };
  work: { words: string; days: number | null };
}

/** Every country State's table has a consulate in, searchable, a page at a time, each linking its own page. */
export function CountryWaitList({ rows }: { rows: readonly CountryWaitRow[] }) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const found = useMemo(() => (q ? rows.filter((r) => hasEveryWord(q, [r.country])) : rows), [q, rows]);
  return (
    <div>
      <ListFilter label="Find a country" placeholder="India or Mexico" value={query} onChange={setQuery} found={found.length} total={rows.length} noun="countries" />{" "}
      {found.length > 0 ? (
        <PagedTable
          key={q}
          label="Visa wait times by country"
          className="mt-4"
          tableClassName="w-full text-left text-base"
          caption={<caption className="sr-only">The shortest visitor and work visa interview wait in each country{" "}</caption>}
          headClassName="border-b-2 border-border"
          noun="countries"
          perPage={20}
          columns={[
            { label: "Country", className: "py-2 pr-3 font-bold", keys: found.map((r) => r.country) },
            { label: "Consulates", className: "w-32 py-2 pr-3 font-bold", keys: found.map((r) => r.posts), descending: true, fold: true },
            { label: "Visitor", className: "w-36 py-2 pr-3 font-bold", keys: found.map((r) => r.visitor.days), descending: true },
            { label: "Work visa", className: "w-36 py-2 font-bold", keys: found.map((r) => r.work.days), descending: true },
          ]}
          rows={found.map((r) => (
            <tr key={r.country} className="border-b border-border align-top">
              <th scope="row" className="py-1 pr-3 font-normal">
                <IntentLink href={r.href} prefetch={false} className="link inline-flex min-h-11 items-center font-semibold">
                  {r.country}
                </IntentLink>{" "}
              </th>
              <td className="hidden py-3 pr-3 tabular-nums sm:table-cell">{r.posts}{" "}</td>
              <td className="py-3 pr-3 tabular-nums">{r.visitor.words}{" "}</td>
              <td className="py-3 tabular-nums">{r.work.words}{" "}</td>
            </tr>
          ))}
        />
      ) : null}
    </div>
  );
}
