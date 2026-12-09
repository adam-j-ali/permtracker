/**
 * A page whose list is a preset of the one search (the decided-case list, the wage request, LCA and seasonal boards, a
 * filing month's page): what its list holds with nothing in the address, what an old link to it still means, and that
 * the page's own address keys (a board's period pick, its program picker) stay put when the search writes its own.
 */
import { describe, expect, it } from "vitest";

import { addressOf, addressWithPage, apiUrl, DEFAULT_VIEW, readAddress, SEARCH_KEYS } from "../address";
import { EMPTY_QUERY, type SearchQuery } from "../query";
import { LCA_CASES, monthCases, PERM_CASES, presetQuery, PWD_CASES, scopeMissing, SEASONAL_CASES, withScope } from "../presets";

const p = (s: string) => new URLSearchParams(s);
const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, ...over });

describe("the boards' old addresses", () => {
  it("reads a board's filing month link (?month=2026-08#browse) as that month's filings", () => {
    // Arrange, Act
    const { query, refused } = readAddress(p("month=2026-08"));
    // Assert
    expect(refused).toEqual([]);
    expect(query).toMatchObject({ filedFrom: "2026-08-01", filedTo: "2026-08-31" });
    // A month the address also names by its own range keeps the range.
    expect(readAddress(p("month=2026-08&filed=2026-09")).query).toMatchObject({ filedFrom: "2026-09-01", filedTo: "2026-09-30" });
    // Anything but a month is named and left out.
    expect(readAddress(p("month=August")).refused).toEqual([expect.stringMatching(/"August" isn't a month/)]);
  });

  it("reads the live list's recent searches (?live=acme) as words, and the old name field as nothing", () => {
    expect(readAddress(p("live=acme")).query.text).toBe("acme");
    expect(readAddress(p("q=fragomen&field=attorney"))).toMatchObject({ query: { text: "fragomen" }, refused: [] });
  });
});

describe("addressWithPage", () => {
  it("writes the search's own address and keeps every key the page owns (a board's pick, its program picker)", () => {
    // Arrange
    const current = p("pick=month&at=2026-11&program=h-2a&q=old&month=2026-08&page=3");
    // Act
    const out = addressWithPage(current, q({ text: "acme", programs: ["h2a"] }), DEFAULT_VIEW);
    // Assert: the search's keys are its own (the old q, month and page go), the page's keys stay.
    const params = p(out.slice(1));
    expect(params.get("q")).toBe("acme");
    expect(params.get("programs")).toBe("h2a");
    expect(params.has("month")).toBe(false);
    expect(params.has("page")).toBe(false);
    expect(params.get("pick")).toBe("month");
    expect(params.get("at")).toBe("2026-11");
    expect(params.get("program")).toBe("h-2a");
  });

  it("writes nothing for an empty search on a page with no keys of its own", () => {
    expect(addressWithPage(p(""), EMPTY_QUERY, DEFAULT_VIEW)).toBe("");
    expect(addressWithPage(p("q=x&sort=wage-desc"), EMPTY_QUERY, DEFAULT_VIEW)).toBe("");
  });

  it("owns every key the search reads, its old names included, and none of a board's", () => {
    for (const key of ["q", "text", "programs", "filed", "from", "dfrom", "case", "firm", "title", "stage", "month", "live", "field", "page", "per", "view", "grain"]) {
      expect(SEARCH_KEYS.has(key), key).toBe(true);
    }
    for (const key of ["pick", "at", "vs", "other", "program", "day"]) expect(SEARCH_KEYS.has(key), key).toBe(false);
  });
});

describe("withScope and scopeMissing", () => {
  it("fills each scoped field the search leaves empty, and leaves a field the search names alone", () => {
    const scope = { programs: ["pwd" as const], visas: ["PERM"] };
    expect(withScope(q({ text: "acme" }), scope)).toMatchObject({ text: "acme", programs: ["pwd"], visas: ["PERM"] });
    expect(withScope(q({ programs: ["lca"] }), scope)).toMatchObject({ programs: ["lca"], visas: ["PERM"] });
    expect(scopeMissing(q({ text: "acme" }), scope)).toBe(true);
    expect(scopeMissing(q({ programs: ["pwd"], visas: ["H-1B"] }), scope)).toBe(false);
  });

  it("treats a filing range as one field: either end named keeps the search's own", () => {
    const scope = monthCases("2025-11").scope!;
    expect(withScope(q({}), scope)).toMatchObject({ filedFrom: "2025-11-01", filedTo: "2025-11-30" });
    expect(withScope(q({ filedFrom: "2026-01-01" }), scope)).toMatchObject({ filedFrom: "2026-01-01", filedTo: null });
    expect(scopeMissing(q({ programs: ["perm"], filedTo: "2026-01-31" }), scope)).toBe(false);
  });
});

describe("the presets", () => {
  it("open each page's list with nothing in its address", () => {
    expect(apiUrl("list", presetQuery(EMPTY_QUERY, PERM_CASES, true))).toBe(
      "/api/search?programs=perm&groups=approved%2Cdenied%2Cwithdrawn&sort=decided-desc",
    );
    expect(apiUrl("list", presetQuery(EMPTY_QUERY, PWD_CASES, true))).toBe("/api/search?programs=pwd&visa=PERM");
    expect(apiUrl("list", presetQuery(EMPTY_QUERY, LCA_CASES, true))).toBe("/api/search?programs=lca");
    expect(apiUrl("list", presetQuery(EMPTY_QUERY, SEASONAL_CASES, true))).toBe("/api/search?programs=h2a%2Ch2b%2Ccw1");
    expect(apiUrl("list", presetQuery(EMPTY_QUERY, monthCases("2025-11"), true))).toBe("/api/search?programs=perm&filed=2025-11");
  });

  it("keep an old link's meaning on their page: a name on the wage request board is that employer's wage requests", () => {
    // /pwd-cases?q=Acme is how the employer and status pages link the board.
    const arrived = presetQuery(readAddress(p("q=Acme")).query, PWD_CASES, false);
    expect(arrived).toMatchObject({ text: "Acme", programs: ["pwd"], visas: ["PERM"] });
    // The page's default order applies only with nothing in the address.
    expect(presetQuery(readAddress(p("state=CA")).query, PERM_CASES, false)).toMatchObject({ programs: ["perm"], states: ["CA"], groups: [], sort: "filed-desc" });
  });

  it("write back as the shortest address, so a page's list can be shared", () => {
    expect(addressOf(presetQuery(EMPTY_QUERY, PWD_CASES, true), DEFAULT_VIEW)).toBe("?programs=pwd&visa=PERM");
  });

  it("refuse a month that isn't one", () => {
    expect(() => monthCases("2025-13")).toThrow(/isn't a month/);
  });
});
