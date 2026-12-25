import { describe, expect, it } from "vitest";

import { CHECK_MAX_AGE_DAYS, checkedPermLine, type DolLines } from "./dolCheck";
import { dolPlaceLine } from "./dolPlace";

/** The one line that sets a waiting road beside DOL's month, in the Monday email, the day-7 note and the check-in. */

const TODAY = "2026-12-25";
const LINES: DolLines = {
  perm: { month: "2026-02", total: 7000, decided: 1200, asOf: "2026-12-24" },
  pwd: { day: "2026-09-21", filed: 400, decidedShare: 0.2, before: { day: "2026-09-18", decidedShare: 0.9 }, asOf: "2026-12-24", waitDays: 94 },
};
const perm = (fields: Record<string, unknown> = {}) => ({ caseBasis: "employment", caseStatus: "eta9089", ownRoad: true, ...fields });
const wage = (fields: Record<string, unknown> = {}) => ({ caseBasis: "employment", caseStatus: "pwd", ownRoad: true, ...fields });
const say = (c: object, lines: DolLines | null = LINES) => dolPlaceLine(c as never, lines, TODAY);
const DOL = "DOL is deciding PERM cases filed in February 2026, by our daily check of December 24, 2026.";

describe("a PERM case waiting on DOL", () => {
  it("names its month and DOL's when it was filed after it", () => {
    expect(say(perm({ eta9089FilingDate: "2026-04-10" }))).toBe(`You filed in April 2026. ${DOL}`);
  });

  it("says it's the month being decided", () => {
    for (const day of ["2026-02-01", "2026-02-28"]) {
      expect(say(perm({ eta9089FilingDate: day }))).toBe("You filed in February 2026, the month DOL is deciding now, by our daily check of December 24, 2026.");
    }
  });

  it("says earlier cases are still open when DOL is past its month, and nothing about why", () => {
    const line = say(perm({ eta9089FilingDate: "2026-01-31" }))!;
    expect(line).toBe(`You filed in January 2026. ${DOL} Some cases filed before that month are still open.`);
    expect(line).not.toMatch(/audit|likely|should|late/i);
  });

  it("reads the day in DOL's number when none is entered", () => {
    expect(say(perm({ caseNumber: "G-100-26100-000001" }))).toBe(`You filed in April 2026. ${DOL}`);
  });

  it("names a family member's case as theirs", () => {
    expect(say(perm({ eta9089FilingDate: "2026-04-10", ownRoad: false, householdRole: "spouse" }))).toBe(`Your spouse's PERM was filed in April 2026. ${DOL}`);
  });

  it.each([
    ["no filing day", { progressStatus: "filed" }],
    ["a number that gives no day", { caseNumber: "FIRM-22" }],
    ["a certification", { eta9089FilingDate: "2026-01-10", eta9089CertificationDate: "2026-12-01" }],
    ["a denial", { eta9089FilingDate: "2026-01-10", eta9089DenialDate: "2026-12-01" }],
    ["DOL's record saying certified", { caseNumber: "G-100-26010-000001", liveStatus: "CERTIFIED" }],
    ["DOL's record saying withdrawn", { caseNumber: "G-100-26010-000001", liveStatus: "WITHDRAWN" }],
    ["an I-140 filed", { eta9089FilingDate: "2026-01-10", i140FilingDate: "2026-12-01" }],
    ["a closed case", { eta9089FilingDate: "2026-01-10", caseStatus: "closed" }],
    ["a filing day still ahead", { eta9089FilingDate: "2027-01-10" }],
  ])("says nothing with %s", (_what, fields) => {
    expect(say(perm(fields))).toBeNull();
  });

  it("says nothing without the line, though the wage request's is there", () => {
    expect(say(perm({ eta9089FilingDate: "2026-04-10" }), { ...LINES, perm: null })).toBeNull();
    expect(say(perm({ eta9089FilingDate: "2026-04-10" }), null)).toBeNull();
  });
});

describe("a wage request waiting on DOL", () => {
  const HEAD = "By our daily check of DOL's case status on December 24, 2026, DOL is deciding PERM wage requests filed on September 21, 2026, about 3 months after they were filed.";

  it("is set beside the filing day DOL is deciding", () => {
    expect(say(wage({ pwdFilingDate: "2026-11-02" }))).toBe(`You filed on November 2, 2026. ${HEAD}`);
    expect(say(wage({ pwdFilingDate: "2026-09-21" }))).toBe("You filed on September 21, 2026, the day DOL is deciding now, by our daily check of December 24, 2026.");
    expect(say(wage({ pwdFilingDate: "2026-09-01" }))).toBe(`You filed on September 1, 2026. ${HEAD} Some requests filed before that day are still open.`);
  });

  it.each([
    ["a wage issued", { pwdFilingDate: "2026-09-01", pwdDeterminationDate: "2026-12-01" }],
    ["DOL's record saying issued", { caseNumber: "P-100-26244-000001", liveStatus: "DETERMINATION ISSUED" }],
    ["DOL's record saying withdrawn", { caseNumber: "P-100-26244-000001", liveStatus: "WITHDRAWN" }],
    ["an H-1B job's request", { caseNumber: "P-200-26244-000001" }],
  ])("says nothing with %s", (_what, fields) => {
    expect(say(wage(fields))).toBeNull();
  });
});

describe("a road that doesn't wait on DOL", () => {
  it.each(["tps", "daca", "n400", "o1", "opt", "i751", "h4", "k1", "asylum", "family"])("says nothing on a %s road, whatever old dates it holds", (caseBasis) => {
    expect(say({ caseBasis, caseStatus: "eta9089", ownRoad: true, eta9089FilingDate: "2026-04-10" })).toBeNull();
  });
});

describe("the census the line comes from", () => {
  const census = (asOf: string) =>
    JSON.stringify({ asOf, matrix: [{ month: "2026-01", status: "CERTIFIED", is_final: 1, n: 900 }, { month: "2026-02", status: "CERTIFIED", is_final: 1, n: 600 }, { month: "2026-02", status: "ANALYST REVIEW", is_final: 0, n: 900 }] });

  it("is used through its last fresh day and not the day after", () => {
    expect(CHECK_MAX_AGE_DAYS).toBe(3);
    expect(checkedPermLine(census("2026-12-22"), TODAY).line?.month).toBe("2026-02");
    expect(checkedPermLine(census("2026-12-21"), TODAY)).toEqual({ line: null, reason: "census too old" });
  });

  it("gives no line when broken or undated", () => {
    expect(checkedPermLine("{", TODAY).reason).toBe("census unreadable");
    expect(checkedPermLine("null", TODAY).reason).toBe("census undated");
  });
});
