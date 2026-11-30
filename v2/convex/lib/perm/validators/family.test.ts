import { describe, it, expect } from "vitest";
import { validateFamily } from "./family";
import { validateCase } from "./validateCase";
import { mapToValidatorFormat } from "../utils/fieldMapper";

const ruleIds = (r: { errors: readonly { ruleId: string }[] }) => r.errors.map((e) => e.ruleId);

describe("validateFamily", () => {
  it("passes an employment case with nothing of a family case on it, and an empty family case", () => {
    expect(validateFamily({}).valid).toBe(true);
    expect(validateFamily({ case_basis: "family" }).valid).toBe(true);
  });

  it("refuses an I-130 approval, receipt or denial before its filing; the same day passes", () => {
    const base = { case_basis: "family" as const, i130_filing_date: "2025-03-01" };
    expect(ruleIds(validateFamily({ ...base, i130_approval_date: "2025-02-01" }))).toEqual(["V-FAM-01"]);
    expect(ruleIds(validateFamily({ ...base, i130_receipt_date: "2025-02-27" }))).toEqual(["V-FAM-02"]);
    expect(ruleIds(validateFamily({ ...base, i130_denial_date: "2025-02-01" }))).toEqual(["V-FAM-03"]);
    expect(
      ruleIds(validateFamily({ ...base, i130_receipt_date: "2025-03-01", i130_approval_date: "2025-03-01" })),
    ).toEqual([]);
  });

  it("keeps the two kinds apart: no I-130 or family category on an employment case", () => {
    expect(ruleIds(validateFamily({ i130_filing_date: "2025-03-01" }))).toEqual(["V-FAM-04"]);
    expect(ruleIds(validateFamily({ case_basis: "employment", family_category: "F2A" }))).toEqual(["V-FAM-04"]);
  });

  it("and no PERM, I-140 or employment category on a family case", () => {
    expect(ruleIds(validateFamily({ case_basis: "family", pwd_filing_date: "2025-01-01" }))).toEqual(["V-FAM-05"]);
    expect(ruleIds(validateFamily({ case_basis: "family", eta9089_filing_date: "2025-01-01" }))).toEqual(["V-FAM-05"]);
    expect(ruleIds(validateFamily({ case_basis: "family", i140_filing_date: "2025-01-01" }))).toEqual(["V-FAM-05"]);
    expect(ruleIds(validateFamily({ case_basis: "family", eb_category: "EB-2" }))).toEqual(["V-FAM-05"]);
  });

  it("runs inside validateCase, from the case's own field names", () => {
    const bad = mapToValidatorFormat({
      caseBasis: "family",
      familyCategory: "F1",
      i130FilingDate: "2025-03-01",
      i130ApprovalDate: "2025-02-01",
    });
    expect(ruleIds(validateCase(bad))).toEqual(["V-FAM-01"]);
    const good = mapToValidatorFormat({
      caseBasis: "family",
      familyCategory: "F1",
      i130FilingDate: "2025-03-01",
      i130ApprovalDate: "2025-09-01",
      i485FilingDate: "2025-10-01",
    });
    expect(validateCase(good).valid).toBe(true);
    // A case saved before the basis existed is employment-based and keeps validating as it did.
    expect(validateCase(mapToValidatorFormat({ pwdFilingDate: "2025-01-01" })).valid).toBe(true);
  });
});
