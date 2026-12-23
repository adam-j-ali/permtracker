import { describe, expect, it } from "vitest";

import { pwdReviewLine } from "../PwdReviewNote";

/** A wage review's line: what DOL answered, and the next last day only while it can still be used. */
describe("pwdReviewLine", () => {
  const answered = { pwdRedeterminationAskedDate: "2026-11-10", pwdRedeterminationAnsweredDate: "2026-12-04", pwdRedeterminationOutcome: "affirmed" };

  it("names the last day to ask for the next review, through that day", () => {
    const line = "Redetermination: answered December 4, 2026. DOL kept the wage. The last day to ask for Center Director review is January 3, 2027, 30 days after that answer.";
    expect(pwdReviewLine(answered, "2026-12-23")).toBe(line);
    expect(pwdReviewLine(answered, "2027-01-03")).toBe(line);
  });

  it("names no day once it has passed, the PERM is filed or the case is closed", () => {
    const said = "Redetermination: answered December 4, 2026. DOL kept the wage.";
    expect(pwdReviewLine(answered, "2027-01-04")).toBe(said);
    expect(pwdReviewLine({ ...answered, eta9089FilingDate: "2026-12-20" }, "2026-12-23")).toBe(said);
    expect(pwdReviewLine({ ...answered, caseStatus: "closed" }, "2026-12-23")).toBe(said);
  });

  it("says who has it while it waits, and nothing with no review", () => {
    expect(pwdReviewLine({ pwdBalcaAskedDate: "2026-12-10" }, "2026-12-23")).toBe("BALCA review: requested December 10, 2026, waiting for BALCA's answer.");
    expect(pwdReviewLine({ pwdDeterminationDate: "2026-12-01" }, "2026-12-23")).toBeNull();
  });
});
