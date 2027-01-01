import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { PetitionDeniedNote } from "../PetitionDeniedNote";

const text = (caseData: Record<string, unknown>) => render(<PetitionDeniedNote caseData={caseData} />).container.textContent ?? "";

describe("what a denied petition says", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-20T17:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("leads with the last day, and says who may file", () => {
    const said = text({ i140DenialDate: "2026-11-02" });
    expect(said).toContain("by December 2, 2026, or December 7, 2026 if USCIS mailed the decision");
    expect(said).toContain("Only the employer that filed the petition");
    expect(said).toContain("by the same day. How long USCIS takes on an I-290B");
    expect(text({ ebCategory: "EB-2-NIW", i140DenialDate: "2026-11-02" })).toContain("Only whoever filed the petition");
    expect(text({ caseBasis: "family", i130DenialDate: "2026-11-02" })).toContain("The Board of Immigration Appeals hears the appeal, on Form EOIR-29");
  });

  it("offers no appeal day once it has passed, and nothing on an approved petition", () => {
    vi.setSystemTime(new Date("2026-12-08T17:00:00Z"));
    expect(text({ i140DenialDate: "2026-11-02" })).toContain("ended on December 7, 2026");
    expect(text({ i140DenialDate: "2026-11-02", i140ApprovalDate: "2026-12-05" })).toBe("");
  });
});
