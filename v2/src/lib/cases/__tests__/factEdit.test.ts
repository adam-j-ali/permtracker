/**
 * A date changed on the case page keeps the case form's rules: what's worked out from it moves with it, what it clears
 * is said and sent, a day the form refuses is refused, and nothing else is sent.
 */
import { describe, expect, it } from "vitest";

import { planFactEdit } from "../factEdit";
import { calculateI140FilingDeadline, calculatePWDExpiration } from "@/lib/perm";

const CASE = {
  _id: "case1",
  employerName: "Example Co",
  positionTitle: "Engineer",
  caseStatus: "eta9089",
  progressStatus: "filed",
  pwdFilingDate: "2025-01-06",
  pwdDeterminationDate: "2025-07-01",
  pwdExpirationDate: calculatePWDExpiration("2025-07-01"),
  jobOrderStartDate: "2025-07-14",
  jobOrderEndDate: "2025-08-15",
  sundayAdFirstDate: "2025-07-20",
  sundayAdSecondDate: "2025-07-27",
  noticeOfFilingStartDate: "2025-07-14",
  noticeOfFilingEndDate: "2025-07-28",
  eta9089FilingDate: "2025-10-01",
};
const plan = (field: string, value: string | number | boolean | undefined, over: Record<string, unknown> = {}) => planFactEdit({ ...CASE, ...over }, field as never, value);

describe("a fact changed on the case page", () => {
  it("sends the one field and nothing else", () => {
    expect(plan("eta9089CaseNumber", "G-100-25274-000000")).toEqual({ payload: { eta9089CaseNumber: "G-100-25274-000000" }, also: [], doubt: null, problem: null });
    expect(plan("pwdFilingDate", CASE.pwdFilingDate).payload).toEqual({});
  });

  it("moves the expiration with the certification, and says so", () => {
    const p = plan("eta9089CertificationDate", "2026-06-15");
    expect(p.problem).toBeNull();
    expect(p.payload).toEqual({ eta9089CertificationDate: "2026-06-15", eta9089ExpirationDate: calculateI140FilingDeadline("2026-06-15") });
    expect(p.also).toHaveLength(1);
    expect(p.also[0]).toMatch(/^ETA 9089 Expiration Date will be /);
  });

  it("clears what an emptied date held up, as nulls the save takes", () => {
    const p = plan("eta9089FilingDate", undefined, { eta9089CertificationDate: "2026-06-15", eta9089ExpirationDate: calculateI140FilingDeadline("2026-06-15") });
    expect(p.payload).toEqual({ eta9089FilingDate: null, eta9089CertificationDate: null, eta9089ExpirationDate: null });
    expect(p.also).toEqual(["ETA 9089 Certification Date will be cleared.", "ETA 9089 Expiration Date will be cleared."]);
  });

  it("puts a denial in place of an approval", () => {
    const over = { i140FilingDate: "2026-07-01", i140ApprovalDate: "2026-08-03", eta9089CertificationDate: "2026-06-15", eta9089ExpirationDate: calculateI140FilingDeadline("2026-06-15") };
    expect(plan("i140DenialDate", "2026-08-10", over).payload).toEqual({ i140DenialDate: "2026-08-10", i140ApprovalDate: null });
  });

  it("names the order of the edited date itself before what it upsets further on", () => {
    // The added method is the first thing the form's own check would name.
    const over = { isProfessionalOccupation: true, additionalRecruitmentMethods: [{ method: "job_fair", date: "2025-07-20", description: "" }] };
    const p = plan("pwdDeterminationDate", "2025-01-02", over);
    expect(p.problem).toBeTruthy();
    expect(p.problem).not.toMatch(/Recruitment|Sunday|Job Order|Notice/i);
    expect(p.doubt).toBeNull();
  });

  it("refuses what the form refuses", () => {
    expect(plan("sundayAdFirstDate", "2025-07-21").problem).toMatch(/Sunday/);
    expect(plan("eta9089CertificationDate", "2025-09-01").problem).toBeTruthy();
    // A decision can't be dated after today (V-DT-02).
    expect(plan("eta9089CertificationDate", "2099-01-05").problem).toBeTruthy();
    // It waits for the filing, as its box in the form does.
    expect(plan("i140ApprovalDate", "2026-08-03").problem).toBe("Enter I-140 filing date first.");
  });

  it("turns premium processing off with a no, never by leaving it out", () => {
    expect(plan("i140PremiumProcessing", false, { i140PremiumProcessing: true }).payload).toEqual({ i140PremiumProcessing: false });
  });
});
