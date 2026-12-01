import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { facetsOf, MERGED_PAGE_MAX, searchCases, seriesOf, type Reader } from "../engine";
import { planList, type IndexTable } from "../plan";
import { EMPTY_QUERY, SORTS, type SearchQuery } from "../query";
import { LCA_ROWS, makeIndex, ROWS } from "./fixture";

/**
 * The engine over two databases, the way the site has them (LCAs apart), checked against one database holding every
 * case: whatever the sort, filter or page, the merged answer is the one a single table gives.
 */

let main: DatabaseSync;
let lca: DatabaseSync;
let whole: DatabaseSync;
const reads: IndexTable[] = [];

beforeAll(() => {
  main = new DatabaseSync(":memory:");
  lca = new DatabaseSync(":memory:");
  whole = new DatabaseSync(":memory:");
  makeIndex(main, [{ table: "case_search", rows: ROWS }]);
  makeIndex(lca, [{ table: "lca_search", rows: LCA_ROWS }]);
  // The reference: every case in one table, so SQL alone gives the order the merge must match.
  makeIndex(whole, [{ table: "case_search", rows: [...ROWS, ...LCA_ROWS] }]);
});

afterAll(() => {
  main.close();
  lca.close();
  whole.close();
});

const split: Reader = async (sql, args, table) => {
  reads.push(table);
  return (table === "lca_search" ? lca : main).prepare(sql).all(...args) as Record<string, unknown>[];
};
/** The reference: the search's own plan run once on the one table holding every case. */
function inOneTable(asked: SearchQuery): string[] {
  const plan = planList(asked, "case_search");
  return (whole.prepare(plan.sql).all(...plan.args) as { case_number: string }[]).map((r) => r.case_number);
}

const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, ...over });
const numbers = (rows: { case_number: string }[]) => rows.map((r) => r.case_number);

describe("searchCases across the two databases", () => {
  it("gives the same rows in the same order as one table, for every sort and page", async () => {
    for (const sort of SORTS) {
      for (const page of [1, 2, 3, 5]) {
        const asked = q({ sort, page, per: 3 });
        const merged = await searchCases(asked, split);
        expect(numbers(merged.rows), `${sort} page ${page}`).toEqual(inOneTable(asked));
        expect(merged.total).toBe(12);
      }
    }
  });

  it("filters the same way in both databases", async () => {
    const asked = q({ state: "CA", sort: "wage-desc" });
    const merged = await searchCases(asked, split);
    expect(numbers(merged.rows)).toEqual([
      "G-100-26120-000010",
      "I-200-26100-000011",
      "G-100-26045-000001",
      "P-100-26050-000004",
      "G-100-26100-000002",
    ]);
    expect(merged.total).toBe(5);
  });

  it("reads only the LCA database for LCAs, and only the main one for the rest", async () => {
    reads.length = 0;
    await searchCases(q({ programs: ["lca"] }), split);
    expect([...new Set(reads)]).toEqual(["lca_search"]);
    reads.length = 0;
    await searchCases(q({ programs: ["perm", "pwd"] }), split);
    expect([...new Set(reads)]).toEqual(["case_search"]);
  });

  it("stops a search across both databases at its deepest page, and says so", async () => {
    const deep = await searchCases(q({ page: MERGED_PAGE_MAX + 5, per: 1 }), split);
    expect(deep.page).toBe(MERGED_PAGE_MAX);
    expect(deep.refused.join(" ")).toMatch(/pick a program/);
    // One program pages as deep as it likes.
    expect((await searchCases(q({ programs: ["perm"], page: MERGED_PAGE_MAX + 5, per: 1 }), split)).page).toBe(MERGED_PAGE_MAX + 5);
  });

  it("sends a case number straight to its case in whichever database holds it", async () => {
    const lcaHit = await searchCases(q({ text: "I-200-26100-000011" }), split);
    expect(lcaHit.direct).toEqual({ caseNumber: "I-200-26100-000011", kind: "dol" });
    expect(numbers(lcaHit.rows)).toEqual(["I-200-26100-000011"]);
  });

  it("an empty answer is a total of 0, not an error", async () => {
    const none = await searchCases(q({ employer: "nobody" }), split);
    expect(none.rows).toEqual([]);
    expect(none.total).toBe(0);
  });
});

describe("seriesOf", () => {
  it("fills every month of the range, zeros included, adds both databases and marks the month in progress", async () => {
    const points = await seriesOf(q({ filedFrom: "2026-02-01", filedTo: "2026-06-30" }), "month", "filed", split, "2026-06-15");
    expect(points.map((p) => [p.label, p.total, p.current])).toEqual([
      ["Feb 2026", 2, false],
      ["Mar 2026", 1, false],
      ["Apr 2026", 5, false],
      ["May 2026", 1, false],
      ["Jun 2026", 0, true],
    ]);
    // April: PERM 02 waiting, 03 denied, 10 approved, the sample receipt waiting, the LCA approved.
    expect(points[2]!.counts).toMatchObject({ approved: 2, denied: 1, waiting: 2 });
  });

  it("without a range, runs from the first period with cases to the last, never past today", async () => {
    const points = await seriesOf(q({ programs: ["perm"] }), "year", "decided", split, "2026-12-01");
    expect(points.map((p) => [p.label, p.total])).toEqual([
      ["2023", 1],
      ["2024", 0],
      ["2025", 0],
      ["2026", 4],
    ]);
  });

  it("is empty when nothing matches", async () => {
    expect(await seriesOf(q({ employer: "nobody" }), "month", "filed", split, "2026-12-01")).toEqual([]);
  });
});

describe("facetsOf", () => {
  it("adds each value's count from both databases, biggest first", async () => {
    const states = await facetsOf(q({}), "state", split);
    expect(states[0]).toEqual({ value: "CA", n: 5 });
    expect(states.find((s) => s.value === "WA")).toEqual({ value: "WA", n: 1 });
  });
});
