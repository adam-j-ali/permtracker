/**
 * The master search page's address: the search, how it's shown, and every address the earlier searches wrote, read
 * as the same search. Any search can be shared, and an old link keeps meaning what it meant.
 */
import { describe, expect, it } from "vitest";

import {
  addressOf,
  apiUrl,
  chipsOf,
  DEFAULT_VIEW,
  EXAMPLES,
  readAddress,
  targetFor,
  type SearchView,
} from "../address";
import { EMPTY_QUERY, type SearchQuery } from "../query";

const p = (s: string) => new URLSearchParams(s);
const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, ...over });

describe("readAddress", () => {
  it("reads a month page's first-letter link: the month and the letter, with a chip that removes the letter (Dec 2 2026)", () => {
    const { query, refused } = readAddress(p("filed=2026-02&letter=a"));
    expect(refused).toEqual([]);
    expect(query).toMatchObject({ filedFrom: "2026-02-01", filedTo: "2026-02-28", letters: ["A"] });
    const chip = chipsOf(query, {}).find((c) => c.id === "letter:A");
    expect(chip?.label).toBe("Employers from A");
    expect(chip?.without.letters).toEqual([]);
    const other = readAddress(p("letter=%23")).query;
    expect(other.letters).toEqual(["#"]);
    expect(chipsOf(other, {}).find((c) => c.id === "letter:#")?.label).toBe("Employers from 0-9 and symbols");
    expect(readAddress(p("letter=AB")).refused).toEqual([expect.stringMatching(/isn't a first letter/)]);
    expect(addressOf(query, DEFAULT_VIEW)).toMatch(/letter=A/);
  });

  it("reads certified PERM cases filed from April 2026, newest first, with no employer", () => {
    const { query, view, refused } = readAddress(p("programs=perm&groups=approved&filed_from=2026-04"));
    expect(refused).toEqual([]);
    expect(query).toMatchObject({ programs: ["perm"], groups: ["approved"], filedFrom: "2026-04-01", sort: "filed-desc" });
    expect(view).toEqual(DEFAULT_VIEW);
  });

  it("reads the view: bars by period, the grain, the date it counts by, and a comparison", () => {
    const { view, refused } = readAddress(p("view=period&grain=week&lens=decided&compare=last-year&focus=2026-11"));
    expect(refused).toEqual([]);
    expect(view).toEqual({ mode: "period", grain: "week", lens: "decided", compare: "last-year", focus: "2026-11-01" });
  });

  it("says in words what it can't read in the view, and keeps the default", () => {
    const { view, refused } = readAddress(p("view=pie&grain=decade&lens=sideways&compare=nope&focus=soon"));
    expect(view).toEqual(DEFAULT_VIEW);
    expect(refused).toHaveLength(5);
  });

  it("keeps the earlier case search's links meaning what they meant", () => {
    const { query } = readAddress(p("q=Acme&from=2026-01&to=2026-03&dfrom=2026-04&dto=2026-06&wmin=90000&wmax=150000&order=wage-desc"));
    expect(query).toMatchObject({
      text: "Acme",
      filedFrom: "2026-01-01",
      filedTo: "2026-03-31",
      decidedFrom: "2026-04-01",
      decidedTo: "2026-06-30",
      wageMin: 90000,
      wageMax: 150000,
      sort: "wage-desc",
    });
    expect(readAddress(p("outcome=granted&fy=2026")).query).toMatchObject({
      groups: ["approved"],
      decidedFrom: "2025-10-01",
      decidedTo: "2026-09-30",
    });
    // One filing day rode both ends.
    expect(readAddress(p("from=2026-04-10&to=2026-04-10")).query).toMatchObject({ filedFrom: "2026-04-10", filedTo: "2026-04-10" });
  });

  it("reads the seasonal programs as H-2A, H-2B and CW-1", () => {
    expect(readAddress(p("programs=perm,seasonal")).query.programs).toEqual(["perm", "h2a", "h2b", "cw1"]);
  });

  it("reads a law firm's page as its slug, and a firm's typed words as words", () => {
    expect(readAddress(p("firm=fragomen-del-rey")).query).toMatchObject({ firms: ["fragomen-del-rey"], text: null });
    expect(readAddress(p("q=Acme&firm=Fragomen Del Rey")).query).toMatchObject({ firms: [], text: "Acme Fragomen Del Rey" });
    expect(readAddress(p("title=software engineer")).query.text).toBe("software engineer");
  });

  it("reads a review stage as its program and its status, exactly", () => {
    expect(readAddress(p("stage=pwd-rfi-issued")).query).toMatchObject({ programs: ["pwd"], statuses: ["RFI ISSUED"] });
    const unknown = readAddress(p("stage=nowhere"));
    expect(unknown.query.statuses).toEqual([]);
    expect(unknown.refused.join(" ")).toMatch(/nowhere/);
  });

  it("reads the decided-case list's links: an outcome word, a fiscal year, an employer, a job code, a filing month", () => {
    expect(readAddress(p("status=certified&fy=2025&state=CA&soc=15-1252")).query).toMatchObject({
      groups: ["approved"],
      statuses: [],
      decidedFrom: "2024-10-01",
      states: ["CA"],
      socs: ["15-1252"],
    });
    expect(readAddress(p("employer=acme-corp")).query.employers).toEqual(["acme-corp"]);
    expect(readAddress(p("filed=2026-04")).query).toMatchObject({ filedFrom: "2026-04-01", filedTo: "2026-04-30" });
    expect(readAddress(p("case=G-100-26045-000001")).query.text).toBe("G-100-26045-000001");
  });

  it("leaves an occupation's page for the server to read, and names the filters this search doesn't have", () => {
    const { carried, refused } = readAddress(p("occupation=software-developers&naics=54&city=Austin&cit=India&wsrc=OEWS"));
    expect(carried.get("occupation")).toBe("software-developers");
    expect(refused).toHaveLength(3);
    expect(readAddress(p("cit=India")).query.countries).toEqual(["INDIA"]);
    expect(readAddress(p("occupation=15-1252")).query.socs).toEqual(["15-1252"]);
  });
});

describe("addressOf", () => {
  it("writes the shortest address that reads back to the same search and view", () => {
    const query = q({ programs: ["perm"], groups: ["approved"], filedFrom: "2026-04-01" });
    const view: SearchView = { mode: "period", grain: "week", lens: "decided", compare: "previous", focus: null };
    const href = addressOf(query, view);
    expect(href).toBe("?programs=perm&groups=approved&filed_from=2026-04-01&view=period&grain=week&lens=decided&compare=previous");
    const back = readAddress(new URLSearchParams(href.slice(1)));
    expect(back.query).toEqual(query);
    expect(back.view).toEqual(view);
  });

  it("writes nothing for an empty search in the list", () => {
    expect(addressOf(EMPTY_QUERY, DEFAULT_VIEW)).toBe("");
  });
});

describe("apiUrl", () => {
  it("asks the route for each view with the search and nothing of the page's own view", () => {
    const query = q({ programs: ["perm"] });
    expect(apiUrl("list", query)).toBe("/api/search?programs=perm");
    expect(apiUrl("series", query, { grain: "month", lens: "filed" })).toBe("/api/search?programs=perm&view=series&grain=month&lens=filed");
    expect(apiUrl("facets", query, { field: "state" }, p("occupation=software-developers"))).toBe(
      "/api/search?programs=perm&occupation=software-developers&view=facets&field=state",
    );
  });
});

describe("chipsOf", () => {
  it("names each filter in words, and removing one leaves the rest from page one", () => {
    const query = q({
      programs: ["perm", "pwd"],
      groups: ["approved"],
      filedFrom: "2026-04-01",
      filedTo: "2026-04-30",
      decidedFrom: "2025-10-01",
      decidedTo: "2026-09-30",
      states: ["CA"],
      wageMin: 100000,
      sources: ["live"],
      page: 4,
    });
    const chips = chipsOf(query, {});
    expect(chips.map((c) => c.label)).toEqual([
      "PERM",
      "Wage requests",
      // PERM's word and the wage requests' (Dec 2 2026).
      "Certified or determined",
      "Filed in Apr 2026",
      "Decided in FY2026",
      "California",
      "Wage from $100,000 a year",
      "Source: DOL's live record",
    ]);
    const withoutPerm = chips[0]!.without;
    expect(withoutPerm.programs).toEqual(["pwd"]);
    expect(withoutPerm.page).toBe(1);
    expect(chips[3]!.without).toMatchObject({ filedFrom: null, filedTo: null, states: ["CA"] });
  });

  it("names an employer, a firm and an occupation by their names when it has them", () => {
    const chips = chipsOf(q({ employers: ["acme-corp"], firms: ["fragomen"], socs: ["15-1252"], text: "engineer" }), {
      employers: { "acme-corp": "Acme Corp" },
      socs: { "15-1252": "Software Developers" },
    });
    expect(chips.map((c) => c.label)).toEqual(["Words: engineer", "Employer: Acme Corp", "Law firm: fragomen", "Occupation: Software Developers (15-1252)"]);
  });

  it("names a move's sides and its days, each its own chip", () => {
    const chips = chipsOf(q({ changedFrom: ["ANALYST REVIEW"], changedTo: ["CERTIFIED"], changedStart: "2026-11-25" }), {});
    expect(chips.map((c) => c.label)).toEqual(["Changed from Analyst Review", "Changed to Certified", "Changed since Nov 25, 2026"]);
    expect(chips[2]!.without).toMatchObject({ changedStart: null, changedEnd: null, changedFrom: ["ANALYST REVIEW"] });
    expect(chipsOf(q({ changedStart: "2026-11-01", changedEnd: "2026-11-30" }), {})[0]!.label).toBe("Changed in Nov 2026");
  });

  it("gives each value of a filter its own chip, which takes off that value alone (Dec 2 2026)", () => {
    const chips = chipsOf(q({ states: ["CA", "TX"], employers: ["acme-corp", "beta-llc"], page: 3 }), { employers: { "beta-llc": "Beta LLC" } });
    expect(chips.map((c) => c.label)).toEqual(["Employer: acme-corp", "Employer: Beta LLC", "California", "Texas"]);
    const texas = chips.find((c) => c.id === "state:TX")!;
    expect(texas.without).toMatchObject({ states: ["CA"], employers: ["acme-corp", "beta-llc"], page: 1 });
    expect(chips.find((c) => c.id === "employer:acme-corp")!.without.employers).toEqual(["beta-llc"]);
  });

  it("says a one-sided range in words", () => {
    expect(chipsOf(q({ filedFrom: "2026-05-01" }), {})[0]!.label).toBe("Filed from May 1, 2026");
    expect(chipsOf(q({ decidedTo: "2026-06-30" }), {})[0]!.label).toBe("Decided through Jun 30, 2026");
    expect(chipsOf(q({ filedFrom: "2026-01-01", filedTo: "2026-12-31" }), {})[0]!.label).toBe("Filed in 2026");
  });

  it("gives a list of case numbers one chip, which takes the whole list off and keeps the rest (Dec 2 2026)", () => {
    // Arrange
    const twelve = Array.from({ length: 12 }, (_, i) => `G-100-26125-${String(i).padStart(6, "0")}`);
    const listed = q({ numbers: twelve, groups: ["waiting"], page: 2 });

    // Act
    const chips = chipsOf(listed, {});

    // Assert
    expect(chips.map((c) => c.label)).toEqual(["12 case numbers", "Waiting"]);
    const chip = chips.find((c) => c.id === "numbers")!;
    expect(chip.without).toMatchObject({ numbers: null, groups: ["waiting"], page: 1 });
    expect(chipsOf(q({ numbers: ["G-100-26125-000001"] }), {})[0]!.label).toBe("1 case number");
    expect(chipsOf(q({ numbers: [] }), {})[0]!.label).toBe("No case numbers");
    expect(chipsOf(q({}), {}).some((c) => c.id === "numbers")).toBe(false);
  });
});

describe("a list of case numbers in the address (Dec 2 2026)", () => {
  it("reads the list from the page's address and writes it back for the page and the route", () => {
    const { query, refused } = readAddress(p("numbers=g10026125868956,I-200-26100-000011,IOE0000000002&groups=approved"));
    expect(query.numbers).toEqual(["G-100-26125-868956", "I-200-26100-000011", "IOE0000000002"]);
    expect(refused).toEqual([]);
    const list = "numbers=G-100-26125-868956%2CI-200-26100-000011%2CIOE0000000002&groups=approved";
    expect(addressOf(query, DEFAULT_VIEW)).toBe(`?${list}`);
    expect(apiUrl("list", query)).toBe(`/api/search?${list}`);
  });
});

describe("targetFor", () => {
  it("sends a DOL case number to its case page and a receipt to the receipt lookup", () => {
    expect(targetFor("g-100-26045-000001")).toBe("/perm-case-status?case=G-100-26045-000001");
    expect(targetFor("IOE0000000001")).toBe("/uscis-case-status?receipt=IOE0000000001");
    expect(targetFor("Acme Corp")).toBeNull();
    expect(targetFor("")).toBeNull();
  });
});

describe("EXAMPLES", () => {
  it("each opens a search the page reads with nothing refused, certified PERM from April 2026 first", () => {
    expect(EXAMPLES[0]!.label).toMatch(/Certified PERM/);
    for (const e of EXAMPLES) {
      const { refused } = readAddress(new URLSearchParams(e.href.split("?")[1] ?? ""));
      expect(refused, e.label).toEqual([]);
      expect(e.href.startsWith("/case-search?")).toBe(true);
    }
  });
});


describe("the example searches", () => {
  it("each carry three query parameters at most, the page check's limit", () => {
    for (const e of EXAMPLES) {
      const params = [...new URL(e.href, "https://permtracker.app").searchParams.keys()];
      expect(params.length, e.href).toBeLessThanOrEqual(3);
    }
  });
});
