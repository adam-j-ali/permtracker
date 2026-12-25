/**
 * The surfaces that count from a filing or stop at one, on cases that hold the filing's number and no day: none asks for
 * a filing already made, counts from an earlier one, or draws a window that filing closed.
 */
import { describe, expect, it } from "vitest";

import { projectCaseForCard } from "@convex/lib/caseListHelpers";
import { filingInHand } from "@convex/lib/filingInHand";
import { caseStepEstimate, caseStepInputOf } from "@/lib/caseStepEstimate";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { doNowOf, roadDeadlines } from "@/lib/greenCard/doNow";
import { extractMilestones, extractRangeBars, extractStepSpans } from "@/lib/timeline/milestones";
import { calculateRecruitmentStatus } from "@/lib/recruitment";

const TODAY = "2026-12-22";
const PERM_NUMBER = "G-100-26142-123456";
const WAGE_NUMBER = "P-100-26005-123456";
const RECEIPT = "IOE0000000011";

const RECRUITED = {
  pwdFilingDate: "2026-01-05",
  pwdDeterminationDate: "2026-06-10",
  pwdExpirationDate: "2027-06-30",
  jobOrderStartDate: "2026-09-01",
  jobOrderEndDate: "2026-10-02",
  sundayAdFirstDate: "2026-09-06",
  sundayAdSecondDate: "2026-09-13",
  noticeOfFilingStartDate: "2026-09-01",
  noticeOfFilingEndDate: "2026-09-16",
  recruitmentStartDate: "2026-09-01",
  recruitmentEndDate: "2026-10-02",
  isProfessionalOccupation: false,
};

describe("the filing a case is waiting on", () => {
  const of = (c: object) => filingInHand(c, TODAY);

  it("never counts from the filing before the one the case holds by number", () => {
    const wage = { pwdFilingDate: "2026-01-05" };
    expect(of({ ...wage, caseNumber: WAGE_NUMBER })?.what).toBe("the wage request");
    expect(of({ ...wage, caseNumber: PERM_NUMBER })).toBeNull();
    expect(of({ ...wage, eta9089CaseNumber: PERM_NUMBER })).toBeNull();
    const perm = { eta9089FilingDate: "2026-01-05" };
    expect(of({ ...perm, i140ReceiptNumber: RECEIPT })).toBeNull();
    expect(of({ ...perm, i140ApprovalDate: "2026-11-01" })).toBeNull();
    expect(of({ ...perm, i140FilingDate: "2026-10-01", i485ReceiptNumber: RECEIPT })).toBeNull();
  });

  it("counts from the receipt day when that's the day it holds", () => {
    expect(of({ eta9089FilingDate: "2026-01-05", i140ReceiptDate: "2026-10-03", i140ReceiptNumber: RECEIPT })).toEqual({ what: "the I-140", filed: "2026-10-03" });
    expect(of({ i140FilingDate: "2026-10-01", i485ReceiptDate: "2026-11-03" })).toEqual({ what: "the I-485", filed: "2026-11-03" });
  });

  it("keeps an I-140 still waiting beside an I-485 that was denied, and a filing planned ahead isn't made", () => {
    expect(of({ i140FilingDate: "2026-10-01", i485FilingDate: "2026-10-01", i485DenialDate: "2026-12-01" })?.what).toBe("the I-140");
    expect(of({ pwdFilingDate: "2026-01-05", eta9089FilingDate: "2027-02-01" })?.what).toBe("the wage request");
  });
});

describe("to do now", () => {
  const certified = { _id: "c1", eta9089CertificationDate: "2026-11-02" };

  it("stops asking for the I-140 once the case holds it by a receipt or an approval", () => {
    expect(roadDeadlines(certified, TODAY).map((d) => d.what)).toEqual(["File your I-140"]);
    for (const held of [{ i140ReceiptNumber: RECEIPT }, { i140ReceiptDate: "2026-12-01" }, { i140ApprovalDate: "2026-12-01" }]) {
      expect(roadDeadlines({ ...certified, ...held }, TODAY)).toEqual([]);
    }
  });

  it("stops offering the I-485 once the case holds it by a receipt", () => {
    const c = { _id: "c1", i140FilingDate: "2026-01-05", i485OpensOn: TODAY };
    expect(doNowOf(c, TODAY, [], true)?.label).toContain("you can file your I-485");
    for (const held of [{ i485ReceiptNumber: RECEIPT }, { eadReceiptNumber: RECEIPT }]) expect(doNowOf({ ...c, ...held }, TODAY, [], true)).toBeNull();
  });
});

describe("DOL's estimate", () => {
  const CORPUS = {
    backlog: [],
    estimator: { frontier: null, cohorts: [], frontierHistory: [], frontierAdvance: null, disclosure: null },
    decisionPace: null,
    sweepFinishedOn: "2026-12-21",
    stragglers: null,
    rangeCoverage: null,
    rfiClock: null,
    byDay: null,
    stageStats: null,
    pwdDay: {
      queue: { asOf: "2026-12-21", byDay: [["2026-09-01", 500], ["2026-10-01", 300]], pace: { perWorkday: 250, fast: 300, slow: 200, workdaysUsed: 20 } },
      measuredRange: [],
      tested: null,
    },
  } as unknown as AppCaseCorpus;
  const step = (c: object) => caseStepEstimate(caseStepInputOf(c, CORPUS, TODAY)).step;

  it("dates the wage request only while nothing after it is on the case", () => {
    const wage = { caseStatus: "pwd", pwdFilingDate: "2026-11-10" };
    expect(step(wage)).toBe("pwd");
    expect(step({ ...wage, caseNumber: WAGE_NUMBER })).toBe("pwd");
    for (const held of [
      { eta9089CertificationDate: "2026-12-01" },
      { eta9089DenialDate: "2026-12-01" },
      { eta9089CaseNumber: "A-23043-00641" },
      { i140ReceiptDate: "2026-12-01" },
      { i140DenialDate: "2026-12-01" },
      { i485ReceiptDate: "2026-12-01" },
      { eadReceiptNumber: RECEIPT },
      { nvcCaseNumber: "ABC2026123456" },
    ]) {
      expect(step({ ...wage, ...held }), JSON.stringify(held)).toBeNull();
    }
  });
});

describe("the filing window", () => {
  const card = (c: object) =>
    projectCaseForCard(
      { _id: "c1", employerName: "Acme", positionTitle: "Engineer", caseStatus: "recruitment", progressStatus: "working", _creationTime: 0, updatedAt: 0, ...RECRUITED, ...c } as never,
      TODAY,
    ).dates;

  it("isn't on a card, a timeline or the recruitment results once a PERM number is held", () => {
    expect(card({}).etaWindowOpens).toBeTruthy();
    expect(card({}).recruitmentExpires).toBeTruthy();
    expect(card({ caseNumber: WAGE_NUMBER }).etaWindowOpens).toBeTruthy();
    expect(extractMilestones(RECRUITED).some((m) => m.isCalculated)).toBe(true);
    expect(extractRangeBars(RECRUITED).some((b) => b.field === "filingWindow")).toBe(true);
    for (const held of [{ caseNumber: PERM_NUMBER }, { eta9089CaseNumber: PERM_NUMBER }]) {
      expect(card(held).etaWindowOpens).toBeUndefined();
      expect(card(held).recruitmentExpires).toBeUndefined();
      expect(extractMilestones({ ...RECRUITED, ...held }).some((m) => m.isCalculated)).toBe(false);
      expect(extractRangeBars({ ...RECRUITED, ...held }).some((b) => b.field === "filingWindow")).toBe(false);
      expect(calculateRecruitmentStatus({ ...RECRUITED, ...held })).toMatchObject({ status: "filed", message: "ETA 9089 filed" });
    }
  });
});

describe("the timeline's bars", () => {
  const running = (c: object) => extractStepSpans(c, TODAY).map((s) => s.label);

  it("stop at a step whose next one is held by its number or receipt day", () => {
    const wage = { pwdFilingDate: "2026-01-05" };
    expect(running(wage)).toHaveLength(1);
    expect(running({ ...wage, caseNumber: WAGE_NUMBER })).toHaveLength(1);
    expect(running({ ...wage, caseNumber: PERM_NUMBER })).toEqual([]);
    const perm = { eta9089FilingDate: "2026-01-05" };
    expect(running(perm)).toHaveLength(1);
    expect(running({ ...perm, i140ReceiptNumber: RECEIPT })).toEqual([]);
    expect(running({ ...perm, i140ReceiptDate: "2026-10-03" })).toEqual([expect.stringContaining("I-140")]);
  });
});
