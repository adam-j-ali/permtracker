import { describe, expect, it } from "vitest";

import { tourReadings, type TourInputs } from "../tourReadings";
import type { OfficialHeadline } from "@/lib/db/officialHeadlines";
import type { DolNow } from "@/lib/dolNow";

/**
 * The hub's previews (/today, "Every page, step by step"). A figure shown without its day goes stale unseen, and a
 * read that failed must leave its card to its question, never a zero.
 */
const head = (over: Partial<OfficialHeadline>): OfficialHeadline => ({
  value: "1",
  label: "label",
  note: "note",
  when: "Checked December 20, 2026",
  href: "/x",
  kind: "measured",
  ...over,
});

const noDol: DolNow = {
  days: null, decidedIn: null, window: null, frontier: null, checkedOn: null, dolFrontier: null, auditFrontier: null, asOf: null,
};

const nothing: TourInputs = {
  heads: {},
  months: [],
  pwdLine: null,
  dol: noDol,
  recruitment: null,
  disclosure: null,
  courts: null,
  sevp: [],
  employers: null,
  filesThrough: null,
};

describe("the hub's previews", () => {
  it("leave every group whose read failed to its question, with no figure, keeping only the citizenship rule", () => {
    // Arrange: every read failed
    // Act
    const out = tourReadings(nothing);
    // Assert
    expect(Object.keys(out)).toEqual(["After the green card"]);
    expect(out["After the green card"]?.figure).toBeUndefined();
  });

  it("lead PERM with the month DOL is deciding, dated by our check, the median wait under it", () => {
    // Arrange
    const perm = head({
      value: "75,651",
      label: "PERM cases pending at DOL",
      wait: { value: "7.8 months", label: "Half the cases DOL decided in December 2026 waited this long or less" },
    });
    const dol: DolNow = { ...noDol, frontier: "May 2026", checkedOn: "December 21, 2026" };
    // Act
    const out = tourReadings({ ...nothing, heads: { perm }, dol });
    // Assert
    expect(out.PERM).toMatchObject({
      answer: "DOL is deciding cases filed in May 2026",
      figure: { value: "7.8 months" },
      when: "Checked December 21, 2026, our count",
    });
    // The case lookup's card counts every case waiting, the figure the homepage prints, with the same day.
    expect(out["Your case"]).toMatchObject({ figure: { value: "75,651" }, when: "Checked December 20, 2026, our count" });
  });

  it("date the state and wage figures by the disclosure files they're built from, and draw none without them", () => {
    // Arrange
    const disclosure: TourInputs["disclosure"] = {
      byState: [
        { state: "TX", total: 50, certified: 0, denied: 0, withdrawn: 0, medianDays: null, medianAnnualWage: null },
        { state: "CA", total: 80, certified: 0, denied: 0, withdrawn: 0, medianDays: null, medianAnnualWage: null },
      ],
      uniqueCases: 400,
      wageLadder: { count: 300, p10: 30000, p25: 48000, p50: 105000, p75: 142800, p90: 175800 },
      sourceFiles: ["PERM_Disclosure_Data_FY2026_Q4.xlsx", "PERM_Disclosure_Data_FY2025_Q4.xlsx"],
    };
    // Act
    const dated = tourReadings({ ...nothing, disclosure });
    const undated = tourReadings({ ...nothing, disclosure: { ...disclosure, sourceFiles: [] } });
    // Assert
    expect(dated.Breakdowns).toMatchObject({
      answer: "California has the most PERM cases, 20% of them",
      when: "DOL's files for fiscal years 2025 to 2026",
    });
    expect(dated.Breakdowns?.bars?.rows.map((r) => r.key)).toEqual(["CA", "TX"]);
    expect(dated.Wages?.answer).toBe("Half of certified PERM offers are $105,000 a year or more");
    expect(undated.Breakdowns).toBeUndefined();
    expect(undated.Wages).toBeUndefined();
  });

  it("give every reading a day", () => {
    // Arrange: every source read
    const all: TourInputs = {
      ...nothing,
      heads: { perm: head({}), pwd: head({}), i140: head({ kind: "official" }), i485: head({}), consular: head({}), h1b: head({}) },
      pwdLine: { day: "2026-09-16", filed: 300, decidedShare: 0.4, before: null, asOf: "2026-12-21", waitDays: 96 },
      dol: { ...noDol, frontier: "May 2026", checkedOn: "December 21, 2026" },
      recruitment: {
        asOf: "2026-09-30",
        cases: 10,
        steps: [],
        notice: [],
        adTypes: [],
        sundayEdition: {},
        lead: { firstStep: { n: 10, p10: 1, p25: 2, p50: 122, p75: 4, p90: 5 }, lastStep: null, secondAd: null, jobOrderEnd: null },
        leadBands: [{ id: "90-119", n: 10 }],
        papers: [],
        paperSpellings: 0,
        byState: {},
      },
    };
    // Act
    const out = tourReadings(all);
    // Assert
    for (const [group, r] of Object.entries(out)) expect(r?.when, group).toMatch(/\d{4}|8 CFR/);
  });
});
