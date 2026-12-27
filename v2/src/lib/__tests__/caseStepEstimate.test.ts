import { describe, expect, it } from "vitest";

import { caseStepEstimate, caseStepInputOf, rfiDayOf, waitsOnDol } from "@/lib/caseStepEstimate";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { TEST_CORPUS as CORPUS } from "../../../test-utils/app-corpus";
import { TEST_RFI_CLOCK } from "../../../test-utils/rfi-clock";

const TODAY = "2026-10-30";

describe("caseStepEstimate", () => {
  it("estimates the PERM decision from the ETA-9089 filing date, no number needed", () => {
    const r = caseStepEstimate({ corpus: CORPUS, caseStatus: "eta9089", eta9089FilingDate: "2026-01-15", today: TODAY });
    expect(r.step).toBe("perm");
    if (r.step === "perm") {
      expect(r.filingDate).toBe("2026-01-15");
      expect(r.perm.estimate).not.toBeNull();
    }
  });

  it("estimates the wage determination from the PWD filing date at the PWD step", () => {
    const r = caseStepEstimate({ corpus: CORPUS, caseStatus: "pwd", pwdFilingDate: "2026-10-10", today: TODAY });
    expect(r.step).toBe("pwd");
    if (r.step === "pwd") {
      expect(r.filingDate).toBe("2026-10-10");
      expect(r.pwd.kind).toBe("estimate");
    }
  });

  it("estimates the PERM step when both dates exist (the case is further along)", () => {
    const r = caseStepEstimate({
      corpus: CORPUS,
      caseStatus: "eta9089",
      pwdFilingDate: "2025-10-01",
      eta9089FilingDate: "2026-01-15",
      today: TODAY,
    });
    expect(r.step).toBe("perm");
  });

  it("falls back to the case number's decoded filing date when no date is entered", () => {
    const r = caseStepEstimate({ corpus: CORPUS, caseNumber: "G-100-26015-123456", today: TODAY });
    expect(r.step).toBe("perm");
    if (r.step === "perm") expect(r.filingDate).toBe("2026-01-15");
  });

  it("carries DOL's live status onto the PERM estimate when the watched number is a PERM one", () => {
    const r = caseStepEstimate({
      corpus: CORPUS,
      caseNumber: "G-100-26015-123456",
      liveStatus: "ANALYST REVIEW",
      today: TODAY,
    });
    expect(r.step).toBe("perm");
    if (r.step === "perm") expect(r.status).toBe("ANALYST REVIEW");
  });

  it("gives no estimate when nothing is filed with DOL", () => {
    expect(caseStepEstimate({ corpus: CORPUS, caseStatus: "pwd", today: TODAY }).step).toBeNull();
  });

  it("gives no estimate once the wage determination is in and the PERM is not yet filed", () => {
    const r = caseStepEstimate({
      corpus: CORPUS,
      caseStatus: "recruitment",
      pwdFilingDate: "2026-10-10",
      pwdDeterminationDate: "2026-10-25",
      today: TODAY,
    });
    expect(r.step).toBeNull();
  });

  it("returns nothing with no corpus", () => {
    expect(caseStepEstimate({ corpus: null, eta9089FilingDate: "2026-01-15", today: TODAY }).step).toBeNull();
  });
});

describe("a case waiting on DOL, read without the corpus", () => {
  const waits = (c: Parameters<typeof caseStepInputOf>[0]) => waitsOnDol(caseStepInputOf(c, null, TODAY));

  it("is one with a PERM or a wage request filed and undecided", () => {
    expect(waits({ eta9089FilingDate: "2026-01-15" })).toBe(true);
    expect(waits({ pwdFilingDate: "2026-09-15" })).toBe(true);
    expect(waits({ caseNumber: "G-100-26015-000001", liveStatus: "ANALYST REVIEW" })).toBe(true);
  });

  it("isn't one that's decided, closed, past DOL or not filed", () => {
    expect(waits({})).toBe(false);
    expect(waits({ eta9089FilingDate: "2026-01-15", caseStatus: "closed" })).toBe(false);
    expect(waits({ eta9089FilingDate: "2026-01-15", eta9089CertificationDate: "2026-09-01" })).toBe(false);
    expect(waits({ eta9089FilingDate: "2026-01-15", eta9089DenialDate: "2026-09-01" })).toBe(false);
    expect(waits({ caseNumber: "G-100-26015-000001", liveStatus: "CERTIFIED" })).toBe(false);
    expect(waits({ eta9089FilingDate: "2026-01-15", nvcReceivedDate: "2026-09-20" })).toBe(false);
    expect(waits({ pwdFilingDate: "2025-01-02", pwdDeterminationDate: "2025-07-02" })).toBe(false);
  });
});

describe("a closed case", () => {
  it("gets no estimate, even with a PERM filed and undecided", () => {
    expect(
      caseStepEstimate({ corpus: CORPUS, caseStatus: "closed", eta9089FilingDate: "2026-01-15", today: TODAY }).step,
    ).toBeNull();
  });

  it("gets none while its wage request was pending either", () => {
    expect(caseStepEstimate({ corpus: CORPUS, caseStatus: "closed", pwdFilingDate: "2026-10-10", today: TODAY }).step).toBeNull();
  });
});


describe("a case already past DOL", () => {
  // A Dec 12 2026 test: a case with its I-140 filed still showed "DOL's queue passed this filing month 26 months ago".
  it.each([
    ["an I-140 filed", { i140FilingDate: "2026-09-01" }],
    ["an I-140 receipt", { i140ReceiptNumber: "IOE0000000001" }],
    ["an I-140 approved", { i140ApprovalDate: "2026-10-01" }],
    ["an I-485 filed", { i485FilingDate: "2026-09-15" }],
    ["NVC's case made", { nvcReceivedDate: "2026-10-05" }],
  ])("shows no DOL estimate once it holds %s, even with the PERM's certification blank", (_what, later) => {
    const input = caseStepInputOf({ caseStatus: "i140", eta9089FilingDate: "2024-08-15", ...later }, CORPUS, TODAY);
    expect(caseStepEstimate(input).step).toBeNull();
  });

  it("still estimates a PERM case with nothing after it", () => {
    const input = caseStepInputOf({ caseStatus: "eta9089", eta9089FilingDate: "2026-01-15" }, CORPUS, TODAY);
    expect(caseStepEstimate(input).step).toBe("perm");
  });
});

/**
 * A saved case at RFI is dated by the RFI clock from its own RFI day, as its public page, the API and the scorecard date
 * it (Dec 14 2026: the app passed no RFI day and showed the stage reading, a second answer for the same case).
 */
describe("a saved case at RFI", () => {
  const corpus: AppCaseCorpus = { ...CORPUS, rfiClock: TEST_RFI_CLOCK };
  const atRfi = {
    caseStatus: "eta9089",
    eta9089FilingDate: "2025-12-10",
    caseNumber: "G-100-25344-123456",
    liveStatus: "RFI ISSUED",
    liveStatusIsFinal: false,
  };
  // Oct 20 2026, 9:30 AM Eastern: the sweep saw the move into RFI that morning.
  const SEEN = Date.parse("2026-10-20T13:30:00Z");

  it("dates it from the day the sweep saw it move into RFI, by the RFI clock", () => {
    const r = caseStepEstimate(caseStepInputOf({ ...atRfi, liveStatusChangedAt: SEEN }, corpus, TODAY));
    if (r.step !== "perm" || r.perm.estimate?.kind !== "date") throw new Error("expected a dated PERM estimate");
    expect(r.perm.estimate.modelId).toBe("rfi-clock");
    expect(r.perm.estimate.basis).toContain("October 20, 2026");
  });

  it("names the Eastern day of the move, and nothing for a case first watched while already at RFI", () => {
    const seen = (liveStatus: string, liveStatusChangedAt: number | null) => rfiDayOf({ liveStatus, liveStatusChangedAt }, TODAY);
    expect(seen("RFI ISSUED", SEEN)).toEqual({ on: "2026-10-20", from: "record" });
    // 11:30 PM Eastern on Oct 20 is Oct 21 in UTC: still Oct 20.
    expect(seen("RFI ISSUED", Date.parse("2026-10-21T03:30:00Z"))?.on).toBe("2026-10-20");
    expect(seen("RFI ISSUED", null)).toBeNull();
    expect(seen("ANALYST REVIEW", SEEN)).toBeNull();
  });

  it("keeps the stage reading when the RFI's start isn't known, as the public page does", () => {
    const r = caseStepEstimate(caseStepInputOf(atRfi, corpus, TODAY));
    expect(r.step === "perm" && r.perm.estimate?.kind === "date" ? r.perm.estimate.modelId : null).not.toBe("rfi-clock");
  });

  /** The same case with no DOL number: what's known of its RFI is the request saved on it. */
  const own = (more: object = {}) => {
    const c = { caseStatus: "eta9089", eta9089FilingDate: "2025-12-10", rfiEntries: [{ receivedDate: "2026-10-12", responseDueDate: "2026-11-11" }], ...more };
    const r = caseStepEstimate(caseStepInputOf(c, corpus, TODAY));
    return r.step === "perm" ? { status: r.status, estimate: r.perm.estimate } : null;
  };
  const noRequest = own({ rfiEntries: [] });

  it("dates a case with no DOL status from its own open request's day", () => {
    const got = own();
    expect(got?.status).toBe("RFI ISSUED");
    expect(got?.estimate).toMatchObject({ kind: "date", modelId: "rfi-clock", estimatedDate: "2026-11-16", earliestDate: "2026-11-14", latestDate: "2026-11-26" });
    // The open one of several, and a wage request's number says nothing about the PERM.
    expect(own({ rfiEntries: [{ receivedDate: "2026-06-01", responseSubmittedDate: "2026-06-20" }, { receivedDate: "2026-10-12" }] })).toEqual(got);
    expect(own({ caseNumber: "P-100-25100-123456", liveStatus: "DETERMINATION ISSUED" })).toEqual(got);
  });

  it("dates it as any other case once the request is answered, or when its day is still ahead", () => {
    expect(noRequest?.status).toBeNull();
    expect(noRequest?.estimate).toMatchObject({ kind: "date" });
    expect(own({ rfiEntries: [{ receivedDate: "2026-10-12", responseSubmittedDate: "2026-10-28" }] })).toEqual(noRequest);
    expect(own({ rfiEntries: [{ receivedDate: "2027-10-12" }] })).toEqual(noRequest);
  });

  it("takes DOL's status over the case's own request, and the request's day where DOL's record has none", () => {
    const inReview = { caseNumber: atRfi.caseNumber, liveStatus: "ANALYST REVIEW" };
    expect(own(inReview)).toEqual(own({ ...inReview, rfiEntries: [] }));
    expect(own({ ...atRfi, liveStatusChangedAt: SEEN })?.estimate).toMatchObject({ estimatedDate: "2026-11-24" });
    expect(own(atRfi)?.estimate).toMatchObject({ modelId: "rfi-clock", estimatedDate: "2026-11-16" });
  });

  it("reads a letter saved as the audit's too as the audit", () => {
    expect(own({ eta9089AuditDate: "2026-10-12" })).toEqual(noRequest);
  });

  it("asks for the day it was answered once the request is past its window", () => {
    expect(own({ rfiEntries: [{ receivedDate: "2026-07-01" }] })?.estimate).toMatchObject({ kind: "no-date", note: expect.stringContaining("Once the day it was answered is saved") });
  });
});

describe("a PERM case added after DOL certified it", () => {
  // Dec 20 2026: the status noted from DOL's record carried no final flag, so a certified case showed a decision
  // window and a queue position.
  const certified = { caseStatus: "eta9089", eta9089FilingDate: "2026-02-10", caseNumber: "G-100-26041-123456", liveStatus: "CERTIFIED" };

  it("shows no pending decision window when the live status is CERTIFIED, flagged final or not", () => {
    for (const flag of [undefined, true]) {
      const r = caseStepEstimate(caseStepInputOf({ ...certified, liveStatusIsFinal: flag }, CORPUS, TODAY));
      if (r.step === "perm") expect(r.perm.estimate?.kind).not.toBe("date");
    }
  });

  it("still dates a case DOL has under review", () => {
    const r = caseStepEstimate(caseStepInputOf({ ...certified, liveStatus: "ANALYST REVIEW" }, CORPUS, TODAY));
    expect(r.step === "perm" && r.perm.estimate?.kind).toBe("date");
  });
});
