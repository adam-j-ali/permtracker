import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { calculateAutoStatus, calculateGreenCardStatus, type StatusCalculationInput } from "./statusCalculation";

/** A family-based case: a relative's I-130 starts it, with no PERM and no I-140. */
const family: StatusCalculationInput = { caseBasis: "family", familyCategory: "F2A" };
const filed: StatusCalculationInput = { ...family, i130FilingDate: "2024-03-01", i130ReceiptDate: "2024-03-08" };
const approved: StatusCalculationInput = { ...filed, i130ApprovalDate: "2025-02-01" };

describe("calculateAutoStatus for a family-based case", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts at the I-130, working, never at the PWD", () => {
    expect(calculateAutoStatus(family)).toEqual({ caseStatus: "i130", progressStatus: "working" });
    expect(calculateAutoStatus({ caseBasis: "family" })).toEqual({ caseStatus: "i130", progressStatus: "working" });
  });

  it("is filed once the I-130 is filed or its receipt came, and approved at its approval", () => {
    expect(calculateAutoStatus({ ...family, i130FilingDate: "2024-03-01" })).toEqual({
      caseStatus: "i130",
      progressStatus: "filed",
    });
    expect(calculateAutoStatus({ ...family, i130ReceiptDate: "2024-03-08" })).toEqual({
      caseStatus: "i130",
      progressStatus: "filed",
    });
    expect(calculateAutoStatus(approved)).toEqual({ caseStatus: "i130", progressStatus: "approved" });
  });

  it("closes on an I-130 denial, unless an approval is on the case too (an approval wins, as with the I-140)", () => {
    expect(calculateAutoStatus({ ...filed, i130DenialDate: "2025-01-10" })).toEqual({
      caseStatus: "closed",
      progressStatus: "filed",
    });
    expect(calculateAutoStatus({ ...approved, i130DenialDate: "2024-12-01" })).toEqual({
      caseStatus: "i130",
      progressStatus: "approved",
    });
  });

  it("answers an open RFE at the I-130 while it's pending", () => {
    const rfe = [{ receivedDate: "2024-08-01" }];
    expect(calculateAutoStatus({ ...filed, rfeEntries: rfe })).toEqual({ caseStatus: "i130", progressStatus: "rfi_rfe" });
    // Answered: back to filed.
    expect(
      calculateAutoStatus({ ...filed, rfeEntries: [{ receivedDate: "2024-08-01", responseSubmittedDate: "2024-09-01" }] }),
    ).toEqual({ caseStatus: "i130", progressStatus: "filed" });
  });

  it("puts an open RFE on the green card step once the I-130 is approved and that step has begun", () => {
    const rfe = [{ receivedDate: "2025-08-01" }];
    expect(calculateAutoStatus({ ...approved, i485FilingDate: "2025-03-01", rfeEntries: rfe })).toEqual({
      caseStatus: "i485",
      progressStatus: "rfi_rfe",
    });
    // Approved, nothing past it yet: the RFE still sits at the I-130.
    expect(calculateAutoStatus({ ...approved, rfeEntries: rfe })).toEqual({ caseStatus: "i130", progressStatus: "rfi_rfe" });
  });

  it("moves an approved I-130 to the chosen path's first step once the path is chosen, not a pending one", () => {
    expect(calculateAutoStatus({ ...approved, greenCardPath: "consular" })).toEqual({
      caseStatus: "consular",
      progressStatus: "working",
    });
    expect(calculateAutoStatus({ ...approved, greenCardPath: "adjustment" })).toEqual({
      caseStatus: "i485",
      progressStatus: "working",
    });
    expect(calculateAutoStatus({ ...filed, greenCardPath: "adjustment" })).toEqual({
      caseStatus: "i130",
      progressStatus: "filed",
    });
  });

  it("follows the I-485 filed with a pending I-130 (an immediate relative files both together)", () => {
    expect(
      calculateAutoStatus({ caseBasis: "family", familyCategory: "IR", i130FilingDate: "2025-01-02", i485FilingDate: "2025-01-02" }),
    ).toEqual({ caseStatus: "i485", progressStatus: "filed" });
  });

  it("walks the consulate and the card like an employment case does", () => {
    const nvc = { ...approved, greenCardPath: "consular" as const, nvcReceivedDate: "2025-04-01" };
    expect(calculateAutoStatus(nvc)).toEqual({ caseStatus: "consular", progressStatus: "working" });
    expect(calculateAutoStatus({ ...nvc, ds260SubmittedDate: "2025-05-01" }).progressStatus).toBe("filed");
    expect(calculateAutoStatus({ ...nvc, ds260SubmittedDate: "2025-05-01", consularInterviewDate: "2025-09-01" }).progressStatus).toBe(
      "under_review",
    );
    expect(calculateAutoStatus({ ...nvc, cardReceivedDate: "2025-12-01" })).toEqual({
      caseStatus: "complete",
      progressStatus: "approved",
    });
  });

  it("reads none of a PERM's dates: a stray PWD or I-140 date never moves a family case", () => {
    expect(
      calculateAutoStatus({ ...filed, pwdFilingDate: "2024-01-01", eta9089CertificationDate: "2024-02-01", i140ApprovalDate: "2024-05-01" }),
    ).toEqual({ caseStatus: "i130", progressStatus: "filed" });
  });

  it("leaves an employment case's stages as they were: I-130 dates on one change nothing", () => {
    expect(calculateAutoStatus({ pwdFilingDate: "2024-01-01", i130FilingDate: "2024-03-01" })).toEqual({
      caseStatus: "pwd",
      progressStatus: "filed",
    });
    expect(calculateAutoStatus({})).toEqual({ caseStatus: "pwd", progressStatus: "working" });
  });

  it("gives the green card step to reopening too: an approved I-130 with a chosen path starts that path", () => {
    expect(calculateGreenCardStatus({ ...approved, greenCardPath: "consular" })).toEqual({
      caseStatus: "consular",
      progressStatus: "working",
    });
    expect(calculateGreenCardStatus({ ...filed, greenCardPath: "consular" })).toBeNull();
  });
});
