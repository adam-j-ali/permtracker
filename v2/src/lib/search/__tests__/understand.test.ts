import { describe, expect, it } from "vitest";
import { understand } from "../understand";

/**
 * The homepage's one box (U1, Dec 2026): what a typed line asks for. A number opens its record; anything else is a
 * search, with the words that name a state, a time, a program or an outcome read as those filters and the rest kept
 * as words. Which employer or law firm a name means is the server's question (it needs the names); this is the rest.
 */
describe("understand", () => {
  it("opens a DOL case number or a USCIS receipt at once, however it's typed", () => {
    expect(understand("G-100-26125-868956")).toEqual({ kind: "record", direct: { caseNumber: "G-100-26125-868956", kind: "dol" } });
    expect(understand("  g10026125868956 ")).toMatchObject({ kind: "record", direct: { kind: "dol" } });
    expect(understand("IOE0000000001")).toMatchObject({ kind: "record", direct: { kind: "receipt" } });
  });

  it("reads the owner's example: words, a state and a filing year", () => {
    const got = understand("software engineer texas 2025");
    expect(got.kind).toBe("search");
    if (got.kind !== "search") return;
    expect(got.query).toMatchObject({ text: "software engineer", states: ["TX"], filedFrom: "2025-01-01", filedTo: "2025-12-31" });
    expect(got.taken).toEqual(["texas", "2025"]);
  });

  it("takes a state's full name in any case, two words included, and its code only in capitals", () => {
    expect(understand("nurse New York")).toMatchObject({ query: { text: "nurse", states: ["NY"] } });
    expect(understand("analyst north carolina")).toMatchObject({ query: { states: ["NC"] } });
    expect(understand("engineer TX")).toMatchObject({ query: { text: "engineer", states: ["TX"] } });
    // "in", "or", "me" and "ok" are words, never Indiana, Oregon, Maine or Oklahoma.
    expect(understand("data engineer in me")).toMatchObject({ query: { text: "data engineer in me", states: [] } });
    expect(understand("texas california")).toMatchObject({ query: { text: null, states: ["TX", "CA"] } });
  });

  it("reads a month with its year, a month written as digits, and a fiscal year", () => {
    expect(understand("april 2026")).toMatchObject({ query: { filedFrom: "2026-04-01", filedTo: "2026-04-30", text: null } });
    expect(understand("Sep 2025 amazon")).toMatchObject({ query: { filedFrom: "2025-09-01", filedTo: "2025-09-30", text: "amazon" } });
    expect(understand("2026-02")).toMatchObject({ query: { filedFrom: "2026-02-01", filedTo: "2026-02-28" } });
    expect(understand("FY2025 denied")).toMatchObject({ query: { decidedFrom: "2024-10-01", decidedTo: "2025-09-30", groups: ["denied"] } });
    // A number that isn't a year in range stays a word (a street number, a job code).
    expect(understand("1999 software")).toMatchObject({ query: { text: "1999 software", filedFrom: null } });
  });

  it("takes programs and outcomes by the words people use", () => {
    expect(understand("perm denied google")).toMatchObject({ query: { programs: ["perm"], groups: ["denied"], text: "google" } });
    expect(understand("H-1B microsoft")).toMatchObject({ query: { programs: ["lca"], text: "microsoft" } });
    expect(understand("wage request certified")).toMatchObject({ query: { programs: ["pwd"], groups: ["approved"], text: null } });
    expect(understand("h2a pending florida")).toMatchObject({ query: { programs: ["h2a"], groups: ["waiting"], states: ["FL"] } });
  });

  it("leaves the states as words when asked, so a name holding one can be read as a name first", () => {
    // The one box asks which employer the words name before reading a state out of them: "Texas Instruments 2025".
    expect(understand("Texas Instruments 2025", { states: false })).toMatchObject({
      query: { text: "Texas Instruments", states: [], filedFrom: "2025-01-01" },
      taken: ["2025"],
    });
    expect(understand("University of California TX", { states: false })).toMatchObject({
      query: { text: "University of California TX", states: [] },
      taken: [],
    });
    // Asked as usual, the same words are a state.
    expect(understand("Texas Instruments 2025")).toMatchObject({ query: { text: "Instruments", states: ["TX"] } });
  });

  it("keeps a line with nothing to read as filters whole, and says what it read", () => {
    expect(understand("Fragomen")).toEqual({ kind: "search", query: expect.objectContaining({ text: "Fragomen" }), taken: [] });
    expect(understand("   ")).toMatchObject({ kind: "search", query: { text: null }, taken: [] });
    // Two years: the first reads, the second stays a word rather than a range nobody asked for.
    expect(understand("2024 2025")).toMatchObject({ query: { filedFrom: "2024-01-01", text: "2025" } });
  });
});
