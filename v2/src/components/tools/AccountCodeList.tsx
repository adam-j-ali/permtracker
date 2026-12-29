"use client";

import { useId, useMemo, useRef, useState } from "react";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";

import { DidYouMean } from "@/components/search/DidYouMean";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { clampPage, Pagination, usePageParam, usePerPage, useQueryParam, writeQuery } from "@/components/ui/pagination";
import { AccountCodeReading } from "@/components/uscis/AccountCodeReading";
import { NextCodeLine } from "@/components/uscis/NextCodeLine";
import { keepWhole } from "@/components/ui/keep-whole";
import { rankFuzzy } from "@/lib/fuzzy";
import { NOT_LISTED, OBSERVED_CODES, SOURCE_WORDS, searchCodes, type CodeSource } from "@/lib/uscis/accountCodes";
import { FIELD_BOX } from "@/lib/fieldBox";

const SEEN = new Set<string>(OBSERVED_CODES);
/** The address keys: the search (`?code=FTA1` opens on that code) and the list's page. */
const CODE_KEY = "code";
const PAGE_KEY = "codes-page";

/** A row's tag: USCIS's words, and whether people's own updates show the code. */
function tag(source: CodeSource, seen: boolean): string {
  if (source === "uscis") return seen ? `${SOURCE_WORDS.uscis}, seen in people's updates` : SOURCE_WORDS.uscis;
  return "Seen in people's updates";
}

/**
 * Every code a USCIS account can show, with what it means: a search box over the code and its words, then the list,
 * the codes seen in people's own updates first. Every row stays in the page, the ones off this page hidden, so each
 * code's meaning is in the HTML a search engine reads; the pager and the rows-per-page choice are the shared ones.
 */
export function AccountCodeList() {
  const uid = useId();
  const top = useRef<HTMLDivElement>(null);
  const [fromUrl] = useQueryParam(CODE_KEY);
  const [typed, setTyped] = useState<string | null>(null);
  const query = typed ?? fromUrl;
  const [pageParam, setPage] = usePageParam(PAGE_KEY);
  const per = usePerPage({ wide: 25, narrow: 10, key: "codes-per", pageKey: PAGE_KEY });

  const found = useMemo(() => searchCodes(query), [query]);
  const pageCount = Math.max(1, Math.ceil(found.length / per.per));
  const page = clampPage(pageParam, pageCount);
  const start = (page - 1) * per.per;
  const total = useMemo(() => searchCodes("").length, []);
  // A miss offers the closest codes by spelling (FTAO for FTA0), from the site's one fuzzy matcher.
  const near = useMemo(
    () =>
      query.trim() !== "" && found.length === 0
        ? rankFuzzy(query.trim(), searchCodes(""), (c) => [c.code, c.short], { limit: 4 })
        : [],
    [query, found.length],
  );

  const search = (v: string) => {
    setTyped(v);
    writeQuery({ [CODE_KEY]: v.trim() || null, [PAGE_KEY]: null }, { replace: true });
  };

  return (
    <div ref={top} className="scroll-mt-28">
      <label htmlFor={`${uid}-q`} className="block text-base font-semibold">
        A code from your account, or a word
      </label>{" "}
      <RecentSearchesField record="filter" field={CODE_KEY} value={query} onRestore={search} className="mt-2 max-w-md">
        <div className="relative">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            id={`${uid}-q`}
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
            maxLength={40}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="FTA0"
            aria-describedby={`${uid}-count`}
            className={`w-full pl-10 pr-3 font-mono ${FIELD_BOX}`}
          />
        </div>
      </RecentSearchesField>{" "}
      <p id={`${uid}-count`} role="status" className="mt-2 text-sm text-muted-foreground">
        {query.trim() === ""
          ? `${total.toLocaleString("en-US")} codes. The ones people see most come first.`
          : found.length === 0
            ? `${query.trim().toUpperCase()}: ${NOT_LISTED.toLowerCase()}. Check the letters and digits, since O and 0 look alike.`
            : `${found.length.toLocaleString("en-US")} ${found.length === 1 ? "code matches" : "codes match"}.`}
      </p>{" "}
      {near.length ? (
        <DidYouMean
          className="mt-3"
          suggestions={near.map(({ item }) => ({ label: item.code, note: item.short, onPick: () => search(item.code) }))}
        />
      ) : null}{" "}

      <dl className="mt-4 grid grid-cols-1 border-t-2 border-border [&>*]:min-w-0">
        {/* Every match is drawn, the ones off this page hidden: the server draws every code, with no search. */}
        {found.map((c, i) => {
          const visible = i >= start && i < start + per.per;
          const phone = visible ? per.narrowHidden(i - start) : undefined;
          return (
            <div
              key={c.code}
              hidden={!visible}
              className={`grid grid-cols-1 gap-1 border-b border-border/60 py-3 sm:grid-cols-[7rem_1fr] sm:gap-4 [&>*]:min-w-0 ${phone ?? ""}`}
            >
              <dt className="font-mono text-lg font-bold">{c.code} </dt>{" "}
              <dd className="m-0 text-base leading-relaxed">
                <p className="m-0 font-semibold">
                  {keepWhole(c.short)}{" "}
                  {/* An "ours" or "unsaid" meaning already says so in its own words. */}
                  <span className="ml-1 inline-block border border-border px-1.5 text-sm font-normal text-muted-foreground">
                    {tag(c.source, SEEN.has(c.code))}
                  </span>
                </p>{" "}
                <div className="mt-1 text-soft">
                  <AccountCodeReading info={c} />
                </div>{" "}
                <NextCodeLine form="I-485" code={c.code} className="mt-3" />
              </dd>
            </div>
          );
        })}
      </dl>{" "}

      {found.length > 0 ? (
        <Pagination
          page={page}
          pageCount={pageCount}
          onPage={setPage}
          total={found.length}
          perPage={per.per}
          per={per}
          noun={query.trim() ? `codes matching "${query.trim()}"` : "codes"}
          label="Pages of codes"
          scrollTo={top}
          className="mt-6"
        />
      ) : null}
    </div>
  );
}
