/**
 * The slim tables (Dec 27 2026): each DOL case's program, status, two dates, worksite, occupation, visa and yearly wage
 * by its row id, in about 35 bytes where the case itself is about 270 (scripts/build_case_index.py build_slim, kept in step by
 * triggers).
 *
 * WHY. The words table answers a search of words with row ids, and an index answers an employer, a firm or a date range
 * the same way. To test the other filters, count the matches or put them in date order, each one was opened in a 13 GB
 * table: a year of "software" in PERM took 7.5 s for the page and 12.1 s for its count on the Mac, and one employer's
 * LCAs by status 6 s from a cold disk. From here the page takes 0.35 s, its count 0.5 s and the employer 1.4 s, and only
 * the page's own cases are opened.
 *
 * OWNS: the slim table's columns and codes on the site's side, and the filters it answers. What a search reads through
 * it is plan.ts's.
 */

import { dayNumber } from "@convex/lib/time";

import codes from "../../../scripts/data/search_codes.json";
import type { FacetField, IndexTable } from "./plan";
import type { SearchQuery } from "./query";
import { spellingsOf } from "./statusWords";

/** A table's slim table, by name: also what builtIndexes.ts lists it under once it's built. */
export const slimOf = (table: IndexTable): string => `${table}_slim`;

/** The fields whose values the slim table counts: its column (`g` is the slim table), and that column as the case holds it. */
export const SLIM_FIELDS: Partial<Record<FacetField, { column: string; value: string }>> = {
  state: { column: "g.state", value: "g.state" },
  soc_group: { column: "g.soc", value: "printf('%02d-%04d', g.soc / 10000, g.soc % 10000)" },
  visa_class: { column: "g.visa_class", value: "g.visa_class" },
  country: { column: "g.country", value: "g.country" },
};

/** One program's and status group's matches, as a search of words is counted. */
export interface WordCell {
  program: string;
  status_group: string;
  n: number;
}

const nameOf = (list: Record<string, number>): ReadonlyMap<number, string> => new Map(Object.entries(list).map(([name, code]) => [code, name]));
const PROGRAM_NAMES = nameOf(codes.program);
const GROUP_NAMES = nameOf(codes.status_group);

/** A status group's name from the number the slim table holds it as. */
export const groupOfCode = (code: unknown): string => GROUP_NAMES.get(Number(code)) ?? "";

/** The rows of a count by program and status group, with their codes read back as names. */
export function wordCells(rows: readonly Record<string, unknown>[]): WordCell[] {
  return rows.map((r) => ({
    program: PROGRAM_NAMES.get(Number(r.program)) ?? "",
    status_group: groupOfCode(r.status_group),
    n: Number(r.n),
  }));
}

/** The cells a search's own programs and status groups keep, leaving out `omit` (a chip's own filter). */
export function cellsKept(cells: readonly WordCell[], q: SearchQuery, omit?: FacetField): WordCell[] {
  return cells.filter(
    (c) =>
      (omit === "program" || !q.programs.length || (q.programs as string[]).includes(c.program)) &&
      (omit === "status_group" || !q.groups.length || (q.groups as string[]).includes(c.status_group)),
  );
}

/** The slim table's filters for a search, as terms on `g`. */
export function slimTerms(q: SearchQuery, table: IndexTable): { terms: string[]; args: (string | number)[] } {
  const terms: string[] = [];
  const args: (string | number)[] = [];
  const anyOf = (column: string, values: readonly (string | number)[]) => {
    if (!values.length) return;
    terms.push(`g.${column} IN (${values.map(() => "?").join(", ")})`);
    args.push(...values);
  };
  const bound = (column: string, sign: ">=" | "<=", value: number | null) => {
    if (value === null) return;
    terms.push(`g.${column} ${sign} ?`);
    args.push(value);
  };
  const day = (date: string | null) => (date ? dayNumber(date) : null);
  // A program none of DOL's cases has (the receipts') has no code: 0 matches nothing.
  anyOf("program", q.programs.map((p) => (codes.program as Record<string, number>)[p] ?? 0));
  anyOf("status_group", q.groups.map((g) => codes.status_group[g]));
  anyOf("state", q.states);
  anyOf("soc", q.socs.map((s) => Number(s.replace("-", ""))));
  anyOf("visa_class", q.visas);
  anyOf("country", q.countries);
  bound("filed", ">=", day(q.filedFrom));
  bound("filed", "<=", day(q.filedTo));
  bound("decided", ">=", day(q.decidedFrom));
  bound("decided", "<=", day(q.decidedTo));
  bound("wage", ">=", q.wageMin);
  bound("wage", "<=", q.wageMax);
  if (q.statuses.length) {
    const words = spellingsOf(q.statuses);
    terms.push(`g.status IN (SELECT id FROM ${table}_statuses WHERE status IN (${words.map(() => "?").join(", ")}))`);
    args.push(...words);
  }
  return { terms, args };
}
