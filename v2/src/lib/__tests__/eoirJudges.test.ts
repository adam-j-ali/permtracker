import { describe, expect, it } from "vitest";

import type { EoirJudge, EoirJudgesDoc } from "../eoirJudges";
import { judgeHref, judgeName, judgeShares, judgesAt, MIN_SHARE_DECISIONS, shownJudges } from "../eoirJudges";

const outcomes = (removal: number, relief = 0, protection = 0, other = 0) => ({
  removal,
  protection,
  relief,
  voluntary_departure: 0,
  terminated: 0,
  other,
});

const judge = (code: string, name: string | null, decisions: number, court = "MIA", o = outcomes(decisions)): EoirJudge => ({
  code,
  name,
  active: true,
  court,
  decisions,
  outcomes: o,
  in_absentia: 0.2,
  decisions_by_fy: { "2025": decisions - 1, "2026": decisions },
});

const doc = (judges: EoirJudge[]): EoirJudgesDoc => ({
  as_of: "2026-11-01",
  fy: 2026,
  source: { page: "p", url: "u", bytes: 1, last_modified: "x", folder: "EOIR Case Data 2026-1101" },
  judges,
});

describe("judgeName", () => {
  it("reads EOIR's 'Last, First Middle.' as the name a person says", () => {
    expect(judgeName("Batko-Taylor, Abby Anna.")).toBe("Abby Anna Batko-Taylor");
    expect(judgeName("Khan, Amiena A.")).toBe("Amiena A. Khan");
    expect(judgeName("Diao, Anna ")).toBe("Anna Diao");
  });

  it("puts a suffix after the last name, wherever EOIR wrote it, and keeps a numeral in capitals", () => {
    expect(judgeName("Crossan, Thomas G., JR.")).toBe("Thomas G. Crossan Jr.");
    expect(judgeName("Hoover, Forrest W., III")).toBe("Forrest W. Hoover III");
    expect(judgeName("Brown, Sam, IV")).toBe("Sam Brown IV");
    expect(judgeName("Greene III, Charles S.")).toBe("Charles S. Greene III");
    expect(judgeName("Robinson JR., Eugene H.")).toBe("Eugene H. Robinson Jr.");
    expect(judgeName("Miller, Jr. James J.")).toBe("James J. Miller Jr.");
    expect(judgeName("Mabry III, William")).toBe("William Mabry III");
  });

  it("reads a third part that isn't a suffix as a middle initial", () => {
    expect(judgeName("Brown, Bianca, H")).toBe("Bianca H. Brown");
  });

  it("gives a name EOIR wrote in capitals its capitals back only at the start of each part", () => {
    expect(judgeName("O'NEIL, MARY-KATE")).toBe("Mary-Kate O'Neil");
    expect(judgeName("SMITH")).toBe("Smith");
  });
});

describe("shownJudges", () => {
  it("lists named judges by decisions, each with an address from the name and a rank", () => {
    // Arrange
    const d = doc([judge("AAD", "Diao, Anna", 50), judge("AAJ", "Jenkins, Arkesia", 120), judge("ZZZ", null, 300)]);
    // Act
    const shown = shownJudges(d);
    // Assert
    expect(shown.map((j) => [j.display, j.slug, j.rank])).toEqual([
      ["Arkesia Jenkins", "arkesia-jenkins", 1],
      ["Anna Diao", "anna-diao", 2],
    ]);
    expect(judgeHref(shown[0]!)).toBe("/immigration-judges/arkesia-jenkins");
  });

  it("leaves out EOIR's placeholder entries: its test judge and the unnamed visiting judges", () => {
    const shown = shownJudges(
      doc([judge("A", "Smith, John", 40), judge("T", "Test IJ for OIT YYY", 2), judge("V", "Visiting Judge 5", 8)]),
    );
    expect(shown.map((j) => j.code)).toEqual(["A"]);
  });

  it("tells two judges with one name apart by EOIR's code in both addresses", () => {
    const shown = shownJudges(doc([judge("JS1", "Smith, John", 40), judge("JS2", "Smith, John", 30)]));
    expect(shown.map((j) => j.slug)).toEqual(["john-smith-js1", "john-smith-js2"]);
  });
});

describe("judgeShares", () => {
  it("gives the removal and the relief or protection shares from enough decisions", () => {
    const s = judgeShares(judge("A", "A, B", 40, "MIA", outcomes(30, 6, 4)));
    expect(s).toEqual({ removed: 30 / 40, reliefOrProtection: 10 / 40 });
  });

  it("gives none under the smallest count, so a handful never reads as a rate", () => {
    expect(judgeShares(judge("A", "A, B", MIN_SHARE_DECISIONS - 1))).toBeNull();
  });
});

describe("judgesAt", () => {
  it("the judges who decided most at one court, by decisions", () => {
    const d = doc([judge("A", "A, B", 10, "MIA"), judge("C", "C, D", 30, "ATL"), judge("E", "E, F", 20, "MIA")]);
    expect(judgesAt(shownJudges(d), "MIA").map((j) => j.code)).toEqual(["E", "A"]);
  });
});
