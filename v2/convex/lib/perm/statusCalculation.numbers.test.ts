/**
 * A number on a step means the step has started, dates or not: a road holding only an I-140 receipt is at the I-140,
 * never the wage request. A date on the step still decides how far along it is.
 */
import { describe, expect, it } from "vitest";
import { calculateAutoStatus, getWaitingPeriod } from "./statusCalculation";

describe("a step's number places the road there", () => {
  it("puts an employment road with only an I-140 receipt at the I-140, filed", () => {
    expect(calculateAutoStatus({ i140ReceiptNumber: "IOE0000000086" })).toEqual({ caseStatus: "i140", progressStatus: "filed" });
  });
  it("puts a road with only a PERM case number at PERM, filed", () => {
    expect(calculateAutoStatus({ caseNumber: "G-100-26212-140019" })).toEqual({ caseStatus: "eta9089", progressStatus: "filed" });
  });
  it("puts a road with only a wage request number at the wage request, filed", () => {
    expect(calculateAutoStatus({ pwdCaseNumber: "P-100-26152-966538" })).toEqual({ caseStatus: "pwd", progressStatus: "filed" });
  });
  it("puts a road with only an I-485 receipt at the I-485, filed", () => {
    expect(calculateAutoStatus({ i485ReceiptNumber: "IOE0000000087" }).caseStatus).toBe("i485");
  });
  it("puts a family road with only its I-130 receipt at the I-130, filed", () => {
    expect(calculateAutoStatus({ caseBasis: "family", i130ReceiptNumber: "IOE0000000088" })).toEqual({ caseStatus: "i130", progressStatus: "filed" });
  });
  it("puts a self-petition with only its I-140 receipt at the I-140, filed, with no PERM step", () => {
    expect(calculateAutoStatus({ ebCategory: "EB-2-NIW", i140ReceiptNumber: "IOE0000000089" } as never)).toEqual({ caseStatus: "i140", progressStatus: "filed" });
  });
  it("still lets a date say more than a number: an approved I-140 is approved", () => {
    expect(calculateAutoStatus({ i140ReceiptNumber: "IOE0000000086", i140FilingDate: "2026-03-01", i140ApprovalDate: "2026-06-01" }).progressStatus).toBe("approved");
  });
  it("never reads a wage request's number in the DOL case number box as a filed PERM", () => {
    const n = "P-100-26152-966538";
    expect(calculateAutoStatus({ caseNumber: n, pwdCaseNumber: n, pwdFilingDate: "2026-06-01" })).toEqual({ caseStatus: "pwd", progressStatus: "filed" });
    expect(calculateAutoStatus({ caseNumber: n })).toEqual({ caseStatus: "pwd", progressStatus: "filed" });
    expect(calculateAutoStatus({ caseNumber: n, pwdDeterminationDate: "2026-11-01" }).caseStatus).toBe("recruitment");
  });
  it("never reads an H-1B LCA, a USCIS receipt or an office's own reference as a filed PERM", () => {
    for (const caseNumber of ["I-200-26152-966538", "IOE0000000086", "A-7", "2026-114"]) {
      expect(calculateAutoStatus({ caseNumber }), caseNumber).toEqual({ caseStatus: "pwd", progressStatus: "working" });
    }
  });
  it("reads the I-140's receipt day and an I-589's receipt number as filings", () => {
    expect(calculateAutoStatus({ eta9089CertificationDate: "2026-06-01", i140ReceiptDate: "2026-07-01" })).toEqual({ caseStatus: "i140", progressStatus: "filed" });
    expect(calculateAutoStatus({ caseBasis: "asylum", i589ReceiptNumber: "IOE0000000086" })).toEqual({ caseStatus: "i485", progressStatus: "filed" });
  });
  it("runs no waiting period once the ETA 9089 has a number", () => {
    const done = {
      pwdDeterminationDate: "2026-05-01", jobOrderStartDate: "2026-10-01", jobOrderEndDate: "2026-11-02", sundayAdFirstDate: "2026-10-04",
      sundayAdSecondDate: "2026-10-11", noticeOfFilingStartDate: "2026-10-05", noticeOfFilingEndDate: "2026-10-20",
    };
    expect(getWaitingPeriod(done, "2026-11-10")).not.toBeNull();
    expect(getWaitingPeriod({ ...done, eta9089CaseNumber: "G-100-26212-140019" }, "2026-11-10")).toBeNull();
  });
  it("reads a PERM number typed only in the ETA 9089's own box", () => {
    expect(calculateAutoStatus({ caseNumber: "2026-114", eta9089CaseNumber: "G-100-26212-140019" }).caseStatus).toBe("eta9089");
  });
});

describe("DOL's live record says certified before its file prints the day", () => {
  const filed = { caseNumber: "G-100-26001-000001", eta9089FilingDate: "2026-01-01" };

  it("puts the case at the I-140, with no certification date", () => {
    expect(calculateAutoStatus({ ...filed, liveStatus: "CERTIFIED" })).toEqual({ caseStatus: "i140", progressStatus: "working" });
  });

  it("stays at the ETA 9089 while DOL is reviewing, and after a denial or a withdrawal", () => {
    for (const liveStatus of ["ANALYST REVIEW", "DENIED", "WITHDRAWN", undefined, null, ""]) {
      expect(calculateAutoStatus({ ...filed, liveStatus }).caseStatus).toBe("eta9089");
    }
  });

  it("reads a certified status as the PERM's only when the number is a PERM's", () => {
    expect(calculateAutoStatus({ caseNumber: "P-100-26001-000001", pwdFilingDate: "2026-01-01", liveStatus: "CERTIFIED" }).caseStatus).not.toBe("i140");
  });

  it("keeps a later step where the case is, and a denial the person entered", () => {
    expect(calculateAutoStatus({ ...filed, liveStatus: "CERTIFIED", i140FilingDate: "2026-11-02" })).toEqual({ caseStatus: "i140", progressStatus: "filed" });
    expect(calculateAutoStatus({ ...filed, liveStatus: "CERTIFIED", eta9089DenialDate: "2026-10-20" }).caseStatus).toBe("eta9089");
  });
});
