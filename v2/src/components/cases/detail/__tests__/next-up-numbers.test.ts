/**
 * "Next up" on a case that holds a step's number or a later step's day, with the earlier days never typed: it names
 * the step the case is on, never one already behind it.
 */
import { describe, expect, it } from "vitest";
import { calculateNextAction, type NextUpCaseData } from "../next-up-section.utils";

const next = (c: Partial<NextUpCaseData> & Record<string, unknown>) =>
  calculateNextAction({ caseStatus: "pwd", progressStatus: "working", ...c } as NextUpCaseData)?.action;

describe("the next step, by what has been filed", () => {
  it("waits for DOL's decision once the ETA 9089 is filed, by its number or its day, with no wage request typed", () => {
    expect(next({ caseNumber: "G-100-26212-140019" })).toBe("Wait for certification");
    expect(next({ eta9089FilingDate: "2026-06-01" })).toBe("Wait for certification");
    expect(next({ eta9089CaseNumber: "G-100-26212-140019", pwdFilingDate: "2025-06-01" })).toBe("Wait for certification");
  });
  it("still waits for the wage determination while the case number is the wage request's", () => {
    const n = "P-100-26152-966538";
    expect(next({ caseNumber: n, pwdCaseNumber: n, pwdFilingDate: "2026-06-01" })).toBe("Wait for PWD");
    expect(next({ caseNumber: n })).toBe("Wait for PWD");
    expect(next({ caseNumber: n, pwdDeterminationDate: "2026-11-01" })).toBe("Start recruitment");
  });
  it("files the I-140 after a certification, and waits for it once its receipt is saved", () => {
    expect(next({ eta9089CertificationDate: "2026-11-01" })).toBe("File I-140");
    expect(next({ i140ReceiptNumber: "IOE0000000086" })).toBe("Wait for I-140 decision");
    expect(next({ i140FilingDate: "2026-11-20" })).toBe("Wait for I-140 decision");
    expect(next({ ebCategory: "EB-2-NIW", i140ReceiptNumber: "IOE0000000086" })).toBe("Wait for I-140 decision");
  });
  it("waits for a family petition whose receipt is saved", () => {
    expect(next({ caseBasis: "family", i130ReceiptNumber: "IOE0000000088" })).toBe("Wait for I-130 decision");
    expect(next({ caseBasis: "family" })).toBe("File I-130");
  });
  it("never says to file an I-485 that has a receipt number, or a day USCIS only gives after the filing", () => {
    expect(next({ i485ReceiptNumber: "IOE0000000087" })).toBe("Wait for I-485 decision");
    expect(next({ i140ApprovalDate: "2026-01-05", greenCardPath: "adjustment", i485ReceiptNumber: "IOE0000000087" })).toBe("Wait for I-485 decision");
    expect(next({ i485BiometricsDate: "2026-04-06" })).toBe("Wait for I-485 decision");
    expect(next({ i140ApprovalDate: "2026-01-05", greenCardPath: "adjustment" })).toBe("File I-485");
  });
  it("asks for the day of a decision DOL's record already shows, never to wait for it", () => {
    const filed = { eta9089CaseNumber: "G-100-26212-140019" };
    expect(next({ ...filed, liveStatus: "CERTIFIED" })).toBe("Add the certification date");
    expect(next({ ...filed, liveStatus: "Certified - Expired" })).toBe("Add the certification date");
    expect(next({ ...filed, liveStatus: "DENIED" })).toBe("Add the denial date");
    expect(next({ ...filed, liveStatus: "ANALYST REVIEW" })).toBe("Wait for certification");
    expect(next({ ...filed, liveStatus: "CERTIFIED", eta9089CertificationDate: "2026-11-01" })).toBe("File I-140");
    expect(next({ caseNumber: "P-100-26152-966538", liveStatus: "DETERMINATION ISSUED" })).toBe("Add the determination date");
    expect(next({ caseNumber: "P-100-26152-966538", liveStatus: "IN PROCESS" })).toBe("Wait for PWD");
  });
  it("starts a new case at the wage request", () => {
    expect(next({})).toBe("File PWD");
    expect(next({ caseNumber: "2026-114" })).toBe("File PWD");
  });
});
