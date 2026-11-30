import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { calculateNextAction, getStageIndex, type NextUpCaseData } from "../next-up-section.utils";

const family = (extra: Partial<NextUpCaseData> = {}): NextUpCaseData => ({
  caseBasis: "family",
  familyCategory: "F2A",
  caseStatus: "i130",
  progressStatus: "working",
  ...extra,
});

describe("a family-based case's next step", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("starts at the I-130, never at a PWD", () => {
    expect(calculateNextAction(family())?.action).toBe("File I-130");
  });

  it("waits for USCIS once the I-130 is filed", () => {
    expect(calculateNextAction(family({ i130FilingDate: "2025-03-01", progressStatus: "filed" }))?.action).toBe(
      "Wait for I-130 decision",
    );
  });

  it("asks for the path once the I-130 is approved, naming the I-130", () => {
    const next = calculateNextAction(family({ i130FilingDate: "2025-03-01", i130ApprovalDate: "2026-01-10", progressStatus: "approved" }));
    expect(next?.action).toBe("Choose the green card path");
    expect(next?.description).toMatch(/I-130 approved/);
    expect(next?.description).not.toMatch(/I-140/);
  });

  it("walks the chosen path after the approval like an employment case", () => {
    const approved = { i130FilingDate: "2025-03-01", i130ApprovalDate: "2026-01-10" };
    expect(calculateNextAction(family({ ...approved, greenCardPath: "consular", caseStatus: "consular" }))?.action).toBe(
      "Submit DS-260",
    );
    expect(calculateNextAction(family({ ...approved, greenCardPath: "adjustment", caseStatus: "i485" }))?.action).toBe("File I-485");
  });

  it("follows an I-485 filed with a pending I-130 (an immediate relative files both)", () => {
    const next = calculateNextAction(
      family({ familyCategory: "IR", i130FilingDate: "2026-01-02", i485FilingDate: "2026-01-02", caseStatus: "i485", progressStatus: "filed" }),
    );
    expect(next?.action).toBe("Wait for I-485 decision");
  });

  it("says an approved I-130 usually stands after an I-485 denial", () => {
    const next = calculateNextAction(
      family({
        i130FilingDate: "2025-03-01",
        i130ApprovalDate: "2025-09-01",
        i485FilingDate: "2025-10-01",
        i485DenialDate: "2026-05-01",
        caseStatus: "i485",
      }),
    );
    expect(next?.action).toBe("Plan the next step");
    expect(next?.description).toMatch(/approved I-130/);
  });

  it("answers an open RFE first", () => {
    const next = calculateNextAction(
      family({ i130FilingDate: "2025-03-01", rfeEntries: [{ receivedDate: "2026-06-01", responseDueDate: "2026-08-25" }] }),
    );
    expect(next?.action).toBe("Respond to RFE");
  });

  it("puts the I-130 at the petition's place among the stages", () => {
    expect(getStageIndex("i130")).toBe(getStageIndex("i140"));
  });
});
