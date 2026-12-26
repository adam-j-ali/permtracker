/** USCIS's posted time for a work visa's petition, counted from this one's filing. */
import { describe, expect, it } from "vitest";

import { visaPetitionLine, type StepFiguresPayload } from "../caseStepEstimates";
import { visaPetitionTimes } from "../caseStepFigures";
import type { UscisPosted } from "../uscisPosted";

const TODAY = "2026-12-25";
const row = (form: string, label: string, posted: number | null) => ({ form, subtype: label, office: "SCD", officeLabel: "Service Center Operations", label, posted });
const posted = {
  published: "2026-12-15",
  newest: [
    row("I-129", "H-1B - Specialty occupation - Visa to be issued abroad", 16),
    row("I-129", "H-1B - Specialty occupation - Change of status in the U.S.", 6),
    row("I-129", "H-2B - Temporary nonagricultural workers", 4.5),
    row("I-129", "H-3 - Temporary trainees", 20.5),
    row("I-129", "H-2A - Temporary agricultural workers - Named Beneficiary", null),
    row("I-129CW", "CW-1 - CNMI-Only Nonimmigrant Transitional Worker", 14),
  ],
} as unknown as UscisPosted;
const figures = { petitionVisas: visaPetitionTimes(posted, TODAY) } as unknown as StepFiguresPayload;
const line = (c: Record<string, unknown>) => visaPetitionLine(c, figures, TODAY, (d) => d);

describe("a work visa petition by USCIS's posted time", () => {
  it("reads each visa's own row, and none where USCIS prints no time", () => {
    expect(figures.petitionVisas).toMatchObject({ h1b: { min: 6, max: 16 }, h2b: { min: 4.5, max: 4.5 }, cw1: { min: 14, max: 14 } });
    expect(figures.petitionVisas).not.toHaveProperty("h2a");
  });

  it("counts from this petition's filing, both ends for an H-1B", () => {
    expect(line({ caseType: "h2b", h2PetitionFilingDate: "2026-11-20" })).toBe("By USCIS's posted time (as of 2026-12-15), 8 in 10 are decided by 2027-04-06.");
    expect(line({ caseType: "h1b", h1bFilingDate: "2026-11-15" })).toMatch(/by 2027-05-17 for the quickest kind .* by 2028-03-16 for the slowest/);
  });

  it("says a day behind us has passed", () => {
    expect(line({ caseType: "h2b", h2PetitionFilingDate: "2026-01-02" })).toMatch(/That day has passed\.$/);
  });

  it("says nothing once decided, premium, answered for or not filed", () => {
    const c = { caseType: "h2b", h2PetitionFilingDate: "2026-11-20" };
    for (const more of [{ h2PetitionApprovalDate: "2026-12-01" }, { h2PetitionDenialDate: "2026-12-01" }, { premiumStartDate: "2026-11-20" }, { rfeEntries: [{ id: "r" }] }, { petitionRevokedDate: "2026-12-02" }]) expect(line({ ...c, ...more })).toBeNull();
    expect(line({ caseType: "h2b" })).toBeNull();
    expect(line({ caseType: "h2a", h2PetitionFilingDate: "2026-11-20" })).toBeNull();
  });
});
