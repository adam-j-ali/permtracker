/**
 * The master search's reads (U1, Dec 2026): a SearchQuery turned into SQL on the case index.
 *
 * OWNS: the WHERE every list, series and facet count shares, the sort orders, paging, which index table a query reads
 * (LCAs live in their own database), sending a case number or a receipt straight to its case, and saying in words when
 * a filter can't match what else was asked. Everything a request supplies goes in as an argument; only fixed column
 * and table names are written into a statement. The index's shape is the contract in
 * .planning/build-2026-11-22/SEARCH-DESIGN-2026-12-01.md ("The index contract").
 */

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

/** The filters as one WHERE, leaving out `omit` (a facet's own filter). */
function whereOf(q: SearchQuery, table: IndexTable, omit?: FacetField): Where {
  const parts: string[] = [];
  const args: Arg[] = [];
  const refused: string[] = [];
  const add = (sql: string, ...values: Arg[]) => {
    parts.push(sql);
    args.push(...values);
  };
  const list = (column: string, values: readonly string[]) =>
    add(`${column} IN (${values.map(() => "?").join(", ")})`, ...values);

  const direct = idOf(q.text);
  if (direct) return { clause: "WHERE case_number = ?", args: [direct.caseNumber], refused, direct };

  if (q.text) {
    const words = wordQuery(q.text);
    if (words) add(`rowid IN (SELECT rowid FROM ${table}_text WHERE ${table}_text MATCH ?)`, words);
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

const DAYS = "julianday(decided_on) - julianday(filed_on)";
const ORDER: Record<Sort, string> = {
  "filed-desc": "filed_on IS NULL, filed_on DESC, case_number DESC",
  "filed-asc": "filed_on IS NULL, filed_on ASC, case_number ASC",
  "decided-desc": "decided_on IS NULL, decided_on DESC, case_number DESC",
  "decided-asc": "decided_on IS NULL, decided_on ASC, case_number ASC",
  "wage-desc": "wage_yearly IS NULL, wage_yearly DESC, case_number DESC",
  "wage-asc": "wage_yearly IS NULL, wage_yearly ASC, case_number ASC",
  "days-asc": `decided_on IS NULL OR filed_on IS NULL, ${DAYS} ASC, case_number ASC`,
  "days-desc": `decided_on IS NULL OR filed_on IS NULL, ${DAYS} DESC, case_number DESC`,
  "employer-asc": "employer IS NULL, employer COLLATE NOCASE ASC, case_number ASC",
  "employer-desc": "employer IS NULL, employer COLLATE NOCASE DESC, case_number DESC",
};

const NEEDS_DECISION: readonly Sort[] = ["decided-desc", "decided-asc", "days-asc", "days-desc"];

/** One page of cases and the count of every match. */
export function planList(q: SearchQuery, table: IndexTable): ListPlan {
  const where = whereOf(q, table);
  const refused = [...where.refused];
  let sort = q.sort;
  if (onlyWaiting(q) && NEEDS_DECISION.includes(sort)) {
    refused.push("Cases still waiting aren't decided yet, so they're listed by filing date instead");
    sort = "filed-desc";
  }
  return {
    sql: `SELECT * FROM ${table} ${where.clause} ORDER BY ${ORDER[sort]} LIMIT ? OFFSET ?`,
    args: [...where.args, q.per, (q.page - 1) * q.per],
    countSql: `SELECT COUNT(*) AS n FROM ${table} ${where.clause}`,
    countArgs: [...where.args],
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
  const where = whereOf(q, table, field);
  const present = `${field} IS NOT NULL`;
  const clause = where.clause ? `${where.clause} AND ${present}` : `WHERE ${present}`;
  return {
    sql: `SELECT ${field} AS value, COUNT(*) AS n FROM ${table} ${clause} GROUP BY ${field} ORDER BY n DESC, value LIMIT 60`,
    args: where.args,
  };
}
