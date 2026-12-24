/** The next step with the National Visa Center's day in it: only the two steps NVC is the one to move, and no other. */
import { describe, expect, it } from "vitest";

import { nvcOwnDay } from "@/lib/nvcOwnDay";
import { calculateNextAction, withNvcDay, type NextUpCaseData } from "../next-up-section.utils";

const TODAY = "2026-12-24";
const READINGS = [{ asOf: "2026-12-21", createdThrough: "2026-12-14", reviewedThrough: "2026-10-08", creationLagDays: 7, reviewLagDays: 74 }];
const base = { caseStatus: "consular", progressStatus: "working", greenCardPath: "consular", eta9089CertificationDate: "2025-01-01", eta9089FilingDate: "2024-01-01", i140FilingDate: "2025-02-01", i140ApprovalDate: "2025-06-01" };
const next = (extra: object) => {
  const c = { ...base, ...extra } as unknown as NextUpCaseData;
  return withNvcDay(calculateNextAction(c), nvcOwnDay(c, READINGS, TODAY));
};

describe("the next step at the National Visa Center", () => {
  it("waits for the case number until NVC reaches the day it received the case, then asks for the DS-260", () => {
    expect(next({ nvcReceivedDate: "2026-12-18" })).toMatchObject({ action: "Wait for the NVC case number", description: expect.stringContaining("about December 25, 2026") });
    expect(next({ nvcReceivedDate: "2026-12-14" })!.action).toBe("Submit DS-260");
    expect(next({ nvcReceivedDate: "2026-12-18", nvcCaseNumber: "ABC2026000001" })!.action).toBe("Submit DS-260");
  });

  it("dates the documents' review, and leaves the interview's step alone", () => {
    expect(next({ ds260SubmittedDate: "2026-11-01" })).toMatchObject({ action: "Wait for documentarily complete", description: expect.stringContaining("about January 14, 2027") });
    expect(next({ ds260SubmittedDate: "2026-10-08" })!.description).toContain("NVC has reached documents sent October 8, 2026.");
    expect(next({ ds260SubmittedDate: "2026-10-01", nvcDocumentarilyCompleteDate: "2026-12-20" })!.action).toBe("Wait for the interview");
  });
});
