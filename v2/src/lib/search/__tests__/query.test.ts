/**
 * The master search's query: one shape every list, board and API reads, read from and written to an address so any
 * search can be shared. Old addresses keep meaning what they meant (the owner's rule: every old address keeps working).
 */
import { describe, expect, it } from "vitest";

import { LIST_MAX, parseSearch, searchToParams, type SearchQuery } from "../query";

const p = (s: string) => new URLSearchParams(s);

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
