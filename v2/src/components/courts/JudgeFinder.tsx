"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";

import { RecentSearchesField } from "@/components/search/RecentSearches";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { formText } from "@/lib/forms/formText";
import { hasEveryWord } from "@/lib/fuzzy";

/**
 * The judge finder at the top of /immigration-judges: a judge's name or a court in, the judges that match out, each
 * linking the judge's page. Every judge the page lists comes packed in the props ([name, slug, court]), so it answers
 * as someone types, with no request. The words live in the address (`?q=`), so a search can be shared.
 */

const MAX = 80;
const SHOWN = 8;

export type JudgeEntry = readonly [name: string, slug: string, court: string];

export function JudgeFinder({ judges, path }: { judges: readonly JudgeEntry[]; path: string }) {
  const params = useUrlSearchParams();
  const inputId = useId();
  const [text, setText] = useState(() => (params.get("q") ?? "").slice(0, MAX));
  const query = text.trim();
  const found = query.length >= 2 ? judges.filter((j) => hasEveryWord(query, [j[0], j[2]])) : [];

  useEffect(() => {
    const url = new URL(window.location.href);
    if (query.length >= 2) url.searchParams.set("q", query);
    else url.searchParams.delete("q");
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url.toString());
  }, [query]);

  return (
    <form
      role="search"
      className="object p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        setText(formText(e.currentTarget, "q", text));
      }}
    >
      <label htmlFor={inputId} className="font-heading text-xl font-bold leading-tight">
        A judge&apos;s name or a court
      </label>{" "}
      <RecentSearchesField record="filter" value={text} onRestore={(v) => setText(v)} className="mt-3 min-w-0">
        <input
          id={inputId}
          name="q"
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX))}
          maxLength={MAX}
          autoComplete="off"
          placeholder="A last name, or Houston"
          className="h-12 w-full min-w-0 border-2 border-input bg-card px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </RecentSearchesField>{" "}
      <div aria-live="polite">
        {query.length === 1 ? (
          <p role="status" className="mt-2 text-sm text-soft">
            Type at least two letters.
          </p>
        ) : null}{" "}
        {query.length >= 2 && found.length === 0 ? (
          <p className="mt-4 text-base text-soft">
            {`No judge or court in this year's list matches "${query}". Try the last name alone, or look through the list below.`}
          </p>
        ) : null}{" "}
        {found.length > 0 ? (
          <div className="mt-4">
            <p className="text-sm text-soft">
              {found.length > SHOWN ? `The first ${SHOWN} of ${found.length} judges that match` : `${found.length} ${found.length === 1 ? "judge matches" : "judges match"}`}
            </p>{" "}
            <ul className="mt-2 divide-y-2 divide-border border-y-2 border-border">
              {found.slice(0, SHOWN).map(([name, slug, court]) => (
                <li key={slug}>
                  {" "}
                  <Link href={`${path}/${slug}`} className="flex min-h-11 flex-col justify-center py-2 hover:bg-sage">
                    <span className="link font-semibold">{name}</span>{" "}
                    <span className="text-sm text-soft">{court}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </form>
  );
}
