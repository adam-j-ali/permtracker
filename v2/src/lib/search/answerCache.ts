/**
 * Search answers kept in this copy of the site for as long as their own Cache-Control allows, so the same search asked
 * again (a second reader, a reload, the way back from a case) reads nothing.
 *
 * WHY. Dec 22 2026, live: 1,715 search requests in an hour were 998 different ones, and the exact repeats took 25% of
 * the time search spent. A big name's status counts take 1.4 to 4.6 s each time, however well they're indexed.
 *
 * The key is the whole parsed search, the withheld names included, so an answer from before a name was withheld is
 * never given after. A search that names a case is never kept: its status has to be the newest one.
 */
import { ListCache } from "@/lib/lists/listCache";

import type { searchCases } from "./engine";
import { idOf, type FacetField } from "./plan";
import type { SearchQuery } from "./query";

/** The minutes the search route's own CACHE header gives an answer. */
const KEPT_MS = 900_000;
type Answer = Awaited<ReturnType<typeof searchCases>>;
type Counts = { value: string; n: number }[] | null;

type Rows = Record<string, unknown>[];

const LISTS = new ListCache<Answer>(KEPT_MS, 200);
const COUNTS = new ListCache<Counts>(KEPT_MS, 600);
const READS = new ListCache<Rows>(KEPT_MS, 600);

const namesACase = (q: SearchQuery): boolean => q.numbers !== null || idOf(q.text) !== null;

/** One page of a search's cases, read once per window. */
export function keptList(q: SearchQuery, load: () => Promise<Answer>): Promise<Answer> {
  return namesACase(q) ? load() : LISTS.get(JSON.stringify(q), load);
}

/** A filter's counts, read once per window. Counts given up on (null) aren't kept: a quieter minute can answer. */
export async function keptCounts(q: SearchQuery, field: FacetField, load: () => Promise<Counts>): Promise<Counts> {
  if (namesACase(q)) return load();
  const key = `${field} ${JSON.stringify(q)}`;
  const got = await COUNTS.get(key, load);
  if (got === null) COUNTS.delete(key);
  return got;
}

/**
 * One count's rows, read once per window whichever request asks (engine.ts ReadOptions.kept): a search of words sends
 * the list, the program chips and the status chips as three requests, and one count answers all three.
 */
export function keptRead(sql: string, args: readonly (string | number)[], load: () => Promise<Rows>): Promise<Rows> {
  return READS.get(JSON.stringify([sql, args]), load);
}

export function clearSearchAnswers(): void {
  READS.clear();
  LISTS.clear();
  COUNTS.clear();
}
