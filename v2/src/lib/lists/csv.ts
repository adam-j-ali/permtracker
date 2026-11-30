/**
 * A table's Download CSV, written the same way wherever it's built.
 *
 * Since Nov 29 2026 the five server-paged lists build their files on the server, at most `CSV_ROW_CAP` rows in the
 * reader's sort and filters (src/lib/lists/serverList.ts); the tables that still hold their whole list in the
 * browser build theirs there. One writer, so a file reads the same from either.
 */

export interface CsvSpec<T> {
  filename: string;
  header: string[];
  row: (row: T) => (string | number | null)[];
}

/** One cell. A text cell starting with = + - or @ is a formula to a spreadsheet; a leading apostrophe makes it text. */
function cell(v: string | number | null): string {
  if (v === null) return "";
  const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<T>(spec: CsvSpec<T>, rows: readonly T[]): string {
  const lines = [spec.header.map(cell).join(",")];
  for (const r of rows) lines.push(spec.row(r).map(cell).join(","));
  return lines.join("\n");
}
