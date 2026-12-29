import { mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * Reads from the database file itself (localReads.ts): the same rows and types the HTTP client gives, read-only,
 * a runaway read stopped at its deadline, and every other failure sent back to sqld by the read layer. Runs against
 * a real SQLite file in WAL mode, the way sqld keeps the production one. This file runs in the isolated project.
 */

vi.mock("server-only", () => ({}));

const execute = vi.fn();
vi.mock("@libsql/client/http", () => ({ createClient: () => ({ execute }) }));

const dir = mkdtempSync(join(tmpdir(), "local-reads-"));
const file = join(dir, "data.db");
let writer: DatabaseSync;

beforeAll(() => {
  writer = new DatabaseSync(file);
  writer.exec("PRAGMA journal_mode = WAL");
  writer.exec("CREATE TABLE t (a INTEGER, b TEXT, c REAL, flag INTEGER, d BLOB)");
  writer.exec("INSERT INTO t VALUES (1, 'one', 1.5, 1, x'0102'), (2, 'two', NULL, 0, NULL)");
});

afterEach(async () => {
  const { resetLocalReads } = await import("../localReads");
  await resetLocalReads();
  delete process.env.DATABASE_LOCAL_PATH;
  execute.mockReset();
  vi.resetModules();
});

afterAll(() => {
  writer.close();
  rmSync(dir, { recursive: true, force: true });
});

// A slow read that others wait behind is settled from the start (`Promise.allSettled`): a check that fails first leaves it
// running, and the clean-up that stops its reader would fail the whole run.
describe("localRead", () => {
  it("gives rows as libSQL does: numbers, text, null, blobs as ArrayBuffer, the first of two same-named columns", async () => {
    const { localRead, objectsOf } = await import("../localReads");
    const r = objectsOf(await localRead(file, "SELECT a, b, c, d, a AS b FROM t ORDER BY a", [], 5000));
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ a: 1, b: "one", c: 1.5 });
    expect(r[0]?.d).toBeInstanceOf(ArrayBuffer);
    expect([...new Uint8Array(r[0]?.d as ArrayBuffer)]).toEqual([1, 2]);
    expect(r[1]).toEqual({ a: 2, b: "two", c: null, d: null });
    expect(Object.keys(r[0] ?? {})).toEqual(["a", "b", "c", "d"]);
  });

  it("binds true and false as 1 and 0, as libSQL does", async () => {
    const { localRead, objectsOf } = await import("../localReads");
    expect(objectsOf(await localRead(file, "SELECT b FROM t WHERE flag = ?", [true], 5000))).toEqual([{ b: "one" }]);
    expect(objectsOf(await localRead(file, "SELECT b FROM t WHERE flag = ?", [false], 5000))).toEqual([{ b: "two" }]);
  });

  it("can't write", async () => {
    const { localRead } = await import("../localReads");
    await expect(localRead(file, "INSERT INTO t (a) VALUES (9)", [], 5000)).rejects.toThrow(/local read failed/);
    const n = writer.prepare("SELECT COUNT(*) AS n FROM t").get() as { n: number };
    expect(n.n).toBe(2);
  });

  it("sees a write committed after it opened", async () => {
    const { localRead, objectsOf } = await import("../localReads");
    await localRead(file, "SELECT COUNT(*) AS n FROM t", [], 5000);
    writer.exec("INSERT INTO t (a, b) VALUES (3, 'three')");
    expect(objectsOf(await localRead(file, "SELECT COUNT(*) AS n FROM t", [], 5000))).toEqual([{ n: 3 }]);
    writer.exec("DELETE FROM t WHERE a = 3");
  });

  it("counts a read's deadline from when it was asked, so a read stuck behind slow ones can't wait without end", async () => {
    const { LocalDeadlineError, localRead, objectsOf } = await import("../localReads");
    const forever = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT COUNT(*) FROM n";
    // Both readers and the spare one busy for 3 s each.
    const slow = Promise.allSettled([1, 2, 3].map((i) => localRead(file, `${forever} LIMIT ${i}`, [], 3000)));
    const asked = Date.now();
    await expect(localRead(file, "SELECT b FROM t WHERE a = ?", [1], 400)).rejects.toBeInstanceOf(LocalDeadlineError);
    expect(Date.now() - asked).toBeLessThan(2500);
    await slow;
    expect(objectsOf(await localRead(file, "SELECT b FROM t WHERE a = ?", [2], 5000))).toEqual([{ b: "two" }]);
  });

  // Nov 16 2026: an employer page's cheap read of the main database (perm_entities, by index) waited 20 s and
  // failed, a visitor got a 500, because Amazon's LCA reads held both of the one pool's readers. Each database
  // has its own readers now, so a slow read of one can only hold up reads of that one.
  it("doesn't hold a read of one database behind slow reads of the other", async () => {
    const { localRead, objectsOf } = await import("../localReads");
    const other = join(dir, "lca.db");
    const lca = new DatabaseSync(other);
    lca.exec("CREATE TABLE IF NOT EXISTS l (v INTEGER)");
    lca.close();
    const forever = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT COUNT(*) FROM n";
    // Both of the other database's readers busy for 3 s each.
    const slow = Promise.allSettled([localRead(other, forever, [], 3000), localRead(other, forever, [], 3000)]);
    const asked = Date.now();
    expect(objectsOf(await localRead(file, "SELECT b FROM t WHERE a = ?", [1], 1500))).toEqual([{ b: "one" }]);
    expect(Date.now() - asked).toBeLessThan(1500);
    await slow;
  });

  // Dec 27 2026: two long searches held both readers of the case index, and every quick read of it waited them out.
  it("starts a spare reader for the quick reads while slow ones hold both, and still runs every slow one", async () => {
    const { localRead, objectsOf } = await import("../localReads");
    const upTo = "WITH RECURSIVE upto(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM upto WHERE i < ?) SELECT COUNT(*) AS n FROM upto";
    const ended: string[] = [];
    const slow = [1, 2, 3].map((i) => localRead(file, upTo, [6_000_000 + i], 20_000).then((r) => (ended.push("slow"), objectsOf(r)[0]!.n)));
    const quick = localRead(file, "SELECT b FROM t WHERE a = ?", [1], 20_000).then(() => ended.push("quick"));
    await quick;
    expect(ended).toEqual(["quick"]);
    expect(await Promise.all(slow)).toEqual([6_000_001, 6_000_002, 6_000_003]);
  }, 30_000);

  // Dec 28 2026: quick reads are handed over several at a time, so one that turns out slow can have others behind it.
  it("moves the quick reads behind one that turned out slow to another reader, each answered once", async () => {
    const { localRead, objectsOf } = await import("../localReads");
    const upTo = "WITH RECURSIVE upto(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM upto WHERE i < ?) SELECT COUNT(*) AS n FROM upto";
    await localRead(file, upTo, [10], 5000);
    await localRead(file, "SELECT b FROM t WHERE a = ?", [1], 5000);
    const ended: unknown[] = [];
    const slow = localRead(file, upTo, [6_000_000], 20_000).then((r) => ended.push(objectsOf(r)[0]!.n));
    const quick = Array.from({ length: 12 }, (_, i) => localRead(file, "SELECT b FROM t WHERE a = ?", [(i % 2) + 1], 20_000).then((r) => (ended.push("quick"), objectsOf(r)[0]!.b)));
    expect(await Promise.all(quick)).toEqual(Array.from({ length: 12 }, (_, i) => (i % 2 ? "two" : "one")));
    await slow;
    expect(ended).toEqual([...Array.from({ length: 12 }, () => "quick"), 6_000_000]);
  }, 30_000);

  it("loses only the read past its deadline: the ones handed over behind it are read again", async () => {
    const { localRead, objectsOf } = await import("../localReads");
    const upTo = "WITH RECURSIVE upto(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM upto WHERE i < ?) SELECT COUNT(*) AS n FROM upto";
    await localRead(file, upTo, [10], 5000);
    const stopped = [1, 2].map(() => localRead(file, upTo, [400_000_000], 100));
    const behind = [20, 30, 40, 50].map((n) => localRead(file, upTo, [n], 10_000));
    expect((await Promise.allSettled(stopped)).every((r) => r.status === "rejected")).toBe(true);
    expect((await Promise.all(behind)).map((r) => objectsOf(r)[0]!.n)).toEqual([20, 30, 40, 50]);
  }, 30_000);

  it("reads a database put in place of the old one, as a restore does, without a restart", async () => {
    const { localRead, objectsOf } = await import("../localReads");
    const live = join(dir, "restore-target.db");
    const make = (path: string, v: string) => {
      const db = new DatabaseSync(path);
      db.exec(`CREATE TABLE r (v TEXT); INSERT INTO r VALUES ('${v}')`);
      db.close();
    };
    make(live, "before");
    expect(objectsOf(await localRead(live, "SELECT v FROM r", [], 5000))).toEqual([{ v: "before" }]);
    const restored = join(dir, "restore.db");
    make(restored, "restored");
    renameSync(restored, live);
    expect(objectsOf(await localRead(live, "SELECT v FROM r", [], 5000))).toEqual([{ v: "restored" }]);
  });

  // Dec 1 2026: a 3 ms primary-key read of perm_entities and a 0.03 ms read of employer_page_map each failed at 20 s,
  // and the error read the same as a slow statement would. Both waited in the queue while the server's two CPUs were
  // saturated. Which of the two a deadline was decides the fix (a precompute, or the load), so the error says.
  it("says whether a read that missed its deadline never started, and how many waited with it, or ran past it", async () => {
    const { localRead } = await import("../localReads");
    const forever = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT COUNT(*) FROM n";
    const slow = Promise.allSettled([1, 2, 3].map((i) => localRead(file, `${forever} LIMIT ${i}`, [], 1500)));
    const behind = [localRead(file, "SELECT b FROM t WHERE a = ?", [1], 300), localRead(file, "SELECT a FROM t", [], 300)];
    const [first, second] = await Promise.allSettled(behind);
    expect(first).toMatchObject({ status: "rejected" });
    expect(second).toMatchObject({ status: "rejected" });
    const queued = String((first as PromiseRejectedResult).reason?.message);
    expect(queued).toMatch(/^database query deadline \(300ms, local read never started, waited 0\.\d s, 1 more waiting\): SELECT b FROM t/);
    const ran = await slow;
    expect(String((ran[0] as PromiseRejectedResult).reason?.message)).toMatch(
      /^database query deadline \(1500ms, local read ran 1\.\d s after waiting 0\.0 s\): WITH RECURSIVE/,
    );
  });

  it("names what the readers were busy with once for a burst of refusals, and never an argument", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { localRead } = await import("../localReads");
    const forever = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT COUNT(*) FROM n WHERE ? <> ''";
    const upTo = "WITH RECURSIVE upto(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM upto WHERE i < 40000000) SELECT COUNT(*), ? FROM upto";
    // A slow read that ends on its own leaves no error; then every reader is held and three reads are refused.
    await localRead(file, upTo, ["held-secret"], 20_000);
    const slow = Promise.allSettled([1, 2, 3].map((i) => localRead(file, `${forever} LIMIT ${i}`, ["running-secret"], 1500)));
    const behind = [1, 2, 3].map(() => localRead(file, "SELECT b FROM t WHERE b = ?", ["waiting-secret"], 300));
    expect((await Promise.allSettled(behind)).every((r) => r.status === "rejected")).toBe(true);
    await slow;
    const lines = warn.mock.calls.map((c) => c.join(" "));
    warn.mockRestore();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\[db\] reads refused unstarted, 2 waiting; running 0\.\d s: WITH RECURSIVE n\(i\).* \| running 0\.\d s: WITH RECURSIVE n\(i\)/);
    expect(lines[0]).toMatch(/ran \d+\.\d s, ended \d+\.\d s ago: WITH RECURSIVE upto/);
    expect(lines[0]).not.toMatch(/secret/);
  }, 30_000);

  it("stops a read at its deadline and keeps serving after", async () => {
    const { LocalDeadlineError, localRead, objectsOf } = await import("../localReads");
    const forever = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n) SELECT COUNT(*) FROM n";
    await expect(localRead(file, forever, [], 300)).rejects.toBeInstanceOf(LocalDeadlineError);
    expect(objectsOf(await localRead(file, "SELECT b FROM t WHERE a = ?", [2], 5000))).toEqual([{ b: "two" }]);
  });
});

describe("the read layer", () => {
  it("reads the file when DATABASE_LOCAL_PATH is set, and never calls sqld", async () => {
    process.env.DATABASE_URL = "http://127.0.0.1:8080";
    process.env.DATABASE_AUTH_TOKEN = "test-token";
    process.env.DATABASE_LOCAL_PATH = file;
    const { rows } = await import("../client");
    expect(await rows("SELECT a, b FROM t WHERE a = ?", [1])).toEqual([{ a: 1, b: "one" }]);
    expect(execute).not.toHaveBeenCalled();
  });

  it("reads through sqld when the file can't be read", async () => {
    process.env.DATABASE_URL = "http://127.0.0.1:8080";
    process.env.DATABASE_AUTH_TOKEN = "test-token";
    process.env.DATABASE_LOCAL_PATH = join(dir, "missing", "data.db");
    execute.mockResolvedValue({ columns: ["a", "b"], rows: [{ a: 1, b: "one" }], rowsAffected: 0 });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { rows } = await import("../client");
    expect(await rows("SELECT a, b FROM t WHERE a = ?", [1])).toEqual([{ a: 1, b: "one" }]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.some((c) => String(c[0]).includes("fell back to sqld"))).toBe(true);
    warn.mockRestore();
  });

  it("reads through sqld when the setting is unset, as on every build machine", async () => {
    process.env.DATABASE_URL = "http://127.0.0.1:8080";
    process.env.DATABASE_AUTH_TOKEN = "test-token";
    execute.mockResolvedValue({ columns: ["a"], rows: [{ a: 7 }], rowsAffected: 0 });
    const { rows } = await import("../client");
    expect(await rows("SELECT 7 AS a")).toEqual([{ a: 7 }]);
    expect(execute).toHaveBeenCalledTimes(1);
  });
});
