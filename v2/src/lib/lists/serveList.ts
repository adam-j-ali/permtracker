/**
 * The answer a server-paged list's route gives: one page, or the capped Download CSV, each counted against the
 * reader's address first. The rules (what matches, in what order, how a request is spelled) are in serverList.ts;
 * this is the route's half.
 */
import { NextResponse } from "next/server";

import { listPagingRefusal, takeListPage, type PagedList } from "@/lib/net/deepPaging";

import { toCsv, type CsvSpec } from "./csv";
import {
  CSV_ROW_CAP,
  csvCapNote,
  csvFilename,
  facetOptionsOf,
  filterSortList,
  suggestionsFor,
  viewKey,
  type ListAsk,
  type ListSpec,
} from "./serverList";

/** What a page opened before its list was paged on the server prints in its own failure line. */
export const OLDER_PAGE_SENTENCE = "This page was updated after you opened it. Reload it to see the cases.";

/**
 * A 410 for a page that was opened before its list was paged on the server, or null for a page's ask.
 *
 * A page asks for a page of a list through `listPageUrl`, which always names the order (`sort`). A page built before
 * the list was paged asked for the whole list with no order and read the rows out of the answer's figures, which no
 * longer carry them, so its table threw on `.length` of nothing. A tab stays open for days, so that page still asks.
 * It gets the sentence its own failure line prints, telling the reader to reload, and the whole list is never sent.
 * Checked before any read, so the refusal costs nothing.
 */
export function olderPageRefusal(p: URLSearchParams): NextResponse | null {
  if (p.has("sort")) return null;
  return NextResponse.json({ error: OLDER_PAGE_SENTENCE }, { status: 410, headers: { "Cache-Control": "no-store" } });
}

/** What a page answer carries besides its rows. */
export interface ListPageMeta {
  /** Where the page starts in the matching rows. */
  offset: number;
  /** Rows that match the search and the filters. */
  matched: number;
  /** Rows in the whole list. */
  all: number;
  /** Each filter's values across the whole list. */
  facetOptions: Record<string, string[]>;
  /** The line above the Download CSV button when the file holds the first rows of more, else null. */
  csvNote: string | null;
  /** Names close to a search that found nothing, for "did you mean". */
  suggestions: string[];
}

export type ListPageBody<P> = ListPageMeta & { rows: P[] };

/** How many sorted views a server copy keeps, and for how long: a reader paging through one view reuses it. */
const VIEW_MAX = 64;
const VIEW_TTL_MS = 5 * 60_000;

const views = new Map<string, { base: readonly unknown[]; at: number; rows: unknown[] }>();
const facetCache = new WeakMap<readonly unknown[], Record<string, string[]>>();

/** The matching rows in order, kept for a few minutes per list and view, and dropped when the list is read again. */
function sortedView<T>(key: string, base: readonly T[], spec: ListSpec<T>, ask: ListAsk, now: number): T[] {
  const k = `${key}#${viewKey(ask)}`;
  const hit = views.get(k);
  if (hit && hit.base === base && now - hit.at < VIEW_TTL_MS) {
    views.delete(k);
    views.set(k, hit);
    return hit.rows as T[];
  }
  views.delete(k);
  while (views.size >= VIEW_MAX) {
    const oldest = views.keys().next().value;
    if (oldest === undefined) break;
    views.delete(oldest);
  }
  const rows = filterSortList(base, spec, ask);
  views.set(k, { base, at: now, rows });
  return rows;
}

function facetsOf<T>(base: readonly T[], spec: ListSpec<T>): Record<string, string[]> {
  const hit = facetCache.get(base);
  if (hit) return hit;
  const out = facetOptionsOf(base, spec);
  facetCache.set(base, out);
  return out;
}

/** The matching rows in order, for a route that writes its own file (the case search's CSV has its own columns). */
export function sortedListView<T>(key: string, base: readonly T[], spec: ListSpec<T>, ask: ListAsk, now: number = Date.now()): T[] {
  return sortedView(key, base, spec, ask, now);
}

export function resetListViewsForTests(): void {
  views.clear();
}

export interface ServeListArgs<T, P> {
  list: PagedList;
  ask: ListAsk;
  /** The key the whole list is kept under, e.g. "entities:employer". */
  key: string;
  /** The whole list, from its cache. */
  load: () => Promise<readonly T[]>;
  spec: ListSpec<T>;
  /** A row as it travels, when it travels in another shape (the entity lists pack theirs). */
  pack?: (row: T) => P;
  /** The Download CSV's columns; a list without one answers a CSV request 400. */
  csv?: CsvSpec<T>;
  /** Cache headers for a page and a file. */
  headers: Record<string, string>;
  /** Anything else the answer carries (the stage's name, the day's figures). */
  extra?: Record<string, unknown>;
  now?: number;
}

export async function serveListPage<T, P = T>(request: Request, args: ServeListArgs<T, P>): Promise<NextResponse> {
  const { ask, spec } = args;
  const now = args.now ?? Date.now();
  if (ask.csv && !args.csv) {
    return NextResponse.json({ error: "this list has no CSV" }, { status: 400 });
  }
  // A page is charged before anything is read, at the rows it will hold.
  if (!ask.csv) {
    const taken = takeListPage(args.list, request, ask.offset, ask.limit, now);
    if (!taken.ok) return listPagingRefusal(taken.retryAfter);
  }
  const base = await args.load();
  const sorted = sortedView(args.key, base, spec, ask, now);

  if (ask.csv && args.csv) {
    const rows = sorted.slice(0, CSV_ROW_CAP);
    // A file is charged at the rows it holds, from the start of the list, before it's written.
    const taken = takeListPage(args.list, request, 0, Math.max(1, rows.length), now);
    if (!taken.ok) return listPagingRefusal(taken.retryAfter);
    const name = csvFilename(args.csv.filename, sorted.length);
    return new NextResponse(toCsv(args.csv, rows) + "\n", {
      headers: {
        ...args.headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
      },
    });
  }

  const page = sorted.slice(ask.offset, ask.offset + ask.limit);
  const body: ListPageBody<P | T> = {
    ...args.extra,
    rows: args.pack ? page.map(args.pack) : page,
    offset: ask.offset,
    matched: sorted.length,
    all: base.length,
    facetOptions: facetsOf(base, spec),
    csvNote: csvCapNote(sorted.length),
    suggestions: suggestionsFor(base, spec, ask, sorted.length),
  };
  return NextResponse.json(body, { headers: args.headers });
}
