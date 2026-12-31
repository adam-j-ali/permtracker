/**
 * The master search's engine (U1, Dec 2026): runs the planner's reads on the case index and puts the answer together.
 *
 * OWNS: reading both index tables when a search spans the main and the LCA databases, merging their pages in the
 * search's own order (the same order SQL gives one table: plan.ts ORDER), the total over both, the series filled out
 * to every period with the one in progress marked, the facet counts over both, a comparison's two periods counted
 * by status with the change between them (compare.ts picks the periods), and, for a list of case numbers, naming the
 * numbers no record holds. It reads through a Reader, so the
 * site passes the database client (src/lib/db/client.ts `rows`, which also masks a name withheld at its owner's
 * request) and the tests pass SQLite.
 */

import { ranPastDeadline } from "./tooBroad";
import { dayNumber } from "@/lib/time";
import { change, comparisonFor, type Change, type Preset } from "./compare";
import { isCurrent, periodLabel, periodOf, periodsCovering, type Grain, type Period } from "./periods";
import {
  BROAD_ATTRS,
  BROAD_WORDS,
  bySortIndex,
  countIn,
  countsOnly,
  facetHere,
  idOf,
  LETTER_FETCH_MAX,
  listedSort,
  attributesOf,
  countedInSlim,
  onlyProgram,
  countedByTally,
  planAttributeCount,
  planCountryWalk,
  planFacets,
  planLetterList,
  planList,
  planListed,
  planOtherDate,
  planSeries,
  planSlimSeries,
  planWordCount,
  planSlimFacets,
  planSlimList,
  planSlimSorted,
  RANGE_FETCH_MAX,
  RECEIPTS_FETCH_MAX,
  receiptsFetched,
  rangeRowids,
  sortedHere,
  sortKeyOf,
  SLIM_MATCHES_MAX,
  slimLed,
  cutFromSlim,
  type Opened,
  openedLead,
  planOpenedCount,
  type SlimLead,
  sortRefusal,
  tablesFor,
  type FacetField,
  type IndexTable,
  type Lens,
  type ListPlan,
} from "./plan";
import { DEFAULT_SORT, EMPTY_QUERY, STATUS_GROUPS, type SearchQuery, type Sort, type StatusGroup } from "./query";
import { cellsKept, groupOfCode, wordCells } from "./slim";
import { sortWalkBuilt, type IndexNames } from "./sortIndexes";
import { byExpiry } from "./wageExpiry";

type Arg = string | number;
/**
 * How a read is asked for. `withinMs`: the longest it may take, for one the search can answer without. `kept`: a small
 * count several requests of one search page ask for, so the reader may answer it from the last time (answerCache.ts).
 */
export interface ReadOptions {
  withinMs?: number;
  kept?: boolean;
}
export type Reader = (sql: string, args: Arg[], table: IndexTable, options?: ReadOptions) => Promise<Record<string, unknown>[]>;

/** A row of the case index, as the search shows it. */
export interface SearchRow {
  program: string;
  case_number: string;
  status: string | null;
  status_group: StatusGroup;
  filed_on: string | null;
  decided_on: string | null;
  decided_seen: number | null;
  employer: string | null;
  employer_slug: string | null;
  job_title: string | null;
  state: string | null;
  wage_yearly: number | null;
  firm: string | null;
  firm_slug: string | null;
  form: string | null;
  sources: string | null;
  /** The occupation's job code, the visa class, and the wage in DOL's own unit, where DOL's file or a posting has them. */
  soc_group?: string | null;
  visa_class?: string | null;
  /** The worker's country of citizenship, on a PERM case. */
  country?: string | null;
  wage?: number | string | null;
  wage_unit?: string | null;
  /** On a search about moves: the newest move that matched, as "from|to|day" (plan.ts planList). */
  moved?: string | null;
  /**
   * A USCIS receipt's own (Dec 9 2026, the receipts' table): the day its status last moved as our sample saw it (none
   * when it hasn't moved since the sample first saw it), the day the sample first saw its status, and its block.
   * The day it was last checked is read as the page is shown (getCheckedDays). Its filed_on is the first day of the
   * month USCIS received it.
   */
  moved_on?: string | null;
  received_on?: string | null;
  since_on?: string | null;
  block?: string | null;
  [column: string]: unknown;
}

/**
 * The deepest page a search spanning both databases goes to. Each database is read from its first row to the page's
 * last, then merged, so the depth is bounded; a search on one program pages to the end.
 */
export const MERGED_PAGE_MAX = 20;

export interface SearchAnswer {
  rows: SearchRow[];
  total: number;
  page: number;
  refused: string[];
  direct?: ListPlan["direct"];
  tables: IndexTable[];
}

const num = (v: unknown): number => (typeof v === "number" ? v : Number(v));

/** SQLite's NOCASE: ASCII letters folded, nothing else. */
const nocase = (v: unknown): string | null => (typeof v === "string" ? v.replace(/[A-Z]/g, (c) => c.toLowerCase()) : null);
/** A column a row may not have at all (a receipt has no employer, a DOL case no move day): missing either way. */
const textOf = (v: unknown): string | null => (typeof v === "string" ? v : null);

/**
 * Two rows in `sort`'s order, the same rule as plan.ts orderOf: unknowns last, then the key, then the case number. A
 * row from a table without the sort's column has no key (plan.ts SORT_COLUMNS): a DOL case has no receipt form, a
 * receipt no employer or wage, and neither is ordered by a value its own table doesn't sort by.
 */
export function compareRows(sort: Sort, a: SearchRow, b: SearchRow): number {
  const desc = sort.endsWith("-desc");
  const key = (r: SearchRow): string | number | null => {
    if (!sortedHere(sort, r.program === "uscis" ? "uscis_receipts" : r.program === "lca" ? "lca_search" : "case_search")) return null;
    switch (sortKeyOf(sort)) {
      case "filed":
        return textOf(r.filed_on);
      case "decided":
        return textOf(r.decided_on);
      case "wage":
        return r.wage_yearly === null || r.wage_yearly === undefined ? null : num(r.wage_yearly);
      case "days":
        return r.decided_on && r.filed_on ? dayNumber(r.decided_on) - dayNumber(r.filed_on) : null;
      case "employer":
        return nocase(r.employer);
      case "case":
        return r.case_number;
      case "status":
        return nocase(r.status);
      case "job":
        return nocase(r.job_title);
      case "occupation":
        return textOf(r.soc_group);
      case "state":
        return textOf(r.state);
      case "firm":
        return nocase(r.firm);
      case "visa":
        return textOf(r.visa_class);
      case "country":
        return textOf(r.country);
      case "form":
        return textOf(r.form);
      case "received":
        return textOf(r.received_on);
      case "moved":
        return textOf(r.moved_on);
    }
  };
  const ka = key(a);
  const kb = key(b);
  if (ka === null && kb !== null) return 1;
  if (kb === null && ka !== null) return -1;
  const byKey = ka === null || kb === null || ka === kb ? 0 : ka < kb ? -1 : 1;
  const byNumber = a.case_number === b.case_number ? 0 : a.case_number < b.case_number ? -1 : 1;
  const order = byKey !== 0 ? byKey : byNumber;
  return desc ? -order : order;
}

/** How long the count that tells a common word from a rare one may read (wordsOver). */
export const WORDS_COUNT_MS = 3000;

/** One page of cases and the total, across every table the search reads. */
/**
 * Whether a search's words match more than `cap` cases in `table`. The exact words are counted first: their matches are
 * a part of the prefix's, so an exact count over the line settles it without the prefix count, which builds a common
 * word's whole match list before counting (Dec 8 2026, live: "software"* 1.9 s to 2,001; the exact words 0.06 s).
 * Under the line (a rare word, or one still being typed), the prefix count decides, as before.
 *
 * Only a common word's count is slow, so one still running after WORDS_COUNT_MS is over the line: it had held the
 * search to the 20 s deadline and failed it (Dec 24 2026, live).
 */
async function wordsOver(q: SearchQuery, table: IndexTable, cap: number, read: Reader): Promise<boolean> {
  const exact = planWordCount(q, table, cap, true);
  if (!exact) return false;
  const over = async (plan: { sql: string; args: Arg[] }) => {
    try {
      return num((await read(plan.sql, plan.args, table, { withinMs: WORDS_COUNT_MS, kept: true }))[0]?.n ?? 0) > cap;
    } catch (e) {
      const ran = ranPastDeadline(e);
      if (ran === null) throw e;
      // One that spent its time waiting for a reader says nothing of the word, so it's asked again with the usual time.
      return ran * 1000 >= WORDS_COUNT_MS / 2 || num((await read(plan.sql, plan.args, table))[0]?.n ?? 0) > cap;
    }
  };
  if (await over(exact)) return true;
  const prefix = planWordCount(q, table, cap);
  return !!prefix && (await over(prefix));
}

/** Whether a search's words match more than BROAD_WORDS cases in `table` (see ListShape in plan.ts). */
function broadWordsIn(q: SearchQuery, table: IndexTable, read: Reader): Promise<boolean> {
  return wordsOver(q, table, BROAD_WORDS, read);
}

/** Whether a state, occupation or visa search matches more than BROAD_ATTRS cases in `table` (planAttributeCount). */
async function broadAttrsIn(q: SearchQuery, table: IndexTable, read: Reader): Promise<boolean> {
  const count = planAttributeCount(q, table);
  if (!count) return false;
  const got = await read(count.sql, count.args, table, { kept: true });
  return num(got[0]?.n ?? 0) > BROAD_ATTRS;
}

/**
 * How the slim table answers a search (plan.ts slimLed), and `by`, a status or a wage few enough cases have to find
 * them. It's read whole only for a filter that many cases have.
 */
async function slimLead(q: SearchQuery, table: IndexTable, read: Reader, built?: IndexNames, field?: FacetField): Promise<{ lead: SlimLead; by: Opened | null } | null> {
  const lead = slimLed(q, table, built?.[table], field);
  if (!lead) return null;
  if (lead === "words" || lead === "names") return { lead, by: null };
  const opened = planOpenedCount(q, table, field);
  const by = opened ? openedLead((await read(opened.sql, opened.args, table, { kept: true }))[0]) : null;
  if (by || lead === "range") return { lead, by };
  const attributes = attributesOf(q, field);
  return planAttributeCount(attributes, table) && !(await broadAttrsIn(attributes, table, read)) ? null : { lead, by };
}

/** Whether anything but the words narrows the search (paging and sort narrow nothing, nor do the courts' picks). */
function narrowedBeyondWords(q: SearchQuery): boolean {
  const free = new Set(["text", "sort", "page", "per", "court", "records"]);
  return (Object.keys(EMPTY_QUERY) as (keyof SearchQuery)[]).some(
    (k) => !free.has(k) && JSON.stringify(q[k]) !== JSON.stringify(EMPTY_QUERY[k]),
  );
}

/**
 * How one table's list is read, with its count when the count decided it. Words that match over BROAD_WORDS in all
 * walk the date index, newest first, testing each case against them. With any other filter, they're counted with
 * that filter first (the list's own count, so nothing is read twice), and a few are read through that filter's
 * index instead: a walk can only stop early when the matches are thick (Dec 2 2026, live: "amazon" with PERM, 42,902 matches, walked in 0.4 s; with
 * H-2A, where none match, the walk read the whole index, 55 s).
 */
/**
 * The search as one table reads it: a program filter that holds every row of the table narrows nothing there, so it's
 * left out and the words count themselves and walk the dates (lca_search holds LCAs alone; Dec 2 2026, live: "infosys"
 * in LCAs counted itself through the program index, every LCA read, 7.4 s).
 */
function forTable(q: SearchQuery, table: IndexTable): SearchQuery {
  return table === "lca_search" && q.programs.includes("lca") ? { ...q, programs: [] } : q;
}

/**
 * A list in any order but DOL's dates (plan.ts planSorted, Dec 9 2026) walks its sort's own index past this many
 * matches when every filter is one that index holds (a DOL case's program and status group; a receipt's form, status,
 * status group and number), so each case the walk passes is tested from the index alone and a page of 25 reads a few hundred
 * index entries; under it, the few are fetched through their filters' own indexes and sorted.
 */
export const SORT_WALK_FROM = 2000;
/**
 * The same line when another filter (words, an employer, a worksite, a date) is a test the walk must open each case to
 * make: past it the walk still finds a page within a few thousand cases, under it fetching the matches and sorting them
 * is the cheaper read.
 */
export const SORT_FETCH_MAX = 20_000;

/** Whether every filter is one the sort's index holds beside the sort (scripts/build_case_index.py SORT_INDEXES). */
function walkTestsFromIndex(q: SearchQuery, table: IndexTable): boolean {
  if (table !== "uscis_receipts") return countsOnly(q);
  const covered: SearchQuery = { ...q, groups: [], statuses: [], forms: [], centers: [], blocks: [], programs: [] };
  return countsOnly(covered);
}

/** The most matches fetched through their filters and sorted: past it, the list walks its sort's own index. */
function fetchMaxOf(q: SearchQuery, table: IndexTable, built?: ReadonlySet<string>): number {
  if (receiptsFetched(q, table)) return RECEIPTS_FETCH_MAX;
  if (walkTestsFromIndex(q, table)) return SORT_WALK_FROM;
  // A short range's cases lie near each other in the file, so many more are fetched and sorted: a walk of a column
  // that few of them have reads it whole (Dec 25 2026, live: a month of LCAs too new for DOL to have published a wage).
  return rangeRowids(q, table, built) ? RANGE_FETCH_MAX : SORT_FETCH_MAX;
}

/** A list too long to sort on the fly, in an order whose own index isn't built yet (sortIndexes.ts). */
class SortNotBuilt extends Error {}

const SORT_NOT_BUILT =
  "Sorting a list this long in that order is being added to search, so it's listed newest first for now. Narrow the search to sort it that way";

export async function listFor(
  asked: SearchQuery,
  table: IndexTable,
  read: Reader,
  built?: IndexNames,
): Promise<{ plan: ListPlan; total: number | null }> {
  const q = forTable(asked, table);
  const names = built?.[table];
  const slim = await slimLead(q, table, read, built);
  const lead = slim?.lead ?? null;
  const counted = (plan: ListPlan): ListPlan => (slim ? countedInSlim(plan, q, table) : plan);
  const byCountry = planCountryWalk(q, table, names);
  if (byCountry) return { plan: slim && !countedByTally(q, table, names) ? countedInSlim(byCountry, q, table) : byCountry, total: null };
  if (slim?.by) return { plan: planSlimSorted(q, table, slim.by), total: null };
  if (bySortIndex(q, table)) {
    // Counted first, through the slim table or the filters' own indexes: the count says whether the matches are few
    // enough to sort.
    const fetched = slim ? planSlimSorted(q, table) : planList(q, table, false, false, false, false, names);
    const total = await readCount(fetched, q, table, read);
    const walk = total > fetchMaxOf(q, table, names);
    // Walking an index that isn't built would sort every match: the search keeps its default order instead.
    if (walk && names && !sortWalkBuilt(q, table, names)) throw new SortNotBuilt(SORT_NOT_BUILT);
    return { plan: walk ? planList(q, table, false, false, false, true, names) : fetched, total };
  }
  const other = planOtherDate(q, table, names);
  if (other && (names?.has(other.index) ?? true)) {
    const got = (await read(other.days.sql, other.days.args, table))[0];
    const n = num(got?.n ?? 0);
    if (other.fits(n, got?.own === null || got?.own === undefined ? null : num(got.own))) return { plan: other.plan, total: other.exact ? n : null };
  }
  const letters = planLetterList(q, table, names);
  if (letters) {
    const total = await readCount(letters, q, table, read);
    return { plan: total > LETTER_FETCH_MAX ? planList(q, table, false, false, false, false, names) : letters, total };
  }
  // An employer's or a firm's cases, those a walk down the dates would open one by one (an exact status, a wage) or pass
  // for long (an occupation with a visa), or the words', unless they match so many that the walk finds a page sooner.
  const cut = lead === "names" || (lead !== null && lead !== "words" && cutFromSlim(q)) || (lead === "words" && !(await wordsOver(q, table, SLIM_MATCHES_MAX, read)));
  if (cut) return { plan: planSlimList(q, table), total: null };
  const [words, attrs] = await Promise.all([broadWordsIn(q, table, read), broadAttrsIn(q, table, read)]);
  if (!words || !narrowedBeyondWords(q)) return { plan: counted(planList(q, table, words, attrs, words, false, names)), total: null };
  const walked = counted(planList(q, table, true, attrs, true, false, names));
  const total = await readCount(walked, q, table, read);
  // Few: the filter's own index leads and the words test each case it reads (Dec 2 2026, live: "amazon" with H-2A,
  // 0.12 s; fetched through the words' 67,297 matches, 21 s).
  return { plan: total > BROAD_WORDS ? walked : planList(q, table, true, attrs, false, false, names), total };
}

/** How many cases a list's own search matches in `table`. */
async function readCount(plan: ListPlan, q: SearchQuery, table: IndexTable, read: Reader): Promise<number> {
  return countIn(plan, q, await read(plan.countSql, plan.countArgs, table, { kept: plan.cells }));
}

/** One list's rows and its count: the count already taken when it decided the plan. */
async function readList(plan: ListPlan, total: number | null, q: SearchQuery, table: IndexTable, read: Reader) {
  const [rows, count] = await Promise.all([read(plan.sql, plan.args, table), total ?? readCount(plan, q, table, read)]);
  return { rows: rows as SearchRow[], total: count };
}

/** The most missing numbers one refusal names; the rest are counted. */
const MISSING_NAMED = 10;

/**
 * A list's case numbers that no record holds, in the list's order, read by key from every table its numbers can be in,
 * whatever else the search asks: a number another filter leaves out is still held, so it isn't named.
 */
async function unheld(q: SearchQuery, read: Reader): Promise<string[]> {
  // A case number typed as the words opens that case, and the list isn't read (plan.ts whereOf).
  if (!q.numbers?.length || idOf(q.text)) return [];
  const held = new Set<string>();
  await Promise.all(
    (["case_search", "lca_search", "uscis_receipts"] as const).map(async (table) => {
      const plan = planListed(q, table);
      if (plan) for (const r of await read(plan.sql, plan.args, table)) held.add(String(r.case_number));
    }),
  );
  return q.numbers.filter((n) => !held.has(n));
}

/** The words naming a list's numbers no record holds; null when every one is held. */
function unheldWords(missing: readonly string[], listed: number): string | null {
  if (!missing.length) return null;
  if (missing.length === 1) return `${missing[0]} isn't among the cases this search holds, so it isn't listed`;
  const shown = missing.slice(0, MISSING_NAMED).join(", ");
  const more = missing.length > MISSING_NAMED ? `, and ${missing.length - MISSING_NAMED} more` : "";
  return `${missing.length} of the ${listed} case numbers aren't among the cases this search holds, so they aren't listed: ${shown}${more}`;
}

/** One table's page of cases, with the plan that read it. */
async function pageOf(q: SearchQuery, table: IndexTable, read: Reader, built?: IndexNames) {
  const { plan, total: decided } = await listFor(q, table, read, built);
  return { plan, ...(await readList(plan, decided, q, table, read)) };
}

/**
 * One page of the search's cases. `built`: each table's built index names (sortIndexes.ts), so a list too long to sort
 * on the fly in an order whose own index isn't built yet is listed in the default order, with words saying so; left
 * out, every index is taken as built.
 */
export async function searchCases(typed: SearchQuery, read: Reader, built?: IndexNames): Promise<SearchAnswer> {
  const { query: asked, refused } = byExpiry(typed);
  const answer = await searchOrDefaultSort(asked, read, built);
  return refused.length ? { ...answer, refused: [...refused, ...answer.refused] } : answer;
}

async function searchOrDefaultSort(asked: SearchQuery, read: Reader, built?: IndexNames): Promise<SearchAnswer> {
  try {
    return await searchIn(asked, read, built);
  } catch (err) {
    if (!(err instanceof SortNotBuilt)) throw err;
    const answer = await searchIn({ ...asked, sort: DEFAULT_SORT }, read, built);
    return { ...answer, refused: [err.message, ...answer.refused] };
  }
}

async function searchIn(asked: SearchQuery, read: Reader, built?: IndexNames): Promise<SearchAnswer> {
  const tables = tablesFor(asked);
  // A sort none of the search's tables has a column for (a receipt's form over DOL's cases alone) is said, and the
  // list keeps its default order.
  const noSort = sortRefusal(asked.sort, tables);
  const q: SearchQuery = noSort ? { ...asked, sort: DEFAULT_SORT } : asked;
  const before = noSort ? [noSort] : [];
  if (tables.length === 1) {
    // The numbers no record holds are read beside the list; either read failing fails the search.
    const [{ plan, rows, total }, gone] = await Promise.all([pageOf(q, tables[0]!, read, built), unheld(q, read)]);
    const said = unheldWords(gone, q.numbers?.length ?? 0);
    return {
      rows,
      total,
      page: q.page,
      refused: [...before, ...plan.refused, ...(said ? [said] : [])],
      ...(plan.direct ? { direct: plan.direct } : {}),
      tables,
    };
  }

  const refused: string[] = [...before];
  let page = q.page;
  // A list of case numbers bounds each table's read by its own length, so it pages to its end.
  if (page > MERGED_PAGE_MAX && q.numbers === null) {
    refused.push(
      `A search across every program pages to page ${MERGED_PAGE_MAX}; pick a program, a date range or a sort to reach the rest`,
    );
    page = MERGED_PAGE_MAX;
  }
  // Each table's first page*per rows, in order: the merged page can only come from those.
  const wide: SearchQuery = { ...q, page: 1, per: page * q.per };
  const [parts, gone] = await Promise.all([Promise.all(tables.map((table) => pageOf(wide, table, read, built))), unheld(q, read)]);
  const first = parts[0]!.plan;
  for (const p of parts) for (const r of p.plan.refused) if (!refused.includes(r)) refused.push(r);
  const said = unheldWords(gone, q.numbers?.length ?? 0);
  if (said) refused.push(said);
  const sort = listedSort(q);
  const merged = parts.flatMap((p) => p.rows).sort((a, b) => compareRows(sort, a, b));
  return {
    rows: merged.slice((page - 1) * q.per, page * q.per),
    total: parts.reduce((s, p) => s + p.total, 0),
    page,
    refused,
    ...(first.direct ? { direct: first.direct } : {}),
    tables,
  };
}

export interface SeriesPoint {
  period: Period;
  label: string;
  /** The period holding today: its counts are still growing. */
  current: boolean;
  counts: Record<StatusGroup, number>;
  total: number;
}

const zeroCounts = (): Record<StatusGroup, number> =>
  Object.fromEntries(STATUS_GROUPS.map((g) => [g, 0])) as Record<StatusGroup, number>;

/**
 * Counts by period and status group over every table the search reads, one point for every period from the range's
 * first to its last (the search's own range for that lens, or the first and last period with cases), zeros included.
 */
export async function seriesOf(asked: SearchQuery, grain: Grain, lens: Lens, read: Reader, today: string, built?: IndexNames): Promise<SeriesPoint[]> {
  const q = byExpiry(asked).query;
  const counts = new Map<string, Record<StatusGroup, number>>();
  for (const table of tablesFor(q)) {
    const slim = await slimLead(q, table, read, built);
    const plan = slim ? planSlimSeries(q, grain, lens, table, slim.by) : planSeries(q, grain, lens, table);
    for (const r of await read(plan.sql, plan.args, table)) {
      const start = String(r.start);
      const group = (slim ? groupOfCode(r.status_group) : String(r.status_group)) as StatusGroup;
      const c = counts.get(start) ?? zeroCounts();
      if (group in c) c[group] += num(r.n);
      counts.set(start, c);
    }
  }
  // A receipt's received months bound its filing-date bars (it keeps the month's first day as its filing day).
  const received = (month: string | null, end: boolean) => (month ? (end ? periodOf(`${month}-01`, "month").end : `${month}-01`) : null);
  const from = lens === "filed" ? (q.filedFrom ?? received(q.receivedFrom, false)) : q.decidedFrom;
  const to = lens === "filed" ? (q.filedTo ?? received(q.receivedTo, true)) : q.decidedTo;
  const starts = [...counts.keys()].sort();
  const first = from ?? starts[0];
  const last = to ?? (starts.length ? periodOf(starts[starts.length - 1]!, grain).end : undefined);
  if (!first || !last) return [];
  return periodsCovering(first, last > today && !to ? today : last, grain).map((period) => {
    const c = counts.get(period.start) ?? zeroCounts();
    return {
      period,
      label: periodLabel(period),
      current: isCurrent(period, today),
      counts: c,
      total: Object.values(c).reduce((s, n) => s + n, 0),
    };
  });
}

/**
 * The search page's chip counts: facetsOf, except a field other than program over words alone that match more than
 * SLIM_MATCHES_MAX cases in a table, which isn't counted (null: the chips show no numbers). Grouping those matches ran
 * past the 20 s limit (Dec 8 2026, live: 220 such chips in a day); the program chip, which gives the page its total,
 * is always counted.
 */
export async function chipCountsOf(q: SearchQuery, field: FacetField, read: Reader, built?: IndexNames): Promise<{ value: string; n: number }[] | null> {
  if (field !== "program" && q.text && countsOnly({ ...q, text: null })) {
    for (const table of tablesFor(q)) if (await wordsOver(q, table, SLIM_MATCHES_MAX, read)) return null;
  }
  return facetsOf(q, field, read, built);
}

/**
 * How long a chip count may read before the chips show uncounted. A count is a read the page lives without: held to
 * the full 20 s deadline, a slow one kept a local read slot busy while page reads queued behind it (Dec 9 2026: 415
 * timed-out searches in a day, most of them chip counts).
 */
export const CHIP_COUNT_BUDGET_MS = 6000;

/** chipCountsOf, with a count past its budget answered as uncounted (null); any other failure still throws. */
export async function chipCountsWithin(q: SearchQuery, field: FacetField, read: Reader, built?: IndexNames): Promise<{ value: string; n: number }[] | null> {
  try {
    return await chipCountsOf(q, field, read, built);
  } catch (e) {
    if (ranPastDeadline(e) !== null) return null;
    throw e;
  }
}

/** How many cases each value of `field` holds, within every other filter, over every table the search reads. */
export async function facetsOf(asked: SearchQuery, field: FacetField, read: Reader, built?: IndexNames): Promise<{ value: string; n: number }[]> {
  const q = byExpiry(asked).query;
  const total = new Map<string, number>();
  // A table whose cases don't have the field (a receipt's worksite) is never asked.
  // Read side by side: the LCAs have a database of their own.
  const countedIn = async (table: IndexTable) => {
    const slim = await slimLead(q, table, read, built, field);
    // Common words alone, in a table of one program, count themselves.
    const alone = slim?.lead === "words" && onlyProgram(table) !== null && countsOnly({ ...q, text: null, programs: [] }) && !q.groups.length && (await wordsOver(q, table, SLIM_MATCHES_MAX, read));
    const plan: { sql: string; args: (string | number)[]; cells?: true } = slim && !alone ? planSlimFacets(q, field, table, slim.by) : planFacets(q, field, table, built?.[table]);
    const got = await read(plan.sql, plan.args, table, { kept: plan.cells });
    return plan.cells ? cellsKept(wordCells(got), q, field).map((c) => ({ value: field === "program" ? c.program : c.status_group, n: c.n })) : got;
  };
  for (const got of await Promise.all(tablesFor(q).filter((t) => facetHere(field, t)).map(countedIn))) {
    for (const r of got) total.set(String(r.value), (total.get(String(r.value)) ?? 0) + num(r.n));
  }
  return [...total.entries()].map(([value, n]) => ({ value, n })).sort((a, b) => b.n - a.n || (a.value < b.value ? -1 : 1));
}

export interface CompareSide {
  period: Period;
  label: string;
  /** A cohort's side is read as it stood on this day: decided by then, or still waiting then. */
  asOf?: string;
  counts: Record<StatusGroup, number>;
  total: number;
}

export interface CompareAnswer {
  preset: Preset;
  label: string;
  /** The base is still in progress, and both periods were cut to the same point. */
  toDate: boolean;
  /** The date the periods hold cases by: a cohort is always its filings. */
  lens: Lens;
  base: CompareSide;
  against: CompareSide;
  change: { total: Change; byGroup: Record<StatusGroup, Change> };
}

export interface CompareAsk {
  preset: Preset;
  grain: Grain;
  lens: Lens;
  /** A day inside the period to centre on; null for the period holding today. */
  focus: string | null;
}

const later = (a: string | null, b: string) => (a && a > b ? a : b);
const earlier = (a: string | null, b: string) => (a && a < b ? a : b);

/** The search narrowed to one period by `lens`'s date, inside the search's own range for it; null when they don't meet. */
function within(q: SearchQuery, lens: Lens, p: Period): SearchQuery | null {
  const from = later(lens === "filed" ? q.filedFrom : q.decidedFrom, p.start);
  const to = earlier(lens === "filed" ? q.filedTo : q.decidedTo, p.end);
  if (from > to) return null;
  return lens === "filed" ? { ...q, filedFrom: from, filedTo: to } : { ...q, decidedFrom: from, decidedTo: to };
}

/** Each status's count, only the statuses the search asked for (a facet leaves its own filter out). */
async function countsOf(q: SearchQuery, read: Reader, built?: IndexNames): Promise<Record<StatusGroup, number>> {
  const c = zeroCounts();
  for (const { value, n } of await facetsOf(q, "status_group", read, built)) {
    if (value in c && (q.groups.length === 0 || q.groups.includes(value as StatusGroup))) c[value as StatusGroup] = n;
  }
  return c;
}

/**
 * A cohort's counts as they stood on `asOf`: a case decided by then counts as its decision, every other case filed in
 * the period as waiting then, whatever happened to it since.
 */
async function countsAsOf(q: SearchQuery, asOf: string, read: Reader, built?: IndexNames): Promise<Record<StatusGroup, number>> {
  const all = await countsOf({ ...q, groups: [] }, read, built);
  const total = Object.values(all).reduce((s, n) => s + n, 0);
  const decided = await countsOf({ ...q, groups: [], decidedTo: earlier(q.decidedTo, asOf) }, read, built);
  const c = zeroCounts();
  for (const g of STATUS_GROUPS) if (g !== "waiting") c[g] = decided[g];
  c.waiting = total - STATUS_GROUPS.reduce((s, g) => s + (g === "waiting" ? 0 : c[g]), 0);
  if (q.groups.length) for (const g of STATUS_GROUPS) if (!q.groups.includes(g)) c[g] = 0;
  return c;
}

/**
 * A comparison over every table the search reads: the two periods `ask.preset` names (compare.ts), each counted by
 * status within every other filter, and the change between them, in total and by status. A cohort compares filing
 * periods at the same age, so it always reads by the filing date. Throws when the focus hasn't started.
 */
export async function compareOf(q: SearchQuery, ask: CompareAsk, read: Reader, today: string, built?: IndexNames): Promise<CompareAnswer> {
  const focus = periodOf(ask.focus ?? today, ask.grain);
  const c = comparisonFor(ask.preset, focus, today);
  const lens: Lens = ask.preset === "cohort" ? "filed" : ask.lens;
  const side = async (period: Period, asOf?: string): Promise<CompareSide> => {
    const narrowed = within({ ...q, page: 1 }, lens, period);
    const counts = narrowed ? await (asOf ? countsAsOf(narrowed, asOf, read, built) : countsOf(narrowed, read, built)) : zeroCounts();
    return {
      period,
      label: periodLabel(period),
      ...(asOf ? { asOf } : {}),
      counts,
      total: Object.values(counts).reduce((s, n) => s + n, 0),
    };
  };
  const [base, against] = await Promise.all([side(c.base, c.baseAsOf), side(c.against, c.againstAsOf)]);
  const byGroup = Object.fromEntries(STATUS_GROUPS.map((g) => [g, change(base.counts[g], against.counts[g])])) as Record<
    StatusGroup,
    Change
  >;
  return {
    preset: ask.preset,
    label: c.label,
    toDate: c.toDate,
    lens,
    base,
    against,
    change: { total: change(base.total, against.total), byGroup },
  };
}
