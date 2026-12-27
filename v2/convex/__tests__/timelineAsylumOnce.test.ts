/**
 * One asylum case counts once in the totals, whether its owner shared a timeline, keeps it as a saved case or did both,
 * so "from at least five people" holds five people (lib/asylumTimeline.ts asylumCasesOnce).
 *
 * @module
 */
import { describe, expect, it } from "vitest";
import { asylumCasesOnce, asylumTotalsRows, sameAsylumCase, type AsylumSource } from "../lib/asylumTimeline";

const WHOLE: AsylumSource = {
  ipHash: "ip-1", i589FiledOn: "2024-01-10", asylumBiometricsOn: "2024-02-01", asylumInterviewOn: "2026-03-05",
  asylumDecidedOn: "2026-04-02", asylumOutcome: "referred", asylumOffice: "newark",
};
const saved = (over: Partial<AsylumSource> = {}): AsylumSource => ({ ...WHOLE, ipHash: "account:1", ...over });
const people = (rows: AsylumSource[]) => new Set(asylumTotalsRows(rows).map((r) => r.person)).size;

describe("one case, once", () => {
  it("is the same by two equal days, or by one with nothing against it", () => {
    expect(sameAsylumCase(WHOLE, saved())).toBe(true);
    expect(sameAsylumCase(WHOLE, saved({ asylumOffice: "boston", asylumInterviewOn: "2026-03-06" }))).toBe(true);
    expect(sameAsylumCase({ ipHash: "ip-1", i589FiledOn: "2024-01-10" }, saved())).toBe(true);
    expect(sameAsylumCase({ ipHash: "ip-1", i589FiledOn: "2024-01-10", asylumOffice: "boston" }, saved())).toBe(false);
    expect(sameAsylumCase({ ipHash: "ip-1", i589FiledOn: "2024-01-11" }, saved({ asylumInterviewOn: undefined }))).toBe(false);
    expect(sameAsylumCase({ ipHash: "ip-1", asylumOffice: "newark" }, saved())).toBe(false);
  });

  it("keeps the saved case's row, with what it lacks from the timeline, and one person", () => {
    const rows = asylumCasesOnce([{ ipHash: "ip-1", i589FiledOn: "2024-01-10", asylumInterviewOn: "2026-03-04" }], [saved({ asylumInterviewOn: undefined })]);
    expect(rows).toEqual([{ ...WHOLE, asylumInterviewOn: "2026-03-04", ipHash: "account:1" }]);
  });

  it("never puts a saved case's facts on what somebody typed: five guesses at its day leave it one person's", () => {
    const day = "2024-01-10";
    // Each connection is first tied to a decoy account of its own, then types the one day it guessed.
    const decoys = [1, 2, 3, 4, 5].map((n): AsylumSource => ({ ipHash: `account:decoy-${n}`, i589FiledOn: `2020-01-0${n}`, asylumInterviewOn: `2021-01-0${n}` }));
    const typed = [1, 2, 3, 4, 5].flatMap((n): AsylumSource[] => [{ ...decoys[n - 1]!, ipHash: `ip-${n}` }, { ipHash: `ip-${n}`, i589FiledOn: day }]);
    const rows = asylumCasesOnce(typed, [...decoys, saved()]);
    expect(rows.filter((r) => r.asylumOutcome || r.asylumOffice || r.asylumDecidedOn)).toEqual([saved()]);
    expect(people(rows.filter((r) => r.asylumOutcome))).toBe(1);
  });

  it("puts what one connection typed on one account's cases at most: five guesses at five accounts are one person's", () => {
    const five = [1, 2, 3, 4, 5].map((n): AsylumSource => ({ ipHash: `account:${n}`, i589FiledOn: `2024-01-0${n}` }));
    const rows = asylumCasesOnce(five.map((c) => ({ ...c, ipHash: "ip-1", asylumDecidedOn: "2026-04-02", asylumOutcome: "denied" as const })), five);
    expect(people(rows.filter((r) => r.asylumOutcome))).toBe(1);
    expect(people(rows)).toBe(5);
  });

  it("counts a person who shared the same case from two places once, and the case once", () => {
    const rows = asylumCasesOnce([WHOLE, { ...WHOLE, ipHash: "ip-2" }], [saved()]);
    expect(rows).toEqual([saved()]);
  });

  it("counts a connection's other timelines, and the account's other cases, as that one person's", () => {
    const rows = asylumCasesOnce([WHOLE, { ...WHOLE, i589FiledOn: "2020-05-01", asylumBiometricsOn: undefined, asylumInterviewOn: "2021-05-01", asylumDecidedOn: undefined, asylumOutcome: undefined }],
      [saved(), saved({ i589FiledOn: "2019-01-01", asylumBiometricsOn: undefined, asylumInterviewOn: "2019-06-01", asylumDecidedOn: undefined, asylumOutcome: undefined })]);
    expect(rows).toHaveLength(3);
    expect(people(rows)).toBe(1);
  });

  it("leaves strangers apart: four people who did both stay four, under the floor of five", () => {
    const four = [1, 2, 3, 4].map((n) => ({ ...WHOLE, ipHash: `ip-${n}`, i589FiledOn: `2024-01-0${n}`, asylumBiometricsOn: `2024-02-0${n}`, asylumInterviewOn: `2026-03-0${n}`, asylumDecidedOn: `2026-04-0${n}` }));
    const rows = asylumCasesOnce(four, four.map((t, i) => ({ ...t, ipHash: `account:${i}` })));
    expect(rows).toHaveLength(4);
    expect(people(rows)).toBe(4);
  });

  it("changes nothing where nobody did both", () => {
    const other = saved({ i589FiledOn: "2022-01-01", asylumBiometricsOn: "2022-02-02", asylumInterviewOn: "2023-01-01", asylumDecidedOn: "2023-02-01" });
    expect(asylumCasesOnce([WHOLE], [other])).toEqual([other, WHOLE]);
    expect(asylumCasesOnce([], [other])).toEqual([other]);
  });
});
