import { describe, expect, it } from "vitest";

import type { EoirJudge, EoirJudgesDoc } from "../eoirJudges";
import { judgeAllYears, judgeAsylum, judgeHref, judgeName, judgeShares, judgesAt, judgeYears, MIN_SHARE_DECISIONS, packJudges, shownJudges, unpackJudgeYear } from "../eoirJudges";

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

  it("leaves out EOIR's placeholder entries: its test judge, the unnamed visiting judges and <All Judges>", () => {
    const shown = shownJudges(
      doc([
        judge("A", "Smith, John", 40),
        judge("T", "Test IJ for OIT YYY", 2),
        judge("V", "Visiting Judge 5", 8),
        judge("AAA", "<All Judges>", 1),
      ]),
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

describe("judgeYears: a judge's shares year by year", () => {
  const outcomes = (removal: number, relief: number, vd: number, terminated = 0) => ({
    removal, protection: 0, relief, voluntary_departure: vd, terminated, other: 0,
  });

  it("gives each year's decisions and shares, newest first, with the same floor as the newest year's", () => {
    const rows = judgeYears({
      by_fy: [
        { fy: 2024, decisions: 20, outcomes: outcomes(10, 5, 5), in_absentia: 0.25 },
        { fy: 2025, decisions: 4, outcomes: outcomes(4, 0, 0), in_absentia: null },
        { fy: 2026, decisions: 40, outcomes: outcomes(30, 4, 2, 4), in_absentia: 0.5 },
      ],
    });
    expect(rows.map((r) => r.fy)).toEqual([2026, 2025, 2024]);
    expect(rows[0]).toEqual({ fy: 2026, decisions: 40, removed: 0.75, reliefOrProtection: 0.1, voluntaryDeparture: 0.05, inAbsentia: 0.5 });
    expect(rows[1]).toEqual({ fy: 2025, decisions: 4, removed: null, reliefOrProtection: null, voluntaryDeparture: null, inAbsentia: null });
    expect(rows[2]!.removed).toBe(0.5);
  });

  it("is empty for a record loaded before the years were kept", () => {
    expect(judgeYears({})).toEqual([]);
  });
});

describe("packJudges and unpackJudgeYear: the judges table's data", () => {
  const o = (removal: number, relief: number, vd: number) => ({ removal, protection: 0, relief, voluntary_departure: vd, terminated: 0, other: 0 });
  const base = { active: true, outcomes: o(30, 6, 4), in_absentia: 0.5, decisions_by_fy: {} } as const;
  const judges = [
    { ...base, code: "A", name: "Doe, Jane", display: "Jane Doe", slug: "jane-doe", court: "MIA", decisions: 40, rank: 1,
      by_fy: [{ fy: 2025, decisions: 5, outcomes: o(5, 0, 0), in_absentia: null }, { fy: 2026, decisions: 40, outcomes: o(30, 6, 4), in_absentia: 0.5 }] },
    { ...base, code: "B", name: "Roe, Rick", display: "Rick Roe", slug: "rick-roe", court: "KRO", decisions: 20, rank: 2, active: false,
      outcomes: o(10, 5, 5), in_absentia: 0.25 },
  ] as never[];

  it("keeps every year a judge has, and the newest year from the record's own figures when no years were loaded", () => {
    const packed = packJudges(judges, (c) => (c === "MIA" ? "Miami, Florida" : "Krome"), 2026);
    expect(packed.courts).toEqual(["Miami, Florida", "Krome"]);
    const y2026 = unpackJudgeYear(packed, 2026);
    expect(y2026.map((r) => r.name)).toEqual(["Jane Doe", "Rick Roe"]);
    expect(y2026[0]).toMatchObject({ court: "Miami, Florida", fy: 2026, decisions: 40, removed: 0.75, reliefOrProtection: 0.15, voluntaryDeparture: 0.1, inAbsentia: 0.5, active: true, href: "/immigration-judges/jane-doe" });
    expect(y2026[1]).toMatchObject({ court: "Krome", removed: 0.5, active: false });
  });

  it("gives no share for a year under the floor, and leaves out a judge with no decisions that year", () => {
    const packed = packJudges(judges, () => "x", 2026);
    const y2025 = unpackJudgeYear(packed, 2025);
    expect(y2025).toHaveLength(1);
    expect(y2025[0]).toMatchObject({ decisions: 5, removed: null, reliefOrProtection: null, voluntaryDeparture: null, inAbsentia: null });
  });
});

describe("a judge's asylum applications", () => {
  it("give the years together first, and no share for a year under the floor", () => {
    const rows = judgeAsylum({ asylum_by_fy: [{ fy: 2025, granted: 2, other_relief: 1, denied: 2 }, { fy: 2026, granted: 5, other_relief: 0, denied: 10 }] });
    expect(rows.map((r) => [r.fy, r.decided])).toEqual([["all", 20], [2026, 15], [2025, 5]]);
    expect(rows[0]).toMatchObject({ granted: 0.35, otherRelief: 0.05, denied: 0.6 });
    expect(rows[2]!.granted).toBeNull();
    expect(judgeAsylum({})).toEqual([]);
  });
  it("sum every outcome year only once each year holds its in absentia count", () => {
    const o = { removal: 6, protection: 1, relief: 2, voluntary_departure: 1, terminated: 0, other: 0 };
    const y = { decisions: 10, outcomes: o, in_absentia: 0.2, absentia: 2 };
    expect(judgeAllYears({ by_fy: [{ fy: 2025, ...y }, { fy: 2026, ...y }] })).toMatchObject({ decisions: 20, removed: 0.6, reliefOrProtection: 0.3, inAbsentia: 0.2 });
    expect(judgeAllYears({ by_fy: [{ fy: 2025, ...y, absentia: undefined }, { fy: 2026, ...y }] })).toBeNull();
  });
});
