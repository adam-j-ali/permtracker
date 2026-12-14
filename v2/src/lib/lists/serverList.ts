/**
 * One page of a list, sorted, searched and filtered on the server.
 *
 * WHY (Nov 29 2026): the data must not be copyable in bulk by a script. Five lists answered a script with the whole
 * list in one request, because the shared table sorted, filtered and paged in the browser: the entity indexes, a
 * review stage's cases, a day of status changes, the decided feed and the case search. Each now answers one page of at most
 * `LIST_PAGE_MAX` rows, in the order and with the filters the reader picked, and every page is counted against the
 * reader's address (src/lib/net/deepPaging.ts). The tables still offer every sort, filter, search and page they did.
 *
 * ONE SET OF RULES ON BOTH SIDES. The sort is `compareNullsLast` (src/lib/tableSort.ts), the search a lower-case
 * substring over the row's own search text, a facet an exact match on the row's value: what the table did in the
 * browser, so a page reads the same as the slice the browser used to cut. The request's names live here too
 * (`listAskParams`), so the table and the route can't spell a parameter two ways.
 *
 * A plain module: the browser builds its requests with it and the routes read them with it.
 */
import { hasEveryWord, rankFuzzy } from "@/lib/fuzzy";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { compareNullsLast } from "@/lib/tableSort";

/** The most rows one page holds: the largest page the tables' rows-per-page choice asks for at once. */
export const LIST_PAGE_MAX = 100;
/** The most rows a Download CSV holds (owner, Nov 29 2026, 11:13 PM EST), in the reader's sort and filters. */
export const CSV_ROW_CAP = 1_000;
/** No list is this long; a larger offset is read as this, so the arithmetic stays small. */
const OFFSET_MAX = 1_000_000;
/** A facet value is a short code or label; anything longer is no facet and is dropped. */
export const FACET_VALUE_MAX = 120;
/** A facet travels as `f-<key>`. */
const FACET_PREFIX = "f-";

/** What a list can be sorted, filtered and searched by, as plain functions of a row. */
export interface ListSpec<T> {
  /** Sort key to the row's value; null sorts last in both directions. */
  sorts: Record<string, (row: T) => string | number | null>;
  /** Facet key to the row's value, or null where the facet doesn't apply. */
  facets?: Record<string, (row: T) => string | null>;
  /** What the search box reads; a list without one ignores `q`. */
  searchText?: (row: T) => string;
  /**
   * Fields the search box reads one at a time, in place of `searchText`: a row matches when any one holds the words,
   * never a run across two (the change feed's rule).
   */
  searchFields?: (row: T) => (string | null)[];
  /** The name a row goes by, for "did you mean" when a search finds nothing; the search text when unset. */
  suggestText?: (row: T) => string | null;
  /** Offer "did you mean" with a filter set too (the change feed does; the shared table doesn't). */
  suggestWithFilters?: boolean;
  /** The list's own parameters beyond the shared ones (a wage bound), read as strings into `ask.extra`. */
  extraParams?: readonly string[];
  /** Narrow the rows by `ask.extra`, after the search and the facets. */
  refine?: (rows: T[], extra: Readonly<Record<string, string>>) => T[];
}

/** The shortest search worth a "did you mean", and how many names one offers: the table's own numbers. */
const SUGGEST_FROM = 3;
const SUGGESTIONS = 5;

/**
 * Names in the whole list close to a search that found nothing, for "did you mean". The table used to rank its
 * whole list in the browser; the route has the list now, so it ranks it, each name once.
 */
export function suggestionsFor<T>(all: readonly T[], spec: ListSpec<T>, ask: ListAsk, matched: number): string[] {
  const label = spec.suggestText ?? spec.searchText;
  if (!label || matched > 0 || ask.q.length < SUGGEST_FROM) return [];
  if (!spec.suggestWithFilters && Object.keys(ask.facets).length > 0) return [];
  const names = new Set<string>();
  for (const r of all) {
    const l = (label(r) ?? "").trim();
    if (l) names.add(l);
  }
  return rankFuzzy(ask.q, [...names], (n) => n, { limit: SUGGESTIONS }).map((r) => r.item);
}

export interface ListAsk {
  q: string;
  sort: string;
  desc: boolean;
  offset: number;
  limit: number;
  facets: Record<string, string>;
  /** The list's own parameters (`ListSpec.extraParams`). */
  extra: Record<string, string>;
  /** The Download CSV: the first `CSV_ROW_CAP` rows in this order, as a file. */
  csv: boolean;
}

export interface ListDefaults {
  sort: string;
  desc: boolean;
  limit: number;
}

function whole(raw: string | null, fallback: number, max: number): number {
  if (raw === null || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(0, Math.floor(n)));
}

/** Read a page request. Anything malformed falls back to the list's own default, never to a bigger answer. */
export function readListAsk<T>(p: URLSearchParams, spec: ListSpec<T>, defaults: ListDefaults): ListAsk {
  const sortAsked = p.get("sort");
  const sort = sortAsked !== null && Object.hasOwn(spec.sorts, sortAsked) ? sortAsked : defaults.sort;
  const dir = p.get("dir");
  const desc = dir === "asc" ? false : dir === "desc" ? true : sort === defaults.sort ? defaults.desc : false;
  const facets: Record<string, string> = {};
  for (const key of Object.keys(spec.facets ?? {})) {
    const v = (p.get(`${FACET_PREFIX}${key}`) ?? "").trim();
    if (v && v.length <= FACET_VALUE_MAX) facets[key] = v;
  }
  const extra: Record<string, string> = {};
  for (const key of spec.extraParams ?? []) {
    const v = (p.get(key) ?? "").trim();
    if (v && v.length <= FACET_VALUE_MAX) extra[key] = v;
  }
  return {
    q: spec.searchText || spec.searchFields ? (p.get("q") ?? "").slice(0, SEARCH_TEXT_MAX).trim() : "",
    sort,
    desc,
    offset: whole(p.get("offset"), 0, OFFSET_MAX),
    limit: Math.max(1, whole(p.get("limit"), defaults.limit, LIST_PAGE_MAX)),
    facets,
    extra,
    csv: p.get("format") === "csv",
  };
}

/** The request for one page, in the names `readListAsk` reads. */
export function listAskParams(
  ask: Omit<ListAsk, "csv" | "extra"> & { csv?: boolean; extra?: Record<string, string> },
): URLSearchParams {
  const s = new URLSearchParams();
  if (ask.q.trim()) s.set("q", ask.q.trim().slice(0, SEARCH_TEXT_MAX));
  s.set("sort", ask.sort);
  s.set("dir", ask.desc ? "desc" : "asc");
  for (const [k, v] of Object.entries(ask.facets).sort(([a], [b]) => a.localeCompare(b))) {
    if (v) s.set(`${FACET_PREFIX}${k}`, v);
  }
  for (const [k, v] of Object.entries(ask.extra ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (v) s.set(k, v);
  }
  if (ask.csv) {
    s.set("format", "csv");
  } else {
    s.set("offset", String(ask.offset));
    s.set("limit", String(ask.limit));
  }
  return s;
}

/** The part of a request that decides which rows match and in what order: the key a sorted view is kept under. */
export function viewKey(ask: ListAsk): string {
  const f = Object.entries(ask.facets)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  const x = Object.entries(ask.extra)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return `${ask.q.toLowerCase()}|${ask.sort}|${ask.desc ? "d" : "a"}|${f}|${x}`;
}

/** Whether a row holds the search's words (the site's one plain search, hasEveryWord), in one field or its text. */
function matchesSearch<T>(spec: ListSpec<T>, row: T, q: string): boolean {
  if (spec.searchFields) return spec.searchFields(row).some((v) => hasEveryWord(q, [v]));
  return spec.searchText ? hasEveryWord(q, [spec.searchText(row)]) : true;
}

/** Every row that matches the search and the facets, in the asked order. A stable sort, so ties keep the list's order. */
export function filterSortList<T>(all: readonly T[], spec: ListSpec<T>, ask: ListAsk): T[] {
  const q = ask.q.toLowerCase();
  let out = q ? all.filter((r) => matchesSearch(spec, r, q)) : [...all];
  for (const [key, want] of Object.entries(ask.facets)) {
    const get = spec.facets?.[key];
    if (get) out = out.filter((r) => get(r) === want);
  }
  if (spec.refine && Object.keys(ask.extra).length > 0) out = spec.refine(out, ask.extra);
  const get = spec.sorts[ask.sort];
  if (get) {
    const dir = ask.desc ? -1 : 1;
    out.sort((a, b) => compareNullsLast(get(a), get(b), dir));
  }
  return out;
}

/** Each facet's values across the whole list, A to Z: what the table's filter boxes offer. */
export function facetOptionsOf<T>(all: readonly T[], spec: ListSpec<T>): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [key, get] of Object.entries(spec.facets ?? {})) {
    const seen = new Set<string>();
    for (const r of all) {
      const v = get(r);
      if (v) seen.add(v);
    }
    out[key] = [...seen].sort((a, b) => a.localeCompare(b));
  }
  return out;
}

/** The words above the Download CSV button and in a capped file's name, or null when the file holds every row. */
export function csvCapNote(matched: number, cap: number = CSV_ROW_CAP): string | null {
  if (matched <= cap) return null;
  return `The first ${cap.toLocaleString("en-US")} of ${matched.toLocaleString("en-US")} rows, in the order shown.`;
}

/** A capped file says so in its name: `perm-employers.csv` holding 1,000 of 11,138 is `perm-employers-first-1000-of-11138.csv`. */
export function csvFilename(filename: string, matched: number, cap: number = CSV_ROW_CAP): string {
  if (matched <= cap) return filename;
  const dot = filename.toLowerCase().endsWith(".csv") ? filename.length - 4 : filename.length;
  return `${filename.slice(0, dot)}-first-${cap}-of-${matched}${filename.slice(dot) || ".csv"}`;
}
