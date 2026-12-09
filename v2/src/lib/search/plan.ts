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

import { OTHER_INITIAL } from "@/lib/employerInitial";
import { boundEnd } from "@convex/lib/months";
import { daysBetweenOrNull } from "@convex/lib/time";
import { watchableReceipt } from "@convex/lib/uscisWatch";
import { normaliseRecordCaseNumber, programOf } from "@/lib/flagCaseNumber";
import { bucketSql, type Grain } from "./periods";
import type { Program, SearchQuery, Sort } from "./query";
import { statusSpellings } from "./statusWords";

export type IndexTable = "case_search" | "lca_search";
export type Lens = "filed" | "decided";
type Arg = string | number;

/**
 * The programs whose cases carry a DOL case number, in each table: the primary key (program, case_number) leads with
 * the program, so a list of numbers names these to read each case by its key.
 */
const NUMBERED: Record<IndexTable, readonly Program[]> = {
  case_search: ["perm", "pwd", "h2a", "h2b", "cw1"],
  lca_search: ["lca"],
};

/** The table a case number's case is in: an LCA's (I-200, and DOL's FY2008 I-07135 form) in the LCA database. */
export function tableOfNumber(caseNumber: string): IndexTable {
  return programOf(caseNumber) === "lca" ? "lca_search" : "case_search";
}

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
  /** What couldn't be read or can't match, in words; the rest still searches. */
  refused: string[];
  /** Set when the words were a case number or a receipt: the page opens that case. */
  direct?: { caseNumber: string; kind: "dol" | "receipt" };
}

/**
 * The tables a query reads: LCAs from the LCA database, every other program from the main one. A list of case numbers
 * reads only the tables holding its numbers (Dec 2 2026), within the programs picked; a list none of them can hold
 * still reads one, which answers no case (whereOf).
 */
export function tablesFor(q: SearchQuery): IndexTable[] {
  const out: IndexTable[] = [];
  if (q.programs.length === 0) out.push("case_search", "lca_search");
  else {
    if (q.programs.some((p) => p !== "lca")) out.push("case_search");
    if (q.programs.includes("lca")) out.push("lca_search");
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
  return {
    sql: `SELECT case_number FROM ${table} WHERE program IN (${marks(NUMBERED[table])}) AND case_number IN (${marks(mine)})`,
    args: [...NUMBERED[table], ...mine],
  };
}

/** A case number or a receipt typed as the words, or null. */
export function idOf(text: string | null): ListPlan["direct"] | null {
  if (!text) return null;
  const receipt = watchableReceipt(text.trim());
  if (receipt) return { caseNumber: receipt, kind: "receipt" };
  const ref = normaliseRecordCaseNumber(text.trim());
  return ref ? { caseNumber: ref.caseNumber, kind: "dol" } : null;
}

/** At most this many words go to the word search. */
const MAX_WORDS = 8;

/**
 * The words as an FTS5 query: each word quoted with a trailing * (a prefix), all required; `exact` leaves the * off, so
 * each word matches only itself. Null when none.
 */
function wordQuery(text: string, exact = false): string | null {
  const words = (text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, MAX_WORDS);
  return words.length ? words.map((w) => (exact ? `"${w}"` : `"${w}"*`)).join(" ") : null;
}

const onlyWaiting = (q: SearchQuery) => q.groups.length > 0 && q.groups.every((g) => g === "waiting");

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
  const narrowed =
    q.text || q.numbers !== null || q.employers.length || q.firms.length || q.statuses.length || q.filedFrom || q.filedTo ||
    q.decidedFrom || q.decidedTo || q.wageMin !== null || q.wageMax !== null || changedAsked(q);
  if (!hasAttribute(q) || narrowed || !DATE_SORTS.includes(q.sort)) return null;
  const where = whereOf(q, table, undefined, { datesFirst: false, broadWords: false, byAttribute: true });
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
  if (!q.text || idOf(q.text) || q.numbers !== null) return null;
  const words = wordQuery(q.text, exact);
  return words
    ? { sql: `SELECT COUNT(*) AS n FROM (SELECT 1 FROM ${table}_text WHERE ${table}_text MATCH ? LIMIT ${cap + 1})`, args: [words] }
    : null;
}

/**
 * The most cases a search's words may match in a table for its other chips to be counted (Dec 8 2026, live, LCAs by
 * status: 3,404 matches 3.1 s, 12,674 7.2 s, 18,290 8.5 s, 109,598 past 25 s; each match is a read into the 13 GB
 * index). Past it, the status, state, occupation and visa chips show no numbers.
 */
export const FACET_WORDS_MAX = 10_000;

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

function shortRange(q: SearchQuery): boolean {
  const days = q.sort.startsWith("filed") ? daysBetweenOrNull(q.filedFrom, q.filedTo) : daysBetweenOrNull(q.decidedFrom, q.decidedTo);
  return days !== null && days >= 0 && days <= COUNT_WALK_DAYS;
}

/** The filters as one WHERE, leaving out `omit` (a facet's own filter); `shape` only changes how a list reads. */
function whereOf(q: SearchQuery, table: IndexTable, omit?: FacetField, shape?: ListShape): Where {
  // A list of case numbers (Dec 2 2026) is read by the primary key, at most a few hundred lookups: every other term is
  // marked with a unary plus so it can't take an index of its own, and nothing walks the dates.
  const listed = q.numbers !== null;
  // Words in a short window walk the date index whatever the caller's shape: the same rows, read the cheap way.
  const walk = !listed && !!q.text && shortWindow(q);
  const datesFirst = !listed && (!!shape?.datesFirst || walk);
  const broadWords = !listed && (!!shape?.broadWords || walk);
  const lead = (column: string) => (listed ? `+${column}` : column);
  const parts: string[] = [];
  const args: Arg[] = [];
  const refused: string[] = [];
  const add = (sql: string, ...values: Arg[]) => {
    parts.push(sql);
    args.push(...values);
  };
  const list = (column: string, values: readonly string[]) =>
    add(`${datesFirst || shape?.byAttribute || listed ? "+" : ""}${column} IN (${marks(values)})`, ...values);
  // Any of several values; one value reads as plain equality, which every index on the column serves.
  const anyOf = (column: string, values: readonly string[]) =>
    values.length === 1 ? add(`${lead(column)} = ?`, values[0]!) : add(`${lead(column)} IN (${marks(values)})`, ...values);
  // A state, occupation or visa: its own index is the way in, unless the list walks the date index.
  const attribute = (column: string, values: readonly string[]) =>
    datesFirst ? add(`+${column} IN (${marks(values)})`, ...values) : anyOf(column, values);

  const direct = idOf(q.text);
  if (direct) return { clause: "WHERE case_number = ?", args: [direct.caseNumber], refused, direct };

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
  if (q.programs.length && omit !== "program") list("program", q.programs);
  if (q.groups.length && omit !== "status_group") list("status_group", q.groups);
  // A word DOL spells two ways matches both (statusWords.ts).
  if (q.statuses.length) anyOf("status", [...new Set(q.statuses.flatMap(statusSpellings))]);
  if (q.filedFrom) add(`${lead("filed_on")} >= ?`, q.filedFrom);
  if (q.filedTo) add(`${lead("filed_on")} < ?`, boundEnd(q.filedTo));
  if (q.decidedFrom) add(`${lead("decided_on")} >= ?`, q.decidedFrom);
  if (q.decidedTo) add(`${lead("decided_on")} < ?`, boundEnd(q.decidedTo));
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
  if (q.visas.length && omit !== "visa_class") attribute("visa_class", q.visas.map((v) => v.toUpperCase()));
  if (q.sources.length) {
    parts.push(`(${q.sources.map(() => "instr(',' || sources || ',', ?) > 0").join(" OR ")})`);
    args.push(...q.sources.map((s) => `,${s},`));
  }
  if (changedAsked(q)) {
    const moved = movesWhere(q);
    add(`(${lead("program")}, ${lead("case_number")}) IN (SELECT program, case_number FROM ${table}_moves ${moved.clause})`, ...moved.args);
  }

  if (onlyWaiting(q) && (q.wageMin !== null || q.wageMax !== null)) {
    refused.push("A wage is known only once DOL publishes a decided case in its file, so no case still waiting has one");
  }
  if (onlyWaiting(q) && (q.decidedFrom || q.decidedTo)) {
    refused.push("Cases still waiting have no decision date, so a decided range finds none of them");
  }
  return { clause: parts.length ? `WHERE ${parts.join(" AND ")}` : "", args, refused };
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
    !q.letters.length &&
    !q.employers.length &&
    !q.firms.length &&
    !q.states.length &&
    !q.socs.length &&
    q.wageMin === null &&
    q.wageMax === null &&
    !q.visas.length &&
    !changedAsked(q) &&
    q.sources.length === 0
  );
}

/** The programs and status groups as a WHERE over the counts table, leaving out `omit`. */
function countsWhere(q: SearchQuery, omit?: FacetField): { clause: string; args: Arg[] } {
  const parts: string[] = [];
  const args: Arg[] = [];
  if (q.programs.length && omit !== "program") {
    parts.push(`program IN (${q.programs.map(() => "?").join(", ")})`);
    args.push(...q.programs);
  }
  if (q.groups.length && omit !== "status_group") {
    parts.push(`status_group IN (${q.groups.map(() => "?").join(", ")})`);
    args.push(...q.groups);
  }
  return { clause: parts.length ? `WHERE ${parts.join(" AND ")}` : "", args };
}

const DAYS = "julianday(decided_on) - julianday(filed_on)";
// A descending sort needs no "IS NULL" first: SQLite already puts nulls last going down, and with nothing in front of
// the column the date's own index serves the sort (Dec 2 2026: the opening list sorted all 13 million rows, 1 to 5 s
// a half; 0.01 s without it, the same rows first). Going up, nulls come first, so those sorts keep it.
const ORDER: Record<Sort, string> = {
  "filed-desc": "filed_on DESC, case_number DESC",
  "filed-asc": "filed_on IS NULL, filed_on ASC, case_number ASC",
  "decided-desc": "decided_on DESC, case_number DESC",
  "decided-asc": "decided_on IS NULL, decided_on ASC, case_number ASC",
  "wage-desc": "wage_yearly DESC, case_number DESC",
  "wage-asc": "wage_yearly IS NULL, wage_yearly ASC, case_number ASC",
  "days-asc": `decided_on IS NULL OR filed_on IS NULL, ${DAYS} ASC, case_number ASC`,
  "days-desc": `decided_on IS NULL OR filed_on IS NULL, ${DAYS} DESC, case_number DESC`,
  "employer-asc": "employer IS NULL, employer COLLATE NOCASE ASC, case_number ASC",
  "employer-desc": "employer IS NULL, employer COLLATE NOCASE DESC, case_number DESC",
};

const NEEDS_DECISION: readonly Sort[] = ["decided-desc", "decided-asc", "days-asc", "days-desc"];

/**
 * The list's order. A range on the sort's own date rules out a missing one, so oldest first drops its "missing last"
 * term and the date index gives the order (Dec 8 2026, live: PERM under "A" for a year, oldest first, 2.15 s sorting
 * every case in the range, 0.03 s in the index's order).
 */
function orderOf(sort: Sort, q: SearchQuery): string {
  if (sort === "filed-asc" && (q.filedFrom || q.filedTo)) return "filed_on ASC, case_number ASC";
  if (sort === "decided-asc" && (q.decidedFrom || q.decidedTo)) return "decided_on ASC, case_number ASC";
  return ORDER[sort];
}

/**
 * One page of cases and the count of every match. `broadWords`: the words match over BROAD_WORDS cases here;
 * `broadAttrs`: the states, occupations or visas match over BROAD_ATTRS (planAttributeCount).
 */
export function planList(
  q: SearchQuery,
  table: IndexTable,
  broadWords = false,
  broadAttrs = false,
  /** Broad words walk the dates; false lets another filter's index lead, the words a test on each case it reads. */
  walkWords = broadWords,
): ListPlan {
  // A search filtered by nothing but programs and statuses, or by states, occupations or visas that match many, walks
  // the date index: with a date range or any other filter, that filter's own index is the narrow way in (Dec 2 2026,
  // live: 13 s walked, 0.01 s by the index).
  const byAttribute = hasAttribute(q);
  // Words that match many walk the dates too, with the other filters marked so no other index is taken (Dec 2 2026,
  // live: "amazon" in PERM read every PERM case through the program index and sorted them, 10 s; walked, 0.4 s).
  const datesFirst =
    DATE_SORTS.includes(q.sort) &&
    (countsOnly(q) || rangeWalk(q) || (broadWords && walkWords) || (broadAttrs && planAttributeCount(q, table) !== null));
  const where = whereOf(q, table, undefined, { datesFirst, broadWords, byAttribute });
  // The count reads through the filter's own index, but a walked range of a year or less is counted along the dates.
  const counting =
    datesFirst && !countsOnly(q) && !(rangeWalk(q) && shortRange(q))
      ? whereOf(q, table, undefined, { datesFirst: false, broadWords, byAttribute })
      : where;
  const refused = [...where.refused];
  let sort = q.sort;
  if (onlyWaiting(q) && NEEDS_DECISION.includes(sort)) {
    refused.push("Cases still waiting aren't decided yet, so they're listed by filing date instead");
    sort = "filed-desc";
  }
  const counted = countsOnly(q) ? countsWhere(q) : null;
  // Words and nothing else: the words table holds a row for each case that has words, so it counts them alone
  // (Dec 2 2026: "google" counted through the cases took 1 s on the Mac, 0.01 s here).
  const wordsAlone = !where.direct && q.text && !q.programs.length && !q.groups.length && countsOnly({ ...q, text: null }) ? wordQuery(q.text) : null;
  // A search about moves says on each row which move matched it: the newest, as "from|to|day".
  const moved = changedAsked(q) ? movesWhere(q, undefined, "m") : null;
  const movedColumn = moved
    ? `, (SELECT m.from_status || '|' || m.to_status || '|' || m.day FROM ${table}_moves AS m WHERE m.program = ${table}.program AND m.case_number = ${table}.case_number${moved.clause ? ` AND ${moved.clause.slice("WHERE ".length)}` : ""} ORDER BY m.changed_at DESC LIMIT 1) AS moved`
    : "";
  return {
    sql: `SELECT *${movedColumn} FROM ${table} ${where.clause} ORDER BY ${orderOf(sort, q)} LIMIT ? OFFSET ?`,
    args: [...(moved ? moved.args : []), ...where.args, q.per, (q.page - 1) * q.per],
    countSql: counted
      ? `SELECT COALESCE(SUM(n), 0) AS n FROM ${table}_counts ${counted.clause}`
      : wordsAlone
        ? `SELECT COUNT(*) AS n FROM ${table}_text WHERE ${table}_text MATCH ?`
        : `SELECT COUNT(*) AS n FROM ${table} ${counting.clause}`,
    countArgs: counted ? counted.args : wordsAlone ? [wordsAlone] : [...counting.args],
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

/** Counts by period and status group, for the bars: by the filing date or the decision date. */
export function planSeries(q: SearchQuery, grain: Grain, lens: Lens, table: IndexTable): { sql: string; args: Arg[] } {
  if (dailyOnly(q, lens)) {
    const parts = ["lens = ?"];
    const args: Arg[] = [lens];
    const anyOf = (column: string, values: readonly string[]) => {
      parts.push(`${column} IN (${values.map(() => "?").join(", ")})`);
      args.push(...values);
    };
    if (q.programs.length) anyOf("program", q.programs);
    if (q.groups.length) anyOf("status_group", q.groups);
    const [from, to] = lens === "filed" ? [q.filedFrom, q.filedTo] : [q.decidedFrom, q.decidedTo];
    if (from) {
      parts.push("day >= ?");
      args.push(from);
    }
    if (to) {
      parts.push("day <= ?");
      args.push(to);
    }
    return {
      sql: `SELECT ${bucketSql(grain, "day")} AS start, status_group, SUM(n) AS n FROM ${table}_daily WHERE ${parts.join(" AND ")} GROUP BY start, status_group HAVING SUM(n) > 0 ORDER BY start, status_group`,
      args,
    };
  }
  const where = whereOf(q, table);
  const column = lens === "filed" ? "filed_on" : "decided_on";
  const dated = `${column} IS NOT NULL`;
  const clause = where.clause ? `${where.clause} AND ${dated}` : `WHERE ${dated}`;
  return {
    sql: `SELECT ${bucketSql(grain, column)} AS start, status_group, COUNT(*) AS n FROM ${table} ${clause} GROUP BY start, status_group ORDER BY start, status_group`,
    args: where.args,
  };
}

export const FACET_FIELDS = ["program", "status_group", "state", "soc_group", "visa_class", "changed_from", "changed_to"] as const;
export type FacetField = (typeof FACET_FIELDS)[number];

/** How many cases each value of `field` holds within every other filter, the field's own choice left out. */
export function planFacets(q: SearchQuery, field: FacetField, table: IndexTable): { sql: string; args: Arg[] } {
  if (!(FACET_FIELDS as readonly string[]).includes(field)) throw new Error(`"${String(field)}" isn't a filter`);
  if (field === "changed_from" || field === "changed_to") return planMoveFacets(q, field, table);
  // A table that holds one program (the LCA table): its program chip is the search's own count, never a grouping of
  // every match (Dec 8 2026, live: a common word's chip joined millions of matches, over 25 s).
  const only = NUMBERED[table].length === 1 ? NUMBERED[table][0]! : null;
  if (field === "program" && only && !countsOnly(q)) {
    const counted = planList({ ...q, programs: [] }, table);
    return { sql: `SELECT ? AS value, n FROM (${counted.countSql}) WHERE n > 0`, args: [only, ...counted.countArgs] };
  }
  if ((field === "program" || field === "status_group") && countsOnly(q)) {
    const counted = countsWhere(q, field);
    return {
      sql: `SELECT ${field} AS value, SUM(n) AS n FROM ${table}_counts ${counted.clause} GROUP BY ${field} HAVING SUM(n) > 0 ORDER BY n DESC, value LIMIT 60`,
      args: counted.args,
    };
  }
  // A state, occupation or visa left once this count leaves out its own field is the way in (Dec 2 2026: PERM's
  // status counts in California or Texas, 6.2 s through the program index, 3.1 s through the state's).
  const byAttribute =
    (q.states.length > 0 && field !== "state") || (q.socs.length > 0 && field !== "soc_group") || (q.visas.length > 0 && field !== "visa_class");
  const where = whereOf(q, table, field, { datesFirst: false, broadWords: false, byAttribute });
  const present = `${field} IS NOT NULL`;
  const clause = where.clause ? `${where.clause} AND ${present}` : `WHERE ${present}`;
  return {
    sql: `SELECT ${field} AS value, COUNT(*) AS n FROM ${table} ${clause} GROUP BY ${field} ORDER BY n DESC, value LIMIT 60`,
    args: where.args,
  };
}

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
