/**
 * The master search's reads (U1, Dec 2026): a SearchQuery turned into SQL on the case index.
 *
 * OWNS: the WHERE every list, series and facet count shares, the sort orders, paging, which index table a query reads
 * (LCAs live in their own database), sending a case number or a receipt straight to its case, and saying in words when
 * a filter can't match what else was asked. Everything a request supplies goes in as an argument; only fixed column
 * and table names are written into a statement. The index's shape is the contract in
 * .planning/build-2026-11-22/SEARCH-DESIGN-2026-12-01.md ("The index contract").
 */

import { OTHER_INITIAL } from "@/lib/employerInitial";
import { boundEnd } from "@convex/lib/months";
import { watchableReceipt } from "@convex/lib/uscisWatch";
import { normaliseRecordCaseNumber } from "@/lib/flagCaseNumber";
import { bucketSql, type Grain } from "./periods";
import type { SearchQuery, Sort } from "./query";

export type IndexTable = "case_search" | "lca_search";
export type Lens = "filed" | "decided";
type Arg = string | number;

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

/** The tables a query reads: LCAs from the LCA database, every other program from the main one. */
export function tablesFor(q: SearchQuery): IndexTable[] {
  if (q.programs.length === 0) return ["case_search", "lca_search"];
  const out: IndexTable[] = [];
  if (q.programs.some((p) => p !== "lca")) out.push("case_search");
  if (q.programs.includes("lca")) out.push("lca_search");
  return out;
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

/** The words as an FTS5 query: each word quoted with a trailing * (a prefix), all required. Null when none. */
function wordQuery(text: string): string | null {
  const words = (text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, MAX_WORDS);
  return words.length ? words.map((w) => `"${w}"*`).join(" ") : null;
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
}

/** Words matching more cases than this read in date order (see ListShape). */
export const BROAD_WORDS = 2000;

const DATE_SORTS: readonly Sort[] = ["filed-desc", "filed-asc", "decided-desc", "decided-asc"];

/** The words table's count of a search's words in `table`, so a list knows whether they're broad; null with none. */
export function planWordCount(q: SearchQuery, table: IndexTable): { sql: string; args: Arg[] } | null {
  if (!q.text || idOf(q.text)) return null;
  const words = wordQuery(q.text);
  return words ? { sql: `SELECT COUNT(*) AS n FROM ${table}_text WHERE ${table}_text MATCH ?`, args: [words] } : null;
}

/** The filters as one WHERE, leaving out `omit` (a facet's own filter); `shape` only changes how a list reads. */
function whereOf(q: SearchQuery, table: IndexTable, omit?: FacetField, shape?: ListShape): Where {
  const parts: string[] = [];
  const args: Arg[] = [];
  const refused: string[] = [];
  const add = (sql: string, ...values: Arg[]) => {
    parts.push(sql);
    args.push(...values);
  };
  const list = (column: string, values: readonly string[]) =>
    add(`${shape?.datesFirst ? "+" : ""}${column} IN (${values.map(() => "?").join(", ")})`, ...values);

  const direct = idOf(q.text);
  if (direct) return { clause: "WHERE case_number = ?", args: [direct.caseNumber], refused, direct };

  if (q.text) {
    const words = wordQuery(q.text);
    if (words) add(`${shape?.broadWords ? "+" : ""}rowid IN (SELECT rowid FROM ${table}_text WHERE ${table}_text MATCH ?)`, words);
    else refused.push(`"${q.text}" has no words to search for, so it was left out`);
  }
  if (q.programs.length && omit !== "program") list("program", q.programs);
  if (q.groups.length && omit !== "status_group") list("status_group", q.groups);
  if (q.status) add("status = ?", q.status);
  if (q.filedFrom) add("filed_on >= ?", q.filedFrom);
  if (q.filedTo) add("filed_on < ?", boundEnd(q.filedTo));
  if (q.decidedFrom) add("decided_on >= ?", q.decidedFrom);
  if (q.decidedTo) add("decided_on < ?", boundEnd(q.decidedTo));
  if (q.employer) add("employer_slug = ?", q.employer);
  // The month pages' rule (src/lib/db/liveCases.ts INITIAL_SQL): the name's first character, trimmed and upper case.
  if (q.letter === OTHER_INITIAL) add("NOT (upper(substr(trim(employer), 1, 1)) BETWEEN 'A' AND 'Z')");
  else if (q.letter) add("upper(substr(trim(employer), 1, 1)) = ?", q.letter);
  if (q.firm) add("firm_slug = ?", q.firm);
  if (q.state && omit !== "state") add("state = ?", q.state);
  if (q.soc && omit !== "soc_group") add("soc_group = ?", q.soc);
  if (q.wageMin !== null) add("wage_yearly >= ?", q.wageMin);
  if (q.wageMax !== null) add("wage_yearly <= ?", q.wageMax);
  if (q.visa && omit !== "visa_class") add("visa_class = ?", q.visa.toUpperCase());
  if (q.sources.length) {
    parts.push(`(${q.sources.map(() => "instr(',' || sources || ',', ?) > 0").join(" OR ")})`);
    args.push(...q.sources.map((s) => `,${s},`));
  }

  if (onlyWaiting(q) && (q.wageMin !== null || q.wageMax !== null)) {
    refused.push("A wage is known only once DOL publishes a decided case in its file, so no case still waiting has one");
  }
  if (onlyWaiting(q) && (q.decidedFrom || q.decidedTo)) {
    refused.push("Cases still waiting have no decision date, so a decided range finds none of them");
  }
  return { clause: parts.length ? `WHERE ${parts.join(" AND ")}` : "", args, refused };
}

/**
 * A search whose only filters are programs and status groups: its count and its program and status counts come from
 * `<table>_counts`, which the index's triggers keep exact (scripts/build_case_index.py counts_ddl), so the opening
 * search reads a few rows instead of counting 13 million (Dec 2 2026: 8 s on the Mac).
 */
function countsOnly(q: SearchQuery): boolean {
  return (
    !q.text &&
    !q.status &&
    !q.filedFrom &&
    !q.filedTo &&
    !q.decidedFrom &&
    !q.decidedTo &&
    !q.letter &&
    !q.employer &&
    !q.firm &&
    !q.state &&
    !q.soc &&
    q.wageMin === null &&
    q.wageMax === null &&
    !q.visa &&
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

/** One page of cases and the count of every match. `broadWords`: the words match over BROAD_WORDS cases here. */
export function planList(q: SearchQuery, table: IndexTable, broadWords = false): ListPlan {
  // Only a search filtered by nothing but programs and statuses walks the date index: with a date range or any other
  // filter, that filter's own index is the narrow way in (Dec 2 2026, live: 13 s walked, 0.01 s by the index).
  const where = whereOf(q, table, undefined, { datesFirst: DATE_SORTS.includes(q.sort) && countsOnly(q), broadWords });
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
  return {
    sql: `SELECT * FROM ${table} ${where.clause} ORDER BY ${ORDER[sort]} LIMIT ? OFFSET ?`,
    args: [...where.args, q.per, (q.page - 1) * q.per],
    countSql: counted
      ? `SELECT COALESCE(SUM(n), 0) AS n FROM ${table}_counts ${counted.clause}`
      : wordsAlone
        ? `SELECT COUNT(*) AS n FROM ${table}_text WHERE ${table}_text MATCH ?`
        : `SELECT COUNT(*) AS n FROM ${table} ${where.clause}`,
    countArgs: counted ? counted.args : wordsAlone ? [wordsAlone] : [...where.args],
    refused,
    ...(where.direct ? { direct: where.direct } : {}),
  };
}

/** Counts by period and status group, for the bars: by the filing date or the decision date. */
export function planSeries(q: SearchQuery, grain: Grain, lens: Lens, table: IndexTable): { sql: string; args: Arg[] } {
  const where = whereOf(q, table);
  const column = lens === "filed" ? "filed_on" : "decided_on";
  const dated = `${column} IS NOT NULL`;
  const clause = where.clause ? `${where.clause} AND ${dated}` : `WHERE ${dated}`;
  return {
    sql: `SELECT ${bucketSql(grain, column)} AS start, status_group, COUNT(*) AS n FROM ${table} ${clause} GROUP BY start, status_group ORDER BY start, status_group`,
    args: where.args,
  };
}

export const FACET_FIELDS = ["program", "status_group", "state", "soc_group", "visa_class"] as const;
export type FacetField = (typeof FACET_FIELDS)[number];

/** How many cases each value of `field` holds within every other filter, the field's own choice left out. */
export function planFacets(q: SearchQuery, field: FacetField, table: IndexTable): { sql: string; args: Arg[] } {
  if (!(FACET_FIELDS as readonly string[]).includes(field)) throw new Error(`"${String(field)}" isn't a filter`);
  if ((field === "program" || field === "status_group") && countsOnly(q)) {
    const counted = countsWhere(q, field);
    return {
      sql: `SELECT ${field} AS value, SUM(n) AS n FROM ${table}_counts ${counted.clause} GROUP BY ${field} HAVING SUM(n) > 0 ORDER BY n DESC, value LIMIT 60`,
      args: counted.args,
    };
  }
  const where = whereOf(q, table, field);
  const present = `${field} IS NOT NULL`;
  const clause = where.clause ? `${where.clause} AND ${present}` : `WHERE ${present}`;
  return {
    sql: `SELECT ${field} AS value, COUNT(*) AS n FROM ${table} ${clause} GROUP BY ${field} ORDER BY n DESC, value LIMIT 60`,
    args: where.args,
  };
}
