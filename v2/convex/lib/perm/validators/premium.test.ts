import { describe, expect, it } from "vitest";

import { validatePremiumStart } from "./premium";

const issues = (c: Parameters<typeof validatePremiumStart>[0], today = "2026-12-22") => validatePremiumStart(c, today).errors.map((e) => `${e.ruleId} ${e.field}: ${e.message}`);
const H1B = { caseType: "h1b", h1bFilingDate: "2026-11-02" };

describe("V-PRM-02: the day premium processing started", () => {
  it("takes a real day from the filing on, the filing day itself included, up to the decision", () => {
    for (const premiumStartDate of ["2026-11-02", "2026-11-23", "2026-12-22"]) expect(issues({ ...H1B, premiumStartDate })).toEqual([]);
    expect(issues({ ...H1B, premiumStartDate: "2026-11-23", h1bApprovalDate: "2026-11-23" })).toEqual([]);
    // Nothing to judge it against yet.
    expect(issues({ caseType: "h1b", premiumStartDate: "2026-11-23" })).toEqual([]);
  });

  it("refuses a day before the filing, after the decision, not yet come, or not on the calendar", () => {
    expect(issues({ ...H1B, premiumStartDate: "2026-11-01" })).toEqual(["V-PRM-02 premiumStartDate: Premium processing can't start before the petition was filed (Nov 2, 2026)"]);
    expect(issues({ ...H1B, premiumStartDate: "2026-11-24", h1bApprovalDate: "2026-11-23" })[0]).toMatch(/after USCIS decided the petition \(Nov 23, 2026\)/);
    expect(issues({ ...H1B, premiumStartDate: "2026-12-23" })[0]).toMatch(/hasn't come yet \(Dec 23, 2026\)/);
    expect(issues({ ...H1B, premiumStartDate: "2026-02-30" })[0]).toMatch(/isn't a real day/);
  });

  it("judges each kind against its own form's days", () => {
    expect(issues({ caseBasis: "opt", optFilingDate: "2026-11-02", premiumStartDate: "2026-11-01" })[0]).toMatch(/before the application was filed/);
    expect(issues({ caseBasis: "o1", o1FilingDate: "2026-11-02", premiumStartDate: "2026-11-01" })[0]).toMatch(/before the petition was filed/);
    expect(issues({ caseBasis: "o1", o1FilingDate: "2026-11-02", o1DenialDate: "2026-11-10", premiumStartDate: "2026-11-11" })[0]).toMatch(/after USCIS decided/);
    // Another form's days never judge it.
    expect(issues({ ...H1B, o1FilingDate: "2026-12-20", premiumStartDate: "2026-11-23" })).toEqual([]);
  });

  it("says nothing on a case with no such clock: the day is ignored there", () => {
    expect(issues({ caseType: "h2a", h2PetitionFilingDate: "2026-11-02", premiumStartDate: "2026-11-01" })).toEqual([]);
    expect(issues({ premiumStartDate: "2026-11-01" })).toEqual([]);
    expect(issues(null)).toEqual([]);
  });
});
