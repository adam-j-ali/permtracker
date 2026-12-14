import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { searchFallback } from "@/lib/db/lcaRoute";
import { LCA_ROWS, makeIndex, makeSortIndexes, RECEIPT_ROWS, ROWS, type Row } from "@/lib/search/__tests__/fixture";
import { planList } from "@/lib/search/plan";
import { EMPTY_QUERY, type Sort } from "@/lib/search/query";

/**
 * A list sorted by an employer's or a law firm's name, with one withheld at its owner's request: the read masks the
 * name, and where the masked row sits must say nothing of the real one. Read through the site's own masking (the
 * client mocked to SQLite, src/lib/db/client.ts readRows's two steps), whole from the route down.
 */

// A made-up employer and a made-up firm, withheld (never real names). Read when the privacy module loads, so set
// before the route is imported.
process.env.WITHHELD_EMPLOYERS = "jane-q-example|Jane Q Example|Private household employer|G-100-25001-000001|1||";
process.env.WITHHELD_FIRMS = "quill-law|Quill Law|Law firm||2||";

const at = (n: number) => `G-100-26300-0000${n}`;
/**
 * The withheld employer by its slug, under a spelling only the masker's looser rule knows, and by a case number its
 * entry lists (whatever that case prints): each real name sorts just before Old Co, its label after it. The withheld
 * firm by its slug and under a looser spelling: its name sorts between Mid Law and Zed Law, its label between Fragomen
 * and Mid Law. The looser spellings get past the statement's own test, and the read drops them (plan.ts
 * withheldOutOfOrder).
 */
const EXTRA: Row[] = [
  { program: "perm", case_number: at(21), status_group: "approved", filed_on: "2026-05-01", employer: "Jane Q Example", employer_slug: "jane-q-example", firm: "Mid Law", firm_slug: "mid-law", sources: "file" },
  { program: "perm", case_number: at(22), status_group: "approved", filed_on: "2026-05-02", employer: "JANE Q. EXAMPLE, INC.", sources: "file" },
  { program: "perm", case_number: "G-100-25001-000001", status_group: "approved", filed_on: "2025-01-01", employer: "Household Employer J", sources: "file" },
  { program: "perm", case_number: at(31), status_group: "approved", filed_on: "2026-05-03", employer: "Acme Corp", employer_slug: "acme-corp", firm: "Quill Law", firm_slug: "quill-law", sources: "file" },
  { program: "perm", case_number: at(34), status_group: "approved", filed_on: "2026-05-06", employer: "Gamma Inc", employer_slug: "gamma-inc", firm: "QUILL LAW, LLP", sources: "file" },
  { program: "perm", case_number: at(32), status_group: "approved", filed_on: "2026-05-04", employer: "Beta LLC", employer_slug: "beta-llc", firm: "Zed Law", firm_slug: "zed-law", sources: "file" },
  { program: "perm", case_number: at(33), status_group: "approved", filed_on: "2026-05-05", employer: "Old Co", employer_slug: "old-co", firm: "Baker Law", firm_slug: "baker-law", sources: "file" },
];
const WITHHELD = ["G-100-25001-000001", at(21), at(22)];

const main = new DatabaseSync(":memory:");
const lca = new DatabaseSync(":memory:");
makeIndex(main, [
  { table: "case_search", rows: [...ROWS, ...EXTRA] },
  { table: "uscis_search", rows: RECEIPT_ROWS },
]);
makeIndex(lca, [{ table: "lca_search", rows: LCA_ROWS }]);
makeSortIndexes(main, "case_search");
makeSortIndexes(main, "uscis_search");
makeSortIndexes(lca, "lca_search");
main.exec("CREATE TABLE ingest_runs (script TEXT, status TEXT, finished_at INTEGER)");
main.exec(
  "CREATE TABLE pwd_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, is_final INTEGER, " +
    "employer_name TEXT, employer_slug TEXT, job_title TEXT, visa_type TEXT, submitted_date TEXT, first_seen_at TEXT, last_checked_at TEXT)",
);

vi.mock("@/lib/db/client", async () => {
  const { maskRowsIndexed, prepareStatement } = await import("@/lib/privacy/withheld");
  return {
    rows: vi.fn(async (sql: string, args: unknown[] = [], opts: { withheld?: "mask" | "drop" } = {}) => {
      const prepared = prepareStatement(sql, args);
      const db = searchFallback(prepared.sql) === "lca" ? lca : main;
      const raw = db.prepare(prepared.sql).all(...(prepared.args as never[])) as Record<string, unknown>[];
      return maskRowsIndexed(raw, prepared.ctx, { drop: opts.withheld === "drop" }).rows;
    }),
  };
});

const { GET } = await import("../route");
const { resetListPagingForTests } = await import("@/lib/net/deepPaging");
const { HIDDEN } = await import("@/lib/db/records");

afterAll(() => {
  main.close();
  lca.close();
  delete process.env.WITHHELD_EMPLOYERS;
  delete process.env.WITHHELD_FIRMS;
});

type Listed = { caseNumber: string; employer: string | null; firm: string | null };
const list = async (qs: string) => {
  const res = await GET(new Request(`https://permtracker.app/api/search?${qs}&per=100`, { headers: { "x-real-ip": "203.0.113.9" } }));
  expect(res.status).toBe(200);
  return (await res.json()) as { rows: Listed[]; total: number };
};

/** The names a list shows, in order, with nothing between `a` and `b` when they're neighbours. */
const neighbours = (names: (string | null)[], a: string, b: string) => {
  const i = names.lastIndexOf(a);
  return i >= 0 && names[i + 1] === b;
};

describe("a list sorted by a withheld name", () => {
  beforeEach(() => {
    vi.stubEnv("SEARCH_API", "on");
    resetListPagingForTests();
  });

  it("masks the withheld rows in any other order, so the fixture really withholds them", async () => {
    const got = await list("programs=perm&sort=filed-desc");
    const shown = got.rows.filter((r) => WITHHELD.includes(r.caseNumber)).map((r) => r.employer);
    expect(shown).toEqual(["Private household employer 1", "Private household employer 1", "Private household employer 1"]);
    expect(got.rows.find((r) => r.caseNumber === at(31))?.firm).toBe("Law firm 2");
    expect(got.rows.find((r) => r.caseNumber === at(34))?.firm).toBe("Law firm 2");
  });

  // PERM's own list, and every table's merged (Green Farms is a seasonal employer's).
  for (const [programs, before] of [["programs=perm", "Gamma Inc"], ["", "Green Farms"]] as const) {
    it(`never seats a withheld employer between its real name's neighbours, A to Z or Z to A (${programs || "every table"})`, async () => {
      const asc = await list(`${programs}&sort=employer-asc`);
      const desc = await list(`${programs}&sort=employer-desc`);
      expect(neighbours(asc.rows.map((r) => r.employer), before, "Old Co")).toBe(true);
      expect(neighbours(desc.rows.map((r) => r.employer), "Old Co", before)).toBe(true);
      for (const got of [asc, desc]) expect(got.rows.some((r) => WITHHELD.includes(r.caseNumber))).toBe(false);
      // The count keeps them, as every other order lists them.
      expect(asc.total).toBe((await list(`${programs}&sort=filed-desc`)).total);
    });

    it(`never seats a withheld law firm between its real name's neighbours, and keeps a row whose employer alone is withheld (${programs || "every table"})`, async () => {
      const asc = await list(`${programs}&sort=firm-asc`);
      const desc = await list(`${programs}&sort=firm-desc`);
      expect(neighbours(asc.rows.map((r) => r.firm), "Mid Law", "Zed Law")).toBe(true);
      expect(neighbours(desc.rows.map((r) => r.firm), "Zed Law", "Mid Law")).toBe(true);
      for (const got of [asc, desc]) expect(got.rows.some((r) => r.firm === "Law firm 2")).toBe(false);
      // Sorted by the firm, the withheld employer's row sits by its firm's name, the employer masked.
      expect(asc.rows.find((r) => r.caseNumber === at(21))).toMatchObject({ employer: "Private household employer 1", firm: "Mid Law" });
    });
  }

  it("leaves them out of the sort's index walk too, which still reads the index in order", () => {
    for (const sort of ["employer-asc", "employer-desc"] as Sort[]) {
      const plan = planList({ ...EMPTY_QUERY, programs: ["perm"], sort, per: 100 }, "case_search", false, false, false, true, HIDDEN);
      const got = main.prepare(plan.sql).all(...plan.args) as { case_number: string; employer: string | null }[];
      // Left out by the slug, the spelling and the case number; the looser spelling only the masker knows is the read's
      // to drop (the route's tests above).
      const numbers = got.map((r) => r.case_number);
      expect(numbers).not.toContain(at(21));
      expect(numbers).not.toContain("G-100-25001-000001");
      expect(numbers).toContain(at(22));
      const names = got.filter((r) => r.case_number !== at(22)).map((r) => r.employer);
      expect(sort === "employer-asc" ? neighbours(names, "Gamma Inc", "Old Co") : neighbours(names, "Old Co", "Gamma Inc")).toBe(true);
      const shown = main.prepare(`EXPLAIN QUERY PLAN ${plan.sql}`).all(...plan.args).map((r) => String((r as { detail: string }).detail));
      expect(shown.join(" | ")).toContain("case_search_sort_employer");
    }
  });
});
