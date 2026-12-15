import { describe, expect, it } from "vitest";

import { askedAnything, type FinderAsk } from "@/lib/caseFinder";
import {
  FILTER_REFUSALS,
  INDEX_FOUND_MAX,
  INDEX_PROGRAMS,
  WAGE_MAX,
  askedWords,
  finderOrder,
  finderSearchQuery,
  fitsAsk,
  readFilters,
  readThroughIndex,
  type FinderFilters,
} from "@/lib/finderQuery";
import { EMPTY_QUERY, PER_MAX } from "@/lib/search/query";

/**
 * The finder's ask as one question to the case index: each field alone finds cases, any of them combine, the read is
 * one page of INDEX_FOUND_MAX through the index's own columns in the order of an index that leads with it, and a
 * filter the index can't lead with (a city) only narrows.
 */
const TODAY = "2026-12-14";
const ask = (over: Partial<FinderAsk> = {}): FinderAsk => ({ employer: "", title: "", firm: "", from: "", to: "", ...over });
const filters = (over: Partial<FinderAsk> = {}): FinderFilters => {
  const got = readFilters(ask(over), TODAY);
  if (!got.ok) throw new Error(got.message);
  return got.filters;
};

describe("which asks count", () => {
  it.each([
    ["a state", { state: "TX" }],
    ["a decision day", { decidedFrom: "2026-01-05" }],
    ["the last decision day alone", { decidedTo: "2026-01-05" }],
    ["a lowest wage", { wageMin: 100000 }],
    ["a highest wage", { wageMax: 0 }],
  ] as const)("%s alone is an ask", (_what, over) => {
    expect(askedAnything(ask(over))).toBe(true);
  });

  it("a city alone isn't an ask, and beside nothing else is refused in words", () => {
    expect(askedAnything(ask({ city: "Austin" }))).toBe(false);
    expect(readFilters(ask({ city: "Austin" }), TODAY)).toEqual({ ok: false, message: FILTER_REFUSALS.cityAlone });
  });

  it.each([
    ["a state", { state: "TX" }],
    ["an employer", { employer: "acme" }],
    ["a job title", { title: "engineer" }],
    ["a law firm", { firm: "smith" }],
  ] as const)("a city beside %s is read", (_what, over) => {
    expect(readFilters(ask({ city: "Austin", ...over }), TODAY)).toMatchObject({ ok: true, filters: { city: "Austin" } });
  });
});

describe("the filters, read before anything is", () => {
  it("leaves every filter empty, the order too, when none is given", () => {
    expect(filters()).toEqual({ state: null, city: null, decided: null, wageMin: null, wageMax: null, sort: null });
  });

  it("reads a state in any capitals as its two letters, and refuses anything else", () => {
    expect(filters({ state: " tx " }).state).toBe("TX");
    for (const state of ["T", "TEX", "T1"]) {
      expect(readFilters(ask({ state }), TODAY)).toEqual({ ok: false, message: FILTER_REFUSALS.state });
    }
  });

  it("refuses a city past its length or with other marks", () => {
    expect(readFilters(ask({ state: "TX", city: "a".repeat(61) }), TODAY)).toEqual({ ok: false, message: FILTER_REFUSALS.city });
    expect(readFilters(ask({ state: "TX", city: "Austin; DROP" }), TODAY)).toEqual({ ok: false, message: FILTER_REFUSALS.city });
    expect(filters({ state: "NY", city: "  St.  John's-Hill " }).city).toBe("St. John's-Hill");
  });

  it("reads decision days in either order, one alone as that day, and cuts the last at today", () => {
    expect(filters({ decidedFrom: "2026-03-01", decidedTo: "2026-01-01" }).decided).toEqual({ from: "2026-01-01", to: "2026-03-01" });
    expect(filters({ decidedTo: "2026-01-05" }).decided).toEqual({ from: "2026-01-05", to: "2026-01-05" });
    expect(filters({ decidedFrom: "2026-12-01", decidedTo: "2027-01-01" }).decided).toEqual({ from: "2026-12-01", to: TODAY });
  });

  it("refuses a decision day that isn't a real day, or hasn't come", () => {
    expect(readFilters(ask({ decidedFrom: "2026-02-30" }), TODAY)).toEqual({ ok: false, message: FILTER_REFUSALS.decided });
    expect(readFilters(ask({ decidedFrom: "2026-12-15" }), TODAY)).toEqual({ ok: false, message: FILTER_REFUSALS.decidedAhead });
  });

  it("reads a wage in either order as whole dollars, and refuses one past the bounds", () => {
    expect(filters({ wageMin: 150000.4, wageMax: 90000 })).toMatchObject({ wageMin: 90000, wageMax: 150000 });
    expect(filters({ wageMin: 0 })).toMatchObject({ wageMin: 0, wageMax: null });
    for (const w of [-1, WAGE_MAX + 1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(readFilters(ask({ wageMin: w }), TODAY)).toEqual({ ok: false, message: FILTER_REFUSALS.wage });
    }
  });

  it("takes every order a DOL case has, and refuses a receipt's or an unknown one", () => {
    expect(filters({ sort: "wage-desc" }).sort).toBe("wage-desc");
    for (const sort of ["form-asc", "moved-desc", "nope"]) {
      expect(readFilters(ask({ sort }), TODAY)).toEqual({ ok: false, message: FILTER_REFUSALS.sort });
    }
  });
});

describe("which asks the case index reads", () => {
  it("leaves a day-list kind with no filter to the window and name reads", () => {
    for (const p of ["perm", "pwd", "lca", "seasonal"] as const) expect(readThroughIndex(p, filters())).toBe(false);
  });

  it("reads each seasonal program alone through the index, filter or none", () => {
    for (const p of ["h2a", "h2b", "cw1"] as const) expect(readThroughIndex(p, filters())).toBe(true);
  });

  it.each([
    ["a state", { state: "CA" }],
    ["a city", { state: "CA", city: "Fresno" }],
    ["decision days", { decidedFrom: "2026-01-01" }],
    ["a wage", { wageMax: 80000 }],
    ["an order", { sort: "employer-asc" }],
  ] as const)("reads %s through the index", (_what, over) => {
    expect(readThroughIndex("perm", filters(over))).toBe(true);
  });
});

describe("the ask as the case index's query", () => {
  it("puts each filled box's words in, employer first, and none for a box under two letters", () => {
    expect(askedWords(ask({ employer: " Acme  Corp ", title: "engineer", firm: "smith" }))).toBe("Acme Corp engineer smith");
    expect(askedWords(ask({ employer: "a", title: "nurse" }))).toBe("nurse");
    expect(askedWords(ask())).toBeNull();
  });

  it.each([
    ["an employer", { employer: "Acme" }, { text: "Acme" }],
    ["a job title", { title: "nurse" }, { text: "nurse" }],
    ["a law firm", { firm: "Smith" }, { text: "Smith" }],
    ["a state", { state: "TX" }, { states: ["TX"], sort: "decided-desc" }],
    ["decision days", { decidedFrom: "2026-01-01", decidedTo: "2026-02-01" }, { decidedFrom: "2026-01-01", decidedTo: "2026-02-01", sort: "decided-desc" }],
    ["a lowest wage", { wageMin: 100000 }, { wageMin: 100000, sort: "wage-desc" }],
    ["a highest wage", { wageMax: 60000 }, { wageMax: 60000, sort: "wage-desc" }],
    ["an order", { sort: "decided-asc" }, { sort: "decided-asc" }],
  ] as const)("asks by %s alone, and nothing else", (_what, over, want) => {
    const q = finderSearchQuery("perm", ask(over), filters(over), null);
    expect(q).toEqual({ ...EMPTY_QUERY, programs: ["perm"], page: 1, per: INDEX_FOUND_MAX, ...want });
  });

  it("asks by filing days alone", () => {
    const q = finderSearchQuery("lca", ask(), filters(), { from: "2025-01-01", to: "2025-12-31" });
    expect(q).toEqual({ ...EMPTY_QUERY, programs: ["lca"], filedFrom: "2025-01-01", filedTo: "2025-12-31", page: 1, per: INDEX_FOUND_MAX });
  });

  it("reads in the order of an index that leads with what was asked, unless an order was asked", () => {
    const order = (over: Partial<FinderAsk>) => finderOrder(filters(over));
    expect(order({ employer: "acme" })).toBe("filed-desc");
    expect(order({ decidedFrom: "2026-01-01" })).toBe("decided-desc");
    expect(order({ state: "TX" })).toBe("decided-desc");
    expect(order({ state: "TX", city: "Austin", wageMin: 1 })).toBe("decided-desc");
    expect(order({ wageMin: 1 })).toBe("wage-desc");
    expect(order({ wageMin: 1, sort: "employer-asc" })).toBe("employer-asc");
  });

  it("combines every field into one question", () => {
    const over = { employer: "Acme", title: "engineer", firm: "Smith", state: "wa", city: "Seattle", decidedFrom: "2026-01-01", wageMin: 120000, wageMax: 200000, sort: "wage-desc" };
    const q = finderSearchQuery("pwd", ask(over), filters(over), { from: "2025-06-01", to: "2025-06-30" });
    expect(q).toMatchObject({
      text: "Acme engineer Smith",
      programs: ["pwd"],
      filedFrom: "2025-06-01",
      filedTo: "2025-06-30",
      decidedFrom: "2026-01-01",
      decidedTo: "2026-01-01",
      states: ["WA"],
      wageMin: 120000,
      wageMax: 200000,
      sort: "wage-desc",
    });
  });

  it("is bounded: one page of the master search's own limit, whatever was asked, and never a filter the index can't serve", () => {
    const q = finderSearchQuery("perm", ask({ employer: "Acme" }), filters({ employer: "Acme", state: "TX", city: "Austin" }), null);
    expect(INDEX_FOUND_MAX).toBe(PER_MAX);
    expect(q.page).toBe(1);
    expect(q.per).toBe(INDEX_FOUND_MAX);
    // A city is held to the rows afterwards: no column of the query carries it.
    expect(JSON.stringify(q)).not.toContain("Austin");
    expect(q.numbers).toBeNull();
  });

  it("names every DOL program the index holds, the three seasonal ones together or alone", () => {
    expect(INDEX_PROGRAMS).toEqual({
      perm: ["perm"], pwd: ["pwd"], lca: ["lca"], seasonal: ["h2a", "h2b", "cw1"], h2a: ["h2a"], h2b: ["h2b"], cw1: ["cw1"],
    });
    expect(finderSearchQuery("h2b", ask({ employer: "Acme" }), filters(), null).programs).toEqual(["h2b"]);
  });
});

describe("rows held to each box", () => {
  const row = { employer: "JP Morgan Chase & Co", job_title: "Software Engineer", firm: "Smith Immigration PC", city: "NEW YORK" };

  it("keeps a row only where each word sits in its own box", () => {
    expect(fitsAsk(row, ask({ employer: "morgan", title: "engineer", firm: "smith" }), null)).toBe(true);
    expect(fitsAsk(row, ask({ employer: "jpmorgan" }), null)).toBe(true);
    // The words table matched "engineer" somewhere; it isn't the employer's.
    expect(fitsAsk(row, ask({ employer: "engineer" }), null)).toBe(false);
    expect(fitsAsk(row, ask({ title: "nurse" }), null)).toBe(false);
    expect(fitsAsk(row, ask({ firm: "jones" }), null)).toBe(false);
  });

  it("holds the city whole, in any capitals, and leaves a row without one out", () => {
    expect(fitsAsk(row, ask(), "new york")).toBe(true);
    expect(fitsAsk(row, ask(), "York")).toBe(false);
    expect(fitsAsk({ ...row, city: null }, ask(), "New York")).toBe(false);
    expect(fitsAsk({ ...row, city: null }, ask(), null)).toBe(true);
  });
});
