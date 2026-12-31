import { describe, expect, it } from "vitest";

import { readLookupAnswer, readLookupWords } from "@convex/lib/telegramLookup";
import { lookUpCourt, matchCourt } from "../courtAnswer";
import { shownCourts, type EoirCourt, type EoirDoc } from "../eoirCourts";

const outcomes = { removal: 10, protection: 1, relief: 2, voluntary_departure: 1, terminated: 3, other: 0 };
const court = (code: string, name: string, state: string, pending: number, over: Partial<EoirCourt> = {}): EoirCourt => ({
  code,
  name,
  city: name.split(",")[0]!,
  state,
  pending,
  received_by_fy: { "2026": 100 },
  completed_by_fy: { "2026": 4752 },
  median_days: 824,
  outcomes,
  in_absentia: 0.4,
  represented_share: 0.691,
  asylum: { decided: 200, granted: 50 },
  ...over,
});
const doc: EoirDoc = {
  as_of: "2026-12-01",
  source: { page: "", url: "", bytes: 0, last_modified: "", folder: "" },
  fy: 2026,
  national: { ...court("", "", "", 9000), median_days: 700, represented_share: 0.6, decisions: 1000 },
  courts: [
    court("MIA", "MIAMI, FLORIDA", "FL", 2792),
    court("ORL", "ORLANDO, FLORIDA", "FL", 1500),
    court("SNA", "SAN ANTONIO, TEXAS", "TX", 900, { median_days: null, represented_share: null, asylum: null }),
    court("CCC", "CONCORD NON-DETAINED", "CA", 800, { city: "CONCORD" }),
    court("JEF", "500 JEFFERSON STREET IMMIGRATION COURT", "TX", 700, { city: "HOUSTON" }),
    court("WAS", "ANNANDALE, VIRGINIA", "VA", 20),
    court("ANN", "ANNANDALE, VIRGINIA", "VA", 600),
  ],
};
const code = (asked: string) => {
  const p = matchCourt(asked, doc);
  return "one" in p ? p.one.code : "some" in p ? p.some.map((c) => c.code) : null;
};

describe("which immigration court the words name", () => {
  it("reads a city, a listed name, a code, a building, the words immigration court, and a typo", () => {
    for (const asked of ["Miami", "miami, florida", "MIA", "Miami immigration court", "the immigration court in Miami", "Miamy"]) expect(code(asked), asked).toBe("MIA");
    expect(code("Concord")).toBe("CCC");
    expect(code("California")).toBe("CCC");
    expect(code("500 Jefferson Street")).toBe("JEF");
    expect(code("Houston")).toBe("JEF");
  });

  it("offers the courts of a state, and two that share a city, never a guess", () => {
    expect(code("Florida")).toEqual(["MIA", "ORL"]);
    expect(code("Annandale")).toEqual(["ANN", "WAS"]);
    expect(code("Atlantis")).toBeNull();
  });

  it("reads every name it offers back as exactly that court", () => {
    for (const c of shownCourts(doc)) expect(code(c.title), c.title).toBe(c.code);
  });
});

describe("a court's answer", () => {
  it("carries its page's figures beside every court's, dated, with its page", () => {
    const a = lookUpCourt("Miami", doc);
    expect(a).toEqual({
      found: true,
      title: "Miami, Florida immigration court",
      lines: [
        "Cases waiting: 2,792 (the most of 7 courts).",
        "Cases decided in FY2026: 4,752.",
        "Typical wait for a decision: 824 days (700 at every court).",
        "Asylum granted: 25% (50 of 200 asylum decisions).",
        "Had a representative: 69% (60% at every court).",
        "From the Justice Department's immigration court case file, as of December 1, 2026.",
      ],
      link: { label: "Miami, Florida immigration court", path: "/immigration-courts/miami-florida" },
    });
    // Convex checks every field before it sends: this answer passes.
    expect(readLookupAnswer({ answer: a })).toEqual(a);
  });

  it("leaves out a figure the file has too few cases for", () => {
    const a = lookUpCourt("San Antonio", doc);
    expect(a.found && a.lines).toEqual(["Cases waiting: 900 (the 3rd most of 7 courts).", "Cases decided in FY2026: 4,752.", expect.stringMatching(/^From the Justice/)]);
  });

  it("offers choices that pass Convex's check too", () => {
    const a = lookUpCourt("Annandale", doc);
    expect(a).toMatchObject({ found: false, why: "several", choices: ["Annandale, Virginia", "Annandale, Virginia (court code WAS)"] });
    expect(readLookupAnswer({ answer: a })).toEqual(a);
    expect(readLookupWords("court", "Miami")).toBe("Miami");
    expect(readLookupWords("court", "")).toBeNull();
  });

  it("says first that a court closed and where its cases went, and nothing of the kind for an open one", () => {
    const closedDoc: EoirDoc = { ...doc, courts: [court("SFR", "SAN FRANCISCO, CALIFORNIA", "CA", 13), court("CCC", "CONCORD NON-DETAINED", "CA", 166_431)] };
    const [concord, sanFrancisco] = shownCourts(closedDoc);
    expect(concord!.closed).toBeNull();
    expect(sanFrancisco!.closed!.movedTo!.slug).toBe(concord!.slug);
    expect(lookUpCourt("San Francisco", closedDoc)).toMatchObject({
      lines: expect.arrayContaining([expect.stringMatching(/^This court closed on September 4, 2026, and its cases went to the Concord Non-Detained immigration court\./)]),
    });
  });
});
