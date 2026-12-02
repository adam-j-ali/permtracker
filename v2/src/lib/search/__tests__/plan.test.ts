import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { planFacets, planList, planSeries, tablesFor } from "../plan";
import { EMPTY_QUERY, type SearchQuery } from "../query";
import { makeIndex, ROWS } from "./fixture";

/**
 * The planner against a real SQLite table built to the index contract (SEARCH-DESIGN-2026-12-01.md, "The index
 * contract"), with its words table linked by rowid. Ten cases cover the overlaps: a case in DOL's file and live, one
 * only live, an older three-part number from the history, a seasonal case with its job posting, a USCIS sample
 * receipt, and a people's report with no DOL number.
 */

let db: DatabaseSync;

beforeAll(() => {
  db = new DatabaseSync(":memory:");
  makeIndex(db, [{ table: "case_search", rows: ROWS }]);
});

afterAll(() => db.close());

const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, ...over });
const short = (n: string) => (n.startsWith("report:") ? n : n.slice(-2));

function run(query: SearchQuery): { numbers: string[]; total: number; refused: string[] } {
  const plan = planList(query, "case_search");
  const rows = db.prepare(plan.sql).all(...plan.args) as { case_number: string }[];
  const total = (db.prepare(plan.countSql).get(...plan.countArgs) as { n: number }).n;
  return { numbers: rows.map((r) => short(r.case_number)), total, refused: plan.refused };
}

describe("planList", () => {
  it("with nothing asked, lists every case newest filing first", () => {
    const { numbers, total } = run(q({}));
    expect(total).toBe(10);
    // The first "01" is the sample receipt (filed Apr 3), the second the PERM case (Feb 14).
    expect(numbers).toEqual(["09", "10", "03", "02", "01", "05", "04", "01", "report:42", "41"]);
  });

  it("certified cases filed from April 2026 on, with no employer needed (the owner's own example)", () => {
    const { numbers } = run(q({ programs: ["perm"], groups: ["approved"], filedFrom: "2026-04-01" }));
    expect(numbers).toEqual(["10"]);
  });

  it("any filter alone and together: programs and a state", () => {
    expect(run(q({ programs: ["perm", "pwd"], state: "CA" })).numbers.sort()).toEqual(["01", "02", "04", "10"]);
  });

  it("a range takes its first and last day whole, and nothing after", () => {
    expect(run(q({ filedFrom: "2026-04-10", filedTo: "2026-04-10" })).numbers).toEqual(["02"]);
    // Through a whole month: March's last day counts, April's first doesn't.
    expect(run(q({ filedFrom: "2026-03-01", filedTo: "2026-03-31", programs: ["h2a", "pwd"] })).numbers).toEqual(["05"]);
  });

  it("decided in a month", () => {
    expect(run(q({ decidedFrom: "2026-11-01", decidedTo: "2026-11-30" })).numbers.sort()).toEqual(["03", "10"]);
  });

  it("one status in the agency's words, alone or with its program", () => {
    expect(run(q({ status: "ANALYST REVIEW" })).numbers).toEqual(["02"]);
    expect(run(q({ programs: ["perm"], status: "DENIED" })).numbers).toEqual(["03"]);
    expect(run(q({ programs: ["pwd"], status: "DENIED" })).total).toBe(0);
  });

  it("a wage floor", () => {
    expect(run(q({ wageMin: 100000 })).numbers.sort()).toEqual(["01", "04", "10", "41"]);
  });

  it("an employer and a law firm by their pages", () => {
    expect(run(q({ employer: "acme-corp" })).numbers.sort()).toEqual(["01", "02", "04", "09"]);
    expect(run(q({ firm: "fragomen" })).numbers).toEqual(["01"]);
  });

  it("by source: cases one source holds, or any of several", () => {
    expect(run(q({ sources: ["history"] })).numbers).toEqual(["41"]);
    expect(run(q({ sources: ["posting", "report"] })).numbers.sort()).toEqual(["05", "report:42"]);
  });

  it("words find employers, job titles and firms, every word required", () => {
    expect(run(q({ text: "acme" })).numbers.sort()).toEqual(["01", "02", "04", "09"]);
    expect(run(q({ text: "acme software" })).numbers.sort()).toEqual(["01", "04"]);
    expect(run(q({ text: "Softw" })).numbers.sort()).toEqual(["01", "04"]);
  });

  it("a case number or a receipt goes straight to that case", () => {
    const plan = planList(q({ text: "g-100-26045-000001" }), "case_search");
    expect(plan.direct).toEqual({ caseNumber: "G-100-26045-000001", kind: "dol" });
    expect(run(q({ text: "G-100-26045-000001" })).numbers).toEqual(["01"]);
    expect(planList(q({ text: " ioe0000000001 " }), "case_search").direct).toEqual({ caseNumber: "IOE0000000001", kind: "receipt" });
    expect(run(q({ text: "ioe0000000001" })).numbers).toEqual(["01"]);
  });

  it("quotes and operators in the words never reach SQL or the word search as syntax", () => {
    expect(() => run(q({ text: `acme" OR 1=1 --` }))).not.toThrow();
    expect(() => run(q({ text: "NEAR(acme beta) AND *" }))).not.toThrow();
    expect(run(q({ text: `acme"` })).numbers.sort()).toEqual(["01", "02", "04", "09"]);
  });

  it("words with nothing searchable in them are set aside in words, and the rest still searches", () => {
    const { total, refused } = run(q({ text: "!!! ---" }));
    expect(total).toBe(10);
    expect(refused.join(" ")).toMatch(/words/);
  });

  it("sorts by wage with the unknown wages last", () => {
    expect(run(q({ sort: "wage-desc" })).numbers.slice(0, 6)).toEqual(["10", "01", "04", "41", "03", "05"]);
  });

  it("sorts by decision with the undecided last, either way", () => {
    // Undecided: PERM 02 and the sample receipt (ending 01). Ties on a day go by case number.
    expect(run(q({ sort: "decided-asc" })).numbers).toEqual(["41", "05", "report:42", "09", "04", "01", "03", "10", "02", "01"]);
    expect(run(q({ sort: "decided-desc" })).numbers).toEqual(["10", "03", "01", "04", "09", "report:42", "05", "41", "01", "02"]);
  });

  it("sorts by days to a decision, quickest first, the undecided last", () => {
    // 09: 13 days, 05: 21, 04: 163, the report: 182, 01: 208, 10: 214, 03: 223, 41: 231.
    expect(run(q({ sort: "days-asc" })).numbers.slice(0, 8)).toEqual(["09", "05", "04", "report:42", "01", "10", "03", "41"]);
  });

  it("pages through the same order, and counts every match whatever the page", () => {
    const page2 = run(q({ per: 2, page: 2 }));
    expect(page2.numbers).toEqual(["03", "02"]);
    expect(page2.total).toBe(10);
    expect(run(q({ per: 2, page: 50 })).numbers).toEqual([]);
  });

  it("says in words when a filter can't match a case still waiting, and still runs", () => {
    const { numbers, refused } = run(q({ groups: ["waiting"], wageMin: 50000 }));
    expect(numbers).toEqual([]);
    expect(refused.join(" ")).toMatch(/wage/);
    const sorted = run(q({ groups: ["waiting"], sort: "decided-desc" }));
    expect(sorted.refused.join(" ")).toMatch(/decided/);
    expect(sorted.numbers.length).toBe(2);
  });
});

describe("tablesFor", () => {
  it("reads LCAs from their own database and everything else from the main one", () => {
    expect(tablesFor(q({}))).toEqual(["case_search", "lca_search"]);
    expect(tablesFor(q({ programs: ["perm"] }))).toEqual(["case_search"]);
    expect(tablesFor(q({ programs: ["lca"] }))).toEqual(["lca_search"]);
    expect(tablesFor(q({ programs: ["lca", "pwd"] }))).toEqual(["case_search", "lca_search"]);
  });

  it("reads the same plan from either table", () => {
    const plan = planList(q({ programs: ["lca"], state: "CA", text: "acme" }), "lca_search");
    expect(plan.sql).toMatch(/FROM lca_search/);
    expect(plan.sql).toMatch(/lca_search_text/);
    expect(() => db.prepare(plan.sql)).not.toThrow();
  });
});

describe("planSeries", () => {
  it("counts each period's cases by status group, by the filing date or the decision date", () => {
    const filed = planSeries(q({ programs: ["perm"], filedFrom: "2026-01-01", filedTo: "2026-12-31" }), "month", "filed", "case_search");
    const rows = db.prepare(filed.sql).all(...filed.args) as { start: string; status_group: string; n: number }[];
    expect(rows).toEqual([
      { start: "2026-02-01", status_group: "approved", n: 1 },
      { start: "2026-04-01", status_group: "approved", n: 1 },
      { start: "2026-04-01", status_group: "denied", n: 1 },
      { start: "2026-04-01", status_group: "waiting", n: 1 },
      { start: "2026-07-01", status_group: "withdrawn", n: 1 },
    ]);
    const decided = planSeries(q({ programs: ["perm"] }), "fy", "decided", "case_search");
    const byFy = db.prepare(decided.sql).all(...decided.args) as { start: string; status_group: string; n: number }[];
    // FY2024 holds the old case; FY2026 one approval and one withdrawal; FY2027 the two November decisions.
    expect(byFy.map((r) => `${r.start} ${r.status_group} ${r.n}`)).toEqual([
      "2023-10-01 approved 1",
      "2025-10-01 approved 1",
      "2025-10-01 withdrawn 1",
      "2026-10-01 approved 1",
      "2026-10-01 denied 1",
    ]);
  });
});

describe("planFacets", () => {
  it("counts each value of a filter within every other filter, leaving out the filter's own choice", () => {
    const plan = planFacets(q({ state: "CA", groups: ["approved"] }), "status_group", "case_search");
    const rows = db.prepare(plan.sql).all(...plan.args) as { value: string; n: number }[];
    expect(Object.fromEntries(rows.map((r) => [r.value, r.n]))).toEqual({ approved: 3, waiting: 1 });
  });

  it("only counts a known field", () => {
    expect(() => planFacets(q({}), "case_number; DROP" as never, "case_search")).toThrow();
  });
});
