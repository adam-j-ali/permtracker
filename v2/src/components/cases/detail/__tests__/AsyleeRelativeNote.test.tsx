// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AsyleeRelativeNote } from "../AsyleeRelativeNote";

const granted = { caseBasis: "asylum", asylumDecisionDate: "2025-01-10", asylumOfficeOutcome: "granted" };
const words = (caseData: Record<string, unknown>, { today = "2026-12-23", open = true } = {}) => render(<AsyleeRelativeNote caseData={caseData} today={today} open={open} />).container.textContent ?? "";

describe("the last day to file an I-730", () => {
  it("names the day through the day itself, and says it's over the day after", () => {
    expect(words(granted)).toContain("by January 10, 2027, two years from the grant");
    expect(words(granted, { today: "2027-01-10" })).toContain("by January 10, 2027");
    expect(words(granted, { today: "2027-01-11" })).toContain("ended January 10, 2027");
  });

  it("doesn't say asylum was granted when the case doesn't", () => {
    expect(words({ ...granted, asylumOfficeOutcome: undefined })).toContain("If asylum was granted, you can");
  });

  it("says nothing on a denial, another kind of case, while it's off, or once it's decided, and no day once it's filed", () => {
    expect(words({ ...granted, asylumOfficeOutcome: "denied" })).toBe("");
    expect(words({ ...granted, caseBasis: "family" })).toBe("");
    expect(words(granted, { open: false })).toBe("");
    expect(words({ ...granted, i730FilingDate: "2025-06-01", i730ApprovalDate: "2026-02-01" })).toBe("");
    expect(words({ ...granted, i730FilingDate: "2025-06-01" })).not.toContain("2027");
  });
});
