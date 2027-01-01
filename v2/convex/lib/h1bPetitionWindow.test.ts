/** When an H-1B petition not yet filed can be, on the person's own case (h1bPetitionWindow). */
import { describe, expect, it } from "vitest";
import { h1bPetitionWindow } from "./road/h1bPetitionWindow";

const CAP = { caseType: "h1b", h1bStartDate: "2027-10-01" };
const NOTICE = "If this is a cap petition, the last day to file is on the registration's selection notice. USCIS gives at least 90 days.";

describe("the window an H-1B petition can be filed in", () => {
  it("opens six months before the job starts: April 1 for an October 1 start", () => {
    expect(h1bPetitionWindow(CAP, "2026-12-23")).toEqual(["The petition can be filed from April 1, 2027, six months before the job starts on October 1, 2027.", NOTICE]);
    expect(h1bPetitionWindow(CAP, "2027-03-31")![0]).toContain("can be filed from April 1, 2027");
    expect(h1bPetitionWindow(CAP, "2027-04-01")![0]).toBe("The petition can be filed now. The window opened April 1, 2027, six months before the job starts on October 1, 2027.");
  });

  it("says nothing of a selection notice for another start day, and never works out a last day", () => {
    expect(h1bPetitionWindow({ caseType: "h1b", h1bStartDate: "2027-08-31" }, "2026-12-23")).toEqual(["The petition can be filed from February 28, 2027, six months before the job starts on August 31, 2027."]);
    expect(h1bPetitionWindow(CAP, "2026-12-23")!.join(" ")).not.toMatch(/June|July/);
  });

  it("is silent once it's filed, decided or started, or with no start day", () => {
    for (const more of [{ h1bFilingDate: "2027-04-02" }, { h1bReceiptNumber: "IOE0000000001" }, { h1bApprovalDate: "2027-05-01" }, { h1bDenialDate: "2027-05-01" }, { h1bStartDate: undefined }, { h1bStartDate: "2026-10-01" }, { h1bStartDate: "2027-13-40" }])
      expect(h1bPetitionWindow({ ...CAP, ...more }, "2026-12-23"), JSON.stringify(more)).toBeNull();
  });
});
