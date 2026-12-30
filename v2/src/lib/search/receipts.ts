/**
 * The USCIS receipts as the case index keeps them (Dec 27 2026): a table of small numbers, a third the size of the words
 * it holds, read through a view that gives each receipt its words and days back (scripts/lib_packed_receipts.py).
 *
 * WHY THE SEARCH KNOWS. A list picks, counts and sorts by the packed columns, which the indexes hold; the view's own
 * words are worked out for the page's receipts alone. A filter on a word or a day would work out all 31 million.
 *
 * OWNS: the packed columns' names, and a receipt's number, a day and a word as a filter writes them.
 */

import { boundEnd, boundStart } from "@convex/lib/months";
import { dayNumber } from "@convex/lib/time";

import codes from "../../../scripts/data/search_codes.json";
import type { SortKey } from "./plan";

/** The table under the view, which every index is on (builtIndexes.ts). */
export const PACKED_RECEIPTS = "uscis_receipts_packed";
const WORDS = "uscis_receipts_words";

/** The packed column each sort of the receipts orders by. A word's number keeps the words' own order. */
export const PACKED_SORTS: Partial<Record<SortKey, string>> = {
  case: "number",
  filed: "filed",
  decided: "decided",
  received: "received",
  moved: "moved",
  status: "status_id",
  form: "form_id",
};

/** A receipt number's ten digits, and the number AAA0000000000 stands for: NAA0000000000 is 0. */
const DIGITS = 10 ** 10;
const ZERO = 13 * 26 * 26 * DIGITS;
/** A receipt's length: three letters and ten digits. */
const RECEIPT_LENGTH = 13;

/** The number of a receipt, or of the first one that starts with `start` (a center's letters, a block). */
export function receiptNumber(start: string): number {
  const letters = [...start.slice(0, 3)].reduce((n, c) => n * 26 + c.charCodeAt(0) - 65, 0);
  return letters * DIGITS + Number(start.slice(3).padEnd(10, "0")) - ZERO;
}

/** Every receipt that starts with `start`: from the first number, up to but leaving out the second. */
export const receiptsFrom = (start: string): [first: number, past: number] => {
  const first = receiptNumber(start);
  return [first, first + 10 ** (RECEIPT_LENGTH - start.length)];
};

/** A receipt's three letters, as SQL that groups by them. */
export const CENTER_SQL = `(number + ${ZERO}) / ${DIGITS}`;

/** The first day of a bound (a year, a month or a day), and the day after its last, as the table holds them. */
export const firstDay = (bound: string): number => dayNumber(boundStart(bound));
export const dayAfter = (bound: string): number => dayNumber(boundEnd(bound));

/** A day kept as words ("2026-04-01"), as SQL giving the number the table holds for it. */
export const dayOfText = (column: string): string => `CAST(julianday(${column}) - julianday('1970-01-01') AS INTEGER)`;

/** A status group's number. */
export const groupNumber = (group: keyof typeof codes.status_group): number => codes.status_group[group];

/** One form's number, as SQL taking the form. */
export const FORM_SQL = `(SELECT id FROM ${WORDS} WHERE list = 'form' AND word = ?)`;

/** `n` words of a list whatever their capitals, as SQL taking them. */
const wordsOf = (list: "status" | "form", n: number): string =>
  `FROM ${WORDS} WHERE list = '${list}' AND word COLLATE NOCASE IN (${Array.from({ length: n }, () => "?").join(", ")})`;

/** Every word's number in a list, as SQL. */
export const EVERY_WORD = { status: `(SELECT id FROM ${WORDS} WHERE list = 'status')`, form: `(SELECT id FROM ${WORDS} WHERE list = 'form')` };

/** The numbers of USCIS's own words for a status, as SQL taking `n` of them. */
export const statusesSql = (n: number): string => `(SELECT id ${wordsOf("status", n)})`;

/** Every number from the first of `n` words' own to the last, as SQL taking the words twice: where a walk of them runs. */
export const spanSql = (list: "status" | "form", n: number): string =>
  `BETWEEN (SELECT MIN(id) ${wordsOf(list, n)}) AND (SELECT MAX(id) ${wordsOf(list, n)})`;
