import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const indexes = new Map<string, Set<string>>();
vi.mock("@/lib/db/tableColumns", () => ({
  tableIndexes: async (table: string) => {
    const got = indexes.get(table);
    if (!got) throw new Error("no such table");
    return got;
  },
}));

const { letterIndexBuilt, withheldForBuiltIndexes } = await import("@/lib/search/withheldReady");

const HIDDEN = {
  employer: { slugs: ["example-co"], names: ["Example Co"], cases: ["A-000-00000-000000"] },
  attorney: { slugs: ["example-law"], names: ["Example Law"] },
};

describe("the withheld lists a case search uses", () => {
  beforeEach(() => indexes.clear());

  it("drop the name and case-number comparisons while the case index has no sort index for them, keeping slugs", async () => {
    indexes.set("case_search", new Set(["case_search_emp_filed"]));
    indexes.set("lca_search", new Set(["lca_search_emp_filed"]));
    const got = await withheldForBuiltIndexes(HIDDEN);
    expect(got.employer).toEqual({ slugs: ["example-co"], names: [], cases: [] });
    expect(got.attorney).toEqual({ slugs: ["example-law"], names: [] });
  });

  it("keep it once both tables hold the name's sort index", async () => {
    indexes.set("case_search", new Set(["case_search_sort_employer", "case_search_sort_firm", "case_search_sort_case"]));
    indexes.set("lca_search", new Set(["lca_search_sort_employer", "lca_search_sort_firm", "lca_search_sort_case"]));
    expect(await withheldForBuiltIndexes(HIDDEN)).toEqual(HIDDEN);
  });

  it("treat an index list it can't read as not built", async () => {
    expect((await withheldForBuiltIndexes(HIDDEN)).employer?.names).toEqual([]);
  });
});

describe("whether a first letter's count can read the employer's sort index", () => {
  beforeEach(() => indexes.clear());

  it("asks every DOL table the search reads, and only those", async () => {
    indexes.set("case_search", new Set(["case_search_sort_employer"]));
    indexes.set("lca_search", new Set(["lca_search_emp_filed"]));
    expect(await letterIndexBuilt(["case_search"])).toBe(true);
    expect(await letterIndexBuilt(["case_search", "lca_search"])).toBe(false);
    expect(await letterIndexBuilt(["case_search", "uscis_receipts"])).toBe(true);
  });

  it("takes an index list it can't read as not built", async () => {
    expect(await letterIndexBuilt(["case_search"])).toBe(false);
  });
});
