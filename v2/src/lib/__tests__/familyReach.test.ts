import { describe, expect, it } from "vitest";

import { parseBulletinCheck } from "@/lib/bulletinCheck";
import { familyReach, type FamilyLinePace } from "@/lib/familyReach";

const TODAY = "2026-12-23";
const tested = (gap: number, miss: number) => ({ [gap]: { readers: 2846, reached: 2670, typicalMissMonths: miss, withinQuarterShare: 0.266 } });
const at = (iso: string): FamilyLinePace["pace"] => ({
  "F4|india": { latest: { kind: "date", iso }, movedDays: 1500, spanMonths: 150, retrogressions: [] },
  "F1|mexico": { latest: { kind: "unavailable" }, movedDays: null, spanMonths: null, retrogressions: [] },
});
const FAMILY: FamilyLinePace = { month: "2027-01", pace: at("2010-01-01"), check: { ...tested(365, 6), ...tested(730, 12) } };

describe("when a family cutoff may reach a date", () => {
  it("gives months either side of the pace by the family test's own miss", () => {
    // 365 days at 10 a month is 36.5 months from January 2027, six months either way.
    expect(familyReach(FAMILY, "F4", "india", "2011-01-01", TODAY)).toMatchObject({ kind: "ahead", far: false, when: "from July 2029 to July 2030" });
  });

  it("gives years and no months for a date farther behind than the test covers", () => {
    const got = familyReach(FAMILY, "F4", "india", "2016-01-01", TODAY);
    expect(got).toMatchObject({ kind: "ahead", far: true, when: "in about 18 years" });
    expect(got.kind === "ahead" && got.tested).toContain("only on dates up to two years past a cutoff");
  });

  it("says nothing of a wait for a date already current, a shut line or a line with no cutoff", () => {
    expect(familyReach(FAMILY, "F4", "india", "2009-12-31", TODAY)).toEqual({ kind: "now" });
    expect(familyReach(FAMILY, "F1", "mexico", "2009-12-31", TODAY)).toEqual({ kind: "shut" });
    expect(familyReach(FAMILY, "F3", "mexico", "2009-12-31", TODAY)).toEqual({ kind: "none" });
  });

  it("reads the family test apart from the employment one", () => {
    const by = (miss: number) => ({ "365": { readers: 10, reached: 9, typicalMissMonths: miss, withinQuarterShare: 0.2 } });
    const doc = JSON.stringify({ byGap: by(7), family: { byGap: by(3) } });
    expect(parseBulletinCheck(doc)![365]!.typicalMissMonths).toBe(7);
    expect(parseBulletinCheck(doc, "family")![365]!.typicalMissMonths).toBe(3);
    expect(parseBulletinCheck(JSON.stringify({ byGap: by(7) }), "family")).toBeNull();
  });
});
