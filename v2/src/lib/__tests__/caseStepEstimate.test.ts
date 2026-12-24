import { describe, expect, it } from "vitest";

import { caseStepEstimate, caseStepInputOf, rfiDayOf, waitsOnDol } from "@/lib/caseStepEstimate";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";

const TODAY = "2026-10-30";

// A corpus rich enough to yield both a PERM decision estimate (a filing ahead of
// the Dec-2025 frontier) and a wage-determination estimate.
const CORPUS: AppCaseCorpus = {
  backlog: [
    { month: "2025-06", total: 14000, pending: 200, decided: 13800, decidedPct: 0.99, analystReview: 150 },
    { month: "2025-12", total: 18000, pending: 9000, decided: 9000, decidedPct: 0.5, analystReview: 8000 },
    { month: "2026-01", total: 17000, pending: 14000, decided: 3000, decidedPct: 0.18, analystReview: 13000 },
    { month: "2026-02", total: 16000, pending: 15000, decided: 1000, decidedPct: 0.06, analystReview: 14000 },
  ],
  estimator: {
    frontier: { analystQueueMonth: "2025-12", officialAvgDays: 336, asOf: "2026-10-28" },
    cohorts: [],
    frontierHistory: [],
    frontierAdvance: { rate: 1, fromMonth: "2025-06", toMonth: "2025-12", pointsUsed: 6, slowest: 0.5, fastest: 1.5 },
    disclosure: null,
  },
  decisionPace: { pace: 620, fast: 780, slow: 480, weekdayMean: 790, weekendMean: 210, weekdaysUsed: 20, daysUsed: 28 },
  sweepFinishedOn: "2026-10-28",
  stragglers: null,
  rangeCoverage: null,
  rfiClock: null,
  byDay: null,
  stageStats: null,
  pwdDay: {
    queue: {
      asOf: "2026-10-28",
      byDay: [
        ["2026-09-01", 500],
        ["2026-09-15", 400],
        ["2026-10-01", 300],
      ],
      pace: { perWorkday: 250, fast: 300, slow: 200, workdaysUsed: 20 },
    },
    measuredRange: [],
    tested: null,
  },
};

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
    if (r.step === "perm") expect(r.liveStatus).toBe("ANALYST REVIEW");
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
  const clock = {
    leaveDays: { p25: 31, p50: 31, p75: 31 },
    afterLeaveDays: { p25: 2, p50: 4, p75: 7, p90: null },
    slowEndDays: 14,
    slowEndFrom: "an immigration attorney's estimate" as const,
    watched: 1021,
    watchedFrom: "2026-08-27",
    test: null,
  };
  const corpus: AppCaseCorpus = { ...CORPUS, rfiClock: clock };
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
    expect(rfiDayOf({ liveStatus: "RFI ISSUED", liveStatusChangedAt: SEEN })).toBe("2026-10-20");
    // 11:30 PM Eastern on Oct 20 is Oct 21 in UTC: still Oct 20.
    expect(rfiDayOf({ liveStatus: "RFI ISSUED", liveStatusChangedAt: Date.parse("2026-10-21T03:30:00Z") })).toBe("2026-10-20");
    expect(rfiDayOf({ liveStatus: "RFI ISSUED", liveStatusChangedAt: null })).toBeNull();
    expect(rfiDayOf({ liveStatus: "ANALYST REVIEW", liveStatusChangedAt: SEEN })).toBeNull();
  });

  it("keeps the stage reading when the RFI's start isn't known, as the public page does", () => {
    const r = caseStepEstimate(caseStepInputOf(atRfi, corpus, TODAY));
    expect(r.step === "perm" && r.perm.estimate?.kind === "date" ? r.perm.estimate.modelId : null).not.toBe("rfi-clock");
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
