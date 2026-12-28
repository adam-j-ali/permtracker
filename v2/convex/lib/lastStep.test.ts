import { describe, expect, it } from "vitest";
import { lastStepOf } from "./lastStep";

const TODAY = "2026-12-26";

describe("the last thing that happened on a case", () => {
  const perm = { caseStatus: "eta9089", caseBasis: "employment", pwdFilingDate: "2025-10-02", pwdDeterminationDate: "2026-02-12", eta9089FilingDate: "2026-06-11" };

  it("is its newest step with a day", () => {
    expect(lastStepOf(perm, TODAY)).toEqual({ label: "PERM filed", date: "2026-06-11" });
  });

  it("is never a day still ahead, so an interview next month waits its turn", () => {
    expect(lastStepOf({ ...perm, eta9089CertificationDate: "2026-09-08", i140FilingDate: "2026-10-01", i485FilingDate: "2026-10-05", i485InterviewDate: "2027-01-20" }, TODAY)).toEqual({ label: "I-485 filed", date: "2026-10-05" });
  });

  it("is never the first or the last day to file, though both went by", () => {
    const recruited = { caseStatus: "recruitment", caseBasis: "employment", pwdFilingDate: "2026-01-05", pwdDeterminationDate: "2026-05-01", pwdExpirationDate: "2026-12-10", sundayAdFirstDate: "2026-06-07", sundayAdSecondDate: "2026-06-14", jobOrderStartDate: "2026-06-08", jobOrderEndDate: "2026-07-10", noticeOfFilingStartDate: "2026-06-08", noticeOfFilingEndDate: "2026-06-22" };
    expect(lastStepOf(recruited, TODAY)?.label).not.toMatch(/day to file/);
    expect(lastStepOf(recruited, TODAY)?.date).toBe("2026-07-10");
  });

  it("is nothing on a case with no date", () => {
    expect(lastStepOf({ caseStatus: "pwd", caseBasis: "employment" }, TODAY)).toBeNull();
  });

  it("on a work visa is a filing or an answer, never its period, its season or a due day", () => {
    expect(lastStepOf({ caseStatus: "pwd", caseType: "h1b", lcaCertificationDate: "2026-03-10", h1bFilingDate: "2026-04-01", h1bStartDate: "2026-10-01", lcaEndDate: "2026-11-01" }, TODAY)).toEqual({ label: "H-1B petition filed", date: "2026-04-01" });
    expect(lastStepOf({ caseStatus: "pwd", caseType: "h2b", h2JobOrderDate: "2026-08-02", h2ApplicationDate: "2026-08-03", h2DateOfNeed: "2026-11-01", h2RecruitmentReportDue: "2026-09-01" }, TODAY)).toEqual({ label: "Labor certification filed", date: "2026-08-03" });
  });
});
