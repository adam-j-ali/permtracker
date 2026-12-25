import { DatabaseSync } from "node:sqlite";
import { beforeEach, expect, it, vi } from "vitest";

/** The day a reported list was last built, from the build job's own record and never from the list's rows. */

vi.mock("server-only", () => ({}));

let db: DatabaseSync;
vi.mock("../client", () => ({
  rows: async (sql: string, args: unknown[] = []) => db.prepare(sql).all(...(args as (string | number | null)[])),
}));

import { getReportedCasesBuiltAt } from "../communityReports";

beforeEach(() => {
  db = new DatabaseSync(":memory:");
});

it("takes the newest finished build, never a failed one or another job's", async () => {
  db.exec("CREATE TABLE ingest_runs (id INTEGER PRIMARY KEY, script TEXT, status TEXT, finished_at INTEGER)");
  const put = db.prepare("INSERT INTO ingest_runs (script, status, finished_at) VALUES (?, ?, ?)");
  put.run("build_reported_cases.py", "ok", 100);
  put.run("build_reported_cases.py", "ok", 200);
  put.run("build_reported_cases.py", "failed", 300);
  put.run("ga4_pull.py", "ok", 400);
  expect(await getReportedCasesBuiltAt()).toBe(200);
});

it("says nothing before the first build", async () => {
  expect(await getReportedCasesBuiltAt()).toBeNull();
  db.exec("CREATE TABLE ingest_runs (id INTEGER PRIMARY KEY, script TEXT, status TEXT, finished_at INTEGER)");
  expect(await getReportedCasesBuiltAt()).toBeNull();
});
