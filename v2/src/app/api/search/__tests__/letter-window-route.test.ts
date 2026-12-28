import { searchFallback } from "@/lib/db/lcaRoute";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { LCA_ROWS, makeIndex, RECEIPT_ROWS, ROWS } from "@/lib/search/__tests__/fixture";

/**
 * A first letter alone on a case index without the employer's sort index (the live file, Dec 14 2026): the list, the
 * chips and the bars read the last 12 months of filings, and every answer says so (plan.ts letterWindow). Read through
 * the route whole, the site's client mocked to SQLite.
 */

const main = new DatabaseSync(":memory:");
const lca = new DatabaseSync(":memory:");
// Gamma's case 10 is in the year; this older one isn't.
const OLD = { program: "perm", case_number: "G-100-24061-000099", status_group: "approved", filed_on: "2024-03-01", employer: "Gamma Inc", employer_slug: "gamma-inc", sources: "file" };
makeIndex(main, [
  { table: "case_search", rows: [...ROWS, OLD] },
  { table: "uscis_receipts", rows: RECEIPT_ROWS },
]);
makeIndex(lca, [{ table: "lca_search", rows: LCA_ROWS }]);
main.exec("CREATE TABLE ingest_runs (script TEXT, status TEXT, finished_at INTEGER)");
main.exec(
  "CREATE TABLE pwd_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, is_final INTEGER, " +
    "employer_name TEXT, employer_slug TEXT, job_title TEXT, visa_type TEXT, submitted_date TEXT, first_seen_at TEXT, last_checked_at TEXT)",
);

vi.mock("@/lib/db/client", () => ({
  rows: vi.fn(async (sql: string, args: unknown[] = []) => (searchFallback(sql) === "lca" ? lca : main).prepare(sql).all(...(args as never[]))),
}));

const { GET } = await import("../route");
const { clearSearchAnswers } = await import("@/lib/search/answerCache");
const { resetListPagingForTests } = await import("@/lib/net/deepPaging");

afterAll(() => {
  main.close();
  lca.close();
  vi.useRealTimers();
});

const ask = async (qs: string) => {
  const res = await GET(new Request(`https://permtracker.app/api/search?${qs}`, { headers: { "x-real-ip": "203.0.113.9" } }));
  expect(res.status).toBe(200);
  return (await res.json()) as { rows?: { caseNumber: string }[]; total?: number; refused: string[]; query?: string };
};
const SAID = /last 12 months of filings/;

describe("a first letter alone, before the employer's sort index is built", () => {
  beforeEach(() => {
    vi.stubEnv("SEARCH_API", "on");
    vi.useFakeTimers({ now: new Date("2026-12-14T17:00:00Z"), toFake: ["Date"] });
    resetListPagingForTests();
    clearSearchAnswers();
  });

  it("lists and counts the last 12 months of filings, and says so", async () => {
    const got = await ask("letter=G&programs=perm");
    expect(got.rows?.map((r) => r.caseNumber)).toEqual(["G-100-26120-000010"]);
    expect(got.total).toBe(1);
    expect(got.refused.join(" ")).toMatch(SAID);
    expect(got.query).toContain("filed_from=2025-12-15");
  });

  it("says it on the chips and the bars too, which read the same year", async () => {
    expect((await ask("letter=G&programs=perm&view=facets&field=status_group")).refused.join(" ")).toMatch(SAID);
    expect((await ask("letter=G&programs=perm&view=series&grain=year")).refused.join(" ")).toMatch(SAID);
  });

  it("leaves a letter with its own date range as it was", async () => {
    const got = await ask("letter=G&programs=perm&filed_from=2024-01-01");
    expect(got.total).toBe(2);
    expect(got.refused.join(" ")).not.toMatch(SAID);
  });
});
