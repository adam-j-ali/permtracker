"use client";

import { ScrollBox } from "@/components/ui/scroll-box";
import { Fragment, useCallback, useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { DidYouMean, nameSuggestionChips, useNameSuggestions } from "@/components/search/DidYouMean";
import { RecentSearchesField } from "@/components/search/RecentSearches";
import { RequestFailed } from "@/components/tools/RequestFailed";
import { failureFromError, type FetchFailure } from "@/lib/fetchFailure";
import { hasEveryWord, rankFuzzy } from "@/lib/fuzzy";
import type { SuggestKind } from "@/lib/search/suggestTypes";
import { buttonVariants } from "@/components/ui/button";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { compareNullsLast } from "@/lib/tableSort";
import { toCsv, type CsvSpec } from "@/lib/lists/csv";
import { downloadListCsv, fetchListSlice, type ListSlice, type ListSliceAsk } from "@/lib/lists/fetchListSlice";
import { CSV_ROW_CAP, csvCapNote, csvFilename } from "@/lib/lists/serverList";
import { isOpeningView, readTableView, tableViewPatch, type TableAddressShape, type TableView } from "@/lib/lists/tableAddress";
import { NARROW_HIDDEN, Pagination, useNarrowScreen, useQueryString, writeQuery } from "@/components/ui/pagination";
import { cn } from "@/lib/utils";
import { SortMark } from "@/components/ui/sort-mark";
import { keepWhole } from "@/components/ui/keep-whole";
import { FoldedFigures, PhoneSortBox, sortWords } from "@/components/ui/phone-table";
import { useClearanceFor } from "@/hooks/useClearanceFor";
import { FIELD_BOX } from "@/lib/fieldBox";

/**
 * The searchable, filterable, paged table every entity index stands on.
 *
 * One component because there are four callers (employers, law firms,
 * occupations, states). Each declares its own columns, which fields the
 * search box reads, and which facets it offers.
 *
 * THE SEED PROBLEM. An index page server-renders a few hundred rows so that
 * a crawler and a first paint get real content, but the corpus behind it is
 * 12,240 employers. A search or a sort over the seed alone would answer a
 * question about the whole corpus using a slice of it, and would look
 * exactly like a correct answer. So the first interaction of any kind
 * triggers the full fetch, and until it lands the count line says plainly
 * that it is still reading a slice.
 */

export interface StatColumn<T> {
  key: string;
  label: string;
  numeric?: boolean;
  /** Nulls sort last in both directions; return null, do not substitute -1. */
  sortValue: (row: T) => number | string | null;
  render: (row: T, index: number) => ReactNode;
  /** Hidden below `sm`, for columns that would force a wide scroll on a phone. */
  secondary?: boolean;
  /**
   * A phone has no room for it: it leaves the header row there, prints with its name under the row's first shown
   * cell (or `foldUnder`), and stays in the phone's Sort box, so no figure and no sort is lost.
   */
  fold?: boolean;
  /** The Sort box says newest and oldest for it. */
  date?: boolean;
  /** The Sort box's name for it, where the header's is a mark ("#"). */
  sortLabel?: string;
}

export interface Facet<T> {
  key: string;
  label: string;
  /** The row's value for this facet, or null when it does not apply. */
  value: (row: T) => string | null;
  /** Optional display name for a raw value, e.g. a state code to a name. */
  format?: (value: string) => string;
}

export type { CsvSpec };

/**
 * A list sorted, searched, filtered and paged on its route, a page at a time (owner, Nov 29 2026: the lists must
 * not hand a script the whole list). The table sends the reader's picks (src/lib/lists/serverList.ts) and draws
 * the page that comes back; the Download CSV comes from the route too, the first 1,000 rows in the reader's order.
 */
export interface ServerListSource<T> {
  /** The route that pages the list. */
  endpoint: string;
  /** A row as it arrives, when it travels in another shape (the entity lists pack theirs). */
  decode?: (raw: unknown) => T;
  /** Rows in the list the route pages over, for the line above the Download CSV before the first page arrives. */
  listTotal: number;
}

/**
 * What a server-side search hands back.
 *
 * `rows` go in the table. `extra` is anything the table's columns cannot
 * honestly describe, rendered underneath it - the employer index uses it for
 * sponsors that exist only in the live feed, which have no rank, no approval
 * rate and no median days, so packing them into a sortable column of zeros
 * would state figures nobody measured. Keeping them out of `rows` means no
 * column renderer can be handed one by accident.
 */
export interface RemoteSearchResult<T> {
  rows: T[];
  extra?: ReactNode;
  /** The server stopped at its cap and more rows match than `rows` holds. */
  more?: boolean;
  /** Set when the search did not come back; the table shows why, never "nothing matches". */
  failure?: FetchFailure;
}

export interface FilterableStatTableProps<T> {
  /** The server-rendered seed. */
  rows: T[];
  columns: StatColumn<T>[];
  searchText: (row: T) => string;
  searchPlaceholder: string;
  initialSort: string;
  caption: string;
  /** Plural noun for the count line, e.g. "employers". */
  noun: string;
  /** Size of the whole corpus. Omit when the seed IS the whole corpus. */
  totalCount?: number;
  /** Fetches the whole corpus. Called at most once. Not with `serverList`. */
  loadAll?: () => Promise<T[]>;
  /** Sort, search, filter and page on the server, a page at a time, from the first interaction on. */
  serverList?: ServerListSource<T>;
  /**
   * The filing floor of what `loadAll` returns, when it isn't the whole corpus.
   *
   * The entity indexes count every entity with a page (`totalCount`, floor 1)
   * but the bulk download carries only those with this many filings or more
   * (`MIN_TOTAL_FOR_BULK`). Without saying so the table promised "Load all
   * 5,571" law firms and then read "All 2,882" (owner, Oct 30 2026). With it,
   * every count names the list it is counting.
   */
  fullListFloor?: number;
  facets?: Facet<T>[];
  /** How many of the filters stand in the open; the rest sit behind one line that says what's picked. */
  openFacets?: number;
  csv?: CsvSpec<T>;
  /** Rows a page on a computer until the reader picks a size: the site's one size, 25 (usePagedRows). */
  pageSize?: number;
  /** A phone's rows a page until the reader picks a size, for rows taller than most. */
  phoneRows?: number;
  /**
   * Search the whole corpus server-side, on every settled query.
   *
   * `localHasRows` says whether the table has already answered from what it
   * downloaded, and the caller is expected to use it to decide how much to
   * ask the server for. It exists because the two things a remote search can
   * return have different costs and different triggers: MORE ROWS are only
   * wanted when the local slice came up empty, but results the columns cannot
   * describe (`extra`) are wanted whether or not the table filled.
   *
   * That second case is not hypothetical. On the employer index a search for
   * "lorenz" matches 5 published sponsors, so the table fills and - under the
   * old "only when local finds nothing" trigger - the server was never asked,
   * leaving LORENZ BUS SERVICE INC and its 174 live cases unreachable by name.
   */
  searchRemote?: (text: string, localHasRows: boolean) => Promise<RemoteSearchResult<T>>;
  /**
   * Start with the search box filled from `?q=` in the address. Read on the
   * client after mount, so the page itself stays static; it is what lets the
   * search palette link to "every employer matching this" instead of five.
   */
  queryFromUrl?: boolean;
  /**
   * The entity kind behind the rows, when there is one: an empty search then
   * asks /api/suggest for the closest names across the whole corpus. Without
   * it, the closest rows already loaded are offered instead.
   */
  suggestKind?: SuggestKind;
  /** The name a row goes by, for a "did you mean" chip; the search text when unset. */
  suggestText?: (row: T) => string;
  /**
   * Whether the table takes a phone's width, with no sideways scroll there. Left out, it does whenever a phone
   * shows three columns or fewer (the ones not marked `secondary` or `fold`): a name and one or two short figures fit 326px.
   * The table used to keep a 560px floor on every screen, and on a phone the Filings and Approval columns of the
   * employer and law firm lists started past the edge (measured Nov 11 2026: 234px over, two cells off-screen).
   * A table showing four or five columns on a phone keeps the floor and scrolls; say `false` to force that.
   */
  fitPhone?: boolean;
  /** Many columns: less room between them on a computer, so they fit, and a cue and a button where they still don't. */
  wide?: boolean;
  /** The column whose cell carries the folded figures, when it isn't the first one a phone shows. */
  foldUnder?: string;
  /**
   * Keep the reader's view in the address: the sort and its direction, each filter, the page, the rows a page and the
   * search (src/lib/lists/tableAddress.ts), so a reload, a shared link and Back keep it. "" for a page's one table, a
   * word for each table when a page holds two, so neither reads the other's. Left out, the view lives in the table.
   */
  address?: string;
  /** What sits between the search with its filters and the rows: the whole list's answer, drawn. */
  summary?: ReactNode;
}

/** `0` means every row on one page: the "show all" a reader asks for when a cohort is a few thousand rows. */
const PAGE_SIZES = [10, 25, 50, 100, 250, 0] as const;
/** The most columns a phone can show without a sideways scroll: a name and two short figures. */
const PHONE_FIT_COLUMNS = 3;
/** The most rows a page holds on a phone until the reader picks a size. */
export const PHONE_ROWS = 25;

/** What the server answered, and the picks it answered. */
interface ServerAnswer<T> extends ListSlice<T> {
  key: string;
}

export function FilterableStatTable<T>({
  rows,
  columns,
  searchText,
  searchPlaceholder,
  initialSort,
  caption,
  noun,
  totalCount,
  loadAll,
  serverList,
  fullListFloor,
  facets = [],
  openFacets,
  csv,
  pageSize: initialPageSize = 25,
  phoneRows = PHONE_ROWS,
  searchRemote,
  queryFromUrl = false,
  suggestKind,
  suggestText,
  fitPhone: fitPhoneAsked,
  wide = false,
  foldUnder,
  address,
  summary,
}: FilterableStatTableProps<T>) {
  const phoneColumns = columns.filter((c) => !c.secondary && !c.fold);
  const folded = columns.filter((c) => c.fold);
  const fitPhone = fitPhoneAsked ?? phoneColumns.length <= PHONE_FIT_COLUMNS;
  const foldHost = foldUnder ?? phoneColumns[0]?.key;
  const [query, setQuery] = useState("");
  /** The search the route is asked; one that arrives in the address is settled already. */
  const [settledQuery, setSettledQuery] = useState("");
  useEffect(() => {
    if (!queryFromUrl || address !== undefined) return;
    const fromUrl = new URLSearchParams(window.location.search).get("q");
    if (!fromUrl) return;
    setQuery(fromUrl.slice(0, SEARCH_TEXT_MAX));
    setSettledQuery(fromUrl.slice(0, SEARCH_TEXT_MAX).trim());
  }, [queryFromUrl, address]);

  // THE VIEW: the sort, the page, the rows a page and the filters. With `address` it lives in the address and the
  // table reads it from there; without, in the table. Keyed on the columns' and filters' names, which callers build
  // afresh each render.
  const columnSig = columns.map((c) => `${c.key}${c.numeric ? "#" : ""}`).join(",");
  const facetSig = facets.map((f) => f.key).join(",");
  const shape = useMemo<TableAddressShape | null>(() => {
    if (address === undefined) return null;
    const numeric = new Set(columnSig.split(",").filter((k) => k.endsWith("#")).map((k) => k.slice(0, -1)));
    return {
      prefix: address,
      sortKeys: columnSig.split(",").map((k) => k.replace(/#$/, "")),
      descFirst: (k) => numeric.has(k),
      facetKeys: facetSig ? facetSig.split(",") : [],
      sizes: PAGE_SIZES,
      initialSort,
      initialDesc: true,
    };
  }, [address, columnSig, facetSig, initialSort]);
  const addressText = useQueryString();
  const urlView = useMemo(() => (shape ? readTableView(addressText, shape) : null), [shape, addressText]);
  const [ownSort, setOwnSort] = useState({ key: initialSort, desc: true });
  const [ownPage, setOwnPage] = useState(0);
  const [ownSize, setOwnSize] = useState<number | null>(null);
  const [ownFacets, setOwnFacets] = useState<Record<string, string>>({});
  const sortKey = urlView ? urlView.sort : ownSort.key;
  const sortDesc = urlView ? urlView.desc : ownSort.desc;
  const page = urlView ? urlView.page : ownPage;
  const facetValues = urlView ? urlView.facets : ownFacets;
  /** A new view, in the address or the table; `replace` for a change that isn't a step of its own. */
  const setView = (next: Partial<TableView>, replace = false) => {
    if (shape) {
      writeQuery(tableViewPatch(next, shape), { replace });
      return;
    }
    if (next.sort !== undefined || next.desc !== undefined) {
      setOwnSort((s) => ({ key: next.sort ?? s.key, desc: next.desc ?? s.desc }));
    }
    if (next.page !== undefined) setOwnPage(next.page);
    if (next.per !== undefined) setOwnSize(next.per);
    if (next.facets !== undefined) setOwnFacets(next.facets);
  };
  const setPage = (p: number, replace = false) => setView({ page: p }, replace);
  // The search in the address: read when it changes (a link, Back), written once typing settles, in place.
  const urlQuery = urlView?.q ?? null;
  const takeUrlQuery = useEffectEvent((q: string) => {
    if (q === query.trim()) return;
    setQuery(q.slice(0, SEARCH_TEXT_MAX));
    setSettledQuery(q.slice(0, SEARCH_TEXT_MAX).trim());
  });
  useEffect(() => {
    if (urlQuery !== null) takeUrlQuery(urlQuery);
  }, [urlQuery]);
  useEffect(() => {
    if (!shape) return;
    const t = setTimeout(() => {
      if (query.trim() !== (readTableView(window.location.search, shape).q)) writeQuery(tableViewPatch({ q: query }, shape), { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [shape, query]);

  const tableTop = useRef<HTMLDivElement>(null);
  // ROWS A PAGE. The reader's pick once they make one; until then the table's own size on a wide screen and at most
  // PHONE_ROWS on a phone, where a 100-row page ran five screens. The server renders the table's own size and marks
  // the rows past a phone's page hidden there, so the phone never paints the long page and nothing jumps.
  const pickedSize = urlView ? urlView.per : ownSize;
  const narrow = useNarrowScreen();
  const phoneSize = initialPageSize === 0 ? phoneRows : Math.min(initialPageSize, phoneRows);
  const pageSize = pickedSize ?? (narrow ? phoneSize : initialPageSize);

  const [allRows, setAllRows] = useState<T[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const requested = useRef(false);

  // SERVER MODE (`serverList`). The seed is drawn as before until the first interaction of any kind; from then on
  // each change of search, filter, sort, page or rows a page asks the route for that page, and the newest answer
  // wins. Only the endpoint is a dependency: a caller passing a fresh object each render mustn't refetch.
  const serverEndpoint = serverList?.endpoint ?? null;
  // A route behind Cloudflare's browser check gets Turnstile's clearance before the reader sorts, pages or searches.
  useClearanceFor(serverEndpoint);
  const decodeRef = useRef(serverList?.decode);
  useEffect(() => {
    decodeRef.current = serverList?.decode;
  });
  const [serverOn, setServerOn] = useState(false);
  const [serverAnswer, setServerAnswer] = useState<ServerAnswer<T> | null>(null);
  const [serverBusy, setServerBusy] = useState(false);
  const [serverFailure, setServerFailure] = useState<FetchFailure | null>(null);
  const [serverAttempt, setServerAttempt] = useState(0);
  const serverSeq = useRef(0);
  // The search box asks the route once typing settles, not on every key.
  useEffect(() => {
    if (serverEndpoint === null) return;
    const t = setTimeout(() => setSettledQuery(query.trim()), 250);
    return () => clearTimeout(t);
  }, [serverEndpoint, query]);
  const serverPhase = serverEndpoint !== null && serverAnswer !== null;
  // A table opened from `?q=` searches the whole list at once, as a typed search would.
  useEffect(() => {
    if (serverEndpoint !== null && queryFromUrl && new URLSearchParams(window.location.search).get("q")) setServerOn(true);
  }, [serverEndpoint, queryFromUrl]);

  const corpusSize = totalCount ?? rows.length;
  const partial = allRows === null && !serverPhase && corpusSize > rows.length;
  /** Rows in the list the table holds: the server's list, the loaded list, or the seed. */
  const listLength = serverPhase ? serverAnswer.all : (allRows ?? rows).length;
  /** The loaded list is the floored one and holds fewer than the corpus. */
  const floored = (allRows !== null || serverPhase) && fullListFloor !== undefined && listLength < corpusSize;
  const floorWords = fullListFloor !== undefined ? `with ${fullListFloor} or more filings` : "";
  /** The first answer is on its way, or didn't come back: the seed is still what's drawn. */
  const firstLoading = serverEndpoint !== null ? serverOn && serverAnswer === null && serverBusy : loading;
  const firstFailed = serverEndpoint !== null ? serverAnswer === null && serverFailure !== null : loadError;

  /** Fetch the whole corpus, once, on the first interaction of any kind; in server mode, start asking the route. */
  const ensureAll = useCallback(() => {
    if (serverEndpoint !== null) {
      setServerOn(true);
      return;
    }
    if (requested.current || !loadAll || allRows !== null) return;
    requested.current = true;
    setLoading(true);
    setLoadError(false);
    loadAll()
      .then((r) => setAllRows(r))
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [serverEndpoint, loadAll, allRows]);
  // An address naming a sort, a filter, a search or a page past the first reads the whole list at once, as a press
  // would: a seed sorted or filtered alone would answer for the whole list with a slice of it.
  const wantsWhole = urlView !== null && shape !== null && !isOpeningView(urlView, shape);
  useEffect(() => {
    if (wantsWhole) ensureAll();
  }, [wantsWhole, ensureAll]);

  const working = serverPhase ? serverAnswer.rows : (allRows ?? rows);
  /**
   * A search waiting on the route's first answer. The rows already drawn stay: searching the seed alone emptied the
   * table for a moment and pulled everything under it up the screen.
   */
  const searchAwaited = serverEndpoint !== null && serverOn && serverAnswer === null && serverFailure === null && query.trim() !== "";

  const visible = useMemo(() => {
    // The route searched, filtered and sorted it: this is the page.
    if (serverPhase || searchAwaited) return working;
    let out = query.trim()
      ? working.filter((r) => hasEveryWord(query, [searchText(r)]))
      : [...working];

    for (const f of facets) {
      const want = facetValues[f.key];
      if (want) out = out.filter((r) => f.value(r) === want);
    }

    const col = columns.find((c) => c.key === sortKey) ?? columns[0];
    if (col) {
      out.sort((a, b) => compareNullsLast(col.sortValue(a), col.sortValue(b), sortDesc ? -1 : 1));
    }
    return out;
  }, [serverPhase, searchAwaited, working, columns, query, sortKey, sortDesc, searchText, facets, facetValues]);

  /** Rows that match the search and the filters: the route's count, or the browser's. */
  const matchedCount = serverPhase ? serverAnswer.matched : visible.length;
  const activeFacetValues = useMemo(
    () => Object.fromEntries(Object.entries(facetValues).filter(([, v]) => v)),
    [facetValues],
  );
  const serverAsk: ListSliceAsk = useMemo(
    () => ({ q: settledQuery, sort: sortKey, desc: sortDesc, facets: activeFacetValues }),
    [settledQuery, sortKey, sortDesc, activeFacetValues],
  );
  const serverKey = `${JSON.stringify(serverAsk)}|${page}|${pageSize}`;
  useEffect(() => {
    if (serverEndpoint === null || !serverOn) return;
    const id = ++serverSeq.current;
    setServerBusy(true);
    setServerFailure(null);
    // A page of the table's size (0 is every row), however many requests of 100 that takes.
    fetchListSlice<T>(serverEndpoint, serverAsk, pageSize === 0 ? 0 : page * pageSize, pageSize, decodeRef.current)
      .then((slice) => {
        if (serverSeq.current === id) setServerAnswer({ ...slice, key: serverKey });
      })
      .catch((error: unknown) => {
        if (serverSeq.current === id) setServerFailure(failureFromError(error));
      })
      .finally(() => {
        if (serverSeq.current === id) setServerBusy(false);
      });
    // serverKey carries the ask, the page and its size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverEndpoint, serverOn, serverKey, serverAttempt]);

  // Ask the server on every settled query. Debounced, and the newest wins.
  //
  // NOT "only when the local list is empty". That is the right rule for
  // fetching more ROWS - the local slice having answered means there is
  // nothing more to fetch - but the server can also return things this
  // table's columns cannot describe, and those exist whether or not the table
  // filled. A name that matches a few published sponsors fills the table, and
  // a live-only employer of that name, with no published record, would stay
  // unreachable.
  //
  // What stops this being a cost regression is that `localHasRows` goes to
  // the caller, which uses it to skip the expensive half server-side. The
  // whole-table LIKE runs only when the local list is empty; only the indexed
  // prefix range runs on every settled query.
  const [remote, setRemote] = useState<RemoteSearchResult<T> | null>(null);
  const [remoteBusy, setRemoteBusy] = useState(false);
  const [remoteAttempt, setRemoteAttempt] = useState(0);
  const remoteSeq = useRef(0);
  const q = query.trim();
  const wantRemote = searchRemote !== undefined && q.length >= 2 && !searchAwaited;
  const localHasRows = matchedCount > 0;

  useEffect(() => {
    if (!wantRemote || !searchRemote) {
      setRemote(null);
      setRemoteBusy(false);
      return;
    }
    const id = ++remoteSeq.current;
    setRemoteBusy(true);
    const t = setTimeout(() => {
      searchRemote(q, localHasRows)
        .then((r) => {
          if (remoteSeq.current === id) setRemote(r);
        })
        .catch((error: unknown) => {
          // A failed search is NOT an empty one: `{ rows: [] }` here would
          // make the table say "Nothing matches that" for a name the server
          // was never able to check.
          if (remoteSeq.current === id) setRemote({ rows: [], failure: failureFromError(error) });
        })
        .finally(() => {
          if (remoteSeq.current === id) setRemoteBusy(false);
        });
    }, 250);
    return () => clearTimeout(t);
  }, [wantRemote, q, localHasRows, searchRemote, remoteAttempt]);

  const remoteRows = remote?.rows ?? null;
  /** The route matched nothing and the search by name hasn't answered yet: the rows hold until it does, for the same reason. */
  const nameAwaited = wantRemote && serverPhase && serverAnswer.matched === 0 && remote === null;
  /** The rows drawn are still the ones from before the search. */
  const holding = searchAwaited || nameAwaited;
  // Remote ROWS only stand in when the local list came up empty. When the
  // table answered, the caller asked for the live half only and `rows` is
  // legitimately empty - substituting it would blank a table that had results.
  const remoteStandsIn = matchedCount === 0 && remoteRows !== null;
  const shown = remoteStandsIn ? remoteRows : nameAwaited ? rows.slice(0, pageSize || rows.length) : visible;
  const usingRemote = remoteStandsIn && remoteRows.length > 0;
  // The extra block is NOT gated on the table being empty: it is the half
  // that has to survive the table having answered.
  const remoteExtra = remote?.extra ?? null;
  const remoteFailure = remote?.failure ?? null;
  /** The route's page is what's drawn: it paged the list, so the table doesn't cut it again. */
  const serverPaged = serverPhase && !remoteStandsIn;
  const listed = serverPaged ? matchedCount : shown.length;

  const effectiveSize = pageSize === 0 ? Math.max(1, listed) : pageSize;
  const pageCount = Math.max(1, Math.ceil(listed / effectiveSize));
  // A filter that shortens the list can strand the viewer on a page past the
  // end, which renders as an empty table over a non-empty result.
  const safePage = Math.min(page, pageCount - 1);
  // Put back only once the count is the whole list's: an address naming page 7 of a list still on its way would
  // otherwise be cut to the seed's last page before the list arrived.
  const countSettled =
    serverEndpoint !== null ? !serverOn || (serverAnswer?.key === serverKey && !serverBusy) : !partial || allRows !== null;
  const putPageBack = useEffectEvent((p: number) => setPage(p, true));
  useEffect(() => {
    if (countSettled && page !== safePage) putPageBack(safePage);
  }, [countSettled, page, safePage]);

  const pageRows = useMemo(
    () => (serverPaged ? shown : shown.slice(safePage * effectiveSize, safePage * effectiveSize + effectiveSize)),
    [serverPaged, shown, safePage, effectiveSize],
  );

  const facetOptions = useMemo(() => {
    if (serverPhase) return serverAnswer.facetOptions;
    const out: Record<string, string[]> = {};
    for (const f of facets) {
      const seen = new Set<string>();
      for (const r of working) {
        const v = f.value(r);
        if (v) seen.add(v);
      }
      out[f.key] = [...seen].sort((a, b) => a.localeCompare(b));
    }
    return out;
  }, [serverPhase, serverAnswer, facets, working]);

  const toggleSort = (key: string, numeric: boolean | undefined) => {
    ensureAll();
    setView(key === sortKey ? { sort: key, desc: !sortDesc, page: 0 } : { sort: key, desc: Boolean(numeric), page: 0 });
  };

  // THE DOWNLOAD CSV holds at most CSV_ROW_CAP rows, in the order and with the filters on screen (owner, Nov 29
  // 2026). A server list's file comes from its route, counted against the address like a page; a list the browser
  // holds whole writes its own. Either way a capped file says so above the button and in its name.
  const csvNoteId = useId();
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvFailure, setCsvFailure] = useState<FetchFailure | null>(null);
  const downloadCsv = () => {
    if (!csv) return;
    if (serverEndpoint !== null) {
      setCsvBusy(true);
      setCsvFailure(null);
      downloadListCsv(serverEndpoint, { q: query.trim(), sort: sortKey, desc: sortDesc, facets: activeFacetValues }, csv.filename)
        .catch((error: unknown) => setCsvFailure(failureFromError(error)))
        .finally(() => setCsvBusy(false));
      return;
    }
    const blob = new Blob([toCsv(csv, visible.slice(0, CSV_ROW_CAP))], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = csvFilename(csv.filename, visible.length);
    a.click();
    URL.revokeObjectURL(url);
  };
  const csvNote = !csv
    ? null
    : serverList
      ? csvCapNote(serverAnswer ? serverAnswer.matched : serverList.listTotal)
      : csvCapNote(visible.length);
  // The note is as wide as the longest it can say: the toolbar wraps by width, so a note that came and went
  // with a search moved the button, and everything under it, onto another line.
  const csvNoteRoom = !csv ? null : csvCapNote(serverList ? serverList.listTotal : corpusSize);

  const activeFacets = facets.filter((f) => facetValues[f.key]);

  // "Did you mean", only for a search that found nothing with no filter set:
  // a filter that empties the table isn't a misspelling.
  const askSuggestions =
    pageRows.length === 0 && !remoteBusy && !remoteFailure && !remoteExtra && q.length >= 3 && activeFacets.length === 0;
  const { suggestions: nameSuggestions, loading: nameSuggesting } = useNameSuggestions(
    suggestKind ?? "all",
    q,
    askSuggestions && suggestKind !== undefined,
  );
  const localSuggestions = useMemo(() => {
    if (!askSuggestions || suggestKind !== undefined) return [];
    // The route ranked its whole list: the page in hand is empty when a search found nothing.
    if (serverPhase) return serverAnswer.suggestions.map((l) => ({ label: l, onPick: () => setQuery(l) }));
    const label = suggestText ?? searchText;
    const seen = new Set<string>();
    const out: { label: string; onPick: () => void }[] = [];
    for (const r of rankFuzzy(q, working, (row) => label(row), { limit: 12 })) {
      const l = label(r.item).trim();
      if (!l || seen.has(l)) continue;
      seen.add(l);
      out.push({ label: l, onPick: () => setQuery(l) });
      if (out.length === 5) break;
    }
    return out;
  }, [askSuggestions, suggestKind, serverPhase, serverAnswer, suggestText, searchText, q, working]);
  const didYouMean = suggestKind !== undefined ? nameSuggestionChips(nameSuggestions) : localSuggestions;
  const filtersOn = query.trim() !== "" || activeFacets.length > 0;

  const facetBox = (f: Facet<T>) => (
    <Fragment key={f.key}>{" "}
      <label className="flex min-h-[44px] w-full min-w-0 flex-[1_1_14rem] items-center gap-2 border-2 border-input bg-card px-3 focus-within:ring-2 focus-within:ring-primary shadow-hard-sm">
        <span className="text-sm font-bold text-muted-foreground">
          {keepWhole(f.label)}
        </span>{" "}
        <select
          value={facetValues[f.key] ?? ""}
          onFocus={ensureAll}
          onChange={(e) => {
            ensureAll();
            setView({ facets: { ...facetValues, [f.key]: e.target.value }, page: 0 });
          }}
          // A select is as wide as its longest option unless held: a NAICS
          // title made this one 615px on a 320px phone (Oct 17 2026).
          className="min-h-11 min-w-0 max-w-full flex-1 truncate bg-transparent text-base outline-none"
        >
          {/* The space that keeps option labels from gluing in the DOM sits
              INSIDE each option: a whitespace text node between options
              is invalid in a <select> and React reports it at hydration. */}
          <option value="">{"All "}</option>
          {(facetOptions[f.key] ?? []).map((o) => (
            <option key={o} value={o}>{`${f.format ? f.format(o) : o} `}</option>
          ))}
        </select>
      </label>
    </Fragment>
  );
  const closedFacets = openFacets === undefined ? [] : facets.slice(openFacets);
  const closedPicked = closedFacets.filter((f) => facetValues[f.key]);

  return (
    <div ref={tableTop} className="scroll-mt-28">
      {/* Controls. A fixed grid, so no control's width depends on the data:
          a flex row sized each select to its longest option, which changed
          when the full list loaded, and the whole row rewrapped on the first
          tap (seen on an iPhone, Oct 30 2026: the button cut to "Search F", squeezed
          beside State, and right only after a tap). One column on a phone, two from 640px with
          Search across the top, three from 1280px. */}
      <div className="flex flex-col gap-3">
        {/* A wrapping row: each box grows to fill its line, so a filter left alone on a line spans it, never half. */}
        <div className="flex flex-wrap items-center gap-3 [&>*]:min-w-0">
          {/* Around the label, so the list under the box is never read as part of the box's name. A table that
              opens from `?q=` does so itself (`queryFromUrl`); a search made on this page fills it in place. */}
          <RecentSearchesField
            record="filter"
            value={query}
            onRestore={(v) => {
              ensureAll();
              setQuery(v);
              setPage(0, true);
            }}
            className="flex-[2_1_18rem]"
          >
            <label className="flex min-h-[44px] w-full items-center gap-2 border-2 border-input bg-card px-3 focus-within:ring-2 focus-within:ring-primary shadow-hard-sm">
              <span className="text-sm font-bold text-muted-foreground">
                Search
              </span>{" "}
              <input
                maxLength={SEARCH_TEXT_MAX}
                type="search"
                autoComplete="off"
                value={query}
                onFocus={ensureAll}
                onChange={(e) => {
                  ensureAll();
                  setQuery(e.target.value);
                  setPage(0, true);
                }}
                placeholder={searchPlaceholder}
                className="min-h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
            </label>
          </RecentSearchesField>

          {facets.slice(0, openFacets).map(facetBox)}

          {/* A folded column has no header to tap on a phone, so a phone sorts from here. */}
          {folded.length ? (
            <Fragment>{" "}
            <PhoneSortBox
              value={`${sortKey}:${sortDesc ? "desc" : "asc"}`}
              onFocus={ensureAll}
              onChange={(value) => {
                const at = value.lastIndexOf(":");
                ensureAll();
                setView({ sort: value.slice(0, at), desc: value.slice(at + 1) === "desc", page: 0 });
              }}
              options={columns
                .filter((c) => !c.secondary)
                .flatMap((c) =>
                  (c.numeric || c.date ? (["desc", "asc"] as const) : (["asc", "desc"] as const)).map((dir) => ({
                    value: `${c.key}:${dir}`,
                    words: sortWords(c.sortLabel ?? c.label, dir === "desc", c.date ? "date" : c.numeric ? "number" : "text"),
                  })),
                )}
            />
            </Fragment>
          ) : null}

          {" "}
          {csv ? (
            <div className="flex flex-col items-start gap-1 justify-self-start">
              {csvNoteRoom ? (
                <p id={csvNoteId} aria-hidden={csvNote ? undefined : true} className={cn("text-sm text-muted-foreground", !csvNote && "invisible")}>
                  {csvNote ?? csvNoteRoom}
                </p>
              ) : null}{" "}
              <button
                type="button"
                onClick={downloadCsv}
                disabled={csvBusy}
                aria-busy={csvBusy || undefined}
                aria-describedby={csvNote ? csvNoteId : undefined}
                className={buttonVariants({ variant: "outline", size: "default" })}
              >
                Download CSV
              </button>
            </div>
          ) : null}{" "}
        </div>
        {closedFacets.length > 0 ? (
          <details>
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-bold [&::-webkit-details-marker]:hidden">
              <CaretDownIcon weight="bold" aria-hidden="true" className="fold-caret size-4 shrink-0" />{" "}
              <span className="min-w-0">
                {closedPicked.length > 0
                  ? keepWhole(`More filters: ${closedPicked.map((f) => `${f.label} ${f.format ? f.format(facetValues[f.key]!) : facetValues[f.key]}`).join(", ")}`)
                  : keepWhole(`More filters: ${closedFacets.map((f) => f.label.toLowerCase()).join(", ")}`)}
              </span>
            </summary>{" "}
            <div className="flex flex-wrap items-center gap-3 pt-2 [&>*]:min-w-0">{closedFacets.map(facetBox)}</div>
          </details>
        ) : null}{" "}
        {csvFailure ? (
          <RequestFailed what="The CSV" failure={csvFailure} onRetry={downloadCsv} />
        ) : null}

        {summary}

        {/* Status. Never let a filtered count read as the whole corpus, and
            never let a partial dataset read as a complete answer. */}
        {/* As tall as the "Load all" button, which leaves while the list loads. */}
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-3">
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            {firstLoading || nameAwaited ? (
              fullListFloor !== undefined ? (
                <>Loading every one of the {noun} {floorWords}…</>
              ) : (
                <>Loading all {corpusSize.toLocaleString("en-US")} {noun}…</>
              )
            ) : firstFailed ? (
              <span className="font-bold text-data-bad-ink">
                That list didn’t load. Showing the top{" "}
                {rows.length.toLocaleString("en-US")} only.
              </span>
            ) : partial ? (
              <>
                Showing the top {rows.length.toLocaleString("en-US")} of{" "}
                {corpusSize.toLocaleString("en-US")} {noun}.{" "}
                {fullListFloor !== undefined
                  ? `Search or sort to load every one ${floorWords}.`
                  : "Search or sort to read all of them."}
              </>
            ) : usingRemote && remote?.more ? (
              <>
                Showing the first{" "}
                <strong className="font-bold">
                  {remoteRows.length.toLocaleString("en-US")}
                </strong>{" "}
                {noun} whose name matches, busiest first. More match than one
                answer carries, so type more of the name to narrow it.
              </>
            ) : usingRemote ? (
              <>
                Found{" "}
                <strong className="font-bold">
                  {remoteRows.length.toLocaleString("en-US")}
                </strong>{" "}
                {noun} by name, searched across all of them.
              </>
            ) : filtersOn ? (
              <>
                <strong className="font-bold">
                  {matchedCount.toLocaleString("en-US")}
                </strong>{" "}
                of {listLength.toLocaleString("en-US")} {noun}
                {floored ? ` ${floorWords}` : ""} match
              </>
            ) : floored ? (
              <>
                The{" "}
                <strong className="font-bold">
                  {listLength.toLocaleString("en-US")}
                </strong>{" "}
                {noun} {floorWords}, of {corpusSize.toLocaleString("en-US")}. A name not listed
                here is looked up across all of them.
              </>
            ) : listLength === 1 ? (
              <>
                <strong className="font-bold">1</strong> in all
              </>
            ) : (
              <>
                All{" "}
                <strong className="font-bold">
                  {listLength.toLocaleString("en-US")}
                </strong>{" "}
                {noun}
              </>
            )}
          </p>

          {/* Wraps on a narrow phone: "Load all" and the rows picker ran 11px past a 320px screen. */}
          <div className="flex flex-wrap items-center gap-3">
            {partial && !firstLoading && (loadAll || serverList) ? (
              <button
                type="button"
                onClick={ensureAll}
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                {fullListFloor !== undefined
                  ? `Load all with ${fullListFloor}+ filings`
                  : `Load all ${corpusSize.toLocaleString("en-US")}`}
              </button>
            ) : null}{" "}
            <label className="flex min-h-[44px] items-center gap-2 text-sm text-muted-foreground">
              <span className="text-sm font-bold">
                Rows
              </span>{" "}
              <select
                value={pageSize}
                onChange={(e) => {
                  setView({ per: Number(e.target.value), page: 0 });
                }}
                className={`w-24 ${FIELD_BOX}`}
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>{`${n === 0 ? "All" : n} `}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </div>

      {/* A page the route didn't answer (a refusal says how long to wait); the first one's words are in the status. */}
      {serverFailure ? (
        <RequestFailed
          what={serverAnswer ? "That page" : `The full list of ${noun}`}
          failure={serverFailure}
          onRetry={() => setServerAttempt((n) => n + 1)}
          className="mt-4 bg-tint p-4 border-2 border-border"
        />
      ) : null}

      {/* The table scrolls inside its own box; the page never scrolls sideways. */}
      <ScrollBox label={caption} cue={wide} className="mt-4">
        <table className={`w-full ${fitPhone ? "sm:min-w-[560px]" : "min-w-[560px]"} border-t-2 border-[var(--object-border)] text-left text-sm`}>
          <caption className="sr-only">{caption}</caption>
          <thead className="dark border-b border-black bg-[#141414] text-foreground">
            <tr>
              {columns.map((c) => {
                const isSorted = c.key === sortKey;
                return (
                  <Fragment key={c.key}>
                      <th
                      scope="col"
                      aria-sort={isSorted ? (sortDesc ? "descending" : "ascending") : "none"}
                      className={
                        "p-0 " +
                        (c.numeric ? "text-right " : "") +
                        (c.secondary || c.fold ? "hidden sm:table-cell" : "")
                      }
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key, c.numeric)}
                        className={
                          "min-h-[44px] w-full px-3 py-2 text-sm font-semibold text-soft transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring " +
                          (fitPhone ? "max-sm:px-2 " : "") +
                          (wide ? "sm:px-2 " : "") +
                          (c.numeric ? "text-right" : "text-left") +
                          (isSorted ? " text-foreground" : "")
                        }
                      >
                        <span className={"inline-flex items-center gap-1.5" + (c.numeric ? " flex-row-reverse" : "")}>
                          {keepWhole(c.label)}
                          <SortMark dir={isSorted ? (sortDesc ? "desc" : "asc") : null} />
                        </span>
                        {/* Separator INSIDE the cell. Between two <th> it is
                            a whitespace text node whose parent is <tr>, which
                            is invalid HTML; React warns it will break
                            hydration, and the test runner surfaced exactly
                            that. Inside, it still separates the columns for
                            anything walking the DOM and costs no layout. */}
                        {" "}
                      </button>{" "}
                    </th>
                  </Fragment>
                );
              })}
            </tr>
          </thead>
          {/* A server page on its way: the rows in hand stay, dimmed, until it lands. */}
          <tbody
            aria-busy={(serverPhase && serverBusy) || holding ? true : undefined}
            className={cn("bg-card", ((serverPhase && serverBusy) || holding) && "opacity-60")}
          >
            {pageRows.map((row, i) => (
              <tr key={safePage * pageSize + i} className={cn("border-t border-border/40", pickedSize === null && i >= phoneSize && NARROW_HIDDEN)}>
                {/* Cells rendered from a map arrive with nothing between them,
                    so a row reads as one run of characters to anything walking
                    the DOM. A space between cells costs nothing in a table. */}
                {columns.map((c) => (
                  <Fragment key={c.key}>
                    <td
                      className={
                        "px-3 py-2.5 " +
                        // A table that takes the phone's width keeps a little less room between its columns there, and
                        // a row with folded figures lines its numbers up with the name.
                        (fitPhone ? "max-sm:px-2 " : "") +
                        (wide ? "sm:px-2 " : "") +
                        (folded.length ? "max-sm:align-top " : "") +
                        // With figures under the name, the name takes the spare width and a number or a date stays on one line.
                        (fitPhone && folded.length && c.key === foldHost ? "max-sm:w-full " : "") +
                        (fitPhone && folded.length && (c.numeric || c.date) ? "max-sm:whitespace-nowrap " : "") +
                        (c.numeric ? "text-right tabular-nums " : "") +
                        (c.secondary || c.fold ? "hidden sm:table-cell" : "")
                      }
                    >
                      {fitPhone && c.key === foldHost ? (
                        // A name that links gets a 44px box to tap on a phone, taken mostly from the cell's own
                        // padding. A one-word name longer than the screen (PRICEWATERHOUSECOOPERS) beside folded
                        // figures would hold the column wide, so there the box inside the cell has a real width and
                        // breaks only when it must.
                        <span
                          className={cn(
                            "max-sm:block max-sm:[&_a]:-my-2 max-sm:[&_a]:inline-block max-sm:[&_a]:py-[13px]",
                            folded.length > 0 && "max-sm:min-w-[5.5rem] max-sm:[overflow-wrap:anywhere]",
                          )}
                        >
                          {c.render(row, safePage * pageSize + i)}
                        </span>
                      ) : (
                        c.render(row, safePage * pageSize + i)
                      )}{" "}
                      {folded.length && c.key === foldHost ? (
                        <FoldedFigures
                          items={folded.map((f) => ({ key: f.key, label: f.sortLabel ?? f.label, value: f.render(row, safePage * pageSize + i) }))}
                        />
                      ) : null}
                    </td>
                  </Fragment>
                ))}
              </tr>
            ))}
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-8 text-center text-muted-foreground">
                  {remoteBusy
                    ? `Searching all ${noun}\u2026`
                    : remoteFailure
                      ? `The search across all ${noun} didn\u2019t come back, so this can only show rows already on the page.`
                      : remoteExtra
                      ? // "Nothing matches that" would be false with results
                        // sitting directly underneath. This table holds the
                        // PUBLISHED corpus; the block below holds the rest.
                        `Nothing in the published files matches that. There's more below.`
                      : `Nothing matches that. Clear the search and the filters to see the full list.`}
                {" "}
                <DidYouMean
                  className="mx-auto mt-4 max-w-2xl text-foreground [&_ul]:justify-center"
                  loading={nameSuggesting}
                  suggestions={didYouMean}
                />{" "}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </ScrollBox>

      {/* Numbered pages (the owner's call, Oct 21 2026). */}
      {pageCount > 1 ? (
        <Pagination
          page={safePage + 1}
          pageCount={pageCount}
          onPage={(n) => {
            ensureAll();
            setPage(n - 1);
          }}
          total={listed}
          perPage={effectiveSize}
          noun={noun}
          label={`${noun} pages`}
          scrollTo={tableTop}
          className="mt-6"
        />
      ) : null}

      {/* Results the columns above cannot describe. Kept out of the table on
          purpose - everything the table promises is a published statistic -
          and placed BELOW its pager, which belongs to the table and not to
          this block. */}
      {remoteFailure && q.length >= 2 ? (
        <RequestFailed
          what={`The search across all ${noun}`}
          failure={remoteFailure}
          onRetry={() => setRemoteAttempt((n) => n + 1)}
          className="mt-4 bg-tint p-4 border-2 border-border"
        />
      ) : null}
      {remoteExtra}
    </div>
  );
}
