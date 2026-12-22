"use client";

import { useCallback, useEffect, useEffectEvent, useId, useMemo, useState, type ReactNode } from "react";

import { fetchOnce } from "@/lib/fetchOnce";
import { rankFuzzy } from "@/lib/fuzzy";
import { patchAddress } from "@/hooks/useUrlSearchParams";
import { AUDIENCES, type PolicyFacets, type PolicyItem } from "@/lib/policySearch";
import { shortDate } from "@convex/lib/months";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { keepWhole } from "@/components/ui/keep-whole";

export type { PolicyItem } from "@/lib/policySearch";

/** The page's documents, fetched at most once a visit; a failed fetch is forgotten, so the next try asks again. */
export const loadPolicyItems = fetchOnce("/policy-changes/search.json", (list: unknown): list is PolicyItem[] => Array.isArray(list));

export interface PolicyQuery {
  text: string;
  kind: string;
  year: string;
  openOnly: boolean;
  /** An `AUDIENCES` key, or "" for everyone. */
  who: string;
}

export function filterPolicy(items: readonly PolicyItem[], q: PolicyQuery): PolicyItem[] {
  const words = q.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(
    (i) =>
      (!q.kind || i.kind === q.kind) &&
      (!q.year || i.date.startsWith(q.year)) &&
      (!q.openOnly || i.commentsOpen) &&
      (!q.who || i.who.some((w) => w === q.who)) &&
      words.every((w) => i.text.includes(w)),
  );
}

// Every option's text ends in a space, INSIDE the option: a space between two
// options is a text node in a <select>, and without one the page's markup
// reads "AnyFinal rule" to anything that walks it. A browser strips an
// option's surrounding whitespace, so nothing shows.
const CONTROL =
  "mt-1 block w-full min-w-0 min-h-[44px] border-2 border-input bg-card px-3 text-base font-medium focus-visible:ring-2 focus-visible:ring-primary";
const LABEL = "block text-sm font-bold";
/** "2026-09-11" to "Sep 11, 2026"; anything else prints as given. */
const day = (iso: string) => shortDate(iso) ?? iso;

/**
 * Search every document on the page, the Register's and OFLC's, including
 * the years of announcements folded away below. With nothing typed or chosen
 * the page renders as it always has; a search replaces the lists with the
 * matches, every one linking to where it was published.
 */
export function PolicySearch({
  facets,
  load = loadPolicyItems,
  children,
}: {
  facets: PolicyFacets;
  /** Where the documents come from; tests pass their own. */
  load?: () => Promise<PolicyItem[]>;
  children: ReactNode;
}) {
  const id = useId();
  const [q, setQ] = useState<PolicyQuery>({ text: "", kind: "", year: "", openOnly: false, who: "" });
  const [wanted, setWanted] = useState(false);
  const [loaded, setLoaded] = useState<{ items: PolicyItem[] | null; failed: boolean }>({ items: null, failed: false });
  const { kinds, years, anyOpen } = facets;
  const active = q.text.trim() !== "" || q.kind !== "" || q.year !== "" || q.openOnly || q.who !== "";
  // Asked for at the first sign of use (a pointer over the box, a focus, a change), so the
  // documents are usually here by the time a word is typed.
  const want = useCallback(() => setWanted(true), []);
  useEffect(() => {
    if (!wanted || loaded.items || loaded.failed) return;
    let live = true;
    load().then(
      (items) => live && setLoaded({ items, failed: false }),
      () => live && setLoaded({ items: null, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [wanted, loaded.items, loaded.failed, load]);
  // The group picked is kept in the address (`who`), so the view can be shared and linked to.
  const restoreWho = useEffectEvent(() => {
    const who = new URLSearchParams(window.location.search).get("who") ?? "";
    if (!AUDIENCES.some((a) => a.key === who)) return;
    want();
    setQ((cur) => ({ ...cur, who }));
  });
  useEffect(() => restoreWho(), []);
  const items = useMemo(() => loaded.items ?? [], [loaded.items]);
  const ready = loaded.items !== null;
  const hits = useMemo(() => (active && ready ? filterPolicy(items, q) : []), [items, q, active, ready]);
  // No document holds every word: the closest titles instead, within the kind
  // and year chosen, so a misspelt word still finds the rule.
  const near = useMemo(() => {
    if (!active || !ready || hits.length > 0 || q.text.trim().length < 3) return [];
    const pool = filterPolicy(items, { ...q, text: "" });
    return rankFuzzy(q.text, pool, (i) => [i.title, i.agencies], { limit: 8 }).map((r) => r.item);
  }, [items, q, active, ready, hits.length]);
  const list = hits.length > 0 ? hits : near;

  return (
    <>
      <section
        className="mt-12 object p-4 sm:p-5"
        aria-label="Search the documents"
        onPointerEnter={want}
        onFocusCapture={want}
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 [&>*]:min-w-0">
          {/* Around the label, so the list under the box is never read as part of the box's name. */}
          <RecentSearchesField
            record="filter"
            value={q.text}
            onRestore={(text) => {
              want();
              setQ((cur) => ({ ...cur, text }));
            }}
            restoreFromUrl
            className="lg:col-span-2"
          >
            <label className="block" htmlFor={`${id}-q`}>
              <span className={LABEL}>Search every document</span>{" "}
              <input
                id={`${id}-q`}
                type="search"
                value={q.text}
                maxLength={120}
                autoComplete="off"
                placeholder="e.g. prevailing wage"
                onChange={(e) => {
                  want();
                  setQ({ ...q, text: e.target.value });
                }}
                className={CONTROL}
              />
            </label>
          </RecentSearchesField>{" "}
          <label className="block" htmlFor={`${id}-kind`}>
            <span className={LABEL}>Kind</span>{" "}
            <select id={`${id}-kind`} value={q.kind} onChange={(e) => setQ({ ...q, kind: e.target.value })} className={CONTROL}>
              <option value="">{"Any "}</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {`${k} `}
                </option>
              ))}
            </select>
          </label>{" "}
          <label className="block" htmlFor={`${id}-year`}>
            <span className={LABEL}>Year</span>{" "}
            <select id={`${id}-year`} value={q.year} onChange={(e) => setQ({ ...q, year: e.target.value })} className={CONTROL}>
              <option value="">{"Any "}</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {`${y} `}
                </option>
              ))}
            </select>
          </label>{" "}
          <label className="block" htmlFor={`${id}-who`}>
            <span className={LABEL}>Who it affects</span>{" "}
            <select
              id={`${id}-who`}
              value={q.who}
              onChange={(e) => {
                want();
                setQ({ ...q, who: e.target.value });
                patchAddress({ who: e.target.value || null });
              }}
              className={CONTROL}
            >
              <option value="">{"Anyone "}</option>
              {AUDIENCES.map((a) => (
                <option key={a.key} value={a.key}>
                  {`${a.label} `}
                </option>
              ))}
            </select>
          </label>
        </div>{" "}
        {q.who ? <p className="mt-2 text-sm text-muted-foreground">Grouped by the words each document uses, so some may be missed.</p> : null}{" "}
        {anyOpen ? (
          <label className="mt-3 flex min-h-[44px] items-center gap-3 text-base">
            <input
              type="checkbox"
              checked={q.openOnly}
              onChange={(e) => setQ({ ...q, openOnly: e.target.checked })}
              className="size-5 shrink-0 accent-foreground"
            />{" "}
            <span>Only documents open for comment today</span>
          </label>
        ) : null}
      </section>{" "}
      {active ? (
        <section className="mt-6">
          <p className="text-base text-soft" role="status">
            {loaded.failed ? (
              <>
                The documents couldn&apos;t be loaded just now.{" "}
                <button
                  type="button"
                  className="link min-h-[44px]"
                  onClick={() => setLoaded({ items: null, failed: false })}
                >
                  Try again
                </button>
              </>
            ) : !ready
              ? `Searching ${facets.count.toLocaleString("en-US")} documents\u2026`
              : hits.length > 0
              ? `${hits.length.toLocaleString("en-US")} of ${items.length.toLocaleString("en-US")} documents match, newest first.`
              : near.length > 0
                ? `No document holds \u201c${q.text.trim()}\u201d exactly. These are the closest.`
                : `None of the ${items.length.toLocaleString("en-US")} documents here match that.`}
          </p>{" "}
          {list.length > 0 ? (
            <ul className="mt-4 divide-y divide-border border-y-2 border-border">
              {list.map((i) => (
                <li key={i.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:gap-4">
                  <span className="shrink-0 font-mono text-sm text-muted-foreground sm:w-32">{day(i.date)}{" "}</span>{" "}
                  <span className="shrink-0 font-mono text-sm font-bold sm:w-32">{i.kind}{" "}</span>{" "}
                  <span className="min-w-0">
                    <a href={i.url} rel="noopener" target="_blank" className="link">
                      {keepWhole(i.title)}
                    </a>{" "}
                    {i.agencies ? <span className="block text-sm text-muted-foreground">{i.agencies}{" "}</span> : null}
                    {i.commentsOpen ? <span className="block text-sm font-bold">Open for comment{" "}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : (
        children
      )}
    </>
  );
}
