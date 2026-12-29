import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { searchFallback } from "@/lib/db/lcaRoute";
import { LCA_ROWS, makeIndex, makeSortIndexes, RECEIPT_ROWS, ROWS, type Row } from "@/lib/search/__tests__/fixture";

/**
 * A withheld entity printed under a looser spelling the lists don't hold ("HARROWGATE LUMEN LAW, LLP" for a withheld
 * "Harrowgate Lumen Law"): the read layer's masker drops its row, but the count leaves rows out by the lists alone, so a
 * search by its words said "1 case" and showed none. The refresh (scripts/withhold.py, lib_withheld.widened) puts every
 * spelling and slug the masker takes into the lists; scripts/test_withhold.py holds it to writing `refreshed` from
 * `settings` over these rows. Here, the same search under both lists, whole from the route down, through the site's
 * masking (the client mocked to SQLite, as src/lib/db/client.ts reads).
 */

type Fixture = {
  settings: Record<string, string>;
  refreshed: Record<string, string>;
  rows: (Row & { table: "case_search" | "lca_search" })[];
};
const FX = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../../../scripts/fixtures/withheld_spellings.json"), "utf8"),
) as Fixture;
const rowsOf = (table: string): Row[] => FX.rows.filter((r) => r.table === table).map(({ table: _t, ...r }) => r);

const main = new DatabaseSync(":memory:");
const lca = new DatabaseSync(":memory:");
makeIndex(main, [
  { table: "case_search", rows: [...ROWS, ...rowsOf("case_search")] },
  { table: "uscis_receipts", rows: RECEIPT_ROWS },
]);
makeIndex(lca, [{ table: "lca_search", rows: [...LCA_ROWS, ...rowsOf("lca_search")] }]);
makeSortIndexes(main, "case_search");
makeSortIndexes(main, "uscis_receipts");
makeSortIndexes(lca, "lca_search");
// The builder's slug indexes (scripts/build_case_index.py), which the withheld rows are counted through.
for (const [db, t] of [[main, "case_search"], [lca, "lca_search"]] as const) {
  db.exec(`CREATE INDEX ${t}_emp_filed ON ${t} (employer_slug, filed_on) WHERE employer_slug IS NOT NULL`);
  db.exec(`CREATE INDEX ${t}_firm_decided ON ${t} (firm_slug, decided_on) WHERE firm_slug IS NOT NULL`);
}
main.exec("CREATE TABLE ingest_runs (script TEXT, status TEXT, finished_at INTEGER)");
main.exec(
  "CREATE TABLE pwd_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, is_final INTEGER, " +
    "employer_name TEXT, employer_slug TEXT, job_title TEXT, visa_type TEXT, submitted_date TEXT, first_seen_at TEXT, last_checked_at TEXT)",
);

// The masker is built from the lists set when each statement runs, so one module load serves both lists.
vi.mock("@/lib/db/client", async () => {
  const { makeMasker, parseWithheldEnv } = await import("@convex/lib/withheldNames");
  return {
    rows: vi.fn(async (sql: string, args: unknown[] = [], opts: { withheld?: "mask" | "drop" } = {}) => {
      const masker = makeMasker(parseWithheldEnv(process.env));
      const prepared = masker.prepare(sql, args);
      const db = searchFallback(prepared.sql) === "lca" ? lca : main;
      const raw = db.prepare(prepared.sql).all(...(prepared.args as never[])) as Record<string, unknown>[];
      return masker.maskIndexed(raw, prepared.ctx, { drop: opts.withheld === "drop" }).rows;
    }),
  };
});

afterAll(() => {
  main.close();
  lca.close();
  delete process.env.WITHHELD_EMPLOYERS;
  delete process.env.WITHHELD_FIRMS;
});

type Listed = { caseNumber: string; employer: string | null; firm: string | null };

/** The route as it loads under these lists: the read layer's lists (HIDDEN) are read when the modules load. */
async function searchUnder(lists: Record<string, string>) {
  process.env.WITHHELD_EMPLOYERS = lists.WITHHELD_EMPLOYERS;
  process.env.WITHHELD_FIRMS = lists.WITHHELD_FIRMS;
  vi.resetModules();
  const { GET } = await import("../route");
  const { clearSearchAnswers } = await import("@/lib/search/answerCache");
const { resetListPagingForTests } = await import("@/lib/net/deepPaging");
  resetListPagingForTests();
  clearSearchAnswers();
  return async (qs: string) => {
    const res = await GET(new Request(`https://permtracker.app/api/search?${qs}&per=100`, { headers: { "x-real-ip": "203.0.113.9" } }));
    expect(res.status).toBe(200);
    return (await res.json()) as { rows: Listed[]; total: number };
  };
}

describe("a withheld name under a spelling only the masker knew", () => {
  beforeEach(() => {
    vi.stubEnv("SEARCH_API", "on");
  });

  it("before the refresh: a search by its words counts rows it never shows", async () => {
    const ask = await searchUnder(FX.settings);
    // Four rows print the firm under looser spellings, and one names another firm (shown).
    const firm = await ask("q=harrowgate");
    expect(firm.rows.map((r) => r.firm)).toEqual(["Harrowgate Lumen Law Firm"]);
    expect(firm.total).toBe(5);
    expect((await ask("q=vantreight")).total).toBe(1);
    expect((await ask("q=vantreight")).rows).toEqual([]);
  });

  it("after it: every count holds only the rows shown, and a name the masker leaves alone stays", async () => {
    const ask = await searchUnder(FX.refreshed);
    for (const [words, shown] of [
      ["harrowgate", "Harrowgate Lumen Law Firm"],
      ["pellucid", "Pellucid Orchard Supply LLC"],
      ["vantreight", null],
    ] as const) {
      for (const qs of [`q=${words}`, `programs=perm,pwd,h2a&q=${words}`, `programs=lca&q=${words}`]) {
        const got = await ask(qs);
        expect(got.total, qs).toBe(got.rows.length);
        for (const r of got.rows) expect([r.firm, r.employer], qs).toContain(shown);
      }
      expect((await ask(`q=${words}`)).total, words).toBe(shown ? 1 : 0);
    }
  });
});
