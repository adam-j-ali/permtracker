"use client";

import * as React from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { CircleNotchIcon } from "@phosphor-icons/react";

import { SUGGEST_MAX_LENGTH } from "@/lib/search/limits";
import { KIND_NOUN, type NameSuggestion, type SuggestKind } from "@/lib/search/suggestTypes";
import { cn } from "@/lib/utils";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { dataFetch } from "@/lib/net/dataFetch";

/**
 * "Did you mean" for any search that found nothing.
 *
 * Two halves. `useNameSuggestions` asks /api/suggest for the closest
 * employer, law firm or occupation names to a query, but only while the
 * search it backs has come up empty: a match found exactly needs no guess.
 * `DidYouMean` draws whichever suggestions a search has, from the server or
 * from a local `rankFuzzy`, the same way everywhere.
 */

const DEBOUNCE_MS = 250;
const WARMING_RETRY_MS = 4_000;

export function useNameSuggestions(
  kind: SuggestKind | "all",
  query: string,
  enabled: boolean,
  /** How long the words rest before they're asked about: none for a search already run, whose words are no longer typed. */
  restMs = DEBOUNCE_MS,
): {
  suggestions: NameSuggestion[];
  loading: boolean;
  /** Nothing more is coming for this query: the answer is in (or couldn't be had), or there's nothing to ask. */
  settled: boolean;
} {
  const [state, setState] = React.useState<{ key: string; suggestions: NameSuggestion[]; final: boolean }>({
    key: "",
    suggestions: [],
    final: true,
  });
  const [loading, setLoading] = React.useState(false);
  const q = query.trim();
  const key = `${kind}|${q}`;
  const active = enabled && q.length >= 2 && q.length <= SUGGEST_MAX_LENGTH;

  React.useEffect(() => {
    if (!active) return;
    const ctl = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    const ask = (again: boolean) => {
      setLoading(true);
      dataFetch(`/api/suggest?kind=${kind}&q=${encodeURIComponent(q)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { suggestions?: NameSuggestion[]; warming?: string[] } | null) => {
          // The server's name list was still loading: ask once more shortly.
          const askAgain = again && (d?.warming?.length ?? 0) > 0 && (d?.suggestions?.length ?? 0) === 0;
          setState({ key, suggestions: d?.suggestions ?? [], final: !askAgain });
          if (askAgain) retry = setTimeout(() => ask(false), WARMING_RETRY_MS);
        })
        .catch(() => {
          // A suggestion is a courtesy: when it can't be had, the search's own
          // "nothing matches" stands on its own.
          if (!ctl.signal.aborted) setState({ key, suggestions: [], final: true });
        })
        .finally(() => {
          if (!ctl.signal.aborted) setLoading(false);
        });
    };
    const t = setTimeout(() => ask(true), restMs);
    return () => {
      clearTimeout(t);
      clearTimeout(retry);
      ctl.abort();
    };
  }, [active, key, kind, q, restMs]);

  return {
    suggestions: active && state.key === key ? state.suggestions : [],
    loading: active && loading,
    settled: !active || (state.key === key && state.final && !loading),
  };
}

export interface Suggestion {
  label: string;
  /** A page to open. */
  href?: string;
  /** Or an action, such as running the search again with this name. */
  onPick?: () => void;
  /** A short note beside the label: the kind, a count. */
  note?: string;
}

/** The suggestions as a row of chips, or nothing when there are none. */
export function DidYouMean({
  suggestions,
  className,
  label = "Did you mean",
  loading = false,
  loadingLabel = "Looking for close names…",
}: {
  suggestions: Suggestion[];
  className?: string;
  label?: string;
  /** The close names are still being looked up: one line says so, so they don't pop in unannounced. */
  loading?: boolean;
  /** That line's words, for a lookup that isn't of names. */
  loadingLabel?: string;
}) {
  if (suggestions.length === 0 && loading) {
    return (
      <p className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)} role="status">
        <CircleNotchIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
        {loadingLabel}
      </p>
    );
  }
  if (suggestions.length === 0) return null;
  const chip =
    "inline-flex min-h-[44px] flex-wrap items-baseline gap-x-2 gap-y-0.5 border-2 border-border bg-card px-3 py-2 text-left font-bold transition-colors hover:bg-tint";
  return (
    <div className={cn("text-base", className)} role="status">
      <p className="font-bold">{label}:</p>{" "}
      <ul className="mt-2 flex flex-wrap gap-2">
        {suggestions.map((s) => (
          <React.Fragment key={`${s.href ?? ""}|${s.label}`}>
            <li>
              {s.href ? (
                <IntentLink href={s.href} className={chip}>
                  {keepWhole(s.label)}{" "}
                  {s.note ? <span className="whitespace-nowrap text-sm font-normal text-muted-foreground"><KeepWhole>{s.note}</KeepWhole></span> : null}
                </IntentLink>
              ) : (
                <button type="button" onClick={s.onPick} className={chip}>
                  {keepWhole(s.label)}{" "}
                  {s.note ? <span className="whitespace-nowrap text-sm font-normal text-muted-foreground"><KeepWhole>{s.note}</KeepWhole></span> : null}
                </button>
              )}
            </li>{" "}
          </React.Fragment>
        ))}
      </ul>
    </div>
  );
}

/** Server suggestions as chips that open each page. */
export function nameSuggestionChips(list: NameSuggestion[], withKind = false): Suggestion[] {
  return list.map((s) => ({
    label: s.name,
    href: s.href,
    note: `${withKind ? `${KIND_NOUN[s.kind]}, ` : ""}${s.cases.toLocaleString("en-US")} ${s.cases === 1 ? "filing" : "filings"}`,
  }));
}
