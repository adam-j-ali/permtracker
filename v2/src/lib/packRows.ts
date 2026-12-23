/**
 * Rows of one shape for a client part's props, which travel in the page's data: each field's name written once, then
 * a list of values per row.
 */
export interface PackedRows {
  k: string[];
  r: unknown[][];
}

/** A field a row doesn't have, apart from one it holds as null. */
const ABSENT = "~";

export function packRows<T extends object>(rows: readonly T[]): PackedRows {
  const k = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return { k, r: rows.map((row) => k.map((key) => ((row as Record<string, unknown>)[key] === undefined ? ABSENT : (row as Record<string, unknown>)[key]))) };
}

export function unpackRows<T>({ k, r }: PackedRows): T[] {
  return r.map((values) => Object.fromEntries(k.flatMap((key, i) => (values[i] === ABSENT ? [] : [[key, values[i]]]))) as T);
}
