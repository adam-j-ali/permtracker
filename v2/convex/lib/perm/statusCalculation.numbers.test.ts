/**
 * A number on a step means the step has started, dates or not: a road holding only an I-140 receipt is at the I-140,
 * never the wage request. A date on the step still decides how far along it is.
 */
import { describe, expect, it } from "vitest";
import { calculateAutoStatus } from "./statusCalculation";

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
});
