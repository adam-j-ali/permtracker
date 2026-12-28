"use client";

import { PagedTable } from "@/components/ui/paged-table";
import { Fragment, useId, useMemo, useState } from "react";

import { CLOCK_WORDS, VENUE_WORDS } from "@/components/forms/AdjournmentCodeSelect";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { hasEveryWord } from "@/lib/fuzzy";
import { LISTED_CODES, venueAsked } from "@convex/lib/asylumCourt";

const ROWS = LISTED_CODES.map((c) => ({
  code: c.code,
  name: c.name,
  effect: venueAsked(c.code) ? VENUE_WORDS : CLOCK_WORDS[c.effect],
}));
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** EOIR joins words with slashes ("respondent/attorney/representative"), which a phone has to break after. */
const breakable = (name: string) =>
  name.split("/").map((part, i) => (
    <Fragment key={i}>
      {i > 0 ? <>/<wbr /></> : null}
      {part}
    </Fragment>
  ));

/**
 * Every one of EOIR's adjournment codes and what it does to the work permit clock, found by any part of its code, its
 * name or its effect. Every row stays in the page and the pager hides the rest, so a search engine reads all of them.
 */
export function AdjournmentCodeFinder() {
  const id = useId();
  const [query, setQuery] = useState("");
  const q = query.trim();
  const found = useMemo(() => (q ? ROWS.filter((r) => hasEveryWord(q, [`${r.code} ${r.name} ${r.effect}`])) : ROWS), [q]);
  const search = (value: string) => {
    setQuery(value);
  };
  return (
    <div className="max-w-3xl">
      <RecentSearchesField record="filter" value={query} onRestore={search} className="max-w-xl">
        <label className="flex min-h-11 w-full items-center gap-2 border-2 border-input bg-card px-3 shadow-hard-sm focus-within:ring-2 focus-within:ring-ring">
          <span className="shrink-0 text-sm font-bold text-muted-foreground">Find a code</span>{" "}
          <input
            type="search"
            autoComplete="off"
            value={query}
            maxLength={80}
            onChange={(e) => search(e.target.value)}
            placeholder="9A, interpreter or stops"
            aria-describedby={`${id}-count`}
            className="min-h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </label>
      </RecentSearchesField>{" "}
      <p id={`${id}-count`} role="status" className="mt-2 text-sm text-muted-foreground">
        {q ? `${found.length} of ${ROWS.length} codes match` : `All ${ROWS.length} codes`}
      </p>{" "}
      {found.length > 0 ? (
        <PagedTable
          key={q}
          label="The adjournment codes"
          className="mt-4"
          tableClassName="w-full text-left text-base"
          caption={<caption className="sr-only">The immigration courts&apos; adjournment codes and what each does to the work permit clock{" "}</caption>}
          headClassName="border-b-2 border-border"
          noun="codes"
          columns={[
            { label: "Code", className: "w-10 py-2 pr-3 font-bold sm:w-16 sm:pr-4", keys: found.map((r) => r.code) },
            { label: "What the court calls it", className: "py-2 pr-4 font-bold", keys: found.map((r) => r.name) },
            { label: "Work permit clock", className: "w-28 py-2 font-bold sm:w-56", keys: found.map((r) => r.effect) },
          ]}
          rows={found.map((r) => (
            <tr key={r.code} className="border-b border-border align-top">
              <th scope="row" className="py-2 pr-3 font-bold tabular-nums sm:pr-4">{r.code}{" "}</th>
              <td className="py-2 pr-4">{breakable(r.name)}{" "}</td>
              <td className="py-2">{sentence(r.effect)}{" "}</td>
            </tr>
          ))}
        />
      ) : null}
    </div>
  );
}
