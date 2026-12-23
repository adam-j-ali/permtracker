// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AnnualFeeNote } from "../AnnualFeeNote";

const filed = { i589FilingDate: "2025-03-04" };
const words = (caseData: Record<string, unknown>, today = "2026-12-22") => render(<AnnualFeeNote caseData={caseData} today={today} />).container.textContent ?? "";

describe("the annual asylum fee on a case", () => {
  it("says the day this case's fee next falls due, by the calculator's own rule", () => {
    // Filed after October 1, 2024: each anniversary of filing.
    expect(words(filed)).toContain("next falls due on March 4, 2027");
    expect(words(filed, "2027-03-04")).toContain("next falls due on March 4, 2027");
    expect(words(filed, "2027-03-05")).toContain("next falls due on March 4, 2028");
    // Pending all of fiscal year 2025: each September 30.
    expect(words({ i589FilingDate: "2023-06-01" })).toContain("next falls due on September 30, 2027");
  });

  it("says the fee, who pays it, the 30 days and that the penalties are on hold", () => {
    const text = words(filed);
    expect(text).toContain("paid by the principal applicant only");
    expect(text).toContain("$105 in fiscal year 2027");
    expect(text).toContain("30 days from the notice's date");
    expect(text).toContain("on hold on August 5, 2026");
    expect(text).toContain("still charges the fee");
    expect(screen.getByRole("link", { name: /asylum clock/ })).toHaveAttribute("href", "/tools/asylum-clock");
  });

  it("gives a court case the court's own words, not USCIS's", () => {
    for (const court of [{ immigrationCourt: "MIA" }, { courtHearings: [{ date: "2027-01-05" }] }]) {
      const text = words({ ...filed, ...court });
      expect(text).toContain("immigration courts charge");
      expect(text).not.toContain("$105");
      expect(text).not.toContain("falls due");
    }
  });

  it("says nothing before the I-589 is filed or once it's decided, and speaks again after a remand", () => {
    expect(words({})).toBe("");
    expect(words({ ...filed, asylumDecisionDate: "2026-01-02" })).toBe("");
    const judged = { ...filed, immigrationCourt: "MIA", asylumJudgeDecisionDate: "2026-01-02" };
    expect(words(judged)).toBe("");
    expect(words({ ...judged, asylumRemandDate: "2026-06-02" })).toContain("immigration courts charge");
  });
});
