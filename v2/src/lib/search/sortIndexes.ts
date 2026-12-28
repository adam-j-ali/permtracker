/**
 * Which of the case index's indexes a search needs that a later build makes (Dec 14 2026): the USCIS receipts' own and
 * each sort's own (scripts/data/search_sort_indexes.json, made by scripts/build_case_index.py --indexes as
 * `<table>_<name>`). Until one is built, a read that needs it would sort or scan millions of rows, so the search reads
 * nothing of the receipts and keeps its default order past the few cases it can sort on the fly (engine.ts).
 */

import doc from "../../../scripts/data/search_sort_indexes.json";
import { listedSort, sortedHere, sortExpression, type IndexTable } from "./plan";
import type { SearchQuery } from "./query";

/** Each table's built index names, as PRAGMA index_list reads them. A table left out is taken as built. */
export type IndexNames = Partial<Record<IndexTable, ReadonlySet<string>>>;

/** The receipts' indexes: until every one is built, the receipts aren't searched. */
export const RECEIPT_INDEXES: readonly string[] = doc.receipts.map((s) => `uscis_search_${s.name}`);

/** Whether the receipts' table and every index it's read through are built. */
export const receiptsBuilt = (names: ReadonlySet<string> | undefined): boolean =>
  !!names && RECEIPT_INDEXES.every((n) => names.has(n));

/** An index's first column as the builder writes it: a parenthesised expression's inside, else up to the first comma. */
function leadOf(columns: string): string {
  if (!columns.startsWith("(")) return columns.split(",")[0]!.trim();
  let depth = 0;
  for (let i = 0; i < columns.length; i++) {
    if (columns[i] === "(") depth++;
    else if (columns[i] === ")" && --depth === 0) return columns.slice(1, i);
  }
  return columns;
}

/**
 * The index a list in this order walks on `table`, by its full name, or null when the walk needs none a later build
 * makes (DOL's dates walk their own; a receipt's number is its table's key). A table without the sort's column is
 * walked by case number.
 */
export function sortIndexOf(q: SearchQuery, table: IndexTable): string | null {
  const sort = listedSort(q);
  const expr = sortExpression(sortedHere(sort, table) ? sort : "case-asc");
  // The receipts' status column is declared COLLATE NOCASE, so its index is written without the collation.
  const asWritten = [expr, expr.replace(" COLLATE NOCASE", "")];
  const shapes = table === "uscis_search" ? [...doc.receipts, ...doc.receipt_days] : doc.dol;
  const found = shapes.find((s) => asWritten.includes(leadOf(s.columns)));
  return found ? `${table}_${found.name}` : null;
}

/** Whether the index a list in this order walks on `table` is built (`names`: the table's, PRAGMA index_list). */
export function sortWalkBuilt(q: SearchQuery, table: IndexTable, names: ReadonlySet<string>): boolean {
  const index = sortIndexOf(q, table);
  return index === null || names.has(index);
}
