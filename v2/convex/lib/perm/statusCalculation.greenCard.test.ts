import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { calculateAutoStatus, type StatusCalculationInput } from "./statusCalculation";

/** A PERM case whose I-140 was approved, the point the green card stages start from. */
const approvedI140: StatusCalculationInput = {
  pwdFilingDate: "2023-01-10",
  pwdDeterminationDate: "2023-04-10",
  eta9089FilingDate: "2023-08-01",
  eta9089CertificationDate: "2024-05-01",
  i140FilingDate: "2024-06-01",
  i140ApprovalDate: "2024-09-01",
};

describe("calculateAutoStatus past the I-140", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps an approved I-140 with nothing after it where it was: I-140, approved", () => {
    expect(calculateAutoStatus(approvedI140)).toEqual({ caseStatus: "i140", progressStatus: "approved" });
  });

  it("moves an approved I-140 to the chosen path's first step once the path is chosen", () => {
    expect(calculateAutoStatus({ ...approvedI140, greenCardPath: "adjustment" })).toEqual({
      caseStatus: "i485",
      progressStatus: "working",
    });
    expect(calculateAutoStatus({ ...approvedI140, greenCardPath: "consular" })).toEqual({
      caseStatus: "consular",
      progressStatus: "working",
    });
  });

  it("doesn't move a pending I-140 on the choice alone", () => {
    const pending = { ...approvedI140, i140ApprovalDate: undefined };
    expect(calculateAutoStatus({ ...pending, greenCardPath: "adjustment" })).toEqual({
      caseStatus: "i140",
      progressStatus: "filed",
    });
  });

  describe("adjustment of status (I-485)", () => {
    it("is filed once the I-485 is filed, even beside a pending I-140 (filed together)", () => {
      expect(calculateAutoStatus({ ...approvedI140, i485FilingDate: "2025-01-02" })).toEqual({
        caseStatus: "i485",
        progressStatus: "filed",
      });
      expect(
        calculateAutoStatus({ ...approvedI140, i140ApprovalDate: undefined, i485FilingDate: "2024-06-01" }),
      ).toEqual({ caseStatus: "i485", progressStatus: "filed" });
    });

    it("stays filed through the fingerprints, is under review at the interview, approved at approval", () => {
      const filed = { ...approvedI140, i485FilingDate: "2025-01-02", i485ReceiptDate: "2025-01-09" };
      expect(calculateAutoStatus({ ...filed, i485BiometricsDate: "2025-02-01" }).progressStatus).toBe("filed");
      expect(calculateAutoStatus({ ...filed, i485InterviewDate: "2025-06-01" })).toEqual({
        caseStatus: "i485",
        progressStatus: "under_review",
      });
      expect(calculateAutoStatus({ ...filed, i485ApprovalDate: "2025-07-01" })).toEqual({
        caseStatus: "i485",
        progressStatus: "approved",
      });
    });

    it("keeps a denied I-485 in its stage, back to working: a new filing or the consulate can follow", () => {
      expect(calculateAutoStatus({ ...approvedI140, i485FilingDate: "2025-01-02", i485InterviewDate: "2025-06-01", i485DenialDate: "2025-07-01" })).toEqual({
        caseStatus: "i485",
        progressStatus: "working",
      });
    });

    it("lets an approval or a produced card win over a denial, as the I-140's approval does", () => {
      expect(calculateAutoStatus({ ...approvedI140, i485FilingDate: "2025-01-02", i485DenialDate: "2025-07-01", i485ApprovalDate: "2025-09-01" })).toEqual({
        caseStatus: "i485",
        progressStatus: "approved",
      });
      expect(calculateAutoStatus({ ...approvedI140, i485FilingDate: "2025-01-02", i485DenialDate: "2025-07-01", cardProducedDate: "2025-09-01" })).toEqual({
        caseStatus: "i485",
        progressStatus: "approved",
      });
    });

    it("counts a work permit or travel document filing as the adjustment path", () => {
      expect(calculateAutoStatus({ ...approvedI140, eadFilingDate: "2025-01-02" })).toEqual({
        caseStatus: "i485",
        progressStatus: "filed",
      });
    });
  });

  describe("consular processing", () => {
    it("works at NVC, is filed with the DS-260, under review at the interview", () => {
      expect(calculateAutoStatus({ ...approvedI140, nvcReceivedDate: "2025-01-02" })).toEqual({
        caseStatus: "consular",
        progressStatus: "working",
      });
      expect(calculateAutoStatus({ ...approvedI140, ds260SubmittedDate: "2025-02-02" })).toEqual({
        caseStatus: "consular",
        progressStatus: "filed",
      });
      expect(calculateAutoStatus({ ...approvedI140, consularInterviewDate: "2025-05-02" })).toEqual({
        caseStatus: "consular",
        progressStatus: "under_review",
      });
    });
  });

  describe("the card", () => {
    it("is approved once the card is made, on either path", () => {
      expect(
        calculateAutoStatus({ ...approvedI140, i485FilingDate: "2025-01-02", cardProducedDate: "2025-07-05" }),
      ).toEqual({ caseStatus: "i485", progressStatus: "approved" });
      expect(
        calculateAutoStatus({ ...approvedI140, consularInterviewDate: "2025-05-02", cardProducedDate: "2025-07-05" }),
      ).toEqual({ caseStatus: "consular", progressStatus: "approved" });
    });

    it("is complete only when the card arrives", () => {
      expect(
        calculateAutoStatus({
          ...approvedI140,
          i485FilingDate: "2025-01-02",
          i485ApprovalDate: "2025-07-01",
          cardReceivedDate: "2025-07-15",
        }),
      ).toEqual({ caseStatus: "complete", progressStatus: "approved" });
    });

    it("is complete when the card arrives even with an old request for evidence left open", () => {
      expect(
        calculateAutoStatus({
          ...approvedI140,
          rfeEntries: [{ receivedDate: "2024-07-01" }],
          cardReceivedDate: "2025-07-15",
        }),
      ).toEqual({ caseStatus: "complete", progressStatus: "approved" });
    });
  });

  it("still closes a denied I-140, whatever was filed after it", () => {
    expect(
      calculateAutoStatus({
        ...approvedI140,
        i140ApprovalDate: undefined,
        i140DenialDate: "2024-09-01",
        i485FilingDate: "2024-06-01",
      }),
    ).toEqual({ caseStatus: "closed", progressStatus: "approved" });
  });
});

describe("calculateAutoStatus: an open request for evidence sits on its own form's step", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const filedI485 = { ...approvedI140, i485FilingDate: "2025-01-02" };
  const onI485 = [{ form: "I-485", receivedDate: "2025-06-01" }];
  const answering = { caseStatus: "i485", progressStatus: "rfi_rfe" };

  it("puts an open I-485 request at the I-485, answering it, on every road that files one", () => {
    expect(calculateAutoStatus({ ...filedI485, rfeEntries: onI485 })).toEqual(answering);
    // A self-petition, a family case whose I-130 is still pending (filed together), and an asylee's adjustment.
    expect(calculateAutoStatus({ ebCategory: "EB-1A", i140FilingDate: "2024-06-01", i485FilingDate: "2024-06-01", rfeEntries: onI485 })).toEqual(answering);
    expect(calculateAutoStatus({ caseBasis: "family", familyCategory: "IR", i130FilingDate: "2024-03-01", i485FilingDate: "2024-03-01", rfeEntries: onI485 })).toEqual(answering);
    expect(calculateAutoStatus({ caseBasis: "asylum", i589FilingDate: "2022-01-10", i485FilingDate: "2025-01-02", rfeEntries: onI485 })).toEqual(answering);
  });

  it("keeps a request naming no form at the I-140, and goes back to the I-485's own stage once the I-485's is answered", () => {
    expect(calculateAutoStatus({ ...filedI485, rfeEntries: [{ receivedDate: "2025-06-01" }] })).toEqual({ caseStatus: "i140", progressStatus: "rfi_rfe" });
    expect(calculateAutoStatus({ ...filedI485, rfeEntries: [{ ...onI485[0]!, responseSubmittedDate: "2025-07-01" }] })).toEqual({ caseStatus: "i485", progressStatus: "filed" });
  });

  it("shows a request on the work permit or the travel document only while the I-485 waits, and never moves the stage", () => {
    for (const form of ["I-765", "I-131"]) {
      const open = [{ form, receivedDate: "2025-06-01" }];
      expect(calculateAutoStatus({ ...filedI485, rfeEntries: open })).toEqual(answering);
      expect(calculateAutoStatus({ ...filedI485, rfeEntries: [{ ...open[0]!, responseSubmittedDate: "2025-07-01" }] })).toEqual({ caseStatus: "i485", progressStatus: "filed" });
      // Decided: the I-485's own answer stands, whatever the card's request says.
      const approved = { ...filedI485, i485ApprovalDate: "2026-01-10" };
      expect(calculateAutoStatus({ ...approved, rfeEntries: open })).toEqual(calculateAutoStatus(approved));
      const denied = { ...filedI485, i485DenialDate: "2026-01-10" };
      expect(calculateAutoStatus({ ...denied, rfeEntries: open })).toEqual(calculateAutoStatus(denied));
      // A petition still with USCIS and no I-485: the card's request puts the case nowhere new.
      const petition = { ...approvedI140, i140ApprovalDate: undefined };
      expect(calculateAutoStatus({ ...petition, rfeEntries: open })).toEqual(calculateAutoStatus(petition));
    }
  });
});
