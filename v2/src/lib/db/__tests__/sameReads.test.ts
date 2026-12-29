import { mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LocalResult } from "../localReads";
import { ANSWER_MAX, KEPT_MAX, resetSameReads, sameRead } from "../sameReads";

/**
 * An answer kept from the database file is never older than a fresh read (sameReads.ts): any commit by another
 * connection forgets it, and so does another file at the same path. Against a real SQLite file in WAL mode.
 */

const dir = mkdtempSync(join(tmpdir(), "same-reads-"));
const file = join(dir, "data.db");
const make = (path: string, n: number) => {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode = WAL; CREATE TABLE t (n INTEGER); INSERT INTO t VALUES (${n})`);
  return db;
};
let writer: DatabaseSync;

const SQL = "SELECT n FROM t";
/** Reads the file as a reader process does, on its own connection. */
const fresh = () => {
  const db = new DatabaseSync(file, { readOnly: true });
  const rows = db.prepare(SQL).all().map((r) => Object.values(r as object));
  db.close();
  return Promise.resolve<LocalResult>({ columns: ["n"], rows });
};
const ask = vi.fn(fresh);
const read = (sql = SQL, args: unknown[] = []) => sameRead(file, sql, args, ask).then((r) => r.rows[0]?.[0]);

beforeEach(() => {
  for (const f of [file, `${file}-wal`, `${file}-shm`]) rmSync(f, { force: true });
  writer = make(file, 1);
  ask.mockReset().mockImplementation(fresh);
});
afterEach(() => {
  resetSameReads();
  writer.close();
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("sameRead", () => {
  it("asks once while the file is unchanged, and apart for other arguments", async () => {
    expect([await read(), await read(), await read()]).toEqual([1, 1, 1]);
    expect(ask).toHaveBeenCalledTimes(1);
    await read(SQL, [2]);
    await read(SQL, ["2"]);
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("gives the new answer right after another connection's commit", async () => {
    await read();
    writer.exec("UPDATE t SET n = 2");
    expect(await read()).toBe(2);
    expect(await read()).toBe(2);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("doesn't keep an answer read while the file was changing", async () => {
    ask.mockImplementationOnce(async () => {
      const old = await fresh();
      writer.exec("UPDATE t SET n = 3");
      return old;
    });
    expect(await read()).toBe(1);
    expect(await read()).toBe(3);
  });

  it("reads another file put in its place", async () => {
    await read();
    writer.close();
    const other = join(dir, "other.db");
    make(other, 9).close();
    // A restore clears the old file's own log first (a log left behind would be read into the new file).
    for (const f of [`${file}-wal`, `${file}-shm`]) rmSync(f, { force: true });
    renameSync(other, file);
    writer = new DatabaseSync(file);
    expect(await read()).toBe(9);
  });

  it("never keeps a statement that depends on the clock or on chance, nor a failed read", async () => {
    for (const sql of ["SELECT date('now')", "SELECT n FROM t ORDER BY random() LIMIT 1", "SELECT CURRENT_TIMESTAMP"]) {
      await read(sql);
      await read(sql);
    }
    expect(ask).toHaveBeenCalledTimes(6);
    ask.mockRejectedValueOnce(new Error("no reader"));
    await expect(read()).rejects.toThrow("no reader");
    expect(await read()).toBe(1);
  });

  it("keeps no answer past its size, and lets the least used go when room runs out", async () => {
    ask.mockResolvedValue({ columns: ["n"], rows: [["x".repeat(ANSWER_MAX + 1)]] });
    await read(SQL, ["large"]);
    await read(SQL, ["large"]);
    expect(ask).toHaveBeenCalledTimes(2);
    const text = "x".repeat(ANSWER_MAX);
    ask.mockClear().mockResolvedValue({ columns: ["n"], rows: [[text]] });
    const fits = Math.floor(KEPT_MAX / ANSWER_MAX);
    for (let i = 0; i <= fits; i++) await read(SQL, [i]);
    ask.mockClear();
    await read(SQL, [fits]);
    expect(ask).toHaveBeenCalledTimes(0);
    await read(SQL, [0]);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("asks each time when the file can't be opened", async () => {
    const none = join(dir, "none.db");
    await sameRead(none, SQL, [], ask);
    await sameRead(none, SQL, [], ask);
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
