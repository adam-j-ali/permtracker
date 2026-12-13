/**
 * Dates checked across a blank step (Codex review Dec 12 2026: an I-140 dated before its PERM filing saved whenever the
 * certification was blank), every date a real calendar day (Feb 30 saved), and a decision never dated in the future.
 * A planned filing in the future stays allowed: attorneys enter them.
 */
import { describe, expect, it } from "vitest";
import { mapToValidatorFormat, validateCase } from "../index";

const perm = (extra: Record<string, unknown>) =>
  mapToValidatorFormat({ employerName: "X", positionTitle: "Y", caseStatus: "pwd", ...extra } as never);
const rules = (r: ReturnType<typeof validateCase>) => r.errors.map((e) => e.ruleId);

describe("an I-140 and its PERM application, with the certification blank", () => {
  it("refuses an I-140 filed before the PERM application, in either entry order", () => {
    const r = validateCase(perm({ eta9089FilingDate: "2024-10-05", i140FilingDate: "2024-09-12" }));
    expect(r.valid).toBe(false);
    expect(rules(r)).toContain("V-I140-04");
  });
  it("allows an I-140 filed after the PERM application", () => {
    expect(validateCase(perm({ eta9089FilingDate: "2024-10-05", i140FilingDate: "2025-03-01" })).valid).toBe(true);
  });
  it("leaves a self-petition alone: an NIW has no PERM application", () => {
    const r = validateCase(perm({ caseBasis: "employment", ebCategory: "EB-2-NIW", i140FilingDate: "2024-09-12" }));
    expect(r.valid).toBe(true);
  });
  it("says it once when the certification is known: the certification rule covers it", () => {
    const r = validateCase(perm({ eta9089FilingDate: "2024-10-05", eta9089CertificationDate: "2025-02-03", i140FilingDate: "2024-09-12" }));
    expect(rules(r)).toContain("V-I140-01");
    expect(rules(r)).not.toContain("V-I140-04");
  });
});

describe("every date a real day, and no decision in the future", () => {
  it("refuses a day that doesn't exist, even with nothing to compare it to", () => {
    const r = validateCase(perm({ i140FilingDate: "2025-02-30" }));
    expect(rules(r)).toContain("V-DT-01");
  });
  it("refuses a decision dated after today", () => {
    const r = validateCase(perm({ eta9089FilingDate: "2026-06-01", eta9089CertificationDate: "2027-03-01" }), { today: "2026-12-13" });
    expect(rules(r)).toContain("V-DT-02");
  });
  it("allows a planned filing after today, and today's decision", () => {
    const r = validateCase(perm({ pwdFilingDate: "2027-01-15", eta9089FilingDate: "2026-06-01", eta9089CertificationDate: "2026-12-13" }), { today: "2026-12-13" });
    expect(rules(r)).not.toContain("V-DT-02");
  });
  it("checks no future without a today, as callers did before", () => {
    const r = validateCase(perm({ eta9089FilingDate: "2026-06-01", eta9089CertificationDate: "2027-03-01" }));
    expect(rules(r)).not.toContain("V-DT-02");
  });
});
