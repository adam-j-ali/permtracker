import { describe, expect, it } from "vitest";

import { pwdReviewDue } from "./pwdReview";

// 20 CFR 656.41(a): the request goes in "within 30 days of the date from when the PWD was issued".
describe("pwdReviewDue: the last day to ask DOL to review a wage", () => {
  it("is the 30th day after the determination, that day included, and never moved off a weekend", () => {
    // Dec 23 2026 + 30 days, by hand: 8 days to Dec 31, 22 into January. Jan 22 2027 is a Friday.
    expect(pwdReviewDue({ pwdDeterminationDate: "2026-12-23" }, "2026-12-23")).toBe("2027-01-22");
    expect(pwdReviewDue({ pwdDeterminationDate: "2026-12-23" }, "2027-01-22")).toBe("2027-01-22");
    expect(pwdReviewDue({ pwdDeterminationDate: "2026-12-23" }, "2027-01-23")).toBeNull();
    // Nov 26 + 30 is Saturday Dec 26 2026.
    expect(pwdReviewDue({ pwdDeterminationDate: "2026-11-26" }, "2026-12-01")).toBe("2026-12-26");
  });

  it("says nothing without a determination, before it, on a closed case, or once the PERM is filed on that wage", () => {
    const c = { pwdDeterminationDate: "2026-12-10" };
    const today = "2026-12-23";
    expect(pwdReviewDue({}, today)).toBeNull();
    expect(pwdReviewDue({ pwdDeterminationDate: "soon" }, today)).toBeNull();
    expect(pwdReviewDue({ pwdDeterminationDate: "2026-12-24" }, today)).toBeNull();
    expect(pwdReviewDue({ ...c, caseStatus: "closed" }, today)).toBeNull();
    expect(pwdReviewDue({ ...c, eta9089FilingDate: "2026-12-20" }, today)).toBeNull();
    expect(pwdReviewDue({ ...c, caseNumber: "G-100-26182-000001" }, today)).toBeNull();
    // The wage request's own number in that box is no PERM.
    expect(pwdReviewDue({ ...c, caseNumber: "P-100-26182-000001" }, today)).toBe("2027-01-09");
  });
});
