import { describe, expect, it } from "vitest";

import { CASE_STATUS_FILL, CASE_STATUS_TINT_RULES, caseStatusTint, statusTone } from "../statusTone";

describe("statusTone", () => {
  it.each([
    ["CERTIFIED", "good"],
    ["Certified", "good"],
    ["DETERMINATION ISSUED", "good"],
    ["FULL CERTIFICATION", "good"],
    ["CERTIFIED - EXPIRED", "flat"],
    ["DENIED", "bad"],
    ["NOR ISSUED", "bad"],
    ["DETERMINATION ISSUED - REJECTED", "bad"],
    // DOL's seasonal file words: a denial its leading words would have read as good (Dec 1 2026).
    ["DETERMINATION ISSUED - DENIED", "bad"],
    ["INVALIDATED", "bad"],
    ["RFI ISSUED", "warn"],
    ["APPLICATION ON HOLD", "warn"],
    ["RECONSIDERATION APPEALS", "warn"],
    ["WITHDRAWN", "flat"],
    // A certification the employer withdrew is its choice; one DOL revoked is DOL's verdict.
    ["FULL CERTIFICATION - WITHDRAWN", "flat"],
    ["FULL CERTIFICATION - REVOKED", "bad"],
    ["CERTIFIED - REVOKED", "bad"],
    ["ANALYST REVIEW", "flat"],
    ["IN PROCESS", "flat"],
    ["", "flat"],
  ])("%s is %s", (status, tone) => {
    expect(statusTone(status)).toBe(tone);
  });
});

describe("caseStatusTint", () => {
  it.each([
    // In DOL's line: soft yellow.
    ["ANALYST REVIEW", "wait"],
    ["IN PROCESS", "wait"],
    ["ACCEPTED - PENDING RECRUITMENT", "wait"],
    ["AVAILABLE FOR 9142A LINKING", "wait"],
    ["PENDING REDETERMINATION", "wait"],
    // Certified or issued: soft sage, an expired certification included.
    ["CERTIFIED", "good"],
    ["Certified", "good"],
    ["CERTIFIED - EXPIRED", "good"],
    ["DETERMINATION ISSUED", "good"],
    ["FULL CERTIFICATION", "good"],
    ["APPROVED", "good"],
    ["REDETERMINATION MODIFIED", "good"],
    ["CENTER DIRECTOR REVIEW AFFIRMED DETERMINATION", "good"],
    // The employer's own step: soft orange.
    ["WITHDRAWN", "withdrawn"],
    ["CERTIFIED - WITHDRAWN", "withdrawn"],
    ["FULL CERTIFICATION - WITHDRAWN", "withdrawn"],
    // DOL's no: soft red, a revocation included.
    ["DENIED", "bad"],
    ["DENIED - BALCA AFFIRMED", "bad"],
    ["DETERMINATION ISSUED - REJECTED", "bad"],
    ["NOR ISSUED", "bad"],
    ["CERTIFIED - REVOKED", "bad"],
    // DOL's quarterly files print their own words (seasonal_cases and the older LCA file, Dec 1 2026).
    ["DETERMINATION ISSUED - DENIED", "bad"],
    ["DETERMINATION ISSUED - CERTIFICATION", "good"],
    ["DETERMINATION ISSUED - CERTIFICATION (RETURNED)", "good"],
    ["DETERMINATION ISSUED - PARTIAL CERTIFICATION (EXPIRED)", "good"],
    ["DETERMINATION ISSUED - WITHDRAWN", "withdrawn"],
    ["INVALIDATED", "bad"],
    ["PENDING QUALITY AND COMPLIANCE REVIEW - UNASSIGNED", "wait"],
    // Out of filing order: soft blue.
    ["APPLICATION ON HOLD", "aside"],
    ["RFI ISSUED", "aside"],
    ["NOD ISSUED", "aside"],
    ["NRM ISSUED", "aside"],
    ["RECONSIDERATION APPEALS", "aside"],
    ["PENDING BALCA", "aside"],
    ["PENDING CENTER DIRECTOR REVIEW", "aside"],
    // Decided some other way, or nothing to show.
    ["ARCHIVED", "flat"],
    ["BALCA AFFIRMED", "flat"],
    ["BALCA OVERTURNED", "flat"],
    ["RETURNED UNPROCESSED", "flat"],
    ["", "flat"],
    // A word nothing knows reads as waiting, the sweep's own default.
    ["SOMETHING NEW", "wait"],
  ])("%s is %s", (status, tint) => {
    expect(caseStatusTint(status)).toBe(tint);
  });

  it("keeps its rules stateless and plain, so Python reads them the same", () => {
    for (const { re } of CASE_STATUS_TINT_RULES) {
      // A global or sticky regex remembers lastIndex between test() calls, and a flag Python lacks changes meaning.
      expect(re.flags).toBe("");
      expect(re.source).not.toMatch(/\(\?<|\\[pPk]/);
    }
    // A denial is read before anything else, so "DENIED - BALCA AFFIRMED" never reaches the Board's ruling.
    expect(CASE_STATUS_TINT_RULES[0]!.tint).toBe("bad");
  });

  it("gives every tint a soft fill", () => {
    for (const tint of ["wait", "good", "withdrawn", "bad", "aside"] as const) {
      expect(CASE_STATUS_FILL[tint]).toMatch(/^bg-soft-/);
    }
  });
});
