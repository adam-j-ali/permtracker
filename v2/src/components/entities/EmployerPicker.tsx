"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";

import type { EntityRow, LiveEmployerHit } from "@/lib/entityPayload";
import { DidYouMean, useNameSuggestions } from "@/components/search/DidYouMean";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { searchEntities } from "@/lib/fetchEntities";
import { hrefWithSearch, recordSearch } from "@/lib/search/recentSearches";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";

/**
 * One employer, picked by name: the site's employer picker. A box searches the employer index (the route the
 * employer list uses) as someone types, and a picked row hands its slug and name to the page. The compare page's two
 * boxes and the under-review page's hold check both use it.
 *
 * THE LIVE HALF. The same search also answers with employers DOL's live record holds and no published file does yet
 * (pending filings only). A page whose question is about pending cases lists them too (`withLive`); the compare page
 * draws only published sponsors and leaves them out.
 *
 * RECENT SEARCHES. With `recentField`, the empty box offers this visitor's recent picks, kept in this browser only,
 * and a pick is kept as this page's address with `?<field>=<name>`, so it reopens here: the box fills with the name,
 * searches, and picks the row whose name matches it exactly. The compare page passes none, because its address
 * carries two slugs its server reads, and a name there would mean nothing to it.
 */

export interface PickedEmployer {
  slug: string;
  name: string;
}

interface Hit extends PickedEmployer {
  key: string;
  note: string;
}

/** Matches shown: published sponsors first. With the live half, a few of those as well. */
const SHOWN = 8;
const SHOWN_WITH_LIVE = { published: 6, live: 3 };

const sameName = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

function publishedHit(h: EntityRow): Hit {
  return { key: h.slug, slug: h.slug, name: h.name, note: `${h.total.toLocaleString("en-US")} filings${h.state ? `, ${h.state}` : ""}` };
}

function liveHit(h: LiveEmployerHit): Hit {
  return { key: `live:${h.slug}`, slug: h.slug, name: h.name, note: `${h.pending.toLocaleString("en-US")} pending` };
}

export function EmployerPicker({
  label,
  initial = null,
  onChoose,
  withLive = false,
  recentField,
}: {
  label: string;
  initial?: PickedEmployer | null;
  onChoose: (c: PickedEmployer | null) => void;
  withLive?: boolean;
  recentField?: string;
}) {
  const id = useId();
  const [text, setText] = useState(initial?.name ?? "");
  const [hits, setHits] = useState<Hit[]>([]);
  const [busy, setBusy] = useState(false);
  const [chosen, setChosen] = useState<PickedEmployer | null>(initial);
  const [searchedFor, setSearchedFor] = useState("");
  // A failed search says so; it had looked exactly like no match.
  const [failed, setFailed] = useState(false);
  // A name reopened from a recent search or the address: the row whose name matches it is picked when it arrives.
  const reopening = useRef<string | null>(null);

  const pick = (c: PickedEmployer) => {
    reopening.current = null;
    setChosen(c);
    setText(c.name);
    setHits([]);
    onChoose(c);
    if (recentField) recordSearch({ label: c.name, href: hrefWithSearch(window.location.href, recentField, c.name) });
  };
  // The search below picks a reopened name itself, with the props of the moment it answers.
  const pickReopened = useEffectEvent((c: PickedEmployer) => pick(c));

  useEffect(() => {
    if (chosen && text === chosen.name) return;
    const q = text.trim();
    if (q.length < 2) {
      setHits([]);
      setFailed(false);
      return;
    }
    // Only the answer to what's in the box now is shown: a slower answer to an earlier spelling is dropped.
    let live = true;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const found = await searchEntities("employer", q, { onlyLive: false });
        if (!live) return;
        const next = withLive
          ? [...found.rows.slice(0, SHOWN_WITH_LIVE.published).map(publishedHit), ...found.live.slice(0, SHOWN_WITH_LIVE.live).map(liveHit)]
          : found.rows.slice(0, SHOWN).map(publishedHit);
        const wanted = reopening.current;
        const exact = wanted ? next.find((h) => sameName(h.name, wanted)) : undefined;
        reopening.current = null;
        if (exact) {
          pickReopened({ slug: exact.slug, name: exact.name });
          return;
        }
        setHits(next);
        setSearchedFor(q);
        setFailed(false);
      } catch {
        if (!live) return;
        setHits([]);
        setSearchedFor("");
        setFailed(true);
      } finally {
        if (live) setBusy(false);
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
      // A dropped search is no longer running, whatever replaces it.
      setBusy(false);
    };
  }, [text, chosen, withLive]);

  // Nothing found under that spelling: the closest names the index holds. Without the live half, only published
  // sponsors, the only ones the comparison can draw.
  const { suggestions, loading: suggesting } = useNameSuggestions(
    "employer",
    text,
    !chosen && !busy && hits.length === 0 && searchedFor !== "" && searchedFor === text.trim() && text.trim().length >= 3,
  );

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-sm font-bold text-soft">
        {label}
      </label>{" "}
      <RecentSearchesField
        className="mt-1.5"
        field={recentField}
        off={!recentField}
        value={text}
        restoreFromUrl={Boolean(recentField)}
        onRestore={
          recentField
            ? (name) => {
                reopening.current = name;
                setChosen(null);
                onChoose(null);
                setText(name);
              }
            : undefined
        }
      >
        <input
          maxLength={SEARCH_TEXT_MAX}
          id={id}
          name="employer"
          value={text}
          autoComplete="off"
          placeholder="Start typing an employer"
          onChange={(e) => {
            reopening.current = null;
            setText(e.target.value);
            setChosen(null);
            onChoose(null);
          }}
          className="min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        />
      </RecentSearchesField>{" "}
      {busy ? <p className="mt-2 text-sm text-muted-foreground">Searching…</p> : null}{" "}
      {!busy && failed ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          The employers couldn&apos;t be searched just now. Keep typing, or try again in a moment.
        </p>
      ) : null}{" "}
      {!busy && !failed && !chosen && hits.length === 0 && searchedFor !== "" && searchedFor === text.trim() ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          No employer matches that spelling.
        </p>
      ) : null}{" "}
      {!chosen && hits.length > 0 ? (
        <ul className="mt-2 border-border bg-card border">
          {hits.map((h) => (
            <li key={h.key}>
              <button
                type="button"
                onClick={() => pick({ slug: h.slug, name: h.name })}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-sage focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
              >
                <span className="min-w-0 font-semibold [overflow-wrap:anywhere]" translate="no">
                  {h.name}
                </span>{" "}
                <span className="shrink-0 font-mono text-sm text-muted-foreground">{h.note}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}{" "}
      <DidYouMean
        className="mt-3 text-sm"
        loading={suggesting}
        suggestions={suggestions
          .filter((s) => withLive || s.published)
          .map((s) => ({
            label: s.name,
            note: `${s.cases.toLocaleString("en-US")} filings`,
            onPick: () => pick({ slug: s.slug, name: s.name }),
          }))}
      />
    </div>
  );
}
