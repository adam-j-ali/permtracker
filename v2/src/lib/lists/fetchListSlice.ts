/**
 * The browser's half of a server-paged list: ask a route for the rows a table shows, a page of at most
 * `LIST_PAGE_MAX` at a time, and the Download CSV.
 *
 * A table page bigger than one request (the 250 and All a table offers) is several requests, three at a time, in
 * order, each counted against the reader's address like any page. A refused or failed request throws a
 * `FetchFailureError` whose words the table shows (the route's own sentence for a 429).
 *
 * Every request goes through `dataFetch`, so a list behind Cloudflare's browser check gets Turnstile's clearance
 * first, and a challenged page is asked once more after the reader passes the check (src/lib/net/clearance.ts).
 */
import { FetchFailureError, failureFromResponse } from "@/lib/fetchFailure";
import { dataFetch } from "@/lib/net/dataFetch";

import { LIST_PAGE_MAX, listAskParams, type ListAsk } from "./serverList";

/** What a page answer carries; the route's `ListPageBody` (src/lib/lists/serveList.ts), rows decoded. */
export interface ListSlice<T> {
  rows: T[];
  matched: number;
  all: number;
  facetOptions: Record<string, string[]>;
  csvNote: string | null;
  suggestions: string[];
  /** The first answer whole, for what a list's route carries besides the page (the change feed's day). */
  body: Record<string, unknown>;
}

export type ListSliceAsk = Omit<ListAsk, "offset" | "limit" | "csv" | "extra"> & { extra?: Record<string, string> };

function withParams(endpoint: string, params: URLSearchParams): string {
  return `${endpoint}${endpoint.includes("?") ? "&" : "?"}${params.toString()}`;
}

/** The address of one page of a list: rows `offset` to `offset + limit` (100 at most) in the ask's order. */
export function listPageUrl(endpoint: string, ask: ListSliceAsk, offset: number, limit: number): string {
  return withParams(endpoint, listAskParams({ ...ask, offset, limit: Math.min(limit, LIST_PAGE_MAX) }));
}

/**
 * The requests a table page of `size` rows takes, 100 rows each: one for a page of 100 or fewer, three for 250. For a
 * table that asks through fixed request slots (hooks can't sit in a loop), `max` of them.
 */
export function pageSlots(offset: number, size: number, max = 3): { offset: number; limit: number }[] {
  const out: { offset: number; limit: number }[] = [];
  for (let o = offset; o < offset + size && out.length < max; o += LIST_PAGE_MAX) {
    out.push({ offset: o, limit: Math.min(LIST_PAGE_MAX, offset + size - o) });
  }
  return out;
}

/** How many requests a slice runs at once. */
const AT_ONCE = 3;

/**
 * Rows `offset` to `offset + count` of the list as the ask orders it; `count` 0 is every row from `offset` on.
 */
export async function fetchListSlice<T>(
  endpoint: string,
  ask: ListSliceAsk,
  offset: number,
  count: number,
  decode?: (raw: unknown) => T,
  signal?: AbortSignal,
): Promise<ListSlice<T>> {
  const get = async (o: number, n: number): Promise<ListSlice<T>> => {
    const res = await dataFetch(withParams(endpoint, listAskParams({ ...ask, offset: o, limit: n })), {
      headers: { accept: "application/json" },
      signal,
    });
    if (!res.ok) throw new FetchFailureError(await failureFromResponse(res));
    const body = (await res.json()) as Partial<ListSlice<unknown>> & Record<string, unknown>;
    if (!Array.isArray(body.rows) || typeof body.matched !== "number") {
      throw new Error(`${endpoint}: malformed page`);
    }
    return {
      rows: decode ? body.rows.map(decode) : (body.rows as T[]),
      matched: body.matched,
      all: typeof body.all === "number" ? body.all : body.matched,
      facetOptions: body.facetOptions ?? {},
      csvNote: body.csvNote ?? null,
      suggestions: Array.isArray(body.suggestions) ? body.suggestions : [],
      body,
    };
  };

  const first = await get(offset, count === 0 ? LIST_PAGE_MAX : Math.min(count, LIST_PAGE_MAX));
  const end = count === 0 ? first.matched : Math.min(first.matched, offset + count);
  const starts: number[] = [];
  for (let o = offset + LIST_PAGE_MAX; o < end; o += LIST_PAGE_MAX) starts.push(o);
  const rows = [...first.rows];
  for (let i = 0; i < starts.length; i += AT_ONCE) {
    const parts = await Promise.all(starts.slice(i, i + AT_ONCE).map((o) => get(o, Math.min(LIST_PAGE_MAX, end - o))));
    for (const p of parts) rows.push(...p.rows);
  }
  return { ...first, rows };
}

/** Download the list's CSV (the first 1,000 rows in the ask's order), saved under the name the route gives it. */
export async function downloadListCsv(endpoint: string, ask: ListSliceAsk, fallbackName: string): Promise<void> {
  const res = await dataFetch(withParams(endpoint, listAskParams({ ...ask, offset: 0, limit: LIST_PAGE_MAX, csv: true })), {
    headers: { accept: "text/csv" },
  });
  if (!res.ok) throw new FetchFailureError(await failureFromResponse(res));
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
