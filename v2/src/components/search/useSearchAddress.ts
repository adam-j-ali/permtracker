"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";

import { addressOf, addressWithPage, readAddress, type SearchView } from "@/lib/search/address";
import type { SearchQuery } from "@/lib/search/query";

/**
 * The master search's state, read from the address and written back to it, so every filter, sort, view and
 * comparison can be shared, reloaded and stepped back through.
 *
 * Read without useSearchParams, so the prerendered page stays whole: the server and the first paint read an empty
 * address (the default search), and the address's own search follows at once. `ready` says the browser's address has
 * been read, so nothing is asked of the route for a search the visitor never made.
 *
 * A page the search sits on can keep keys of its own in the address (a board's period pick, its program picker): a
 * search writes its own keys and leaves those as they were (addressWithPage).
 *
 * A page about something else that holds a search of its own records (RecordsHere) keeps that search to itself: `own` is
 * the search it starts from, which it returns to when everything is taken off. The page's lists read some of the same
 * keys (`page`, `per`), and turning the search's page would turn theirs.
 */

/** The event the site's other address readers listen for (pagination.tsx's useQueryParam): one change, every reader. */
const CHANGE = "pt:pagechange";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(CHANGE, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CHANGE, onChange);
  };
}

const noop = () => () => {};

export interface SearchAddress extends ReturnType<typeof readAddress> {
  /** The browser's address has been read (false on the server and for the first paint). */
  ready: boolean;
  /** The reader picked the page size (it's in the address); false while it's the screen's default. */
  perChosen: boolean;
  /** Show this search this way: a new history entry, or in place of this one with `replace`. */
  go: (query: SearchQuery, view: SearchView, opts?: { replace?: boolean }) => void;
}

export function useSearchAddress(own?: string): SearchAddress {
  const inAddress = useSyncExternalStore(subscribe, () => window.location.search, () => "");
  const [kept, setKept] = useState(own ?? "");
  const search = own === undefined ? inAddress : kept;
  const ready = useSyncExternalStore(noop, () => true, () => false);
  const parsed = useMemo(() => {
    const params = new URLSearchParams(search);
    return { ...readAddress(params), perChosen: params.has("per") };
  }, [search]);
  const go = useCallback((query: SearchQuery, view: SearchView, opts: { replace?: boolean } = {}) => {
    if (own !== undefined) return setKept(addressOf(query, view) || own);
    const href = `${window.location.pathname}${addressWithPage(new URLSearchParams(window.location.search), query, view)}${window.location.hash}`;
    const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (href === here) return;
    if (opts.replace) window.history.replaceState(window.history.state, "", href);
    else window.history.pushState(window.history.state, "", href);
    window.dispatchEvent(new Event(CHANGE));
  }, [own]);
  return { ...parsed, ready, go };
}
