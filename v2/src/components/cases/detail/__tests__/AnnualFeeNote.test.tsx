// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AnnualFeeNote } from "../AnnualFeeNote";

const filed = { i589FilingDate: "2025-03-04" };
const words = (caseData: Record<string, unknown>) => render(<AnnualFeeNote caseData={caseData} />).container.textContent ?? "";

describe("the annual asylum fee on a case", () => {
  it("says the fee, the 30 days and that the penalties are on hold, and never works out the case's own date", () => {
    const text = words(filed);
    expect(text).toContain("$105 in fiscal year 2027");
    expect(text).toContain("30 days from the notice's date");
    expect(text).toContain("on hold on August 5, 2026");
    expect(text).toContain("still charges the fee");
    expect(text).not.toMatch(/March|2028|Mar 4/);
    expect(screen.getByRole("link", { name: /fee date/ })).toHaveAttribute("href", "/tools/asylum-clock");
  });

  it("gives a court case the court's own words, not USCIS's", () => {
    for (const court of [{ immigrationCourt: "MIA" }, { courtHearings: [{ date: "2027-01-05" }] }]) {
      const text = words({ ...filed, ...court });
      expect(text).toContain("immigration courts charge");
      expect(text).not.toContain("$105");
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
