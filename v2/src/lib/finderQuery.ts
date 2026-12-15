/**
 * The finder's filters, and its ask as one question to the case index (src/lib/search), for every DOL program the
 * index holds. Plain module, so the rules are tested without a database. The read is src/lib/findCase.ts.
 *
 * WHAT IT TAKES. Beside the employer, the job title, the law firm and the filing days (src/lib/caseFinder.ts), any of
 * the worksite's state and city, the days DOL decided the case, the yearly wage, and an order. Each finds cases alone
 * or with the rest, except a city: no index leads with one, so it narrows what another box finds.
 *
 * HOW IT'S READ. The filled boxes' words go to the index's words table, and every other filter to the index's own
 * columns, so the read is the search's own bounded plan: an index leads, at most INDEX_FOUND_MAX rows come back, and the
 * total is counted by the search's rules. The rows are then held to each box by the finder's own matching (a word of
 * the employer's name in the employer, never only in the job title), and to the city.
 */
import {
  boxFilled,
  cityFits,
  dayListOf,
  firmFits,
  jobFits,
  nameFits,
  realDay,
  type FinderAsk,
  type FinderProgram,
} from "@/lib/caseFinder";
import { EMPTY_QUERY, PER_MAX, type Program, type SearchQuery, type Sort } from "@/lib/search/query";

/** The case index's programs for each of the finder's: the three seasonal programs together, or each alone. */
export const INDEX_PROGRAMS: Record<FinderProgram, Program[]> = {
  perm: ["perm"],
  pwd: ["pwd"],
  lca: ["lca"],
  seasonal: ["h2a", "h2b", "cw1"],
  h2a: ["h2a"],
  h2b: ["h2b"],
  cw1: ["cw1"],
};

/** The orders a finder's list takes: every column a DOL case has, each way. A receipt's form and move day aren't one. */
export const FINDER_SORTS = [
  "filed-desc",
  "filed-asc",
  "decided-desc",
  "decided-asc",
  "wage-desc",
  "wage-asc",
  "days-asc",
  "days-desc",
  "employer-asc",
  "employer-desc",
  "job-asc",
  "job-desc",
  "state-asc",
  "state-desc",
  "firm-asc",
  "firm-desc",
  "status-asc",
  "status-desc",
  "case-asc",
  "case-desc",
] as const satisfies readonly Sort[];
export type FinderSort = (typeof FINDER_SORTS)[number];
export const FINDER_SORT_DEFAULT: FinderSort = "filed-desc";
const isFinderSort = (v: string): v is FinderSort => (FINDER_SORTS as readonly string[]).includes(v);

/** The longest city name taken. */
export const CITY_MAX = 60;
/** Above any real yearly wage: a typo is refused, not read. */
export const WAGE_MAX = 100_000_000;
const STATE_RE = /^[A-Z]{2}$/;
const CITY_RE = /^[\p{L}\p{N} .'-]+$/u;

export interface FinderFilters {
  state: string | null;
  city: string | null;
  decided: { from: string; to: string } | null;
  wageMin: number | null;
  wageMax: number | null;
  /** The order asked for, or null when none was (finderOrder picks it). */
  sort: FinderSort | null;
}

/**
 * The order a list is read in, each the walk of an index that leads with it: the one asked for; with none, the newest
 * decision first for decision days, a worksite or both a worksite and a wage, the highest wage first for a wage alone,
 * else the newest filing. DOL names a worksite and a wage only in its file of decided cases, so a walk by filing date
 * passes every case still waiting first. Measured on the live index (Dec 14 2026, 200 rows): a month of PERM decisions
 * and PERM in Texas, each listed by filing date, passed 1.5 s and were stopped; PERM wages over $400,000 by decision
 * date took 1.1 s; a month of decisions by decision date 0.06 s, Texas by decision date 0.9 s.
 */
export function finderOrder(f: FinderFilters): FinderSort {
  if (f.sort) return f.sort;
  if (f.decided !== null || f.state !== null || f.city !== null) return "decided-desc";
  if (f.wageMin !== null || f.wageMax !== null) return "wage-desc";
  return FINDER_SORT_DEFAULT;
}

/**
 * Cases one answer read through the index carries: the master search's own page limit, which its plans were measured
 * against, where the day lists' answers carry FOUND_MAX.
 */
export const INDEX_FOUND_MAX = PER_MAX;

export const FILTER_REFUSALS = {
  state: "A state is its two letters, like TX.",
  city: `A city is up to ${CITY_MAX} letters, spaces, dots, apostrophes or hyphens.`,
  cityAlone: "A city narrows what another box finds: add the state, the employer, the job title or the law firm.",
  decided: "Decision dates must be real days, like 2026-01-30.",
  decidedAhead: "That decision day hasn't come yet.",
  wage: "A wage is whole dollars a year, from 0 to 100,000,000.",
  sort: `The order must be one of ${FINDER_SORTS.join(", ")}.`,
} as const;

export type FiltersRead = { ok: true; filters: FinderFilters } | { ok: false; message: string };

const bad = (message: string): FiltersRead => ({ ok: false, message });

/**
 * The ask's filters, read and checked before anything is read: a state as its two letters, a city in its own words
 * and only beside another box, decision days as real days in either order (one alone is that day), a wage as whole
 * dollars in either order, and an order the finder takes.
 */
export function readFilters(ask: FinderAsk, today: string): FiltersRead {
  const state = (ask.state ?? "").trim().toUpperCase();
  if (state && !STATE_RE.test(state)) return bad(FILTER_REFUSALS.state);

  const city = (ask.city ?? "").trim().replace(/\s+/g, " ");
  if (city && (city.length > CITY_MAX || !CITY_RE.test(city))) return bad(FILTER_REFUSALS.city);
  if (city && !state && !boxFilled(ask.employer) && !boxFilled(ask.title) && !boxFilled(ask.firm)) return bad(FILTER_REFUSALS.cityAlone);

  const a = (ask.decidedFrom ?? "").trim();
  const b = (ask.decidedTo ?? "").trim();
  if ((a && !realDay(a)) || (b && !realDay(b))) return bad(FILTER_REFUSALS.decided);
  let decided: FinderFilters["decided"] = null;
  if (a || b) {
    const [from, to] = [a || b, b || a].sort() as [string, string];
    if (from > today) return bad(FILTER_REFUSALS.decidedAhead);
    decided = { from, to: to > today ? today : to };
  }

  const wages = [ask.wageMin ?? null, ask.wageMax ?? null];
  if (wages.some((w) => w !== null && (!Number.isFinite(w) || w < 0 || w > WAGE_MAX))) return bad(FILTER_REFUSALS.wage);
  const [lo, hi] = wages.map((w) => (w === null ? null : Math.round(w))) as [number | null, number | null];
  const [wageMin, wageMax] = lo !== null && hi !== null && lo > hi ? [hi, lo] : [lo, hi];

  const sortRaw = (ask.sort ?? "").trim();
  if (sortRaw && !isFinderSort(sortRaw)) return bad(FILTER_REFUSALS.sort);
  const sort: FinderSort | null = sortRaw && isFinderSort(sortRaw) ? sortRaw : null;

  return { ok: true, filters: { state: state || null, city: city || null, decided, wageMin, wageMax, sort } };
}

/**
 * Whether an ask is read through the case index rather than a window of the day lists: a filter the day lists don't
 * carry, an order other than the newest filing first, or a seasonal program on its own (the day lists hold the three
 * together).
 */
export function readThroughIndex(program: FinderProgram, f: FinderFilters): boolean {
  return (
    dayListOf(program) !== program ||
    f.state !== null ||
    f.city !== null ||
    f.decided !== null ||
    f.wageMin !== null ||
    f.wageMax !== null ||
    (f.sort !== null && f.sort !== FINDER_SORT_DEFAULT)
  );
}

/** The filled boxes' words, employer first: the index's words table must hold every one of them. */
export function askedWords(ask: Pick<FinderAsk, "employer" | "title" | "firm">): string | null {
  const words = [ask.employer, ask.title, ask.firm].filter(boxFilled).map((t) => t.trim().replace(/\s+/g, " "));
  return words.length ? words.join(" ") : null;
}

/**
 * The ask as the case index's query: the words of every filled box, the programs, the filing days (null for every
 * year), the decision days, the state, the wage and the order, one page of INDEX_FOUND_MAX. A city isn't a column the index
 * filters on, so it's held to the rows afterwards (fitsAsk).
 */
export function finderSearchQuery(
  program: FinderProgram,
  ask: Pick<FinderAsk, "employer" | "title" | "firm">,
  f: FinderFilters,
  filed: { from: string; to: string } | null,
): SearchQuery {
  return {
    ...EMPTY_QUERY,
    text: askedWords(ask),
    programs: INDEX_PROGRAMS[program],
    filedFrom: filed?.from ?? null,
    filedTo: filed?.to ?? null,
    decidedFrom: f.decided?.from ?? null,
    decidedTo: f.decided?.to ?? null,
    states: f.state ? [f.state] : [],
    wageMin: f.wageMin,
    wageMax: f.wageMax,
    sort: finderOrder(f),
    page: 1,
    per: INDEX_FOUND_MAX,
  };
}

/**
 * Whether an index row fits each filled box by the finder's own rules, and the city. The words table matches a word in
 * any column, so "acme" finds a job titled "Acme operator" too; held here, the employer's words must be the employer's.
 */
export function fitsAsk(
  row: { employer: string | null; job_title: string | null; firm: string | null; city?: unknown },
  ask: Pick<FinderAsk, "employer" | "title" | "firm">,
  city: string | null,
): boolean {
  if (boxFilled(ask.employer) && !nameFits(ask.employer, row.employer ?? "")) return false;
  if (boxFilled(ask.title) && !jobFits(ask.title, row.job_title ?? "")) return false;
  if (boxFilled(ask.firm) && !firmFits(ask.firm, row.firm)) return false;
  if (city !== null && !cityFits(city, typeof row.city === "string" ? row.city : null)) return false;
  return true;
}
