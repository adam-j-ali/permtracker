/**
 * The master search's reads (U1, Dec 2026): a SearchQuery turned into SQL on the case index.
 *
 * OWNS: the WHERE every list, series and facet count shares, the sort orders, paging, which index table a query reads
 * (LCAs live in their own database), sending a case number or a receipt straight to its case, reading a list of case
 * numbers by the primary key, each number from the table that holds its program, and saying in words when
 * a filter can't match what else was asked. Everything a request supplies goes in as an argument; only fixed column
 * and table names are written into a statement. The index's shape is the contract in
 * .planning/build-2026-11-22/SEARCH-DESIGN-2026-12-01.md ("The index contract").
 */

import { RECEIVED_DAYS_ON } from "./receivedDays";
import { OTHER_INITIAL } from "@/lib/employerInitial";
import { boundEnd } from "@convex/lib/months";
import { dayFromNumber, dayNumber, daysBetweenOrNull } from "@convex/lib/time";
import { programOf } from "@/lib/flagCaseNumber";
import { bucketSql, type Grain } from "./periods";
import { idOf, type RecordId } from "./target";

export { idOf };
import { EMPTY_QUERY, PROGRAMS, searchWords, SORTS, STATUS_GROUPS, type Program, type SearchQuery, type Sort } from "./query";
import { CENTER_SQL, dayAfter, dayOfText, EVERY_WORD, firstDay, FORM_SQL, groupNumber, PACKED_SORTS, receiptNumber, receiptsFrom, spanSql, statusesSql } from "./receipts";
import { cellsKept, SLIM_FIELDS, slimOf, slimTerms, wordCells } from "./slim";
import { waitingUnfiled } from "./fileOnly";
import { spellingsOf } from "./statusWords";
import { expiryAsked } from "./wageExpiry";
import { LIKE_ESCAPE, likeContains } from "@/lib/db/like";

/**
 * The index's tables: DOL's cases in two (the LCAs apart), and the USCIS receipts our sample checked in a third
 * (Dec 9 2026): a receipt has a form, a service center, a block, a received month and the day it last moved where a DOL
 * case has an employer, a job, a worksite and a wage. The receipts' is a view over small numbers (receipts.ts).
 */
export type IndexTable = "case_search" | "lca_search" | "uscis_receipts";
export type Lens = "filed" | "decided";
type Arg = string | number;

const DOL_TABLES: readonly IndexTable[] = ["case_search", "lca_search"];
const RECEIPT_TABLES: readonly IndexTable[] = ["uscis_receipts"];
const ALL_TABLES: readonly IndexTable[] = [...DOL_TABLES, ...RECEIPT_TABLES];

/**
 * The programs whose cases carry a number, in each table: the primary key (program, case_number) leads with the
 * program, so a list of numbers names these to read each case by its key.
 */
const NUMBERED: Record<IndexTable, readonly Program[]> = {
  case_search: ["perm", "pwd", "h2a", "h2b", "cw1"],
  lca_search: ["lca"],
  uscis_receipts: ["uscis"],
};

/** Every program whose cases a table holds, those without case numbers of their own included. */
const HELD: Record<IndexTable, readonly Program[]> = {
  case_search: PROGRAMS.filter((p) => p !== "lca" && p !== "uscis"),
  lca_search: ["lca"],
  uscis_receipts: ["uscis"],
};

/** The one program a table holds (the LCA table), or null for a table of several. */
export const onlyProgram = (table: IndexTable): Program | null => (HELD[table].length === 1 ? HELD[table][0]! : null);

/** A receipt as the index keeps it: three letters and ten digits. */
const RECEIPT_RE = /^[A-Z]{3}\d{10}$/;

/**
 * The table a number's case is in: a USCIS receipt in the receipts' table, an LCA's (I-200, and DOL's FY2008 I-07135
 * form) in the LCA database, every other DOL number in the main one.
 */
export function tableOfNumber(caseNumber: string): IndexTable {
  if (RECEIPT_RE.test(caseNumber)) return "uscis_receipts";
  return programOf(caseNumber) === "lca" ? "lca_search" : "case_search";
}

/** The search asks something only a USCIS receipt has: a form, a center, a block, a received month or a move's day. */
export const receiptFiltersAsked = (q: SearchQuery): boolean =>
  q.forms.length > 0 ||
  q.centers.length > 0 ||
  q.blocks.length > 0 ||
  q.receivedFrom !== null ||
  q.receivedTo !== null ||
  q.receivedDayFrom !== null ||
  q.receivedDayTo !== null ||
  q.movedFrom !== null ||
  q.movedTo !== null;

/** The search asks something only a reported case has: the place it names, its I-140's center or its premium. */
export const reportFiltersAsked = (q: SearchQuery): boolean => q.place !== null || q.i140Centers.length > 0 || q.premium.length > 0;

/** Only the main table holds reported cases, and only that program can match a filter of theirs. */
const reportsCanMatch = (q: SearchQuery, table: IndexTable): boolean =>
  table === "case_search" && (q.programs.length === 0 || q.programs.includes("report"));

/**
 * The search asks something only DOL's cases have: words (an employer's, a job's or a law firm's), an employer, a law
 * firm, a first letter, a worksite, an occupation, a wage, a visa class, a worker's country or a move DOL's live record logged. USCIS
 * publishes none of them for a receipt.
 */
const dolFiltersAsked = (q: SearchQuery): boolean =>
  (!!q.text && !idOf(q.text)) ||
  q.employers.length > 0 ||
  q.firms.length > 0 ||
  q.letters.length > 0 ||
  q.states.length > 0 ||
  q.socs.length > 0 ||
  q.visas.length > 0 ||
  q.countries.length > 0 ||
  q.wageMin !== null ||
  q.wageMax !== null ||
  changedAsked(q);

const RECEIPT_ONLY_WORDS =
  "A form, a service center, a receipt block, a received month or day and the day a status last moved are a USCIS receipt's, so no DOL case is listed";
const PERM_ONLY_WORDS = "DOL prints a worker's country of citizenship on PERM cases only, so nothing else is listed";
const REPORT_ONLY_WORDS =
  "The office or consulate, the I-140's service center and premium processing are known only for cases people reported, so nothing else is listed";
const DOL_ONLY_WORDS =
  "USCIS publishes no employer, job, law firm, worksite, occupation, wage or visa class for a receipt, so no receipt is listed";

/** The listed case numbers `table` can hold; none for a search with no list. */
function listedIn(q: SearchQuery, table: IndexTable): string[] {
  return (q.numbers ?? []).filter((n) => tableOfNumber(n) === table);
}

const marks = (values: readonly unknown[]) => values.map(() => "?").join(", ");

export interface ListPlan {
  sql: string;
  args: Arg[];
  countSql: string;
  countArgs: Arg[];
  /** The count answers every program and status group (planWordCells): countIn adds up the search's own. */
  cells?: true;
  /** What couldn't be read or can't match, in words; the rest still searches. */
  refused: string[];
  /** Set when the words were a case number or a receipt: the page opens that case. */
  direct?: RecordId;
}

/**
 * How finely a search's cases are dated by the date counted by: a receipt's filing date is the month USCIS received it
 * (kept as that month's first day), so bars and comparisons of receipts by it count whole months.
 */
export const finestOfSearch = (tables: readonly IndexTable[], lens: Lens): "day" | "month" => (lens === "filed" && tables.includes("uscis_receipts") ? "month" : "day");

/**
 * The tables a query reads: LCAs from the LCA database, every other DOL program from the main one, and USCIS receipts
 * from their own table when they're picked, when a filter only a receipt has is given, or when a list names one
 * (Dec 9 2026). A search with no program and no receipt filter reads DOL's cases, as it always has. A list of numbers
 * reads only the tables holding its numbers (Dec 2 2026), within the programs picked; a list none of them can hold
 * still reads one, which answers no case (whereOf).
 */
export function tablesFor(q: SearchQuery): IndexTable[] {
  const out: IndexTable[] = [];
  const any = q.programs.length === 0;
  const dol = q.programs.filter((p) => p !== "uscis");
  const receiptsOnly = receiptFiltersAsked(q);
  if (any && !receiptsOnly && (reportFiltersAsked(q) || q.countries.length > 0) && q.numbers === null) return ["case_search"];
  if (any ? !receiptsOnly : dol.length > 0) {
    if (any || dol.some((p) => p !== "lca")) out.push("case_search");
    if (any || dol.includes("lca")) out.push("lca_search");
  }
  if (q.programs.includes("uscis") || (any && (receiptsOnly || listedIn(q, "uscis_receipts").length > 0))) {
    out.push("uscis_receipts");
  }
  if (q.numbers === null) return out;
  const holding = out.filter((t) => listedIn(q, t).length > 0);
  return holding.length ? holding : out.slice(0, 1);
}

/**
 * Which of a list's case numbers `table` holds at all, whatever else the search asks, so the search can name the ones
 * no record holds. Null when the search has no list or none of its numbers can be in this table.
 */
export function planListed(q: SearchQuery, table: IndexTable): { sql: string; args: Arg[] } | null {
  const mine = listedIn(q, table);
  if (!mine.length) return null;
  if (table === "uscis_receipts") return { sql: `SELECT case_number FROM ${table} WHERE number IN (${marks(mine)})`, args: mine.map(receiptNumber) };
  return {
    sql: `SELECT case_number FROM ${table} WHERE program IN (${marks(NUMBERED[table])}) AND case_number IN (${marks(mine)})`,
    args: [...NUMBERED[table], ...mine],
  };
}

/** At most this many words go to the word search. */
const MAX_WORDS = 8;

/**
 * The words as an FTS5 query: each word quoted with a trailing * (a prefix), all required; `exact` leaves the * off, so
 * each word matches only itself. Null when none.
 */
function wordQuery(text: string, exact = false): string | null {
  const words = searchWords(text).slice(0, MAX_WORDS);
  return words.length ? words.map((w) => (exact ? `"${w}"` : `"${w}"*`)).join(" ") : null;
}

export const onlyWaiting = (q: SearchQuery) => q.groups.length > 0 && q.groups.every((g) => g === "waiting");

interface Where {
  clause: string;
  args: Arg[];
  refused: string[];
  direct?: ListPlan["direct"];
}

/**
 * How a list reads in date order (Dec 2 2026, measured on the 13-million-row index). Without statistics SQLite takes a
 * program or status index for `program IN (...)` and then sorts every match: 5.5 s for all PERM cases. Written with a
 * unary plus those terms can't pick an index, so it walks the date's own index in order and keeps the matches, which
 * stops after a page: 0.01 s, and 0.09 s for a mix holding 4,880 cases. Words that match many cases read the same way
 * (`broadWords`: "google" holds 109,518 LCAs, 2.8 s fetched and sorted, 0.02 s walked); words that match few are
 * faster fetched from the words table first, so only a count over BROAD_WORDS walks.
 */
export interface ListShape {
  datesFirst: boolean;
  broadWords: boolean;
  /**
   * A state, occupation or visa filter is the way in (Dec 2 2026: PERM in California or Texas read every PERM case
   * through the program index, over 20 s live): the program and status terms are written so they can't pick an index.
   */
  byAttribute?: boolean;
  /**
   * The sort's own index is the way in (Dec 9 2026, SORT_COLUMNS): every filter is a test on each case the walk reads,
   * so a page stops after its rows, where fetching the matches and sorting them read every one.
   */
  sortWalk?: boolean;
  /**
   * A first letter's count reads the employer's sort index (letterCount): the program and status terms are written so
   * they can't pick an index, and a withheld name's rows are left out by their row ids, which the index holds.
   */
  byLetter?: boolean;
  /** A receipts' walk whose own column has a range or picked words (sortInRange): the walk starts there, so its test may lead. */
  within?: string;
  /** Receipts read in their numbers' order: the index of a form or status group picked alone holds them so, and leads. */
  byNumber?: boolean;
  /**
   * Receipts with a dated decision are the way in, and every filter but a block a test on them: few have one (292,000 of
   * 37 million on Dec 30 2026), and one form's own index opened every receipt of the form for its day (I-485s by month
   * decided, over 2.5 s live; 0.08 s).
   */
  byDecision?: boolean;
}

/** A state, occupation or visa search matching more cases than this reads in date order (planAttributeCount). */
export const BROAD_ATTRS = 2000;

/** The search filters by a state, occupation or visa: each has its own index. */
const hasAttribute = (q: SearchQuery) => q.states.length > 0 || q.socs.length > 0 || q.visas.length > 0;

/** Words matching more cases than this read in date order (see ListShape). */
export const BROAD_WORDS = 2000;

const DATE_SORTS: readonly Sort[] = ["filed-desc", "filed-asc", "decided-desc", "decided-asc"];

/**
 * For a search on states, occupations or visas (with programs, statuses, first letters or sources at most) in date
 * order: its matches counted through the filter's own index, stopping one past BROAD_ATTRS. Over it, the list walks the
 * date index and keeps the matches (PERM in California or Texas: 0.2 s, where fetching and sorting them took 6.8 s);
 * under it, the few are fetched by that index and sorted. Null for any other search.
 */
export function planAttributeCount(q: SearchQuery, table: IndexTable): { sql: string; args: Arg[] } | null {
  // A range on the list's own date bounds the walk, so it narrows nothing here: it's left out of the count.
  const byFiling = listedSort(q).startsWith("filed");
  const otherDate = byFiling ? q.decidedFrom || q.decidedTo : q.filedFrom || q.filedTo;
  const narrowed =
    q.text || q.numbers !== null || q.employers.length || q.firms.length || q.statuses.length || q.countries.length || otherDate || q.wageMin !== null || q.wageMax !== null || changedAsked(q);
  if (table === "uscis_receipts" || !hasAttribute(q) || narrowed || !DATE_SORTS.includes(q.sort)) return null;
  const undated: SearchQuery = { ...q, filedFrom: null, filedTo: null, decidedFrom: null, decidedTo: null };
  const where = whereOf(undated, table, undefined, { datesFirst: false, broadWords: false, byAttribute: true });
  return { sql: `SELECT COUNT(*) AS n FROM (SELECT 1 FROM ${table} ${where.clause} LIMIT ${BROAD_ATTRS + 1})`, args: where.args };
}

/**
 * The words table's count of a search's words in `table`, so a list knows whether they're broad; null with none, and
 * with a list of case numbers, which is read by its numbers whatever the words.
 */
/**
 * Whether a search's words match more than `cap` cases in `table`: counted to one past the line, never to the end
 * (Dec 8 2026, live: "software" matches over 300,000 LCAs; counting them all took 2.7 s, to 2,001 a few ms). `exact`
 * counts the words as whole words: a part of the prefix count's matches, so a lower bound on it, and cheap, since an
 * exact word streams where a prefix builds its whole match list first (Dec 8 2026, live: "software"* to 2,001 in
 * 1.9 s, "software" "engineer" in 0.06 s).
 */
export function planWordCount(
  q: SearchQuery,
  table: IndexTable,
  cap = BROAD_WORDS,
  exact = false,
): { sql: string; args: Arg[] } | null {
  // The receipts have no words table: USCIS publishes no employer, job or law firm for a receipt.
  if (table === "uscis_receipts" || !q.text || idOf(q.text) || q.numbers !== null) return null;
  const words = wordQuery(q.text, exact);
  return words
    ? { sql: `SELECT COUNT(*) AS n FROM (SELECT 1 FROM ${table}_text WHERE ${table}_text MATCH ? LIMIT ${cap + 1})`, args: [words] }
    : null;
}

/**
 * The most cases a list may match in a table for its page to be cut from the slim table (Dec 22 2026, live: 475,947
 * matches by program and status in 1.3 s). Past it a list walks the date index. Words alone past it count themselves,
 * and their chips but the program's show no numbers.
 */
export const SLIM_MATCHES_MAX = 1_000_000;

/**
 * A filing or decision window this short, with words, is read through its date index: the window's cases are walked
 * and each is tested against the words' list (Dec 2 2026: "amazon" over two weeks took 19.9 s fetching its 67,297
 * matches to test each one's date, and 0.05 s walked). Longer windows fetch the matches, as before.
 */
const WORDS_WINDOW_DAYS = 62;
function shortWindow(q: SearchQuery): boolean {
  return [daysBetweenOrNull(q.filedFrom, q.filedTo), daysBetweenOrNull(q.decidedFrom, q.decidedTo)].some(
    (n) => n !== null && n >= 0 && n <= WORDS_WINDOW_DAYS,
  );
}

/**
 * Programs and a date range with no status, sorted by that date: the date's own index is the way in (Dec 8 2026,
 * live: PERM filed in November 2025 took 23.4 s through the program-wage index, since the program-status-date index
 * can't use a date without a status, and 0.01 s walking the dates). With a status, that index serves it (Dec 2 2026).
 */
function rangeWalk(q: SearchQuery): boolean {
  if (!q.programs.length || q.groups.length) return false;
  // A first letter is a test on each case, never an index, so it rides along the walk (Dec 8 2026, live: the employer
  // directory's crawl, PERM filed on one day under "A", passed the 20 s deadline through the program).
  if (!countsOnly({ ...q, filedFrom: null, filedTo: null, decidedFrom: null, decidedTo: null, letters: [] })) return false;
  if (q.sort === "filed-desc" || q.sort === "filed-asc") return !!(q.filedFrom || q.filedTo);
  if (q.sort === "decided-desc" || q.sort === "decided-asc") return !!(q.decidedFrom || q.decidedTo);
  return false;
}

/**
 * The most days a walked range is counted along the dates too (Dec 8 2026, live, PERM: a month 0.04 s walked against
 * 0.69 s through the program, a year 0.27 against 0.34, five years 0.82 against 0.61).
 */
const COUNT_WALK_DAYS = 400;

/**
 * A first letter with nothing else but programs and status groups (the employer directory's letters). The letter is a
 * test on each case's name (the month pages' rule), so with no date range every case of the program was read twice
 * (Dec 14 2026, live: PERM under "J", newest first, passed the 20 s deadline on every release, its list and its count
 * each reading all 1.94 million PERM cases through the program-wage index). Two reads keep it quick: newest first by
 * either date, the list walks that date's index and stops at its page (letterWalk), and the count reads the employer's
 * sort index, where a letter's names are a range (letterCount). Any other date order, or a case index without that
 * sort index, is searched over the last year of the order's date instead, said in words (letterWindow).
 */
export const letterLed = (q: SearchQuery): boolean => q.letters.length > 0 && countsOnly({ ...q, letters: [] });

const NEWEST_FIRST: readonly Sort[] = ["filed-desc", "decided-desc"];
const letterWalk = (q: SearchQuery): boolean => letterLed(q) && NEWEST_FIRST.includes(listedSort(q));

/**
 * A first letter over a range its list walks and counts along the dates (letterWindow's year, or one asked): its
 * chips and bars read the same dates, never the whole program (Dec 14 2026, live: through the program index).
 */
const letterInWalkedRange = (q: SearchQuery): boolean => q.letters.length > 0 && rangeWalk(q) && shortRange(q);

/** The employer's sort index on each DOL table (scripts/data/search_sort_indexes.json `sort_employer`). */
export const LETTER_INDEX = "sort_employer";

/** The days a first letter alone is searched over while its count can't read the employer's index: a year, walked. */
export const LETTER_WINDOW_DAYS = 365;

/**
 * A first letter alone, read the way it stays quick (see letterLed): unchanged when the list walks its date and the
 * count reads the employer's index (`indexed`, that index built on every table the search reads); otherwise narrowed
 * to the last LETTER_WINDOW_DAYS of the list's own date up to `today`, which the date index walks and counts, with
 * words saying so. Any other search is unchanged.
 */
export function letterWindow(q: SearchQuery, indexed: boolean, today: string): { query: SearchQuery; note: string | null } {
  const sort = listedSort(q);
  if (!letterLed(q) || !DATE_SORTS.includes(sort) || (indexed && letterWalk(q))) return { query: q, note: null };
  const from = dayFromNumber(dayNumber(today) - (LETTER_WINDOW_DAYS - 1));
  const decided = sort.startsWith("decided");
  return {
    query: decided ? { ...q, decidedFrom: from, decidedTo: today } : { ...q, filedFrom: from, filedTo: today },
    note: `A first letter with no date range is searched over the last 12 months of ${decided ? "decisions" : "filings"}, since every year at once takes too long to read. Pick a date range to see other years`,
  };
}

/**
 * The employer index's names under each first letter, never overlapping, in its order: capitals fold to small letters
 * (COLLATE NOCASE), so "J" is the names from "j" up to "k". A name that starts with a space trims to its letter, so
 * those few are read too, and "#" (a number, a mark or a letter past ASCII) is everything before "a" and from "{" on.
 * The letter test on each name keeps exactly the month pages' rule.
 */
function letterRanges(letters: readonly string[]): Test[] {
  const col = "employer COLLATE NOCASE";
  const between = (from: string, to: string): Test => ({ sql: `${col} >= ? AND ${col} < ?`, args: [from, to] });
  const out = letters
    .filter((l) => l !== OTHER_INITIAL)
    .map((l) => l.toLowerCase())
    .map((l) => between(l, String.fromCharCode(l.charCodeAt(0) + 1)));
  if (letters.includes(OTHER_INITIAL)) out.push({ sql: `${col} < ?`, args: ["a"] }, { sql: `${col} >= ?`, args: ["{"] });
  else if (out.length) out.push(between(" ", "!"));
  return out;
}

/**
 * A first letter's count through the employer's sort index: one count for each of its ranges, added up, since SQLite
 * reads an OR of ranges by scanning the table (its plan for it, Dec 14 2026). Every term the count tests is in the
 * index (the name, the program, the status group, the row id), so no case is opened.
 */
function letterCount(q: SearchQuery, table: IndexTable): { countSql: string; countArgs: Arg[] } {
  const { each, args } = letterParts(q, table, "COUNT(*)");
  return { countSql: `SELECT ${each.map((one) => `(${one})`).join(" + ")} AS n`, countArgs: args };
}

/** One statement for each of the letters' ranges, read from the employer's sort index alone. */
function letterParts(q: SearchQuery, table: IndexTable, column: "COUNT(*)" | "rowid AS id"): { each: string[]; args: Arg[] } {
  const where = whereOf(q, table, undefined, { datesFirst: false, broadWords: false, byLetter: true });
  const ranges = letterRanges(q.letters);
  return {
    each: ranges.map((r) => `SELECT ${column} FROM ${table} ${andWhere(where.clause, r.sql)}`),
    args: ranges.flatMap((r) => [...where.args, ...r.args]),
  };
}

/**
 * A year or less of filings or decisions, with nothing beside it but what that date's index holds (a program, a status,
 * a worksite, an occupation, a visa) and first letters: read through that index whatever the list's order, or no index
 * at all when null. Each of them is a test on the entry, since SQLite otherwise reads every case of the program or the
 * occupation (rangeWalk's lesson, for any order, count or chip). A status alone keeps the index that leads with it.
 */
function rangeLed(q: SearchQuery, table: IndexTable): Lens | null {
  if (table === "uscis_receipts" || (q.groups.length && !hasAttribute(q)) || !heldByWalk(q)) return null;
  return shortLens(q);
}

/**
 * Whether a panel's count or the bars read a range through its days' own index (Dec 27 2026: a month of filings charted
 * by the day decided read every case of the program).
 */
const datesLead = (q: SearchQuery, table: IndexTable): boolean => letterInWalkedRange(q) || rangeLed(q, table) !== null;

/** The date a search holds to a range of COUNT_WALK_DAYS or less, the filing date first; null with neither. */
function shortLens(q: SearchQuery): Lens | null {
  return isShort(q.filedFrom, q.filedTo) ? "filed" : isShort(q.decidedFrom, q.decidedTo) ? "decided" : null;
}

function isShort(from: string | null, to: string | null): boolean {
  const days = daysBetweenOrNull(from, to);
  return days !== null && days >= 0 && days <= COUNT_WALK_DAYS;
}

/** Whether a search has a range on this date, open at either end. */
const ranged = (q: SearchQuery, lens: Lens): boolean => (lens === "filed" ? !!(q.filedFrom || q.filedTo) : !!(q.decidedFrom || q.decidedTo));

/** A search without its range on this date. */
const withoutRange = (q: SearchQuery, lens: Lens): SearchQuery =>
  lens === "filed" ? { ...q, filedFrom: null, filedTo: null } : { ...q, decidedFrom: null, decidedTo: null };

/** Nothing but dates, first letters and what a date's own index holds (dateIndex): programs, statuses and attributes. */
const heldByWalk = (q: SearchQuery): boolean =>
  countsOnly({ ...q, filedFrom: null, filedTo: null, decidedFrom: null, decidedTo: null, letters: [], states: [], socs: [], visas: [] });

/**
 * A state, occupation or visa in a year or less of the list's own date, in that date's order: the date's index is
 * walked, the attribute a test on each entry (Dec 24 2026, live: a year of one occupation's certified LCAs, newest
 * first, fetched every certified case the occupation has and passed the 20 s deadline).
 */
const attributeInRange = (q: SearchQuery, table: IndexTable): boolean =>
  hasAttribute(q) && !q.letters.length && DATE_SORTS.includes(listedSort(q)) && rangeLed(q, table) === (listedSort(q).startsWith("filed") ? "filed" : "decided");

/**
 * Whether a list in another column's order can walk that column's index with a short range beside it, testing each
 * entry by its row id against the range's own cases, so no case is opened (planSorted). First letters open each case.
 */
export const rangeRowids = (q: SearchQuery, table: IndexTable, built?: ReadonlySet<string>): Lens | null => {
  const led = q.letters.length ? null : rangeLed(q, table);
  return led && (!built || built.has(dateIndex(table, led))) ? led : null;
};

/** A table read through one date's own index, which holds the program and status group a walk tests. */
const throughDate = (table: IndexTable, date: Lens) => `${table} INDEXED BY ${dateIndex(table, date)}`;
const dateIndex = (table: IndexTable, date: Lens) => `${table}_walk_${date}`;

/** The most cases a range on the other date is opened for and sorted, while the slim table isn't built (planOtherDate). */
export const RANGE_FETCH_MAX = 100_000;

export interface OtherDatePlan {
  /** The range's cases by the daily counts (`n`), and those of the range on the list's own date (`own`, null for none). */
  days: { sql: string; args: Arg[] };
  /** Whether `n` is the list's exact count (only programs and statuses beside the range). When false, `n` is the most it can be. */
  exact: boolean;
  /** Whether the range is the cheaper way in, by those two counts. */
  fits: (n: number, own: number | null) => boolean;
  /** The index the plan names: a statement naming one that isn't built fails, so the engine looks first. */
  index: string;
  plan: ListPlan;
}

/**
 * A list in one date's order with a range on the other (PERM filed on one day, newest decision first), read through
 * the range's own index and sorted. In the order's own index the walk passes every case decided since, opening each to
 * read its filing day: for days DOL hasn't reached yet that's every PERM decision there is (Dec 25 2026, live: past
 * the 20 s deadline 47 times in 48 hours, its count 8). The order's own date comes from the slim table, so only the
 * page's cases are opened (Dec 27 2026, live: a month of PERM filings, half of them over 5.6 s). Null for any other list.
 */
export function planOtherDate(q: SearchQuery, table: IndexTable, built?: ReadonlySet<string>): OtherDatePlan | null {
  const sort = listedSort(q);
  if (table === "uscis_receipts" || !DATE_SORTS.includes(sort) || !heldByWalk(q)) return null;
  const own: Lens = sort.startsWith("filed") ? "filed" : "decided";
  const other: Lens = own === "filed" ? "decided" : "filed";
  if (!ranged(q, other)) return null;
  const byVisa = dailyHoldsVisa(table, built);
  const count = (lens: Lens): Test => {
    const days = dailyWhere(byVisa ? q : { ...q, visas: [] }, lens, table);
    return { sql: `(SELECT COALESCE(SUM(n), 0) FROM ${table}_daily ${days.clause})`, args: days.args };
  };
  const n = count(other);
  const mine = ranged(q, own) ? count(own) : null;
  const slim = !q.letters.length && isBuilt(built, slimOf(table));
  const where = whereOf(q, table, undefined, { datesFirst: true, broadWords: false });
  const from = `FROM ${throughDate(table, other)} ${where.clause}`;
  return {
    days: { sql: `SELECT ${n.sql} AS n, ${mine ? mine.sql : "NULL"} AS own`, args: [...n.args, ...(mine?.args ?? [])] },
    exact: !mine && !q.letters.length && !hasAttribute(byVisa ? { ...q, visas: [] } : q),
    index: dateIndex(table, other),
    fits: (held, ownHeld) => held <= (slim ? SLIM_MATCHES_MAX : RANGE_FETCH_MAX) && (ownHeld === null || held < ownHeld),
    plan: slim ? planSlimList(q, table, other) : {
      sql: `SELECT * ${from} ORDER BY ${orderOf(sort, q, table)} LIMIT ? OFFSET ?`,
      args: [...where.args, q.per, (q.page - 1) * q.per],
      countSql: `SELECT COUNT(*) AS n ${from}`,
      countArgs: [...where.args],
      refused: sort === q.sort ? [...where.refused] : [...where.refused, WAITING_UNDECIDED],
    },
  };
}

function shortRange(q: SearchQuery): boolean {
  const days = q.sort.startsWith("filed") ? daysBetweenOrNull(q.filedFrom, q.filedTo) : daysBetweenOrNull(q.decidedFrom, q.decidedTo);
  return days !== null && days >= 0 && days <= COUNT_WALK_DAYS;
}

/** A kind of entity the withheld lists hold ("attorney" is a firm). */
type WithheldKind = keyof NonNullable<SearchQuery["withheld"]>;

/**
 * The kinds of withheld entity whose rows a view leaves out, where the owner's rule otherwise masks a name and keeps
 * its row: a masked row these find would still say something of the real name. Words match an employer's and a
 * firm's names, so a masked row they find says the name holds them; a first letter is the employer's, so one it finds
 * says how the name begins; and in a list sorted by a name (`sorted`, its kind) a masked row's place says the same.
 */
function withheldKinds(q: SearchQuery, sorted: WithheldKind | null): WithheldKind[] {
  const kinds = new Set<WithheldKind>();
  if (q.text) kinds.add("employer").add("attorney");
  if (q.letters.length) kinds.add("employer");
  if (sorted) kinds.add(sorted);
  return [...kinds];
}

type Test = { sql: string; args: Arg[] };

/**
 * The tests that find the rows of DOL's cases naming a withheld entity of these kinds (`q.withheld`, the read layer's
 * own lists): every slug, every printed spelling (capitals aside, as the sort indexes compare them) and an employer's
 * own case numbers, each on a column an index leads with. None when nothing is held.
 *
 * Their arguments are the entities' real slugs and spellings, so the read layer also drops any row a statement returns
 * that names one by a spelling the lists don't hold (src/lib/db/client.ts; convex/lib/withheldNames.ts `byReal`):
 * such a row is never shown, though a count still holds it.
 */
function withheldTests(q: SearchQuery, kinds: readonly WithheldKind[]): Test[] {
  const tests: Test[] = [];
  for (const kind of kinds) {
    const hide = q.withheld?.[kind];
    if (!hide) continue;
    const column = kind === "employer" ? "employer" : "firm";
    if (hide.slugs.length) tests.push({ sql: `${column}_slug IN (${marks(hide.slugs)})`, args: [...hide.slugs] });
    if (hide.names.length) tests.push({ sql: `${column} COLLATE NOCASE IN (${marks(hide.names)})`, args: [...hide.names] });
    if (kind === "employer" && hide.cases?.length) tests.push({ sql: `case_number IN (${marks(hide.cases)})`, args: [...hide.cases] });
  }
  return tests;
}

/**
 * The withheld rows themselves, each test through its own index and their rowids joined: one OR of the tests takes
 * no index once a part compares without capitals (Dec 14 2026, SQLite's plan for it: a scan of every case).
 */
const withheldRowids = (tests: readonly Test[], table: IndexTable): Test => ({
  sql: tests.map((t) => `SELECT rowid FROM ${table} WHERE ${t.sql}`).join(" UNION "),
  args: tests.flatMap((t) => t.args),
});

/**
 * The filters as one WHERE, leaving out `omit` (a facet's own filter); `shape` only changes how a list reads. With
 * words or a first letter, and in a list sorted by a name (`sorted`), the withheld entities' rows are left out
 * (withheldKinds): every statement built here, rows, counts, bars and chips alike, agrees.
 */
function whereOf(q: SearchQuery, table: IndexTable, omit?: FacetField, shape?: ListShape, sorted: WithheldKind | null = null): Where {
  if (table === "uscis_receipts") return receiptWhereOf(q, omit, shape);
  // A list of case numbers (Dec 2 2026) is read by the primary key, at most a few hundred lookups: every other term is
  // marked with a unary plus so it can't take an index of its own, and nothing walks the dates. A walk of the sort's
  // own index (Dec 9 2026) marks every term the same way.
  const listed = q.numbers !== null;
  const sortWalk = !listed && !!shape?.sortWalk;
  // Words in a short window walk the date index whatever the caller's shape: the same rows, read the cheap way.
  const walk = !listed && !sortWalk && !!q.text && shortWindow(q);
  const datesFirst = !listed && (!!shape?.datesFirst || walk || sortWalk);
  const broadWords = !listed && (!!shape?.broadWords || walk || sortWalk);
  const lead = (column: string) => (listed || sortWalk ? `+${column}` : column);
  const parts: string[] = [];
  const args: Arg[] = [];
  const refused: string[] = [];
  const add = (sql: string, ...values: Arg[]) => {
    parts.push(sql);
    args.push(...values);
  };
  const list = (column: string, values: readonly string[]) =>
    add(`${datesFirst || shape?.byAttribute || shape?.byLetter || listed ? "+" : ""}${column} IN (${marks(values)})`, ...values);
  // Any of several values; one value reads as plain equality, which every index on the column serves.
  const anyOf = (column: string, values: readonly string[]) =>
    values.length === 1 ? add(`${lead(column)} = ?`, values[0]!) : add(`${lead(column)} IN (${marks(values)})`, ...values);
  // A state, occupation or visa: its own index is the way in, unless the list walks the date index.
  const attribute = (column: string, values: readonly string[]) =>
    datesFirst ? add(`+${column} IN (${marks(values)})`, ...values) : anyOf(column, values);

  const direct = idOf(q.text);
  if (direct) return { clause: "WHERE case_number = ?", args: [direct.caseNumber], refused, direct };

  // A filter only a USCIS receipt has can't match a DOL case: nothing here, said once in words.
  if (receiptFiltersAsked(q)) {
    parts.push("0");
    refused.push(RECEIPT_ONLY_WORDS);
  }
  if (reportFiltersAsked(q)) {
    if (reportsCanMatch(q, table)) {
      // People's reports are one range of the primary key, read there whatever the list's order: about 26,000 rows.
      const one = reportWhere(q);
      add(`rowid IN (SELECT rowid FROM ${table} WHERE ${one.sql})`, ...one.args);
    } else {
      parts.push("0");
      refused.push(REPORT_ONLY_WORDS);
    }
  }
  if (listed) {
    const mine = listedIn(q, table);
    if (mine.length) {
      add(`program IN (${marks(NUMBERED[table])})`, ...NUMBERED[table]);
      add(`case_number IN (${marks(mine)})`, ...mine);
    } else {
      // Never every case: a list with nothing in it, or none of it in this table, matches nothing here.
      parts.push("0");
      if (q.numbers!.length) refused.push("None of the case numbers is in the programs picked, so no case is listed");
    }
  }
  if (q.text) {
    const words = wordQuery(q.text);
    if (words) add(`${broadWords || listed ? "+" : ""}rowid IN (SELECT rowid FROM ${table}_text WHERE ${table}_text MATCH ?)`, words);
    else refused.push(`"${q.text}" has no words to search for, so it was left out`);
  }
  if (q.programs.length && omit !== "program") {
    // Every LCA is one program: said again it would narrow nothing, and no index of theirs leads with it.
    const only = onlyProgram(table);
    if (!only) list("program", q.programs);
    else if (!q.programs.includes(only)) parts.push("0");
  }
  if (q.groups.length && omit !== "status_group") list("status_group", q.groups);
  // A word DOL spells two ways matches both (statusWords.ts).
  if (q.statuses.length) anyOf("status", spellingsOf(q.statuses));
  if (q.filedFrom) add(`${lead("filed_on")} >= ?`, q.filedFrom);
  if (q.filedTo) add(`${lead("filed_on")} < ?`, boundEnd(q.filedTo));
  if (q.decidedFrom) add(`${lead("decided_on")} >= ?`, q.decidedFrom);
  if (q.decidedTo) add(`${lead("decided_on")} < ?`, boundEnd(q.decidedTo));
  // The expiry's decision days are on the search already (wageExpiry.ts byExpiry); a day only our check saw isn't DOL's.
  if (expiryAsked(q)) parts.push("decided_seen IS NOT 1");
  if (q.employers.length) anyOf("employer_slug", q.employers);
  // The month pages' rule (src/lib/db/liveCases.ts INITIAL_SQL): the name's first character, trimmed and upper case.
  if (q.letters.length) {
    const first = "upper(substr(trim(employer), 1, 1))";
    const az = q.letters.filter((l) => l !== OTHER_INITIAL);
    const either: string[] = [];
    if (az.length) either.push(az.length === 1 ? `${first} = ?` : `${first} IN (${az.map(() => "?").join(", ")})`);
    if (q.letters.includes(OTHER_INITIAL)) either.push(`NOT (${first} BETWEEN 'A' AND 'Z')`);
    add(either.length > 1 ? `(${either.join(" OR ")})` : either[0]!, ...az);
  }
  if (q.firms.length) anyOf("firm_slug", q.firms);
  if (q.states.length && omit !== "state") attribute("state", q.states);
  if (q.socs.length && omit !== "soc_group") attribute("soc_group", q.socs);
  if (q.wageMin !== null) add(`${lead("wage_yearly")} >= ?`, q.wageMin);
  if (q.wageMax !== null) add(`${lead("wage_yearly")} <= ?`, q.wageMax);
  if (q.visas.length && omit !== "visa_class") {
    // Beside an occupation a visa is a test on each of its cases: a visa's own index holds up to a million (Dec 27 2026:
    // one occupation's PERM wage requests read 84,616 pages through it).
    if (q.socs.length && omit !== "soc_group") add(`+visa_class IN (${marks(q.visas)})`, ...q.visas);
    else attribute("visa_class", q.visas);
  }
  if (q.countries.length && omit !== "country") {
    if (table === "case_search") {
      // No date's index holds the country, so its own leads even where the dates would: a walk down them opens each case.
      anyOf("country", q.countries);
    } else {
      parts.push("0");
      refused.push(PERM_ONLY_WORDS);
    }
  }
  if (q.sources.length) {
    parts.push(`(${q.sources.map(() => "instr(',' || sources || ',', ?) > 0").join(" OR ")})`);
    args.push(...q.sources.map((s) => `,${s},`));
  }
  if (changedAsked(q)) {
    const moved = movesWhere(q);
    add(`(${lead("program")}, ${lead("case_number")}) IN (SELECT program, case_number FROM ${table}_moves ${moved.clause})`, ...moved.args);
  }

  // Tested on each case the statement reads. A row with a column a test can't read (no slug, no name) isn't a withheld
  // one: IS NOT TRUE keeps it.
  const withheld = withheldTests(q, withheldKinds(q, sorted));
  if (withheld.length && shape?.byLetter) {
    // The same rows, by the row ids their own indexes find: an id is in every index, so the count never opens a case.
    const ids = withheldRowids(withheld, table);
    add(`rowid NOT IN (${ids.sql})`, ...ids.args);
  } else if (withheld.length) {
    add(`(${withheld.map((t) => t.sql).join(" OR ")}) IS NOT TRUE`, ...withheld.flatMap((t) => t.args));
  }

  const unfiled = onlyWaiting(q) ? waitingUnfiled(q) : null;
  if (unfiled) refused.push(unfiled);
  if (onlyWaiting(q) && (q.decidedFrom || q.decidedTo)) {
    refused.push("Cases still waiting have no decision date, so a decided range finds none of them");
  }
  return { clause: parts.length ? `WHERE ${parts.join(" AND ")}` : "", args, refused };
}

/** The reports a place, a center and premium ask for. Every word of the place is in the office's or consulate's name. */
function reportWhere(q: SearchQuery): Test {
  const parts = ["program = 'report'"];
  const args: Arg[] = [];
  for (const word of (q.place ?? "").split(/[\s,]+/).filter(Boolean).slice(0, MAX_WORDS)) {
    parts.push(`(office LIKE ? ${LIKE_ESCAPE} OR post LIKE ? ${LIKE_ESCAPE})`);
    args.push(likeContains(word), likeContains(word));
  }
  if (q.i140Centers.length) {
    parts.push(`center IN (${marks(q.i140Centers)})`);
    args.push(...q.i140Centers);
  }
  if (q.premium.length) {
    parts.push(`premium IN (${marks(q.premium)})`);
    args.push(...q.premium);
  }
  return { sql: parts.join(" AND "), args };
}

/** "2026-04" as the counts table keeps it: the received month's first day (lib_packed_receipts.py UNPACKED filed_on). */
const monthStart = (month: string) => `${month}-01`;

/** A search of the receipts with its filing range as the months it touches: a receipt keeps only the month USCIS received it. */
function inMonths(q: SearchQuery): SearchQuery {
  const months = (day: string | null, month: string | null) => [day?.slice(0, 7), month].filter((m): m is string => !!m).sort();
  return { ...q, filedFrom: null, filedTo: null, receivedFrom: months(q.filedFrom, q.receivedFrom).at(-1) ?? null, receivedTo: months(q.filedTo, q.receivedTo)[0] ?? null };
}

/**
 * The filters as one WHERE over the receipts, by their packed columns (receipts.ts). A filing range reads as the months
 * it touches (inMonths) and a received range as whole months. Centers and blocks are ranges of the receipt number, read
 * on the primary key; each other filter has an index that leads with it (scripts/build_case_index.py receipt_index_ddl).
 * A filter only DOL's cases have leaves no receipt, said in words. With `shape.sortWalk` every term is a test on each
 * receipt the sort's index reads, but the numbers a center or a block spans: its index holds the number second, so the
 * walk reads that stretch alone (walkedValues).
 */
function receiptWhereOf(q: SearchQuery, omit?: FacetField, shape?: ListShape): Where {
  const listed = q.numbers !== null;
  const walked = !listed && (!!shape?.sortWalk || !!shape?.byNumber);
  const stretch = spansNumbers(q);
  const plus = listed || !!shape?.sortWalk ? "+" : "";
  const { receivedFrom: from, receivedTo: to } = inMonths(q);
  const shortMonths = !!from && !!to && isShort(monthStart(from), monthStart(to));
  const dayRanges = receiptDaysAsked(q);
  // The index of a day, or of the received month, holds the form, the status, its group and the number, so a range of
  // days, or of a few months, leads and the four are tested on what it holds (Dec 27 2026, live: a month's I-130s
  // counted through the form, past 5 s; Dec 30: the I-485s that moved in a week, past 20). A block's numbers are the
  // narrower way in.
  const held = plus || ((dayRanges.length > 0 || shortMonths || shape?.byDecision) && !q.blocks.length) ? "+" : "";
  const parts: string[] = [];
  const args: Arg[] = [];
  const refused: string[] = [];
  const add = (sql: string, ...values: Arg[]) => {
    parts.push(sql);
    args.push(...values);
  };
  const anyOf = (column: string, value: string, values: readonly Arg[]) =>
    add(values.length === 1 ? `${column} = ${value}` : `${column} IN (${values.map(() => value).join(", ")})`, ...values);
  /** Receipts whose number starts with any of `starts`: a range each on the primary key, or a walk's stretch and a test. */
  const startsWith = (starts: readonly string[]) => {
    const spans = starts.map(receiptsFrom);
    if (walked) add("number >= ? AND number < ?", Math.min(...spans.map(([first]) => first)), Math.max(...spans.map(([, past]) => past)));
    if (walked && spans.length === 1) return;
    const test = walked ? "+" : held;
    const one = `(${test}number >= ? AND ${test}number < ?)`;
    add(starts.length === 1 ? one : `(${starts.map(() => one).join(" OR ")})`, ...spans.flat());
  };
  /** Several values of a column aren't in their numbers' order together, unless a center or a block has made them few. */
  const mixed = (values: readonly unknown[]) => (shape?.byNumber && values.length > 1 && !stretch ? "+" : held);
  /** The received months, from the first one's first day to the second's last. */
  const inFiledMonths = () => {
    const lead = shape?.byDecision ? `${held}filed` : listed || shape?.within !== "filed" ? `${plus}filed` : "filed";
    if (from) add(`${lead} >= ?`, firstDay(from));
    if (to) add(`${lead} < ?`, dayAfter(to));
  };

  const direct = idOf(q.text);
  if (direct) {
    // A typed receipt opens its own page; a DOL number is no receipt.
    return direct.kind === "receipt"
      ? { clause: "WHERE number = ?", args: [receiptNumber(direct.caseNumber)], refused, direct }
      : { clause: "WHERE 0", args: [], refused, direct };
  }
  if (dolFiltersAsked(q)) {
    parts.push("0");
    refused.push(DOL_ONLY_WORDS);
  }
  if (reportFiltersAsked(q)) {
    parts.push("0");
    refused.push(REPORT_ONLY_WORDS);
  }
  if (listed) {
    const mine = listedIn(q, "uscis_receipts");
    if (mine.length) add(`number IN (${marks(mine)})`, ...mine.map(receiptNumber));
    else parts.push("0");
  }
  if (q.groups.length && omit !== "status_group") anyOf(`${mixed(q.groups)}grp`, "?", q.groups.map(groupNumber));
  if (q.statuses.length && omit !== "status") add(`${mixed(q.statuses)}status_id IN ${statusesSql(q.statuses.length)}`, ...q.statuses);
  if (q.forms.length && omit !== "form") anyOf(`${mixed(q.forms)}form_id`, FORM_SQL, q.forms);
  // Its own words picked: the walk runs from the first to the last, or starts at each one's stretch of a center's numbers.
  if (shape?.within === "status_id") add(stretch ? `status_id IN ${statusesSql(q.statuses.length)}` : `status_id ${spanSql("status", q.statuses.length)}`, ...q.statuses, ...(stretch ? [] : q.statuses));
  if (shape?.within === "form_id") {
    if (stretch) anyOf("form_id", FORM_SQL, q.forms);
    else add(`form_id ${spanSql("form", q.forms.length)}`, ...q.forms, ...q.forms);
  }
  if (q.centers.length && omit !== "center") startsWith(q.centers);
  if (q.blocks.length) startsWith(q.blocks);
  inFiledMonths();
  for (const { column, from: first, to: last } of dayRanges) {
    const tested = listed ? `+${column}` : column;
    const range = [first && `${tested} >= ?`, last && `${tested} < ?`].filter(Boolean).join(" AND ");
    const days = [...(first ? [firstDay(first)] : []), ...(last ? [dayAfter(last)] : [])];
    // Walked in another column's order, each entry is tested by its number against the range's own, so no receipt is
    // opened for its day (Dec 27 2026, live: November's by form 0.9 s, 10.8 s opened).
    const byNumber = !listed && !!shape?.sortWalk && shape.within !== column;
    add(byNumber ? `+number IN (SELECT number FROM uscis_receipts WHERE ${range})` : range, ...days);
  }
  if (q.sources.length) {
    parts.push(`(${q.sources.map(() => "instr(',' || sources || ',', ?) > 0").join(" OR ")})`);
    args.push(...q.sources.map((s) => `,${s},`));
  }
  return { clause: parts.length ? `WHERE ${parts.join(" AND ")}` : "", args, refused };
}

/** The search picks a center or a block, so its receipts lie in one stretch of numbers. */
const spansNumbers = (q: SearchQuery): boolean => q.centers.length > 0 || q.blocks.length > 0;

/**
 * The values of a sort's column that a receipts' walk can meet, so it starts at each one's own receipts (the index holds
 * the number second) and passes nobody else's: the months the counts table has for the form, center and status group
 * asked, and every word of USCIS's for a status or a form. USCIS prints no received month for a paper receipt, so
 * Nebraska's approved I-140s read 30 million online ones for a month none has (Dec 30 2026, live: over 8 s; 0.12 s).
 * Null where the walk meets nothing to skip.
 */
function walkedValues(q: SearchQuery, column: string, built?: ReadonlySet<string>): { sql: string; args: Arg[] } | null {
  if (column === "filed" && countsHold("form", "uscis_receipts", built)) {
    const { clause, args } = countsWhere(q);
    return { sql: `filed IN (SELECT ${dayOfText("filed_on")} FROM uscis_receipts_counts ${andWhere(clause, "filed_on <> ''")})`, args };
  }
  if (!spansNumbers(q)) return null;
  if (column === "status_id") return { sql: `status_id IN ${EVERY_WORD.status}`, args: [] };
  return column === "form_id" ? { sql: `form_id IN ${EVERY_WORD.form}`, args: [] } : null;
}

/** The search asks about moves: a status on either side, or the change's days. */
export const changedAsked = (q: SearchQuery): boolean =>
  q.changedFrom.length > 0 || q.changedTo.length > 0 || q.changedStart !== null || q.changedEnd !== null;

/**
 * The moves a search asks about, as a WHERE over `<table>_moves` (scripts/build_case_index.py moves_ddl): any of the
 * "changed from" statuses, any of the "changed to", within the change's days. `omit` leaves one side out, for its
 * counts. Each side's index (to_status, day) or (from_status, day) is the way in.
 */
function movesWhere(q: SearchQuery, omit?: "changed_from" | "changed_to", alias = ""): { clause: string; args: Arg[] } {
  const parts: string[] = [];
  const args: Arg[] = [];
  const col = (c: string) => (alias ? `${alias}.${c}` : c);
  const anyOf = (c: string, values: readonly string[]) => {
    parts.push(values.length === 1 ? `${col(c)} = ?` : `${col(c)} IN (${values.map(() => "?").join(", ")})`);
    args.push(...values);
  };
  if (q.changedFrom.length && omit !== "changed_from") anyOf("from_status", q.changedFrom);
  if (q.changedTo.length && omit !== "changed_to") anyOf("to_status", q.changedTo);
  if (q.changedStart) {
    parts.push(`${col("day")} >= ?`);
    args.push(q.changedStart);
  }
  if (q.changedEnd) {
    parts.push(`${col("day")} <= ?`);
    args.push(q.changedEnd);
  }
  return { clause: parts.length ? `WHERE ${parts.join(" AND ")}` : "", args };
}

/**
 * A search whose only filters are programs and status groups: its count and its program and status counts come from
 * `<table>_counts`, which the index's triggers keep exact (scripts/build_case_index.py counts_ddl), so the opening
 * search reads a few rows instead of counting 13 million (Dec 2 2026: 8 s on the Mac).
 */
export function countsOnly(q: SearchQuery): boolean {
  return (
    !q.text &&
    q.numbers === null &&
    !q.statuses.length &&
    !q.filedFrom &&
    !q.filedTo &&
    !q.decidedFrom &&
    !q.decidedTo &&
    !expiryAsked(q) &&
    !q.letters.length &&
    !q.employers.length &&
    !q.firms.length &&
    !q.states.length &&
    !q.socs.length &&
    q.wageMin === null &&
    q.wageMax === null &&
    !q.visas.length &&
    !q.countries.length &&
    !changedAsked(q) &&
    !receiptFiltersAsked(q) &&
    !reportFiltersAsked(q) &&
    q.sources.length === 0
  );
}

/** Whether a table's built parts (builtIndexes.ts) hold one; with none given, every part is taken as built. */
const isBuilt = (built: ReadonlySet<string> | undefined, part: string): boolean => !built || built.has(part);

/** The fields `<table>_counts` counts by beside the program and the status group (build_case_index.py COUNTED_BY). */
const COUNTED_FIELDS: Record<IndexTable, readonly FacetField[]> = { case_search: ["visa_class", "country"], lca_search: ["visa_class"], uscis_receipts: ["form"] };

/** Whether `<table>_counts` counts by a field, in the build at hand. */
function countsHold(field: FacetField, table: IndexTable, built?: ReadonlySet<string>): boolean {
  return COUNTED_FIELDS[table].includes(field) && isBuilt(built, `${table}_counts.${field}`);
}

/**
 * Whether `<table>_counts` holds every filter the search has: programs and status groups, and a DOL case's visa and
 * country or a receipt's form, center and received months. The PERM wage requests are such a search, the most asked
 * after a name (Dec 27 2026: 2,091 times in three and a half days, up to 1.8 s each through the index).
 */
function tallied(q: SearchQuery, table: IndexTable, built?: ReadonlySet<string>): boolean {
  if (countsOnly(q)) return true;
  if (table === "uscis_receipts") {
    return countsOnly({ ...q, forms: [], centers: [], receivedFrom: null, receivedTo: null }) && countsHold("form", table, built);
  }
  const asked: FacetField[] = [...(q.visas.length ? ["visa_class" as const] : []), ...(q.countries.length ? ["country" as const] : [])];
  return countsOnly({ ...q, visas: [], countries: [] }) && asked.every((field) => countsHold(field, table, built));
}

/** Whether a table's daily counts are kept by visa class too (build_case_index.py daily_by). */
const dailyHoldsVisa = (table: IndexTable, built?: ReadonlySet<string>): boolean => table !== "uscis_receipts" && isBuilt(built, `${table}_daily.visa_class`);

/**
 * The date a DOL search is counted by from the daily counts: its one range, beside nothing but programs, status groups
 * and visas. A few thousand rows whatever the range, where the cases of a long one are read by the hundred thousand.
 */
function countedByDay(q: SearchQuery, table: IndexTable, built?: ReadonlySet<string>): Lens | null {
  if (table === "uscis_receipts") return null;
  const rest = dailyHoldsVisa(table, built) ? { ...q, visas: [] } : q;
  return LENSES.find((lens) => ranged(q, lens) && dailyOnly(rest, lens)) ?? null;
}
const LENSES: readonly Lens[] = ["filed", "decided"];

/** A tallied search's filters as a WHERE over the counts table, leaving out `omit`; `plus` marks each column. */
function countsWhere(q: SearchQuery, omit?: FacetField, plus: "" | "+" = ""): { clause: string; args: Arg[] } {
  const parts: string[] = [];
  const args: Arg[] = [];
  const anyOf = (field: FacetField, values: readonly string[]) => {
    if (!values.length || omit === field) return;
    parts.push(`${plus}${field} IN (${marks(values)})`);
    args.push(...values);
  };
  anyOf("program", q.programs);
  anyOf("status_group", q.groups);
  anyOf("visa_class", q.visas);
  anyOf("country", q.countries);
  anyOf("form", q.forms);
  anyOf("center", q.centers);
  if (q.receivedFrom) {
    parts.push(`${plus}filed_on >= ?`);
    args.push(monthStart(q.receivedFrom));
  }
  if (q.receivedTo) {
    parts.push(`${plus}filed_on <= ?`);
    args.push(monthStart(q.receivedTo));
  }
  return { clause: parts.length ? `WHERE ${parts.join(" AND ")}` : "", args };
}

/** Whether the counts table answers a count by `field`: one it holds, beside filters it holds. */
const talliedFor = (q: SearchQuery, field: FacetField, table: IndexTable, built?: ReadonlySet<string>): boolean =>
  tallied(q, table, built) && (!COUNTED_FIELDS[table].includes(field) || countsHold(field, table, built));

/** The most values one field's chips are read for: every country in DOL's files, and the busiest of the rest. */
const mostValues = (field: FacetField): number => (field === "country" ? 250 : 60);

/** Whether the counts table answers how many cases a search has. */
export const countedByTally = (q: SearchQuery, table: IndexTable, built?: ReadonlySet<string>): boolean => tallied(q, table, built);

/** The counts table's cases by one of its fields, within every other filter. */
function talliedBy(q: SearchQuery, field: FacetField, table: IndexTable): { sql: string; args: Arg[] } {
  const counted = countsWhere(q, field);
  return {
    sql: `SELECT ${field} AS value, SUM(n) AS n FROM ${table}_counts ${andWhere(counted.clause, `${field} <> ''`)} GROUP BY ${field} HAVING SUM(n) > 0 ORDER BY n DESC, value LIMIT ${mostValues(field)}`,
    args: counted.args,
  };
}

const DAYS = "julianday(decided_on) - julianday(filed_on)";
// A descending sort needs no "IS NULL" first: SQLite already puts nulls last going down, and with nothing in front of
// the column the date's own index serves the sort (Dec 2 2026: the opening list sorted all 13 million rows, 1 to 5 s
// a half; 0.01 s without it, the same rows first). Going up, nulls come first, so those sorts keep it.
const DATE_ORDER: Record<"filed-desc" | "filed-asc" | "decided-desc" | "decided-asc", string> = {
  "filed-desc": "filed_on DESC, case_number DESC",
  "filed-asc": "filed_on IS NULL, filed_on ASC, case_number ASC",
  "decided-desc": "decided_on DESC, case_number DESC",
  "decided-asc": "decided_on IS NULL, decided_on ASC, case_number ASC",
};

const NEEDS_DECISION: readonly Sort[] = ["decided-desc", "decided-asc", "days-asc", "days-desc"];

/** A sort without its direction: "state" for "state-asc". */
export type SortKey = Sort extends `${infer K}-${"asc" | "desc"}` ? K : never;
export const sortKeyOf = (sort: Sort): SortKey => sort.slice(0, sort.lastIndexOf("-")) as SortKey;

/**
 * Each sort's column as its index holds it (Dec 9 2026; scripts/build_case_index.py SORT_INDEXES and the receipts'
 * own), the test for a case that lacks it and for one that has it, and the tables that have the column at all. Text
 * sorts fold capitals (COLLATE NOCASE, as the index is declared), so "Acme" and "ACME" sit together. A table without
 * the column lists every case as lacking it: by case number, in the sort's direction.
 */
interface SortColumn {
  expr: string;
  missing: string | null;
  present: string | null;
  tables: readonly IndexTable[];
}
const SORT_COLUMNS: Record<SortKey, SortColumn> = {
  filed: { expr: "filed_on", missing: "filed_on IS NULL", present: "filed_on IS NOT NULL", tables: ALL_TABLES },
  decided: { expr: "decided_on", missing: "decided_on IS NULL", present: "decided_on IS NOT NULL", tables: ALL_TABLES },
  wage: { expr: "wage_yearly", missing: "wage_yearly IS NULL", present: "wage_yearly IS NOT NULL", tables: DOL_TABLES },
  days: {
    expr: DAYS,
    missing: "(decided_on IS NULL OR filed_on IS NULL)",
    present: "decided_on IS NOT NULL AND filed_on IS NOT NULL",
    tables: DOL_TABLES,
  },
  employer: { expr: "employer COLLATE NOCASE", missing: "employer IS NULL", present: "employer IS NOT NULL", tables: DOL_TABLES },
  case: { expr: "case_number", missing: null, present: null, tables: ALL_TABLES },
  status: { expr: "status COLLATE NOCASE", missing: "status IS NULL", present: "status IS NOT NULL", tables: ALL_TABLES },
  job: { expr: "job_title COLLATE NOCASE", missing: "job_title IS NULL", present: "job_title IS NOT NULL", tables: DOL_TABLES },
  occupation: { expr: "soc_group", missing: "soc_group IS NULL", present: "soc_group IS NOT NULL", tables: DOL_TABLES },
  state: { expr: "state", missing: "state IS NULL", present: "state IS NOT NULL", tables: DOL_TABLES },
  firm: { expr: "firm COLLATE NOCASE", missing: "firm IS NULL", present: "firm IS NOT NULL", tables: DOL_TABLES },
  visa: { expr: "visa_class", missing: "visa_class IS NULL", present: "visa_class IS NOT NULL", tables: DOL_TABLES },
  country: { expr: "country", missing: "country IS NULL", present: "country IS NOT NULL", tables: ["case_search"] },
  form: { expr: "form", missing: "form IS NULL", present: "form IS NOT NULL", tables: RECEIPT_TABLES },
  received: { expr: "received_on", missing: "received_on IS NULL", present: "received_on IS NOT NULL", tables: RECEIPT_TABLES },
  moved: { expr: "moved_on", missing: "moved_on IS NULL", present: "moved_on IS NOT NULL", tables: RECEIPT_TABLES },
};

/** A sort's column as `table` holds it: the receipts' are packed (receipts.ts). */
function sortColumn(sort: Sort, table: IndexTable): SortColumn {
  const col = SORT_COLUMNS[sortKeyOf(sort)];
  const expr = table === "uscis_receipts" ? PACKED_SORTS[sortKeyOf(sort)] : undefined;
  return expr ? { ...col, expr, missing: col.missing && `${expr} IS NULL`, present: col.present && `${expr} IS NOT NULL` } : col;
}

/** The column that breaks a tie: a case's number. */
const numberOf = (table: IndexTable): string => (table === "uscis_receipts" ? "number" : "case_number");

/** A range on the day USCIS received a case. */
const receivedDayAsked = (q: SearchQuery): boolean => q.receivedDayFrom !== null || q.receivedDayTo !== null;

/** The ranges a search has on a receipt's exact days, each with an index of its own that few receipts are in: the day it was received, decided or last moved. */
const receiptDaysAsked = (q: SearchQuery): { column: "received" | "decided" | "moved"; from: string | null; to: string | null }[] =>
  ([
    { column: "received", from: q.receivedDayFrom, to: q.receivedDayTo },
    { column: "decided", from: q.decidedFrom, to: q.decidedTo },
    { column: "moved", from: q.movedFrom, to: q.movedTo },
  ] as const).filter((r) => r.from !== null || r.to !== null);

/** The columns every index of the receipts holds (scripts/build_case_index.py receipt_index_ddl). */
const HELD_BY_EACH: readonly SortKey[] = ["case", "status", "form"];
/** The most receipts put in order from what one index holds: a million take a third of a second. */
export const RECEIPTS_FETCH_MAX = 1_000_000;

/**
 * Whether a receipts' list is found and put in order rather than walked in its sort's index (engine.ts listFor): a
 * block's receipts lie together, and a range of days holds every other column, where the walk opens each receipt it
 * passes to read its day.
 */
export function receiptsFetched(q: SearchQuery, table: IndexTable): boolean {
  if (table !== "uscis_receipts") return false;
  const days = [q.filedFrom, q.filedTo, q.receivedFrom, q.receivedTo, q.decidedFrom, q.decidedTo, q.receivedDayFrom, q.receivedDayTo, q.movedFrom, q.movedTo];
  return q.blocks.length > 0 || (days.some(Boolean) && HELD_BY_EACH.includes(sortKeyOf(listedSort(q))));
}

/** Whether the search has a range on the date it's listed by, or picks its words for that column: every match then has one. */
function sortInRange(q: SearchQuery, sort: Sort): boolean {
  switch (sortKeyOf(sort)) {
    case "filed":
      return !!(q.filedFrom || q.filedTo || q.receivedFrom || q.receivedTo);
    case "decided":
      return !!(q.decidedFrom || q.decidedTo);
    case "received":
      return receivedDayAsked(q);
    case "moved":
      return !!(q.movedFrom || q.movedTo);
    case "form":
      return q.forms.length > 0;
    case "status":
      return q.statuses.length > 0;
    default:
      return false;
  }
}

/** Whether `table` has the column `sort` orders by. */
export const sortedHere = (sort: Sort, table: IndexTable): boolean => SORT_COLUMNS[sortKeyOf(sort)].tables.includes(table);

/** Whether a search can list a PERM case, the only record DOL prints a worker's citizenship on. */
export const citizenshipHeld = (q: SearchQuery): boolean => !q.programs.length || q.programs.includes("perm");

/** Whether a search has any use for a sort: its receipts' received days once they're held, a citizenship on PERM cases. */
const sortUsed = (q: SearchQuery, key: SortKey): boolean => (key === "received" ? RECEIVED_DAYS_ON : key !== "country" || citizenshipHeld(q));

/**
 * The sorts a search's sort control offers: those a table it reads has a column for (a receipt's form only when it
 * reads receipts, an employer only when it reads DOL's cases), and the one it holds, whatever it is.
 */
export function sortsFor(q: SearchQuery): Sort[] {
  const tables = tablesFor(q);
  return SORTS.filter((s) => s === q.sort || (sortUsed(q, sortKeyOf(s)) && tables.some((t) => sortedHere(s, t))));
}

/** The expression `sort` orders `table` by, as its index's first column must be written (scripts/data/search_sort_indexes.json). */
export const sortExpression = (sort: Sort, table: IndexTable): string => sortColumn(sort, table).expr;

/**
 * Words for a sort that none of a search's tables has a column for, or null when one has: the search is then listed
 * by its default order instead (engine.ts searchCases).
 */
export function sortRefusal(sort: Sort, tables: readonly IndexTable[]): string | null {
  if (tables.some((t) => sortedHere(sort, t))) return null;
  return SORT_COLUMNS[sortKeyOf(sort)].tables.includes("uscis_receipts")
    ? "A form, the day USCIS received a case and the day a status last moved are a USCIS receipt's, so DOL's cases are listed newest filing first"
    : "USCIS publishes no employer, job, law firm, worksite, occupation, visa class, wage or days to a decision for a receipt, so the receipts are listed newest first";
}

/**
 * The list's order, fetched and sorted. A range on the sort's own date rules out a missing one, so oldest first drops
 * its "missing last" term and the date index gives the order (Dec 8 2026, live: PERM under "A" for a year, oldest
 * first, 2.15 s sorting every case in the range, 0.03 s in the index's order). Any other column: the cases that lack it
 * last, either way, then the case number in the sort's direction, the rule compareRows (engine.ts) merges by.
 */
function orderOf(sort: Sort, q: SearchQuery, table: IndexTable): string {
  const desc = sort.endsWith("-desc");
  const col = sortColumn(sort, table);
  const number = numberOf(table);
  if (!desc && col.tables.includes(table) && sortInRange(q, sort)) return `${col.expr} ASC, ${number} ASC`;
  if (table !== "uscis_receipts" && sort in DATE_ORDER) return DATE_ORDER[sort as keyof typeof DATE_ORDER];
  if (!col.tables.includes(table)) return `${number} ${desc ? "DESC" : "ASC"}`;
  if (desc) return `${col.expr} DESC, ${number} DESC`;
  return `${col.missing ? `${col.missing}, ` : ""}${col.expr} ASC, ${number} ASC`;
}

/** A WHERE with one more term. */
const andWhere = (clause: string, term: string) => (clause ? `${clause} AND ${term}` : `WHERE ${term}`);

/** The withheld lists' kind for a list sorted by a name ("attorney" is a firm), or null for any other order. */
function nameSortKind(sort: Sort): WithheldKind | null {
  const key = sortKeyOf(sort);
  return key === "employer" ? "employer" : key === "firm" ? "attorney" : null;
}

/**
 * One page of cases and the count of every match. `broadWords`: the words match over BROAD_WORDS cases here;
 * `broadAttrs`: the states, occupations or visas match over BROAD_ATTRS (planAttributeCount). `sortWalk`, for any
 * sort but DOL's filing and decision dates (which have their own rules below) and for every sort of the receipts: the
 * matches are many, so the sort's own index is walked (engine.ts decides it by the count, SORT_WALK_FROM).
 */
export function planList(
  q: SearchQuery,
  table: IndexTable,
  broadWords = false,
  broadAttrs = false,
  /** Broad words walk the dates; false lets another filter's index lead, the words a test on each case it reads. */
  walkWords = broadWords,
  sortWalk = false,
  /** The table's built indexes, when known: a date's index that isn't there yet is never named (rangeLed). */
  built?: ReadonlySet<string>,
): ListPlan {
  const sort = listedSort(q);
  if (bySortIndex(q, table)) return planSorted(q, table, sort, sortWalk, built);
  // A search filtered by nothing but programs and statuses, or by states, occupations or visas that match many, walks
  // the date index: with a date range or any other filter, that filter's own index is the narrow way in (Dec 2 2026,
  // live: 13 s walked, 0.01 s by the index).
  const byAttribute = hasAttribute(q);
  // Words that match many walk the dates too, with the other filters marked so no other index is taken (Dec 2 2026,
  // live: "amazon" in PERM read every PERM case through the program index and sorted them, 10 s; walked, 0.4 s).
  const datesFirst =
    DATE_SORTS.includes(q.sort) &&
    (countsOnly(q) || rangeWalk(q) || letterWalk(q) || attributeInRange(q, table) || (broadWords && walkWords) || (broadAttrs && planAttributeCount(q, table) !== null));
  const where = whereOf(q, table, undefined, { datesFirst, broadWords, byAttribute });
  // The count reads through the filter's own index, but a walked range of a year or less is counted along the dates.
  const counting =
    datesFirst && !countsOnly(q) && !(rangeWalk(q) && shortRange(q)) && !attributeInRange(q, table)
      ? whereOf(q, table, undefined, { datesFirst: false, broadWords, byAttribute })
      : where;
  const refused = [...where.refused];
  if (undecidedSort(q)) refused.push(WAITING_UNDECIDED);
  const kinds = planByKind(q, table, sort) ?? (built && !built.has(`${table}_sort_days`) ? null : planByDecisions(q, table, sort));
  if (kinds) return { ...kinds, ...countOf(q, table, where, counting, null, built), refused };
  const moved = movedOf(q, table);
  // Oldest first, walked: the dated cases in their index's order, then the ones with no date (inTwoParts).
  const undated = datesFirst && orderOf(sort, q, table).includes(" IS NULL");
  return {
    ...(undated
      ? inTwoParts(q, table, where, { columns: `*${moved.column}`, args: moved.args }, sortColumn(sort, table), `${sortExpression(sort, table)} ASC, ${numberOf(table)} ASC`, "ASC")
      : {
          sql: `SELECT *${moved.column} FROM ${table} ${where.clause} ORDER BY ${orderOf(sort, q, table)} LIMIT ? OFFSET ?`,
          args: [...moved.args, ...where.args, q.per, (q.page - 1) * q.per],
        }),
    // A first letter alone, newest first: the count reads the employer's index (the list walks the date's).
    ...(letterWalk(q) ? letterCount(q, table) : countOf(q, table, where, counting, null, built)),
    refused,
    ...(where.direct ? { direct: where.direct } : {}),
  };
}

/**
 * A list walked in its column's own order in two parts, each cut to the page's end: the cases that have the column,
 * then the ones that lack it, by case number. The second is read only when the first ran short: the cases lacking an
 * employer are 437 in 9.8 million LCAs, and finding a page of them read every one (Dec 24 2026, live: certified LCAs by
 * employer passed the 20 s deadline on it). The first part is read once and kept, since both the page and that test use it.
 */
function inTwoParts(
  q: SearchQuery,
  table: IndexTable,
  where: Where,
  shown: { columns: string; args: Arg[] },
  col: SortColumn,
  inOrder: string,
  dir: "ASC" | "DESC",
  /** The second part's own way in, read by case number, where it differs. */
  lacking: Where = where,
) {
  const end = q.page * q.per;
  const part = (n: number, of: Where, test: string, order: string, limit: string) =>
    `SELECT ${shown.columns}, ${n} AS _part FROM ${table} ${andWhere(of.clause, test)} ORDER BY ${order} LIMIT ${limit}`;
  const rest = part(1, lacking, col.missing!, `${numberOf(table)} ${dir}`, "CASE WHEN (SELECT COUNT(*) FROM first_part) < ? THEN ? ELSE 0 END");
  return {
    sql: `WITH first_part AS MATERIALIZED (${part(0, where, col.present!, inOrder, "?")}) SELECT * FROM (SELECT * FROM first_part UNION ALL SELECT * FROM (${rest})) ORDER BY _part, ${inOrder} LIMIT ? OFFSET ?`,
    args: [...shown.args, ...where.args, end, ...shown.args, ...lacking.args, end, end, q.per, (q.page - 1) * q.per],
  };
}

/** How far down a newest-first list is still read a program and status at a time (planByKind). */
const KINDS_DEEPEST = 2000;

/**
 * A list of programs and statuses in date order, read a program and status at a time: each pair's own index
 * (program, status_group, the date; the LCAs', all one program, starts at the status) holds its cases in order, so each read stops after the page and the few rows left
 * are put in order. Null where the date walk is the cheap way (planList).
 *
 * The walk passes every case newer than the first match. A PERM or a wage request takes months to decide, so the
 * approved ones begin months down: on Dec 23 2026 the live list of approved PERM cases, newest filing first, was still
 * walking after 0.7 s, and this read took 17 ms (approved wage requests the same, 28 ms). Oldest first had no walk at
 * all, since a case with no filing day goes last: it sorted every case (over 0.7 s; the longest waiting PERM cases, 22 ms).
 *
 * Newest decision first keeps the walk, since cases are decided every day, except the closed ones, which are rare.
 */
function planByKind(q: SearchQuery, table: IndexTable, sort: Sort): { sql: string; args: Arg[] } | null {
  if (!countsOnly(q)) return null;
  const last = q.page * q.per;
  const oldest = sort === "filed-asc";
  if (!oldest) {
    const picked = q.programs.length > 0 && q.groups.length > 0 && last <= KINDS_DEEPEST;
    const rare = sort === "decided-desc" && q.groups.every((g) => g === "closed");
    if (!picked || !(sort === "filed-desc" || rare)) return null;
  }
  const only = onlyProgram(table);
  // In a table of several, every program, even one it doesn't hold: a read that finds nothing costs nothing.
  const held = only ? [only] : PROGRAMS.filter((p) => p !== "uscis");
  const programs = held.filter((p) => !q.programs.length || q.programs.includes(p));
  const groups = STATUS_GROUPS.filter((g) => !q.groups.length || q.groups.includes(g));
  if (!programs.length) return null;
  const date = sort === "decided-desc" ? "decided_on" : "filed_on";
  const from = `FROM ${table} INDEXED BY ${table}_${only ? "" : "prog_"}grp_${date === "filed_on" ? "filed" : "decided"}`;
  const reads: string[] = [];
  const args: Arg[] = [];
  for (const p of programs) {
    for (const g of groups) {
      const one = whereOf({ ...q, programs: [p], groups: [g] }, table);
      if (!oldest) {
        reads.push(`SELECT * FROM (SELECT * ${from} ${one.clause} ORDER BY ${date} DESC, case_number DESC LIMIT ?)`);
        args.push(...one.args, last);
        continue;
      }
      // The ones with a filing day in its order, then the ones without by number, read only when the first run short.
      const dated = andWhere(one.clause, "filed_on IS NOT NULL");
      reads.push(`SELECT * FROM (SELECT * ${from} ${dated} ORDER BY filed_on ASC, case_number ASC LIMIT ?)`);
      args.push(...one.args, last);
      const short = `CASE WHEN (SELECT COUNT(*) FROM (SELECT 1 ${from} ${dated} LIMIT ?)) < ? THEN ? ELSE 0 END`;
      reads.push(`SELECT * FROM (SELECT * ${from} ${andWhere(one.clause, "filed_on IS NULL")} ORDER BY case_number ASC LIMIT ${short})`);
      args.push(...one.args, ...one.args, last, last, last);
    }
  }
  return {
    sql: `SELECT * FROM (${reads.join(" UNION ALL ")}) ORDER BY ${orderOf(sort, q, table)} LIMIT ? OFFSET ?`,
    args: [...args, q.per, (q.page - 1) * q.per],
  };
}

/**
 * One occupation's cases with one decision, newest filing first (certified LCAs under a job code), read through the
 * occupation's own decision dates. The walk down the filing dates passes every newer case of every other occupation,
 * and DOL stopped using many codes years ago: Dec 24 2026, live, 15-1132 (1.3 million certified, the newest 200 filed
 * back to July 2022) passed the 20 s deadline; this read took 0.33 s.
 *
 * A case is filed on or before the day it's decided. So once `end` of the newest decisions were filed on day D or
 * later, every case that belongs on the page was decided on D or later. The few that break that rule (4 of 9.8 million
 * LCAs) and those with no decision day are read beside them, so the list is exact. Null for any other list.
 */
function planByDecisions(q: SearchQuery, table: IndexTable, sort: Sort): { sql: string; args: Arg[] } | null {
  const end = q.page * q.per;
  if (table !== "lca_search" || sort !== "filed-desc" || q.socs.length !== 1 || q.groups.length !== 1 || q.groups[0] === "waiting") return null;
  if (q.programs.some((p) => p !== "lca") || end > KINDS_DEEPEST || !countsOnly({ ...q, socs: [] })) return null;
  const of = "soc_group = ? AND status_group = ?";
  const ofArgs: Arg[] = [q.socs[0]!, q.groups[0]!];
  const from = `FROM ${table} INDEXED BY ${table}_soc_grp_decided WHERE ${of}`;
  const page = "ORDER BY filed_on DESC, case_number DESC LIMIT ?";
  const since = `WITH since AS MATERIALIZED (SELECT COALESCE((SELECT filed_on FROM (SELECT filed_on ${from} AND decided_on IS NOT NULL ORDER BY decided_on DESC LIMIT ?) ORDER BY filed_on DESC LIMIT 1 OFFSET ?), '') AS day)`;
  const reads = [
    `SELECT * FROM (SELECT * ${from} AND decided_on >= (SELECT day FROM since) ${page})`,
    `SELECT * FROM (SELECT * ${from} AND decided_on IS NULL ${page})`,
    // Named: left to choose, the planner reads every filing instead (over a second, live, against 0.011 s).
    `SELECT * FROM ${table} INDEXED BY ${table}_sort_days WHERE decided_on IS NOT NULL AND filed_on IS NOT NULL AND (${DAYS}) < 0 AND +soc_group = ? AND +status_group = ? AND +decided_on < (SELECT day FROM since)`,
  ];
  return {
    sql: `${since} SELECT * FROM (${reads.join(" UNION ALL ")}) ORDER BY filed_on DESC, case_number DESC LIMIT ? OFFSET ?`,
    args: [...ofArgs, end * 8, end - 1, ...ofArgs, end, ...ofArgs, end, ...ofArgs, q.per, (q.page - 1) * q.per],
  };
}

/**
 * One country's cases, newest first by either date, read down the country's own index: it holds the worksite, the
 * occupation, the visa and the case number too, so a page neither sorts the matches nor opens the ones it passes. Null
 * for any other list, or while that index isn't built.
 */
export function planCountryWalk(q: SearchQuery, table: IndexTable, built?: ReadonlySet<string>): ListPlan | null {
  const sort = listedSort(q);
  const own = NEWEST_FIRST.includes(sort) ? (sort === "filed-desc" ? "filed" : "decided") : null;
  if (!own || table !== "case_search" || q.countries.length !== 1 || q.letters.length || ranged(q, own === "filed" ? "decided" : "filed")) return null;
  const index = `${table}_country_${own}`;
  if (!heldByWalk({ ...q, countries: [] }) || !isBuilt(built, index)) return null;
  const where = whereOf(q, table, undefined, { datesFirst: true, broadWords: false });
  return {
    sql: `SELECT * FROM ${table} INDEXED BY ${index} ${where.clause} ORDER BY ${orderOf(sort, q, table)} LIMIT ? OFFSET ?`,
    args: [...where.args, q.per, (q.page - 1) * q.per],
    ...countOf(q, table, where, where, null, built),
    refused: refusedOf(q, table),
  };
}

const WAITING_UNDECIDED = "Cases still waiting aren't decided yet, so they're listed by filing date instead";

/** A decision's order asked of cases still waiting. */
const undecidedSort = (q: SearchQuery): boolean => onlyWaiting(q) && NEEDS_DECISION.includes(q.sort);

/**
 * The order a list is read in: a decision's order for cases still waiting reads as their filing order instead. With a
 * range of received days, filing order is the received day's: a receipt's filing date is only its month.
 */
export function listedSort(q: SearchQuery): Sort {
  const sort = undecidedSort(q) ? "filed-desc" : q.sort;
  if (!receivedDayAsked(q)) return sort;
  return sort === "filed-desc" ? "received-desc" : sort === "filed-asc" ? "received-asc" : sort;
}

/**
 * Whether a list is read by its sort's own column (planSorted, and engine.ts decides by the count whether to walk it):
 * every sort of the receipts, and any sort of DOL's cases but their filing and decision dates, which keep the date
 * rules above.
 */
export function bySortIndex(q: SearchQuery, table: IndexTable): boolean {
  return table === "uscis_receipts" || !DATE_SORTS.includes(listedSort(q));
}

/** A search about moves says on each row which move matched it: the newest, as "from|to|day". */
function movedOf(q: SearchQuery, table: IndexTable): { column: string; args: Arg[] } {
  const moved = changedAsked(q) && table !== "uscis_receipts" ? movesWhere(q, undefined, "m") : null;
  if (!moved) return { column: "", args: [] };
  return {
    column: `, (SELECT m.from_status || '|' || m.to_status || '|' || m.day FROM ${table}_moves AS m WHERE m.program = ${table}.program AND m.case_number = ${table}.case_number${moved.clause ? ` AND ${moved.clause.slice("WHERE ".length)}` : ""} ORDER BY m.changed_at DESC LIMIT 1) AS moved`,
    args: moved.args,
  };
}

/**
 * A list's count: the counts table for the filters it holds, the daily counts for one date's range, the words table
 * for words alone, else counted. A search the slim table answers is counted there instead (planSlimCount).
 * `sorted`: the kind of name a list sorted by a name leaves out (whereOf). The two tables hold every case, so the
 * withheld ones are taken off them, found through their own columns' indexes.
 */
function countOf(
  q: SearchQuery,
  table: IndexTable,
  where: Where,
  counting: Where,
  sorted: WithheldKind | null = null,
  built?: ReadonlySet<string>,
): Pick<ListPlan, "countSql" | "countArgs" | "cells"> {
  const counted = tallied(q, table, built) ? countsWhere(q) : null;
  const withheld = table === "uscis_receipts" ? [] : withheldTests(q, withheldKinds(q, sorted));
  if (counted) {
    const sql = `SELECT COALESCE(SUM(n), 0) AS n FROM ${table}_counts ${counted.clause}`;
    if (!withheld.length) return { countSql: sql, countArgs: counted.args };
    // The withheld rows in the same programs and statuses, found through their own indexes.
    const ids = withheldRowids(withheld, table);
    const marked = countsWhere(q, undefined, "+");
    const of = `SELECT COUNT(*) FROM ${table} ${andWhere(marked.clause, `rowid IN (${ids.sql})`)}`;
    return { countSql: `SELECT (${sql}) - (${of}) AS n`, countArgs: [...counted.args, ...marked.args, ...ids.args] };
  }
  const lens = withheld.length ? null : countedByDay(q, table, built);
  if (lens) {
    const days = dailyWhere(q, lens, table);
    return { countSql: `SELECT COALESCE(SUM(n), 0) AS n FROM ${table}_daily ${days.clause}`, countArgs: days.args };
  }
  // Words and nothing else: the words table holds a row for each case that has words, so it counts them alone
  // (Dec 2 2026: "google" counted through the cases took 1 s on the Mac, 0.01 s here). Receipts have no words table.
  const wordsAlone =
    table !== "uscis_receipts" && !where.direct && q.text && !q.programs.length && !q.groups.length && countsOnly({ ...q, text: null })
      ? wordQuery(q.text)
      : null;
  if (wordsAlone) {
    const sql = `SELECT COUNT(*) AS n FROM ${table}_text WHERE ${table}_text MATCH ?`;
    if (!withheld.length) return { countSql: sql, countArgs: [wordsAlone] };
    const ids = withheldRowids(withheld, table);
    return { countSql: `${sql} AND rowid NOT IN (${ids.sql})`, countArgs: [wordsAlone, ...ids.args] };
  }
  return { countSql: `SELECT COUNT(*) AS n FROM ${table} ${counting.clause}`, countArgs: [...counting.args] };
}

/** Where the cases of a search the slim table answers come from (slimLed). */
export type SlimLead = "words" | "names" | "range" | "whole";

/** What gives a slim search its row ids when no word or name does: a date's short range, a status or a wage few cases have, or nothing. */
type SlimBy = Lens | Opened | null;
/** The filters no date's index holds. */
const OPENED = ["status", "wage", "country"] as const;
export type Opened = (typeof OPENED)[number];

/** An employer or a firm picked: each has an index of its own, which gives its cases' row ids. */
const named = (q: SearchQuery): boolean => q.employers.length > 0 || q.firms.length > 0;

/** Each field a chip counts that the slim table holds, as the search filter it leaves out. */
const OWN_FILTER: Partial<Record<FacetField, Partial<SearchQuery>>> = {
  program: { programs: [] },
  status_group: { groups: [] },
  state: { states: [] },
  soc_group: { socs: [] },
  visa_class: { visas: [] },
  country: { countries: [] },
};
const without = (q: SearchQuery, ...fields: FacetField[]): SearchQuery => Object.assign({}, q, ...fields.map((f) => OWN_FILTER[f]));

/**
 * How the slim table answers a search (slim.ts): every filter is one it holds, but the words, the employer or the firm
 * that find the cases. Null when it can't, or when an index or a counts table already holds everything the search
 * tests, so nothing would open a case. `field`: the chip being counted, its own filter left out.
 *
 *  - "words", "names": the row ids come from the words table, or from the employer's or the firm's own index.
 *  - "range": one date is held to a year or less, whose index gives the row ids, beside a range on the other date, an
 *    exact status or a wage.
 *  - "whole": the slim table is read whole (110 MB of DOL's cases, 360 MB of LCAs): for an exact status or a wage, for
 *    the worksites or occupations of a long range, and for a state, an occupation or a visa that many cases have (the
 *    caller asks planAttributeCount of attributesOf).
 */
export function slimLed(asked: SearchQuery, table: IndexTable, built?: ReadonlySet<string>, field?: FacetField): SlimLead | null {
  if (table === "uscis_receipts" || idOf(asked.text) || !isBuilt(built, slimOf(table)) || (field && !OWN_FILTER[field])) return null;
  const q = field ? without(asked, field) : asked;
  const byCountry = field === "country";
  // Only the cases' own table has a country, and an older build lacks its slim column and its index.
  const holdsCountry = table === "case_search" && isBuilt(built, `${slimOf(table)}.country`) && isBuilt(built, `${table}_country_filed`);
  if ((byCountry || q.countries.length) && !holdsCountry) return null;
  if (byCountry && talliedFor(q, field, table, built)) return null;
  if (q.letters.length || !heldByWalk(withoutOpened({ ...q, text: null, employers: [], firms: [] }))) return null;
  if (q.text) return wordQuery(q.text) ? "words" : null;
  if (named(q)) return !field && nameIndexHolds(q) ? null : "names";
  if (byCountry || opensEach(q) || LENSES.every((lens) => ranged(q, lens))) return shortLens(q) ? "range" : "whole";
  // A worksite's or an occupation's chip is counted from no counts table, so it reads a long range here.
  const uncounted = field === "state" || field === "soc_group";
  if (uncounted ? !hasAttribute(q) && !LENSES.some((lens) => ranged(q, lens)) : !hasAttribute(q) || countedByDay(q, table, built)) return null;
  return attributeIndexHolds(q, field) ? null : "whole";
}

/**
 * An exact status, a wage or a worker's country: no date's index holds any of them, so a list, a count or a chip opened each case to test it
 * (Dec 27 2026: certified LCAs took 44 s to list, and approved ones over a wage 61 s to count).
 */
const opensEach = (q: SearchQuery): boolean => q.statuses.length > 0 || q.wageMin !== null || q.wageMax !== null || q.countries.length > 0;
const withoutOpened = (q: SearchQuery): SearchQuery => ({ ...q, statuses: [], wageMin: null, wageMax: null, countries: [] });

/** One of those filters as a test its own index answers, or null when the search doesn't use it. */
function openedTest(q: SearchQuery, by: Opened): Test | null {
  if (by === "status") {
    const words = spellingsOf(q.statuses);
    return words.length ? { sql: `status IN (${marks(words)})`, args: words } : null;
  }
  if (by === "country") return q.countries.length ? { sql: `country IN (${marks(q.countries)})`, args: q.countries } : null;
  const bounds = [
    ...(q.wageMin === null ? [] : [{ sql: "wage_yearly >= ?", arg: q.wageMin }]),
    ...(q.wageMax === null ? [] : [{ sql: "wage_yearly <= ?", arg: q.wageMax }]),
  ];
  return bounds.length ? { sql: bounds.map((b) => b.sql).join(" AND "), args: bounds.map((b) => b.arg) } : null;
}

/**
 * How many cases have the search's status, its wage and its country, each counted through its own index to one past
 * BROAD_ATTRS: the 928 LCAs over $1.5 million a year are read by their ids, never by reading the slim table whole. Null
 * with none of them, a panel's own `field` left out as its counts leave it out.
 */
export function planOpenedCount(asked: SearchQuery, table: IndexTable, field?: FacetField): { sql: string; args: Arg[] } | null {
  const q = field ? without(asked, field) : asked;
  const tests = OPENED.flatMap((by) => {
    const test = openedTest(q, by);
    return test ? [{ by, test }] : [];
  });
  if (!tests.length) return null;
  const counts = tests.map(({ by, test }) => `(SELECT COUNT(*) FROM (SELECT 1 FROM ${table} WHERE ${test.sql} LIMIT ${BROAD_ATTRS + 1})) AS ${by}`);
  return { sql: `SELECT ${counts.join(", ")}`, args: tests.flatMap(({ test }) => test.args) };
}

/** The filter few enough cases have to lead, by those counts: the rarest of them. */
export function openedLead(counts: Record<string, unknown> | undefined): Opened | null {
  const few = OPENED.filter((by) => counts?.[by] !== undefined && Number(counts[by]) <= BROAD_ATTRS);
  return few.sort((a, b) => Number(counts![a]) - Number(counts![b]))[0] ?? null;
}

/** Whether a list is cut from the slim table read whole: a walk down the dates would open, or pass, case after case. */
export const cutFromSlim = (q: SearchQuery): boolean => opensEach(q) || socWithVisa(q);

/**
 * One employer in filing order with nothing beside it but its filing days, or one firm in decision order with its
 * decision days: all their own indexes keep. In the other date's order each of its cases was opened to be sorted.
 */
function nameIndexHolds(q: SearchQuery): boolean {
  const lens: Lens = q.employers.length ? "filed" : "decided";
  const rest = { ...withoutRange(q, lens), ...(q.employers.length ? { employers: [] } : { firms: [] }) };
  return listedSort(q).startsWith(lens) && countsOnly(rest) && !q.programs.length && !q.groups.length;
}

/**
 * Whether one index holds every worksite, occupation and visa the search tests and the chip counts, beside the program
 * and status: a short range's own index does; without a range, an index of one of them does, and an occupation's or a
 * visa's that goes on to the worksite.
 */
function attributeIndexHolds(q: SearchQuery, field?: FacetField): boolean {
  if (LENSES.some((lens) => ranged(q, lens))) return shortLens(q) !== null;
  const [state, soc, visa] = [q.states.length > 0, q.socs.length > 0, q.visas.length > 0];
  if (field === "soc_group" || field === "visa_class") return !state && !soc && !visa;
  return !socWithVisa(q);
}

/** An occupation with a visa: the one pair of attributes no index holds together. */
const socWithVisa = (q: SearchQuery): boolean => q.socs.length > 0 && q.visas.length > 0;

/**
 * The attributes one index holds, of a search the slim table may be read whole for: how many cases have them is how
 * many would be opened to test the rest. An occupation's index holds no visa.
 */
export const attributesOf = (q: SearchQuery, field?: FacetField): SearchQuery => {
  const { programs, groups, states, socs, visas } = field ? without(q, field) : q;
  return { ...EMPTY_QUERY, programs, groups, states, socs, visas: socs.length ? [] : visas };
};

/** The row ids a search's words, employer, firm or `by` find, and what's left for the slim table to test. */
function slimSource(q: SearchQuery, table: IndexTable, by: SlimBy): { ids: Test | null; rest: SearchQuery } {
  const found: Test[] = [];
  if (q.text) found.push({ sql: `SELECT rowid AS id FROM ${table}_text WHERE ${table}_text MATCH ?`, args: [wordQuery(q.text)!] });
  if (q.employers.length) found.push({ sql: `SELECT rowid AS id FROM ${table} WHERE employer_slug IN (${marks(q.employers)})`, args: q.employers });
  if (q.firms.length) found.push({ sql: `SELECT rowid AS id FROM ${table} WHERE firm_slug IN (${marks(q.firms)})`, args: q.firms });
  if (found.length) return { ids: { sql: found.map((f) => f.sql).join(" INTERSECT "), args: found.flatMap((f) => f.args) }, rest: q };
  if (!by) return { ids: null, rest: q };
  if (by === "status" || by === "wage" || by === "country") {
    const { sql, args } = openedTest(q, by)!;
    return { ids: { sql: `SELECT rowid AS id FROM ${table} WHERE ${sql}`, args }, rest: q };
  }
  // The range's index holds every filter but the other date, an exact status, a wage and a country.
  const other: Lens = by === "filed" ? "decided" : "filed";
  const where = whereOf(withoutOpened(withoutRange(q, other)), table, undefined, { datesFirst: true, broadWords: false });
  const { statuses, wageMin, wageMax, countries } = q;
  return { ids: { sql: `SELECT rowid AS id FROM ${table} ${where.clause}`, args: where.args }, rest: { ...EMPTY_QUERY, ...datesOf(q, other), statuses, wageMin, wageMax, countries } };
}

/** A search's range on one date, alone. */
const datesOf = (q: SearchQuery, lens: Lens): Partial<SearchQuery> =>
  lens === "filed" ? { filedFrom: q.filedFrom, filedTo: q.filedTo } : { decidedFrom: q.decidedFrom, decidedTo: q.decidedTo };

/** A search's matches, each with its slim row `g`: the part of a statement after its SELECT list. */
function slimMatches(q: SearchQuery, table: IndexTable, by: SlimBy, sorted: WithheldKind | null = null, also: readonly string[] = []): Test {
  const { ids, rest } = slimSource(q, table, by);
  const kept = slimTerms(rest, table);
  const withheld = withheldTests(q, withheldKinds(q, sorted));
  const hidden = withheld.length ? withheldRowids(withheld, table) : null;
  const terms = [...kept.terms, ...(hidden ? [`g.id NOT IN (${hidden.sql})`] : []), ...also];
  const from = ids ? `FROM (${ids.sql}) AS t CROSS JOIN ${slimOf(table)} AS g ON g.id = t.id` : `FROM ${slimOf(table)} AS g`;
  return { sql: terms.length ? `${from} WHERE ${terms.join(" AND ")}` : from, args: [...(ids?.args ?? []), ...kept.args, ...(hidden?.args ?? [])] };
}

/** The range that finds a search's cases (slimLed's "range"), when nothing else does. */
const sourceLens = (q: SearchQuery): Lens | null => (opensEach(q) || LENSES.every((lens) => ranged(q, lens)) ? shortLens(q) : null);

/**
 * Such a search counted by program and status group at once, whichever of them it filters by: one statement answers the
 * list's total (countIn), the program chips and the status chips, so the three requests a search page sends read it
 * once between them (the reads marked `kept`, src/lib/search/answerCache.ts).
 */
export function planSlimCount(q: SearchQuery, table: IndexTable, by: SlimBy = sourceLens(q), sorted: WithheldKind | null = null): { countSql: string; countArgs: Arg[]; cells: true } {
  const { sql, args } = slimMatches(without(q, "program", "status_group"), table, by, sorted);
  return { countSql: `SELECT g.program AS program, g.status_group AS status_group, COUNT(*) AS n ${sql} GROUP BY 1, 2`, countArgs: args, cells: true };
}

/** The kind of name a list's own order says something of, whose withheld ones it leaves out. */
const sortedKind = (q: SearchQuery, table: IndexTable): WithheldKind | null => (bySortIndex(q, table) ? nameSortKind(listedSort(q)) : null);

/** The same list with its count read through the slim table. */
export const countedInSlim = (plan: ListPlan, q: SearchQuery, table: IndexTable): ListPlan => ({
  ...plan,
  ...planSlimCount(q, table, sourceLens(q), sortedKind(q, table)),
});

/** A count statement's answer as the number of cases the search matches. */
export function countIn(plan: Pick<ListPlan, "cells">, q: SearchQuery, rows: readonly Record<string, unknown>[]): number {
  return plan.cells ? cellsKept(wordCells(rows), q).reduce((sum, c) => sum + c.n, 0) : Number(rows[0]?.n ?? 0);
}

/**
 * Such a search's page in date order. The matches' dates come from the slim table, and only the cases on the page's own
 * days are opened and put in their full order. `by`: what finds the cases.
 */
export function planSlimList(q: SearchQuery, table: IndexTable, by: Lens | null = sourceLens(q)): ListPlan {
  const sort = listedSort(q);
  const page = q.text || named(q) || by ? pageOfPicked(slimMatches(q, table, by), sort, q, table) : pageOfWhole(sort, q, table);
  return { ...page, ...planSlimCount(q, table, by), refused: refusedOf(q, table) };
}

/** What a search asked for that its table doesn't answer, said beside the list. */
const refusedOf = (q: SearchQuery, table: IndexTable): string[] => [...whereOf(q, table).refused, ...(undecidedSort(q) ? [WAITING_UNDECIDED] : [])];

/** Such a search with few matches, in any order: the matches are opened, no other case, and sorted. */
export function planSlimSorted(q: SearchQuery, table: IndexTable, by: SlimBy = sourceLens(q)): ListPlan {
  const sorted = sortedKind(q, table);
  const { sql, args } = slimMatches(q, table, by, sorted);
  return {
    sql: `SELECT c.* FROM (SELECT g.id AS id ${sql}) AS p CROSS JOIN ${table} AS c ON c.rowid = p.id ORDER BY ${orderOf(listedSort(q), q, table)} LIMIT ? OFFSET ?`,
    args: [...args, q.per, (q.page - 1) * q.per],
    ...planSlimCount(q, table, by, sorted),
    refused: refusedOf(q, table),
  };
}

/** One field's values and their counts, for a search the slim table answers. */
export function planSlimFacets(q: SearchQuery, field: FacetField, table: IndexTable, by: SlimBy = sourceLens(q)): { sql: string; args: Arg[]; cells?: true } {
  const held = SLIM_FIELDS[field];
  if (!held) {
    const { countSql, countArgs, cells } = planSlimCount(q, table, by);
    return { sql: countSql, args: countArgs, cells };
  }
  const { sql, args } = slimMatches(without(q, field), table, by, null, [`${held.column} IS NOT NULL`]);
  return { sql: `SELECT ${held.value} AS value, COUNT(*) AS n ${sql} GROUP BY ${held.column} ORDER BY n DESC, value LIMIT ${mostValues(field)}`, args };
}

/** A slim row's date as a number a page is cut by, a missing one after every other in the sort's direction. */
function pageKey(sort: Sort): string {
  const column = `g.${sort.startsWith("filed") ? "filed" : "decided"}`;
  return `COALESCE(${column}, ${sort.endsWith("-desc") ? -NO_DAY : NO_DAY})`;
}
/** Past every day number on either side. */
const NO_DAY = 1_000_000;

/**
 * One page of the matches (slimMatches) in a date's order. A day can hold many cases and the case number orders them,
 * so the page is cut by its first and last day: the cases on those days and between are opened and sorted, and the ones
 * before the page's own place among them are skipped. The matches are found once and held.
 */
function pageOfPicked(matches: Test, sort: Sort, q: SearchQuery, table: IndexTable): { sql: string; args: Arg[] } {
  const start = (q.page - 1) * q.per;
  const desc = sort.endsWith("-desc");
  const nth = `(SELECT k FROM picked ORDER BY k ${desc ? "DESC" : "ASC"} LIMIT 1 OFFSET ?)`;
  const span = `SELECT ${nth} AS first, COALESCE(${nth}, (SELECT ${desc ? "MIN" : "MAX"}(k) FROM picked)) AS last`;
  const between = desc ? "p.k BETWEEN span.last AND span.first" : "p.k BETWEEN span.first AND span.last";
  const before = `(SELECT COUNT(*) FROM picked, span WHERE k ${desc ? ">" : "<"} first)`;
  return {
    sql: `WITH picked AS MATERIALIZED (SELECT g.id AS id, ${pageKey(sort)} AS k ${matches.sql}), span AS MATERIALIZED (${span}) SELECT c.* FROM span CROSS JOIN picked AS p CROSS JOIN ${table} AS c ON c.rowid = p.id WHERE ${between} ORDER BY ${orderOf(sort, q, table)} LIMIT ? OFFSET ? - ${before}`,
    args: [...matches.args, start, start + q.per - 1, q.per, start],
  };
}

/**
 * The same page when the slim table is read whole. Millions can match (certified LCAs are 8.9 million), so they're read
 * again and never held: once for the page's own days, once for the cases on them, and past the first page once for how
 * many come before.
 */
function pageOfWhole(sort: Sort, q: SearchQuery, table: IndexTable): { sql: string; args: Arg[] } {
  const start = (q.page - 1) * q.per;
  const desc = sort.endsWith("-desc");
  const k = pageKey(sort);
  const all = slimMatches(q, table, null);
  const onDays = slimMatches(q, table, null, null, [`${k} BETWEEN (SELECT MIN(k) FROM days) AND (SELECT MAX(k) FROM days)`]);
  const earlier = start ? slimMatches(q, table, null, null, [desc ? `${k} > (SELECT MAX(k) FROM days)` : `${k} < (SELECT MIN(k) FROM days)`]) : null;
  const days = `SELECT ${k} AS k ${all.sql} ORDER BY k ${desc ? "DESC" : "ASC"} LIMIT ? OFFSET ?`;
  return {
    sql: `WITH days AS MATERIALIZED (${days}), picked AS MATERIALIZED (SELECT g.id AS id ${onDays.sql}) SELECT c.* FROM picked AS p CROSS JOIN ${table} AS c ON c.rowid = p.id ORDER BY ${orderOf(sort, q, table)} LIMIT ? OFFSET ? - ${earlier ? `(SELECT COUNT(*) ${earlier.sql})` : "0"}`,
    args: [...all.args, q.per, start, ...onDays.args, q.per, start, ...(earlier?.args ?? [])],
  };
}

/** A first letter's matches up to this many are found through the employer's index; past it the walk soon fills a page. */
export const LETTER_FETCH_MAX = 50_000;

/**
 * A page of a first letter alone, beside programs and statuses at most, in a date's order: its cases come from the
 * employer's index and their dates from the slim table. For few matches (LETTER_FETCH_MAX): the walk down the dates
 * opens every case of the status to read its employer's name (Dec 28 2026, live: a letter with one status in one
 * program, 14 to 20 s). Null for any other search, or while the slim table isn't built.
 */
export function planLetterList(q: SearchQuery, table: IndexTable, built?: ReadonlySet<string>): ListPlan | null {
  if (table === "uscis_receipts" || !letterWalk(q) || bySortIndex(q, table) || !isBuilt(built, slimOf(table))) return null;
  const { each, args } = letterParts(q, table, "rowid AS id");
  const matches = { sql: `FROM (${each.join(" UNION ALL ")}) AS t CROSS JOIN ${slimOf(table)} AS g ON g.id = t.id`, args };
  return { ...pageOfPicked(matches, listedSort(q), q, table), ...letterCount(q, table), refused: refusedOf(q, table) };
}

/** A short range's cases as one test on the row id, every filter answered from the date's own index (rangeRowids). */
function throughRowids(q: SearchQuery, table: IndexTable, date: Lens, sorted: WithheldKind | null): Where {
  const inside = whereOf(q, table, undefined, { datesFirst: true, broadWords: false });
  // Only the names a list in their order leaves out are tested on the case itself.
  const outside = whereOf({ ...EMPTY_QUERY, withheld: q.withheld }, table, undefined, { datesFirst: false, broadWords: false, sortWalk: true }, sorted);
  return {
    clause: andWhere(outside.clause, `+rowid IN (SELECT rowid FROM ${throughDate(table, date)} ${inside.clause})`),
    args: [...outside.args, ...inside.args],
    refused: inside.refused,
  };
}

/**
 * A list in any order but DOL's dates (Dec 9 2026). Few matches are fetched through the filters' own indexes and
 * sorted (orderOf). Many (`sortWalk`) walk the sort's own index in order, every filter a test on each case it reads,
 * so a page stops after its rows: the cases with the column first, read through the index that holds only them, then
 * the ones without it, by case number. Two parts in one statement, each cut to the page's end, so the order is the
 * fetched one exactly.
 */
function planSorted(q: SearchQuery, table: IndexTable, sort: Sort, sortWalk: boolean, built?: ReadonlySet<string>): ListPlan {
  const col = sortColumn(sort, table);
  const has = col.tables.includes(table);
  const walk = sortWalk && q.numbers === null && !idOf(q.text);
  // Sorted by an employer's or a firm's name: the withheld ones of that kind are left out of the rows and the count.
  const sorted = has ? nameSortKind(sort) : null;
  const led = rangeLed(q, table);
  const range = led && (!built || built.has(dateIndex(table, led))) ? led : null;
  const fetching = range ? { datesFirst: true, broadWords: false } : undefined;
  // Walked with a short range beside it: each entry is tested by its row id against the range's cases, found through
  // the date's own index (Dec 23 2026, live: a month's LCAs by wage opened case after case from the highest wage down).
  const byRowid = walk ? rangeRowids(q, table, built) : null;
  const receipts = table === "uscis_receipts";
  const within = walk && receipts && sortInRange(q, sort);
  const numbered = walk && receipts ? whereOf(q, table, undefined, { datesFirst: false, broadWords: false, byNumber: true }) : null;
  const walking = byRowid ? throughRowids(q, table, byRowid, sorted) : whereOf(q, table, undefined, walk ? { datesFirst: false, broadWords: false, sortWalk: true, ...(within ? { within: col.expr } : {}) } : fetching, sorted);
  const values = numbered && !within && has ? walkedValues(q, col.expr, built) : null;
  const where = values ? { ...walking, clause: andWhere(walking.clause, values.sql), args: [...walking.args, ...values.args] } : walking;
  const counting = walk ? whereOf(q, table, undefined, fetching, sorted) : where;
  const refused = [...where.refused];
  if (undecidedSort(q)) refused.push(WAITING_UNDECIDED);
  const moved = movedOf(q, table);
  const page: Arg[] = [q.per, (q.page - 1) * q.per];
  const dir = sort.endsWith("-desc") ? "DESC" : "ASC";
  const number = numberOf(table);
  const by = [...(has && col.expr !== number ? [col.expr] : []), number];
  const inOrder = by.map((column) => `${column} ${dir}`).join(", ");
  const shown = { columns: receipts ? by.join(", ") : `*${moved.column}`, args: moved.args };
  let sql: string;
  let args: Arg[];
  if (!walk) {
    // The range's index is named: a sort's own index could otherwise be walked whole for its order.
    sql = `SELECT ${shown.columns} FROM ${range ? throughDate(table, range) : table} ${where.clause} ORDER BY ${orderOf(sort, q, table)} LIMIT ? OFFSET ?`;
    args = [...shown.args, ...where.args, ...page];
  } else if (within || !has || !col.present || !col.missing) {
    // A column every match has (a range on it, or the case number), or one this table lacks: one walk.
    const one = (!within && numbered) || where;
    sql = `SELECT ${shown.columns} FROM ${table} ${one.clause} ORDER BY ${inOrder} LIMIT ? OFFSET ?`;
    args = [...shown.args, ...one.args, ...page];
  } else {
    ({ sql, args } = inTwoParts(q, table, where, shown, col, inOrder, dir, numbered ?? where));
  }
  // The page's receipts are found by number from the indexes, then read: asked for whole, SQLite opens every receipt a
  // walk passes before it tests one (their table has no row ids to put that off by), and works out each match's words.
  if (receipts) sql = `SELECT * FROM ${table} WHERE number IN (SELECT number FROM (${sql})) ORDER BY ${orderOf(sort, q, table)}`;
  return {
    sql,
    args,
    ...countOf(q, table, where, counting, sorted, built),
    refused,
    ...(where.direct ? { direct: where.direct } : {}),
  };
}

/**
 * A chart's search holds nothing but programs, statuses and a range of the very date it counts by: the daily counts
 * (scripts/build_case_index.py build_daily) answer it, a few thousand rows where the cases are millions.
 */
function dailyOnly(q: SearchQuery, lens: Lens): boolean {
  const own = lens === "filed" ? { filedFrom: null, filedTo: null } : { decidedFrom: null, decidedTo: null };
  return countsOnly({ ...q, ...own });
}

/** A search's programs, statuses and range of one date as a WHERE over `<table>_daily`. */
function dailyWhere(q: SearchQuery, lens: Lens, table: IndexTable): { clause: string; args: Arg[] } {
  const parts = ["lens = ?"];
  const args: Arg[] = [lens];
  const anyOf = (column: string, values: readonly string[]) => {
    parts.push(`${column} IN (${marks(values)})`);
    args.push(...values);
  };
  // The table's key starts with the program, so a search of every program names them all: one short read each.
  anyOf("program", q.programs.length ? q.programs : HELD[table]);
  if (q.groups.length) anyOf("status_group", q.groups);
  if (q.visas.length) anyOf("visa_class", q.visas);
  const [from, to] = lens === "filed" ? [q.filedFrom, q.filedTo] : [q.decidedFrom, q.decidedTo];
  if (from) {
    parts.push("day >= ?");
    args.push(from);
  }
  if (to) {
    parts.push("day <= ?");
    args.push(to);
  }
  return { clause: `WHERE ${parts.join(" AND ")}`, args };
}

/** Counts by period and status group, for the bars: by the filing date or the decision date. */
export function planSeries(asked: SearchQuery, grain: Grain, lens: Lens, table: IndexTable): { sql: string; args: Arg[] } {
  const q = table === "uscis_receipts" ? inMonths(asked) : asked;
  if (dailyOnly(q, lens)) {
    const { clause, args } = dailyWhere(q, lens, table);
    return {
      sql: `SELECT ${bucketSql(grain, "day")} AS start, status_group, SUM(n) AS n FROM ${table}_daily ${clause} GROUP BY start, status_group HAVING SUM(n) > 0 ORDER BY start, status_group`,
      args,
    };
  }
  if (table === "uscis_receipts" && lens === "filed" && tallied(q, table)) {
    // The counts are kept by received month, which is all a receipt's filing day says.
    const { clause, args } = countsWhere(q);
    return {
      sql: `SELECT ${bucketSql(grain, "filed_on")} AS start, status_group, SUM(n) AS n FROM ${table}_counts ${andWhere(clause, "filed_on <> ''")} GROUP BY start, status_group HAVING SUM(n) > 0 ORDER BY start, status_group`,
      args,
    };
  }
  const byDecision = table === "uscis_receipts" && lens === "decided";
  const where = whereOf(q, table, undefined, byDecision || datesLead(q, table) ? { datesFirst: !byDecision, broadWords: false, byDecision } : undefined);
  const column = lens === "filed" ? "filed_on" : "decided_on";
  const dated = `${table === "uscis_receipts" ? lens : column} IS NOT NULL`;
  const clause = where.clause ? `${where.clause} AND ${dated}` : `WHERE ${dated}`;
  return {
    sql: `SELECT ${bucketSql(grain, column)} AS start, status_group, COUNT(*) AS n FROM ${table} ${clause} GROUP BY start, status_group ORDER BY start, status_group`,
    args: where.args,
  };
}

/** The same counts for a search the slim table answers: each day's date is written out once, whatever its cases. */
export function planSlimSeries(q: SearchQuery, grain: Grain, lens: Lens, table: IndexTable, by: SlimBy = sourceLens(q)): { sql: string; args: Arg[] } {
  const { sql, args } = slimMatches(q, table, by, null, [`g.${lens} IS NOT NULL`]);
  const days = `SELECT date(g.${lens} * 86400, 'unixepoch') AS day, g.status_group AS status_group, COUNT(*) AS n ${sql} GROUP BY g.${lens}, g.status_group`;
  return { sql: `SELECT ${bucketSql(grain, "day")} AS start, status_group, SUM(n) AS n FROM (${days}) GROUP BY 1, 2 ORDER BY 1, 2`, args };
}

export const FACET_FIELDS = [
  "program",
  "status_group",
  "state",
  "soc_group",
  "visa_class",
  "country",
  "changed_from",
  "changed_to",
  "form",
  "center",
  "status",
] as const;
export type FacetField = (typeof FACET_FIELDS)[number];

/** The facets each kind of table counts: a receipt's form, center and USCIS words; a DOL case's worksite and the rest. */
const RECEIPT_FACETS: readonly FacetField[] = ["program", "status_group", "form", "center", "status"];
const DOL_FACETS: readonly FacetField[] = ["program", "status_group", "state", "soc_group", "visa_class", "country", "changed_from", "changed_to"];
/** A count of nothing: a field this table's cases don't have. */
const NO_VALUES = { sql: "SELECT NULL AS value, 0 AS n WHERE 0", args: [] as Arg[] };


/** Whether `table`'s cases have `field` at all: a receipt has no worksite, a DOL case no receipt form. */
export const facetHere = (field: FacetField, table: IndexTable): boolean =>
  (table === "uscis_receipts" ? RECEIPT_FACETS : DOL_FACETS).includes(field) && (field !== "country" || table === "case_search");

/** How many cases each value of `field` holds within every other filter, the field's own choice left out. */
export function planFacets(
  q: SearchQuery,
  field: FacetField,
  table: IndexTable,
  /** The table's built parts, when known (builtIndexes.ts). */
  built?: ReadonlySet<string>,
): { sql: string; args: Arg[] } {
  if (!(FACET_FIELDS as readonly string[]).includes(field)) throw new Error(`"${String(field)}" isn't a filter`);
  if (!facetHere(field, table)) return NO_VALUES;
  if (table === "uscis_receipts") return planReceiptFacets(q, field, built);
  if (field === "changed_from" || field === "changed_to") return planMoveFacets(q, field, table);
  // A table that holds one program (the LCA table): its program chip is the search's own count, never a grouping of
  // every match (Dec 8 2026, live: a common word's chip joined millions of matches, over 25 s).
  const only = onlyProgram(table);
  if (field === "program" && only && !tallied(q, table, built)) {
    const counted = planList({ ...q, programs: [] }, table);
    return { sql: `SELECT ? AS value, n FROM (${counted.countSql}) WHERE n > 0`, args: [only, ...counted.countArgs] };
  }
  if ((field === "program" || field === "status_group" || COUNTED_FIELDS[table].includes(field)) && talliedFor(q, field, table, built)) return talliedBy(q, field, table);
  const byDay = field === "program" || field === "status_group" || (field === "visa_class" && dailyHoldsVisa(table, built));
  const lens = byDay ? countedByDay(without(q, field), table, built) : null;
  if (lens) {
    const days = dailyWhere(without(q, field), lens, table);
    return {
      sql: `SELECT ${field} AS value, SUM(n) AS n FROM ${table}_daily ${days.clause} AND ${field} <> '' GROUP BY ${field} HAVING SUM(n) > 0 ORDER BY n DESC, value LIMIT 60`,
      args: days.args,
    };
  }
  // A state, occupation or visa left once this count leaves out its own field is the way in (Dec 2 2026: PERM's
  // status counts in California or Texas, 6.2 s through the program index, 3.1 s through the state's).
  // So is the counted field's own index beside a status with no program to narrow it: it holds the status, where the
  // status's index opens every case that has one (Dec 27 2026: the approved LCAs by state, 140 s and 3.4).
  const byAttribute =
    (q.states.length > 0 && field !== "state") || (q.socs.length > 0 && field !== "soc_group") || (q.visas.length > 0 && field !== "visa_class") ||
    ((field === "state" || field === "soc_group" || field === "visa_class") && (only !== null || !q.programs.length));
  // A first letter over a walked range reads its dates' own index, the field a test on each case it reads: written so
  // no index of the field's own is taken (Dec 14 2026, live: the status chips skipped through the status-date index,
  // opening every program's cases in the range, 0.8 s a month). A status beside a state, occupation or visa the same
  // (Dec 27 2026: one occupation in one state read the occupation's status-date index, 2.4 s from a cold disk).
  const counted = field === "status_group" ? { ...q, groups: [] } : q;
  const walked = datesLead(counted, table);
  const key = walked || (byAttribute && field === "status_group") ? `+${field}` : field;
  const where = whereOf(q, table, field, { datesFirst: walked, broadWords: false, byAttribute });
  const present = `${key} IS NOT NULL`;
  const clause = where.clause ? `${where.clause} AND ${present}` : `WHERE ${present}`;
  return {
    sql: `SELECT ${key} AS value, COUNT(*) AS n FROM ${table} ${clause} GROUP BY ${key} ORDER BY n DESC, value LIMIT ${mostValues(field)}`,
    args: where.args,
  };
}

/**
 * A receipts' count by one of its fields, within every other filter (Dec 9 2026): the program chip is the search's own
 * count; the status groups come from the counts table when nothing else narrows; a form, a center (the receipt's first
 * three letters) or USCIS's own words are grouped through the index that leads with them.
 */
function planReceiptFacets(q: SearchQuery, field: FacetField, built?: ReadonlySet<string>): { sql: string; args: Arg[] } {
  if (field === "program") {
    const counted = planList({ ...q, programs: [] }, "uscis_receipts", false, false, false, false, built);
    return { sql: `SELECT 'uscis' AS value, n FROM (${counted.countSql}) WHERE n > 0`, args: counted.countArgs };
  }
  if ((field === "status_group" || field === "form" || field === "center") && talliedFor(q, field, "uscis_receipts", built)) return talliedBy(q, field, "uscis_receipts");
  const by = RECEIPT_VALUES[field]!;
  const where = receiptWhereOf(q, field);
  const clause = andWhere(where.clause, `${by.column} IS NOT NULL`);
  const counted = `SELECT ${by.value} AS value, COUNT(*) AS n FROM uscis_receipts ${clause} GROUP BY ${by.column}`;
  // USCIS's words are named in capitals, the way a picked status is held (query.ts), so two that differ in them are one.
  const once = field === "status" ? `SELECT value, SUM(n) AS n FROM (${counted}) GROUP BY value` : counted;
  return { sql: `${once} ORDER BY n DESC, value LIMIT 60`, args: where.args };
}

/** The packed column each of a receipt's chips groups by, and the word it stands for. */
const RECEIPT_VALUES: Partial<Record<FacetField, { column: string; value: string }>> = {
  center: { column: CENTER_SQL, value: "substr(case_number, 1, 3)" },
  form: { column: "form_id", value: "form" },
  status: { column: "status_id", value: "upper(status)" },
  status_group: { column: "grp", value: "status_group" },
};

/**
 * How many cases moved from (or to) each status, within the change's days, the other side's pick and every filter on
 * the cases. Counted from the moves table, a case once per status however often it went back and forth. A search
 * filtered by programs alone reads the moves' own program; any other filter looks each move's case up by its key
 * (Dec 2 2026, the 13-million-case index: 1.1 s for California's cases, where listing them first took 5.8 s).
 */
function planMoveFacets(q: SearchQuery, field: "changed_from" | "changed_to", table: IndexTable): { sql: string; args: Arg[] } {
  const column = field === "changed_from" ? "from_status" : "to_status";
  const moved = movesWhere(q, field, "m");
  const parts = moved.clause ? [moved.clause.slice("WHERE ".length)] : [];
  const args: Arg[] = [...moved.args];
  const onCases: SearchQuery = { ...q, changedFrom: [], changedTo: [], changedStart: null, changedEnd: null };
  // A list of case numbers reads its cases' moves by the moves' own key (program, case_number, changed_at); a list
  // with none of its numbers here reads none.
  const mine = listedIn(q, table);
  if (mine.length) {
    parts.push(`m.program IN (${marks(NUMBERED[table])})`, `m.case_number IN (${marks(mine)})`);
    args.push(...NUMBERED[table], ...mine);
  } else if (q.numbers !== null) {
    parts.push("0");
  }
  if (countsOnly(onCases) && !onCases.groups.length) {
    if (onCases.programs.length) {
      parts.push(`m.program IN (${onCases.programs.map(() => "?").join(", ")})`);
      args.push(...onCases.programs);
    }
  } else {
    // The case's own filters, unqualified, read the case table: the innermost table answers a bare column first.
    const cases = whereOf(onCases, table);
    const own = cases.clause ? ` AND ${cases.clause.slice("WHERE ".length)}` : "";
    parts.push(`EXISTS (SELECT 1 FROM ${table} WHERE ${table}.program = m.program AND ${table}.case_number = m.case_number${own})`);
    args.push(...cases.args);
  }
  return {
    sql: `SELECT m.${column} AS value, COUNT(DISTINCT m.program || ' ' || m.case_number) AS n FROM ${table}_moves AS m${parts.length ? ` WHERE ${parts.join(" AND ")}` : ""} GROUP BY m.${column} ORDER BY n DESC, value LIMIT 60`,
    args,
  };
}
