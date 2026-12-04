import { describe, expect, it } from "vitest";

import { selfPetitionPaths, selfPetitionReports } from "../selfPetition";
import type { I140Subtype } from "../uscisI140Shape";
import type { I140Summary } from "../reportedSummary";

/**
 * The three ways to an employment green card the self-petition page sets side by side, from USCIS's own I-140
 * quarter: the national interest waiver and extraordinary ability (filed by the person, no PERM), and the advanced
 * degree category with PERM, for contrast. Shares are over decisions, never receipts (approval.ts's rule).
 */
const sub = (code: string, approved: number, denied: number, pending: number, received = 0): I140Subtype => ({
  code,
  label: code,
  received,
  approved,
  denied,
  pending,
});

describe("selfPetitionPaths", () => {
  it("gives NIW, EB-1A and EB-2 with PERM in that order, each with its share of decisions approved", () => {
    // Arrange: USCIS's FY2026 Q3 figures as stored.
    const subtypes = [sub("E11", 1348, 2832, 28874), sub("E21", 12154, 323, 8644), sub("NIW", 3835, 3103, 96297), sub("E31", 5649, 194, 39674)];
    // Act
    const paths = selfPetitionPaths(subtypes);
    // Assert
    expect(paths.map((p) => p.code)).toEqual(["NIW", "E11", "E21"]);
    expect(paths.map((p) => p.selfFiled)).toEqual([true, true, false]);
    const niw = paths[0]!;
    expect(niw.decided).toBe(6938);
    expect(niw.approvedShare).toBeCloseTo(0.5527, 3);
    expect(niw.pending).toBe(96297);
    expect(paths[1]!.approvedShare).toBeCloseTo(0.3225, 3);
    expect(paths[2]!.approvedShare).toBeCloseTo(0.9741, 3);
  });

  it("leaves out a path USCIS's file doesn't carry, and gives no share when nothing was decided", () => {
    const paths = selfPetitionPaths([sub("NIW", 0, 0, 500)]);
    expect(paths.map((p) => p.code)).toEqual(["NIW"]);
    expect(paths[0]!.approvedShare).toBeNull();
  });
});

describe("selfPetitionReports", () => {
  const row = (category: string, premium: I140Summary["premium"], decided: number): I140Summary => ({
    category,
    premium,
    reported: decided + 3,
    decidedAllTime: decided,
    windowDays: 183,
    decided,
    approvedShare: 0.8,
    medianDays: 200,
    rfeShare: 0.3,
  });

  it("keeps only the people's reports for the two self-petitions", () => {
    const all = [row("EB-2 NIW", "none", 40), row("EB-1A", "with filing", 12), row("EB-2", "none", 90), row("EB-3", "none", 5)];
    expect(selfPetitionReports(all).map((r) => r.category)).toEqual(["EB-2 NIW", "EB-1A"]);
  });
});
