/**
 * The master search's query: one shape every list, board and API reads, read from and written to an address so any
 * search can be shared. Old addresses keep meaning what they meant (the owner's rule: every old address keeps working).
 */
import { describe, expect, it } from "vitest";

import { NUMBERS_MAX, NUMBERS_TEXT_MAX } from "../numbers";
import { EMPTY_QUERY, LIST_MAX, parseSearch, searchToParams, type SearchQuery } from "../query";

const p = (s: string) => new URLSearchParams(s);

describe("a whole year, month or day as one parameter", () => {
  it("writes a whole month, year or day as `decided` or `filed`, and reads it back the same", () => {
    const month = { ...EMPTY_QUERY, decidedFrom: "2026-11-01", decidedTo: "2026-11-30", sort: "decided-desc" as const };
    expect(searchToParams(month).toString()).toBe("decided=2026-11");
    expect(parseSearch(searchToParams(month)).query).toMatchObject({ decidedFrom: "2026-11-01", decidedTo: "2026-11-30" });
    const feb = { ...EMPTY_QUERY, filedFrom: "2028-02-01", filedTo: "2028-02-29" };
    expect(searchToParams(feb).toString()).toBe("filed=2028-02");
    const year = { ...EMPTY_QUERY, filedFrom: "2025-01-01", filedTo: "2025-12-31" };
    expect(searchToParams(year).toString()).toBe("filed=2025");
    const day = { ...EMPTY_QUERY, decidedFrom: "2026-12-01", decidedTo: "2026-12-01", sort: "decided-desc" as const };
    expect(searchToParams(day).toString()).toBe("decided=2026-12-01");
    expect(parseSearch(searchToParams(day)).query).toMatchObject({ decidedFrom: "2026-12-01", decidedTo: "2026-12-01" });
  });

  it("keeps two parameters for any other range, and an end given alone wins over the short form", () => {
    const part = { ...EMPTY_QUERY, decidedFrom: "2026-11-02", decidedTo: "2026-11-30", sort: "decided-desc" as const };
    expect(searchToParams(part).toString()).toBe("decided_from=2026-11-02&decided_to=2026-11-30");
    const open = { ...EMPTY_QUERY, decidedFrom: "2026-11-01", decidedTo: null, sort: "decided-desc" as const };
    expect(searchToParams(open).toString()).toBe("decided_from=2026-11-01");
    expect(parseSearch(new URLSearchParams("decided=2026-11&decided_to=2026-11-15")).query).toMatchObject({
      decidedFrom: "2026-11-01",
      decidedTo: "2026-11-15",
    });
    expect(parseSearch(new URLSearchParams("decided=2026-13")).refused.length).toBeGreaterThan(0);
  });
});

describe("parseSearch", () => {
  it("reads any filter on its own, with no employer needed", () => {
    const { query, refused } = parseSearch(p("programs=perm&groups=approved&filed_from=2026-04&sort=filed-desc"));
    expect(refused).toEqual([]);
    expect(query.programs).toEqual(["perm"]);
    expect(query.groups).toEqual(["approved"]);
    expect(query.filedFrom).toBe("2026-04-01");
    expect(query.filedTo).toBeNull();
    expect(query.sort).toBe("filed-desc");
  });

  it("reads a month as its first and last day, a year as Jan 1 to Dec 31, and a fiscal year as Oct 1 to Sep 30", () => {
    expect(parseSearch(p("filed_from=2026-04&filed_to=2026-04")).query).toMatchObject({ filedFrom: "2026-04-01", filedTo: "2026-04-30" });
    expect(parseSearch(p("decided_from=2025&decided_to=2025")).query).toMatchObject({ decidedFrom: "2025-01-01", decidedTo: "2025-12-31" });
    expect(parseSearch(p("fy=2026")).query).toMatchObject({ decidedFrom: "2025-10-01", decidedTo: "2026-09-30" });
  });

  it("keeps old addresses meaning what they meant", () => {
    expect(parseSearch(p("q=Acme")).query.text).toBe("Acme");
    expect(parseSearch(p("text=Acme")).query.text).toBe("Acme");
    expect(parseSearch(p("outcome=granted")).query.groups).toEqual(["approved"]);
    expect(parseSearch(p("outcome=open")).query.groups).toEqual(["waiting"]);
    expect(parseSearch(p("order=decided-desc")).query.sort).toBe("decided-desc");
    expect(parseSearch(p("programs=perm,pwd")).query.programs).toEqual(["perm", "pwd"]);
  });

  it("refuses what it can't read, in words, and searches the rest", () => {
    const { query, refused } = parseSearch(p("programs=perm,nope&groups=maybe&filed_from=April&sort=sideways&state=Texas"));
    expect(query.programs).toEqual(["perm"]);
    expect(query.groups).toEqual([]);
    expect(query.filedFrom).toBeNull();
    expect(query.sort).toBe("filed-desc");
    expect(query.states).toEqual([]);
    expect(refused.length).toBe(5);
    expect(refused.every((r) => typeof r === "string" && r.length > 10)).toBe(true);
  });

  it("reads statuses in the agency's own words, upper case, and refuses anything else", () => {
    expect(parseSearch(p("status=Analyst%20Review")).query.statuses).toEqual(["ANALYST REVIEW"]);
    expect(parseSearch(p("status=RFI%20ISSUED,audit")).query.statuses).toEqual(["RFI ISSUED", "AUDIT"]);
    const { query, refused } = parseSearch(p(`status=${"X".repeat(200)}`));
    expect(query.statuses).toEqual([]);
    expect(refused).toHaveLength(1);
    expect(parseSearch(p("status=%3Cscript%3E")).query.statuses).toEqual([]);
  });

  it("takes several values on every filter: comma-joined or the parameter repeated, each read alone (Dec 2 2026)", () => {
    const { query, refused } = parseSearch(
      p("state=ca,ny&state=TX&state=Texas&soc=15-1252,13-2011&letter=a,%23&employer=acme-corp,beta-llc&firm_slug=fragomen,Bad%20Slug&visa=h-1b,L-1&status=audit"),
    );
    expect(query).toMatchObject({
      states: ["CA", "NY", "TX"],
      socs: ["15-1252", "13-2011"],
      letters: ["A", "#"],
      employers: ["acme-corp", "beta-llc"],
      firms: ["fragomen"],
      visas: ["H-1B", "L-1"],
      statuses: ["AUDIT"],
    });
    // "Texas" and "Bad Slug" are refused in words; the rest still search.
    expect(refused).toHaveLength(2);
    // A value given twice counts once.
    expect(parseSearch(p("state=CA,ca&state=CA")).query.states).toEqual(["CA"]);
  });

  it("reads a visa typed in any case as DOL prints it, the LCA's own names for a country's visa too", () => {
    const picked = parseSearch(p("visa=e-3%20australian,H-1B1%20CHILE,h-1b1%20Singapore,h-1b1,not%20in%20usa")).query;
    expect(picked.visas).toEqual(["E-3 Australian", "H-1B1 Chile", "H-1B1 Singapore", "H-1B1", "NOT IN USA"]);
    expect(parseSearch(searchToParams(picked)).query.visas).toEqual(picked.visas);
  });

  it("reads changed from, changed to and the change's days, and refuses a move to the same status", () => {
    const { query, refused } = parseSearch(p("changed_from=Analyst%20Review&changed_to=certified,denied&changed_start=2026-11&changed_end=2026-11-30"));
    expect(query).toMatchObject({
      changedFrom: ["ANALYST REVIEW"],
      changedTo: ["CERTIFIED", "DENIED"],
      changedStart: "2026-11-01",
      changedEnd: "2026-11-30",
    });
    expect(refused).toEqual([]);
    const same = parseSearch(p("changed_from=DENIED&changed_to=denied"));
    expect(same.query).toMatchObject({ changedFrom: ["DENIED"], changedTo: [] });
    expect(same.refused.join(" ")).toMatch(/can't change from denied to the same status/);
    expect(parseSearch(searchToParams(query)).query).toEqual(query);
  });

  it("keeps at most LIST_MAX values of one filter and says so", () => {
    const many = Array.from({ length: LIST_MAX + 5 }, (_, i) => `e-${i}`).join(",");
    const { query, refused } = parseSearch(p(`employer=${many}`));
    expect(query.employers).toHaveLength(LIST_MAX);
    expect(refused.join(" ")).toMatch(/first 60 values of "employer"/);
  });

  it("puts the earlier date first when a range is given backwards", () => {
    expect(parseSearch(p("filed_from=2026-06-30&filed_to=2026-04-01")).query).toMatchObject({ filedFrom: "2026-04-01", filedTo: "2026-06-30" });
  });

  it("caps the text, the page and the page size", () => {
    const { query } = parseSearch(p(`q=${"a".repeat(500)}&page=999999&per=5000`));
    expect(query.text!.length).toBeLessThanOrEqual(120);
    expect(query.per).toBeLessThanOrEqual(100);
    expect(query.page).toBeLessThanOrEqual(1000);
  });
});

describe("searchToParams", () => {
  it("writes the shortest address that reads back to the same search", () => {
    const q: SearchQuery = parseSearch(p("programs=perm&groups=approved&filed_from=2026-04-01&sort=filed-desc")).query;
    const out = searchToParams(q).toString();
    expect(out).toBe("programs=perm&groups=approved&filed_from=2026-04-01");
    expect(parseSearch(searchToParams(q)).query).toEqual(q);
  });

  it("writes a status back as it reads it", () => {
    const q = parseSearch(p("programs=perm&status=audit%20issued")).query;
    expect(searchToParams(q).toString()).toBe("programs=perm&status=AUDIT+ISSUED");
    expect(parseSearch(searchToParams(q)).query).toEqual(q);
  });

  it("writes nothing for an empty search", () => {
    expect(searchToParams(parseSearch(p("")).query).toString()).toBe("");
  });
});

describe("parseSearch: a list of case numbers (Dec 2 2026)", () => {
  const perm = (n: number) => `G-100-26125-${String(n).padStart(6, "0")}`;

  it("reads each number in DOL's dashed form, in the order given, each once", () => {
    // Act
    const { query, refused } = parseSearch(p("numbers=g10026125868956,G-100-26125-868957,G-100-26125-868956"));

    // Assert
    expect(query.numbers).toEqual(["G-100-26125-868956", "G-100-26125-868957"]);
    expect(refused).toEqual([]);
  });

  it("reads a list given with spaces, semicolons, tabs or new lines, or the parameter repeated", () => {
    const { query } = parseSearch(p("numbers=G-100-26125-868956;G-100-26125-868957%0AI-200-26100-000011%09A-23043-00641&numbers=P-100-26050-000004"));
    expect(query.numbers).toEqual(["G-100-26125-868956", "G-100-26125-868957", "I-200-26100-000011", "A-23043-00641", "P-100-26050-000004"]);
  });

  // Dec 9 2026: the search lists the receipts our sample checked, so a receipt stays in the list, where it was pasted.
  it("keeps a USCIS receipt in the list, in the order given, as USCIS prints it", () => {
    const { query, refused } = parseSearch(p("numbers=G-100-26125-868956,ioe-0000000002,G-100-26125-868957"));
    expect(query.numbers).toEqual(["G-100-26125-868956", "IOE0000000002", "G-100-26125-868957"]);
    expect(refused).toEqual([]);
  });

  it("names every piece it can't read as a case number or a receipt, and keeps the rest", () => {
    const { query, refused } = parseSearch(p("numbers=G-100-26125-868956,G-100-2612-86895,hello,G-100-26125-868957"));
    expect(query.numbers).toEqual(["G-100-26125-868956", "G-100-26125-868957"]);
    expect(refused).toHaveLength(1);
    expect(refused[0]).toMatch(/2 entries aren't case numbers \(like G-100-26125-868956\) or receipts/);
    expect(refused[0]).toMatch(/"G-100-2612-86895", "hello"/);
  });

  it(`keeps the first ${NUMBERS_MAX} numbers and names the rest`, () => {
    // Arrange
    const many = Array.from({ length: NUMBERS_MAX + 1 }, (_, i) => perm(i)).join(",");

    // Act
    const { query, refused } = parseSearch(p(`numbers=${many}`));

    // Assert
    expect(query.numbers).toHaveLength(NUMBERS_MAX);
    expect(query.numbers![NUMBERS_MAX - 1]).toBe(perm(NUMBERS_MAX - 1));
    expect(refused).toEqual([`Only the first ${NUMBERS_MAX} case numbers and receipts are searched, so 1 was left out: ${perm(NUMBERS_MAX)}`]);
  });

  it("names at most ten of the numbers past the cap, and counts the rest", () => {
    const many = Array.from({ length: NUMBERS_MAX + 15 }, (_, i) => perm(i)).join(",");
    const { refused } = parseSearch(p(`numbers=${many}`));
    expect(refused[0]).toMatch(/so 15 were left out: .*, and 5 more$/);
  });

  it("a list with nothing readable left holds no number, which matches no case, and says so (never every case)", () => {
    const junk = parseSearch(p("numbers=IOE00000,hello"));
    expect(junk.query.numbers).toEqual([]);
    expect(junk.refused.join(" ")).toMatch(/None of the case numbers could be read, so no case is listed/);
    const blank = parseSearch(p("numbers="));
    expect(blank.query.numbers).toEqual([]);
    expect(blank.refused).toEqual(["No case numbers were given, so no case is listed"]);
  });

  it("no list is no filter, and one number in the words still opens its case, never a list", () => {
    expect(EMPTY_QUERY.numbers).toBeNull();
    expect(parseSearch(p("")).query.numbers).toBeNull();
    const typed = parseSearch(p("q=G-100-26125-868956")).query;
    expect(typed).toMatchObject({ text: "G-100-26125-868956", numbers: null });
  });

  it("words holding two or more case numbers are that list, whole, past the words' own cap", () => {
    // Arrange: a box sent before the page's code loaded, or an old link, carries the list as words.
    const many = Array.from({ length: 12 }, (_, i) => perm(i + 1));
    // Act
    const { query, refused } = parseSearch(new URLSearchParams({ q: `${many.join("\n")}\nIOE0000000002` }));
    // Assert
    expect(query.text).toBeNull();
    expect(query.numbers).toEqual([...many, "IOE0000000002"]);
    expect(refused).toEqual([]);
  });

  it("a list given as numbers wins over words that hold one too", () => {
    const { query } = parseSearch(p(`numbers=${perm(1)},${perm(2)}&q=${perm(3)} ${perm(4)}`));
    expect(query.numbers).toEqual([perm(1), perm(2)]);
    expect(query.text).toBe(`${perm(3)} ${perm(4)}`);
  });

  it("a list of one is still a list", () => {
    expect(parseSearch(p("numbers=G-100-26125-868956")).query).toMatchObject({ text: null, numbers: ["G-100-26125-868956"] });
  });

  it("reads only the start of a list too long to read whole, and says so", () => {
    const { refused } = parseSearch(p(`numbers=${perm(1)},${"x".repeat(NUMBERS_TEXT_MAX)}`));
    expect(refused.join(" ")).toMatch(/too long to read whole/);
  });

  it("writes the list back as it reads it, an empty list included, and nothing for no list", () => {
    const q = parseSearch(p("numbers=g10026125868957,G-100-26125-868956&groups=approved")).query;
    expect(searchToParams(q).toString()).toBe("numbers=G-100-26125-868957%2CG-100-26125-868956&groups=approved");
    expect(parseSearch(searchToParams(q)).query).toEqual(q);
    const empty = parseSearch(p("numbers=hello")).query;
    expect(parseSearch(searchToParams(empty)).query).toEqual(empty);
    expect(searchToParams(EMPTY_QUERY).toString()).toBe("");
  });
});

describe("words that are punctuation alone", () => {
  it("are left out and said, never searched", () => {
    // A letter past the text the planner keeps, and a mark that is no letter once normalised, are no words either.
    for (const typed of ["%%%", "…", "--", `${"%".repeat(200)}a`, "\uFF9E"]) {
      const { query, refused } = parseSearch(new URLSearchParams({ q: typed }));
      expect(query.text).toBeNull();
      expect(refused).toContain(`"${typed.slice(0, 40)}" has no words to search for, so it was left out`);
    }
  });
});
