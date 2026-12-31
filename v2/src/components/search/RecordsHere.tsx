"use client";

import { useEffect, useId, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { IntentLink } from "@/components/ui/intent-link";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";

import { BOX_BUTTON, BOX_FIELD, BOX_INPUT, BOX_ROW } from "@/components/search/boxStyle";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { keepWhole } from "@/components/ui/keep-whole";
import { formText } from "@/lib/forms/formText";
import { searchRows, type RowFilters } from "@/lib/search/rowsHref";
import { cn } from "@/lib/utils";

const load = () => import("@/components/search/MasterSearch").then((m) => m.MasterSearch);
const MasterSearch = dynamic(load, {
  ssr: false,
  loading: () => (
    <p role="status" className="mt-4 text-base text-soft">
      Opening the search…
    </p>
  ),
});

/** The search `href` opens, with these words in its box. */
const withWords = (href: string, words: string): string => (words ? `${href}&${new URLSearchParams({ q: words })}` : href);

/**
 * The search of a page's own records, on the page: a box, and once it's used the whole search under it (every filter,
 * order, grouping, the bars by period and the download), narrowed to this one list. The search's code loads when the
 * box is first touched, so a reader who never searches doesn't carry it. Before the page's code loads, and with
 * scripts off, the form opens the same search on its own page.
 */
export function RecordsHere({
  set,
  filters = {},
  label,
  note,
  placeholder,
  starts = [],
  className,
}: {
  /** The list's key in the search (src/lib/search/recordSets.ts). */
  set: string;
  /** What the page narrows it to: its country's consulates, one way of counting. */
  filters?: RowFilters;
  label: string;
  note: string;
  placeholder: string;
  /** Searches one press away, each its own filters beside the page's. */
  starts?: readonly { label: string; filters: RowFilters }[];
  className?: string;
}) {
  const id = useId();
  const [opened, setOpened] = useState<string | null>(null);
  const [text, setText] = useState("");
  const answer = useRef<HTMLDivElement>(null);
  const href = searchRows(set, filters);
  // The box that was pressed is gone once the search stands in its place.
  useEffect(() => {
    if (opened !== null) answer.current?.focus({ preventScroll: true });
  }, [opened]);

  if (opened !== null) {
    return (
      <div ref={answer} tabIndex={-1} aria-label={label} role="group" className={cn("focus:outline-none", className)}>
        <MasterSearch own={opened.slice(opened.indexOf("?"))} label={label} note={note} examples={[placeholder]} inColumn />
      </div>
    );
  }
  return (
    <form
      role="search"
      method="get"
      action="/case-search"
      onSubmit={(e) => {
        e.preventDefault();
        setOpened(withWords(href, formText(e.currentTarget, "q", text).trim()));
      }}
      onFocus={() => void load()}
      onPointerEnter={() => void load()}
      className={cn("object p-4 sm:p-6", className)}
    >
      <label htmlFor={id} className="font-heading text-xl font-bold leading-tight">
        {keepWhole(label)}
      </label>{" "}
      <p id={`${id}-note`} className="mt-1 text-sm leading-relaxed text-soft">
        {keepWhole(note)}
      </p>{" "}
      {[...new URLSearchParams(href.slice(href.indexOf("?")))].map(([k, v]) => (
        <input key={`${k}=${v}`} type="hidden" name={k} value={v} />
      ))}
      <div className={cn(BOX_ROW, "mt-3")}>
        <RecentSearchesField
          record="submit"
          value={text}
          hrefFor={(q) => withWords(href, q)}
          onRestore={(q) => setOpened(withWords(href, q))}
          className={BOX_FIELD}
        >
          <input
            id={id}
            name="q"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={80}
            autoComplete="off"
            enterKeyHint="search"
            aria-describedby={`${id}-note`}
            placeholder={placeholder}
            className={BOX_INPUT}
          />
        </RecentSearchesField>{" "}
        <button type="submit" className={cn(BOX_BUTTON, "max-sm:w-14 max-sm:px-0")}>
          <MagnifyingGlassIcon aria-hidden="true" className="size-6" weight="bold" /> <span className="max-sm:sr-only">Search</span>
        </button>
      </div>{" "}
      {starts.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Or start from one of these">
          {starts.map((s) => {
            const to = searchRows(set, { ...filters, ...s.filters });
            return (
              <li key={s.label}>
                <IntentLink
                  href={to}
                  prefetch={false}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                    e.preventDefault();
                    setOpened(to);
                  }}
                  className="inline-flex min-h-11 items-center border-2 border-border bg-card px-3 text-sm hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {keepWhole(s.label)}
                </IntentLink>{" "}
              </li>
            );
          })}
        </ul>
      ) : null}
    </form>
  );
}
