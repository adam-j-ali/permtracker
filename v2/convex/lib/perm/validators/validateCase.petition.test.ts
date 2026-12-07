/**
 * A case whose category needs no labor certification keeps the PERM dates it held, hidden: the PERM rules never judge
 * them, since a person can't see them to fix them. Its I-140, evidence requests and green card steps are judged as any.
 */
import { describe, expect, it } from "vitest";

import { validateCase, type ValidationCaseData } from "./validateCase";

const blank: ValidationCaseData = {
  pwd_filing_date: null,
  pwd_determination_date: null,
  pwd_expiration_date: null,
  sunday_ad_first_date: null,
  sunday_ad_second_date: null,
  job_order_start_date: null,
  job_order_end_date: null,
  notice_of_filing_start_date: null,
  notice_of_filing_end_date: null,
  recruitment_start_date: null,
  recruitment_end_date: null,
  is_professional_occupation: false,
  eta9089_filing_date: null,
  eta9089_certification_date: null,
  eta9089_expiration_date: null,
  i140_filing_date: null,
  i140_approval_date: null,
  rfi_received_date: null,
  rfi_due_date: null,
  rfi_submitted_date: null,
  rfe_received_date: null,
  rfe_due_date: null,
  rfe_submitted_date: null,
};

/** PERM dates out of order, and an I-140 filed before the certification they name. */
const keptPerm: ValidationCaseData = {
  ...blank,
  pwd_filing_date: "2025-05-01",
  pwd_determination_date: "2025-04-01",
  eta9089_certification_date: "2025-09-01",
  i140_filing_date: "2025-06-02",
};

describe("validateCase on a case with no PERM", () => {
  it("never judges the PERM dates it kept", () => {
    const result = validateCase({ ...keptPerm, eb_category: "EB-2-NIW" });
    expect(result.errors).toEqual([]);
  });

  it("still judges them on a case that needs a labor certification", () => {
    const ids = validateCase({ ...keptPerm, eb_category: "EB-2" }).errors.map((e) => e.ruleId);
    expect(ids).toContain("V-I140-01");
    expect(ids.some((id) => id.startsWith("V-PWD"))).toBe(true);
  });

  it("still judges its own I-140", () => {
    const ids = validateCase({ ...blank, eb_category: "EB-1A", i140_filing_date: "2026-03-02", i140_approval_date: "2026-01-02" }).errors.map(
      (e) => e.ruleId,
    );
    expect(ids).toContain("V-I140-03");
  });
});
