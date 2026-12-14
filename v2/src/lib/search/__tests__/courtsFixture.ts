/**
 * The court counts' test tables: eoir_decision_counts, its three smaller copies and eoir_decision_names, in the shape
 * scripts/ingest_eoir_courts.py writes them (counts_ddl, store_counts), from nine rows worked out by hand below.
 */

import type { DatabaseSync } from "node:sqlite";

import { COURT_DIMS, COUNT_TABLES, NAMES_TABLE, type CourtDim } from "@/lib/search/courts";

export type CountRow = [number, string, string, string, number, number, string, string, string, number];

/** fy, court, judge, outcome, absentia, represented, custody, case_type, nationality, decisions. */
export const COUNT_ROWS: CountRow[] = [
  [2026, "ATL", "J1", "removal", 1, 0, "N", "RMV", "HO", 6],
  [2026, "ATL", "J1", "removal", 0, 1, "D", "RMV", "HO", 3],
  [2026, "ATL", "J1", "relief", 0, 1, "N", "RMV", "MX", 2],
  [2026, "ATL", "J1", "terminated", 0, 0, "N", "RMV", "MX", 1],
  [2026, "MIA", "J2", "removal", 0, 0, "D", "RMV", "MX", 4],
  [2026, "MIA", "J2", "voluntary_departure", 0, 1, "N", "RMV", "HO", 5],
  [2026, "MIA", "J2", "none", 0, 0, "D", "CFR", "HO", 7],
  [2025, "ATL", "J2", "protection", 0, 1, "N", "RMV", "HO", 2],
  [2025, "MIA", "J1", "removal", 1, 0, "N", "RMV", "MX", 1],
];

export const COUNT_NAMES: [string, string, string][] = [
  ["court", "ATL", "ATLANTA, GEORGIA"],
  ["court", "MIA", "MIAMI, FLORIDA"],
  ["judge", "J1", "GARCIA, MARIA"],
  ["judge", "J2", "SMITH, JOHN"],
  ["nationality", "HO", "HONDURAS"],
  ["nationality", "MX", "MEXICO"],
  ["case_type", "RMV", "Removal"],
  ["case_type", "CFR", "Credible Fear Review"],
  ["custody", "D", "Detained"],
  ["custody", "N", "Never Detained"],
];

const TEXT: readonly CourtDim[] = ["court", "judge", "outcome", "custody", "case_type", "nationality"];

/** Every table the loader writes, each copy summed over what it leaves out. */
export function makeCounts(db: DatabaseSync, rows: readonly CountRow[] = COUNT_ROWS): void {
  for (const { table, lacks } of COUNT_TABLES) {
    const cols = COURT_DIMS.filter((d) => !lacks.includes(d));
    db.exec(`CREATE TABLE ${table} (${cols.map((d) => `${d} ${TEXT.includes(d) ? "TEXT" : "INTEGER"} NOT NULL`).join(", ")}, decisions INTEGER NOT NULL)`);
    const summed = new Map<string, { key: (string | number)[]; n: number }>();
    for (const r of rows) {
      const key = cols.map((d) => r[COURT_DIMS.indexOf(d)]!);
      const k = JSON.stringify(key);
      const got = summed.get(k) ?? { key, n: 0 };
      got.n += r[9];
      summed.set(k, got);
    }
    const insert = db.prepare(`INSERT INTO ${table} VALUES (${[...cols, "decisions"].map(() => "?").join(", ")})`);
    for (const { key, n } of summed.values()) insert.run(...(key as never[]), n);
  }
  db.exec(`CREATE TABLE ${NAMES_TABLE} (dim TEXT NOT NULL, code TEXT NOT NULL, name TEXT, PRIMARY KEY (dim, code))`);
  const name = db.prepare(`INSERT INTO ${NAMES_TABLE} VALUES (?, ?, ?)`);
  for (const n of COUNT_NAMES) name.run(...n);
}
