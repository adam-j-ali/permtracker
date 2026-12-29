import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { searchFallback } from "@/lib/db/lcaRoute";
import { LCA_ROWS, makeIndex, makeSortIndexes, RECEIPT_ROWS, ROWS, type Row } from "@/lib/search/__tests__/fixture";
import { planList } from "@/lib/search/plan";
import { EMPTY_QUERY, type Sort } from "@/lib/search/query";

/**
 * A name withheld at its owner's request is masked by the read and its row kept, except where the row itself would
 * say something of the name: found by words or a first letter, or placed by a sort on that name. There every
 * statement leaves it out, rows and counts alike. Read through the site's own masking (the client mocked to SQLite,
 * src/lib/db/client.ts readRows's two steps), whole from the route down.
 */

// A made-up employer and a made-up firm, withheld (never real names). Read when the privacy module loads, so set
// before the route is imported.
process.env.WITHHELD_EMPLOYERS = "jane-q-example|Jane Q Example|Private household employer|G-100-25001-000001|1||";
process.env.WITHHELD_FIRMS = "quill-law|Quill Law|Law firm||2||";

const at = (n: number) => `G-100-26300-0000${n}`;
/**
 * The withheld employer by its slug and by a case number its entry lists (whatever that case prints): each real name
 * sorts between the last G and Juno Foods, its label after Old Co. The withheld firm by its slug and under a looser
 * spelling only the masker knows, which the read drops: its name sorts between Mid Law and Zed Law, its label between
 * Fragomen and Mid Law.
 */
const EXTRA: Row[] = [
  { program: "perm", case_number: at(21), status_group: "approved", filed_on: "2026-05-01", employer: "Jane Q Example", employer_slug: "jane-q-example", firm: "Mid Law", firm_slug: "mid-law", sources: "file" },
  { program: "perm", case_number: "G-100-25001-000001", status_group: "approved", filed_on: "2025-01-01", employer: "Household Employer J", sources: "file" },
  { program: "perm", case_number: at(31), status_group: "approved", filed_on: "2026-05-03", employer: "Acme Corp", employer_slug: "acme-corp", firm: "Quill Law", firm_slug: "quill-law", sources: "file" },
  { program: "perm", case_number: at(34), status_group: "approved", filed_on: "2026-05-06", employer: "Gamma Inc", employer_slug: "gamma-inc", firm: "QUILL LAW, LLP", sources: "file" },
  { program: "perm", case_number: at(32), status_group: "approved", filed_on: "2026-05-04", employer: "Beta LLC", employer_slug: "beta-llc", firm: "Zed Law", firm_slug: "zed-law", sources: "file" },
  { program: "perm", case_number: at(33), status_group: "approved", filed_on: "2026-05-05", employer: "Old Co", employer_slug: "old-co", firm: "Baker Law", firm_slug: "baker-law", sources: "file" },
  { program: "perm", case_number: at(35), status_group: "approved", filed_on: "2026-05-07", employer: "Juno Foods", employer_slug: "juno-foods", sources: "file" },
];
const WITHHELD = ["G-100-25001-000001", at(21)];
const LABEL = "Private household employer 1";

const main = new DatabaseSync(":memory:");
const lca = new DatabaseSync(":memory:");
makeIndex(main, [
  { table: "case_search", rows: [...ROWS, ...EXTRA] },
  { table: "uscis_receipts", rows: RECEIPT_ROWS },
]);
makeIndex(lca, [{ table: "lca_search", rows: LCA_ROWS }]);
makeSortIndexes(main, "case_search");
makeSortIndexes(main, "uscis_receipts");
makeSortIndexes(lca, "lca_search");
// The builder's slug indexes (scripts/build_case_index.py), which the withheld rows are counted through.
main.exec("CREATE INDEX case_search_emp_filed ON case_search (employer_slug, filed_on) WHERE employer_slug IS NOT NULL");
main.exec("CREATE INDEX case_search_firm_decided ON case_search (firm_slug, decided_on) WHERE firm_slug IS NOT NULL");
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
const { clearSearchAnswers } = await import("@/lib/search/answerCache");
const { resetListPagingForTests } = await import("@/lib/net/deepPaging");
const { HIDDEN } = await import("@/lib/db/records");

afterAll(() => {
  main.close();
  lca.close();
  delete process.env.WITHHELD_EMPLOYERS;
  delete process.env.WITHHELD_FIRMS;
});

const ask = async (qs: string) => {
  const res = await GET(new Request(`https://permtracker.app/api/search?${qs}`, { headers: { "x-real-ip": "203.0.113.9" } }));
  expect(res.status).toBe(200);
  return (await res.json()) as Record<string, unknown>;
};
type Listed = { caseNumber: string; employer: string | null; firm: string | null };
const list = async (qs: string) => (await ask(`${qs}&per=100`)) as { rows: Listed[]; total: number };
/** Every count a view's bars, chips and comparison give, added up. */
const barsTotal = async (qs: string) => {
  const { points } = (await ask(`view=series&grain=month&${qs}`)) as { points: { total: number }[] };
  return points.reduce((s, p) => s + p.total, 0);
};
const chipsTotal = async (qs: string) => {
  const { values } = (await ask(`view=facets&field=status_group&${qs}`)) as { values: { n: number }[] };
  return values.reduce((s, v) => s + v.n, 0);
};
const compared = async (qs: string) => {
  const got = (await ask(`view=compare&preset=previous&grain=month&focus=2026-05&${qs}`)) as { base: { total: number } };
  return got.base.total;
};

/** The names a list shows, in order, with nothing between `a` and `b` when they're neighbours. */
const neighbours = (names: (string | null)[], a: string, b: string) => {
  const i = names.lastIndexOf(a);
  return i >= 0 && names[i + 1] === b;
};

describe("a withheld name in the master search", () => {
  beforeEach(() => {
    vi.stubEnv("SEARCH_API", "on");
    resetListPagingForTests();
    clearSearchAnswers();
  });

  it("keeps its rows masked in a view with no words, no first letter and no sort on the name", async () => {
    const got = await list("programs=perm&sort=filed-desc");
    expect(got.rows.filter((r) => WITHHELD.includes(r.caseNumber)).map((r) => r.employer)).toEqual([LABEL, LABEL]);
    expect(got.rows.find((r) => r.caseNumber === at(31))?.firm).toBe("Law firm 2");
    expect(got.rows.find((r) => r.caseNumber === at(34))?.firm).toBe("Law firm 2");
    expect(await barsTotal("programs=perm&filed=2026-05")).toBe(6);
    expect(await compared("programs=perm")).toBe(6);
    // The same views count an employer anyone may see, by its words.
    for (const qs of ["programs=perm&q=juno", "q=juno"]) expect((await list(qs)).total, qs).toBe(1);
    expect(await barsTotal("programs=perm&q=juno")).toBe(1);
    expect(await chipsTotal("programs=perm&q=juno")).toBe(1);
    expect(await compared("programs=perm&q=juno")).toBe(1);
  });

  it("finds nothing of it by a part of its name or its words reordered, in the rows, the count, the bars, the chips or a comparison", async () => {
    for (const words of ["jane", "jan", "example jane", "q example"]) {
      const qs = `programs=perm&q=${encodeURIComponent(words)}`;
      const got = await list(qs);
      expect(got.rows.map((r) => r.employer), words).toEqual([]);
      expect(got.total, words).toBe(0);
      expect(await barsTotal(qs), words).toBe(0);
      expect(await chipsTotal(qs), words).toBe(0);
      expect(await compared(qs), words).toBe(0);
      // The words alone, every table, counted from the words table.
      expect((await list(`q=${encodeURIComponent(words)}`)).total, words).toBe(0);
    }
  });

  it("lists none of it under its first letter, a case it lists by number included, and counts only the others", async () => {
    const j = await list("programs=perm&letter=J");
    expect(j.rows.map((r) => r.employer)).toEqual(["Juno Foods"]);
    expect(j.total).toBe(1);
    expect(await barsTotal("programs=perm&letter=J")).toBe(1);
    expect(await chipsTotal("programs=perm&letter=J")).toBe(1);
    // The case its entry lists prints another name, under H: left out there too.
    const h = await list("programs=perm&letter=H");
    expect(h.rows).toEqual([]);
    expect(h.total).toBe(0);
  });

  // PERM's own list, and every table's merged (Green Farms is a seasonal employer's).
  for (const [programs, before] of [["programs=perm", "Gamma Inc"], ["", "Green Farms"]] as const) {
    it(`never seats a withheld employer between its real name's neighbours, A to Z or Z to A, and counts what it lists (${programs || "every table"})`, async () => {
      const asc = await list(`${programs}&sort=employer-asc`);
      const desc = await list(`${programs}&sort=employer-desc`);
      expect(neighbours(asc.rows.map((r) => r.employer), before, "Juno Foods")).toBe(true);
      expect(neighbours(desc.rows.map((r) => r.employer), "Juno Foods", before)).toBe(true);
      for (const got of [asc, desc]) {
        expect(got.rows.some((r) => WITHHELD.includes(r.caseNumber))).toBe(false);
        expect(got.total).toBe(got.rows.length);
      }
      expect((await list(`${programs}&sort=filed-desc`)).total - asc.total).toBe(WITHHELD.length);
    });

    it(`never seats a withheld law firm between its real name's neighbours, and keeps a row whose employer alone is withheld (${programs || "every table"})`, async () => {
      const asc = await list(`${programs}&sort=firm-asc`);
      const desc = await list(`${programs}&sort=firm-desc`);
      expect(neighbours(asc.rows.map((r) => r.firm), "Mid Law", "Zed Law")).toBe(true);
      expect(neighbours(desc.rows.map((r) => r.firm), "Zed Law", "Mid Law")).toBe(true);
      for (const got of [asc, desc]) expect(got.rows.some((r) => r.firm === "Law firm 2")).toBe(false);
      // Sorted by the firm, the withheld employer's row sits by its firm's name, the employer masked.
      expect(asc.rows.find((r) => r.caseNumber === at(21))).toMatchObject({ employer: LABEL, firm: "Mid Law" });
    });
  }

  const shown = (sql: string, args: (string | number)[]) =>
    main.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((r) => String((r as { detail: string }).detail)).join(" | ");

  it("leaves them out of the sort's index walk too, which still reads the index in order", () => {
    for (const sort of ["employer-asc", "employer-desc"] as Sort[]) {
      const q = { ...EMPTY_QUERY, programs: ["perm" as const], sort, per: 100, withheld: HIDDEN };
      const plan = planList(q, "case_search", false, false, false, true);
      const got = main.prepare(plan.sql).all(...plan.args) as { case_number: string; employer: string | null }[];
      const numbers = got.map((r) => r.case_number);
      for (const n of WITHHELD) expect(numbers).not.toContain(n);
      const names = got.map((r) => r.employer);
      expect(sort === "employer-asc" ? neighbours(names, "Gamma Inc", "Juno Foods") : neighbours(names, "Juno Foods", "Gamma Inc")).toBe(true);
      expect(Number((main.prepare(plan.countSql).get(...plan.countArgs) as { n: number }).n)).toBe(got.length);
      expect(shown(plan.sql, plan.args)).toContain("case_search_sort_employer");
    }
  });

  it("counts the cases and the words from their own tables still, the withheld rows taken off through their own indexes", () => {
    const sorted = planList({ ...EMPTY_QUERY, programs: ["perm"], sort: "employer-asc", withheld: HIDDEN }, "case_search");
    const words = planList({ ...EMPTY_QUERY, text: "jane", withheld: HIDDEN }, "case_search");
    expect(sorted.countSql).toContain("case_search_counts");
    expect(words.countSql).toContain("case_search_text");
    for (const plan of [sorted, words]) {
      const how = shown(plan.countSql, plan.countArgs);
      expect(how).not.toMatch(/\bSCAN case_search\b/);
      for (const index of ["emp_filed", "sort_employer", "sort_case"]) expect(how).toContain(`case_search_${index}`);
    }
    expect(shown(words.countSql, words.countArgs)).toContain("case_search_firm_decided");
  });
});
