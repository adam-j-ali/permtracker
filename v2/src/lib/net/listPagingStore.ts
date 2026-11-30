import "server-only";

import type { DatabaseSync, StatementSync } from "node:sqlite";

/**
 * The list budgets' counts in one small SQLite file that every copy of the site shares (src/lib/net/deepPaging.ts
 * decides when to use it).
 *
 * The server runs two copies of the site per slot, and nginx spreads a list's pages over both. A count kept in each
 * copy's memory gave a script twice the allowance, and every deploy or restart emptied it. One file on the server's
 * disk holds one count per address and list for every copy, and it outlives deploys and restarts.
 *
 * Each charge is ONE statement. The upsert reads the address's row and rolls its hour and day over. It adds the page
 * when the page fits every allowance and changes nothing when it doesn't. A single statement is its own transaction,
 * so two copies charging the same address at once can't both slip under the line. The file runs write-ahead (WAL),
 * so a read never waits on a write. With `synchronous = NORMAL` a commit costs no disk flush. A power cut can lose the
 * last few pages counted but never harms the file.
 *
 * Measured through takeListPage on the new MacBook Pro (Nov 30 2026, 20,000 charges each): a median of 11
 * microseconds for a new address and 13 for two copies updating the same addresses in turn. 99% of charges took under
 * 30 microseconds. The count in memory takes under 1.
 */

/** How long a charge waits for the other copy's write before the page is served without the file. */
export const BUSY_TIMEOUT_MS = 50;

/** The write-ahead log is cut back to this after each checkpoint, so it can't grow without bound either. */
const WAL_LIMIT_BYTES = 4 * 1024 * 1024;

export type StoredCount = {
  hour: number;
  day: number;
  deepHour: number;
  deepDay: number;
  rowsHour: number;
  rowsDay: number;
};

export type StoreCharge = {
  key: string;
  hour: number;
  day: number;
  deep: number;
  rows: number;
  deepHourMax: number;
  deepDayMax: number;
  rowsHourMax: number;
  rowsDayMax: number;
};

export interface PagingStore {
  /** Charge the page if it fits every allowance: true when charged, false when refused (nothing charged). */
  charge(c: StoreCharge): boolean;
  /** The address's count as stored, its windows not yet rolled over, or undefined. */
  read(key: string): StoredCount | undefined;
  /** Drop every row whose day is before `day`. */
  sweep(day: number): void;
  /** Drop the oldest rows past `max`. */
  trim(max: number): void;
  size(): number;
  close(): void;
}

const SCHEMA = `CREATE TABLE IF NOT EXISTS list_paging (
  k TEXT PRIMARY KEY,
  hour INTEGER NOT NULL,
  day INTEGER NOT NULL,
  deep_hour INTEGER NOT NULL,
  deep_day INTEGER NOT NULL,
  rows_hour INTEGER NOT NULL,
  rows_day INTEGER NOT NULL
)`;

// A window whose stored hour (or day) is behind the page's starts again from nothing. `>=` rather than `=`, so a page
// a copy began a moment before an hour turned adds to the new hour instead of wiping it. The bare column names in SET
// and WHERE read the row as it was before this statement.
const HOUR_DEEP = "(CASE WHEN hour >= :hour THEN deep_hour ELSE 0 END)";
const DAY_DEEP = "(CASE WHEN day >= :day THEN deep_day ELSE 0 END)";
const HOUR_ROWS = "(CASE WHEN hour >= :hour THEN rows_hour ELSE 0 END)";
const DAY_ROWS = "(CASE WHEN day >= :day THEN rows_day ELSE 0 END)";

// The SELECT's WHERE lets the page through only when it fits on its own. When it doesn't, nothing happens, which is
// right: a page too big alone can't fit on top of a count either. A new address is inserted with the page. An address
// already counted goes to the update, which charges the page only when it fits on top of what the windows hold. A
// row comes back only when the page was charged.
const CHARGE = `INSERT INTO list_paging (k, hour, day, deep_hour, deep_day, rows_hour, rows_day)
  SELECT :key, :hour, :day, :deep, :deep, :rows, :rows
  WHERE :deep <= :deepHourMax AND :deep <= :deepDayMax AND :rows <= :rowsHourMax AND :rows <= :rowsDayMax
  ON CONFLICT (k) DO UPDATE SET
    hour = max(hour, :hour),
    day = max(day, :day),
    deep_hour = ${HOUR_DEEP} + :deep,
    deep_day = ${DAY_DEEP} + :deep,
    rows_hour = ${HOUR_ROWS} + :rows,
    rows_day = ${DAY_ROWS} + :rows
  WHERE ${DAY_DEEP} + :deep <= :deepDayMax
    AND ${DAY_ROWS} + :rows <= :rowsDayMax
    AND ${HOUR_DEEP} + :deep <= :deepHourMax
    AND ${HOUR_ROWS} + :rows <= :rowsHourMax
  RETURNING 1 AS charged`;

const READ = `SELECT hour, day, deep_hour AS deepHour, deep_day AS deepDay, rows_hour AS rowsHour, rows_day AS rowsDay
  FROM list_paging WHERE k = ?`;

// Oldest first, by insertion order (rowid), as the count in memory drops its oldest. LIMIT mustn't go negative:
// SQLite reads a negative LIMIT as no limit at all.
const TRIM = `DELETE FROM list_paging WHERE rowid IN (
  SELECT rowid FROM list_paging ORDER BY rowid LIMIT max(0, (SELECT count(*) FROM list_paging) - :max)
)`;

/**
 * Open the count file at `path`, creating it when it's missing. It throws when the file can't be opened or set up,
 * and the caller serves the page without it. node:sqlite comes from `process.getBuiltinModule`, so no bundler has to
 * resolve it.
 */
export function openPagingStore(path: string): PagingStore {
  const { DatabaseSync: Database } = process.getBuiltinModule("node:sqlite");
  const db: DatabaseSync = new Database(path, { timeout: BUSY_TIMEOUT_MS });
  try {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA synchronous = NORMAL");
    db.exec(`PRAGMA journal_size_limit = ${WAL_LIMIT_BYTES}`);
    db.exec(SCHEMA);
    const charge: StatementSync = db.prepare(CHARGE);
    const read: StatementSync = db.prepare(READ);
    const sweep: StatementSync = db.prepare("DELETE FROM list_paging WHERE day < ?");
    const trim: StatementSync = db.prepare(TRIM);
    const size: StatementSync = db.prepare("SELECT count(*) AS n FROM list_paging");
    return {
      charge: (c) => charge.get(c) !== undefined,
      read: (key) => {
        const row = read.get(key) as StoredCount | undefined;
        return row ? { ...row } : undefined;
      },
      sweep: (day) => void sweep.run(day),
      trim: (max) => void trim.run({ max }),
      size: () => Number((size.get() as { n: number }).n),
      close: () => db.close(),
    };
  } catch (e) {
    try {
      db.close();
    } catch {
      // Already closed: the first error is the one worth reporting.
    }
    throw e;
  }
}

/** SQLITE_BUSY: the other copy held the file past the busy wait. The file is fine, and the next page tries it again. */
export function isBusy(e: unknown): boolean {
  const code = (e as { errcode?: unknown } | null)?.errcode;
  return typeof code === "number" && (code & 0xff) === 5;
}
