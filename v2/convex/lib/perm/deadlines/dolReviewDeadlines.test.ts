import { describe, expect, it } from "vitest";

import { dolReviewProblems } from "../../dolReviewSteps";
import { whileSwitchesOpen } from "../../switchedDeadlines";
import { NO_GREEN_CARD_BASES } from "../greenCard";
import { pwdReviewDue } from "../calculators/pwdReview";
import { buildDeadlineInput } from "./buildDeadlineInput";
import { DOL_REVIEW_DEADLINE_TYPES, isDolReviewDeadlineType, pwdReviewStanding } from "./dolReviewDeadlines";
import { extractActiveDeadlines } from "./extractActiveDeadlines";

const TODAY = "2026-12-22";
const due = (c: Record<string, unknown>, today = TODAY) =>
  extractActiveDeadlines(buildDeadlineInput({ caseStatus: "pwd", ...c } as never), today)
    .filter((d) => isDolReviewDeadlineType(d.type))
    .map((d) => [d.type, d.date]);

describe("the next wage review (20 CFR 656.41)", () => {
  const redetermined = { pwdDeterminationDate: "2026-10-20", pwdRedeterminationAskedDate: "2026-11-10", pwdRedeterminationAnsweredDate: "2026-12-04" };

  it("gives 30 days from each answer to ask for the next one, and none after BALCA", () => {
    // Sunday January 3 2027, kept where it falls.
    expect(due(redetermined)).toEqual([["pwd_review_due", "2027-01-03"]]);
    expect(due({ ...redetermined, pwdRedeterminationOutcome: "modified" })).toEqual([["pwd_review_due", "2027-01-03"]]);
    const directed = { ...redetermined, pwdDirectorAskedDate: "2026-12-08", pwdDirectorAnsweredDate: "2026-12-18" };
    expect(due(directed)).toEqual([["pwd_review_due", "2027-01-17"]]);
    expect(due({ ...directed, pwdBalcaAskedDate: "2026-12-21" })).toEqual([]);
    expect(due({ ...directed, pwdBalcaAskedDate: "2026-12-21", pwdBalcaAnsweredDate: "2026-12-22" })).toEqual([]);
  });

  it("sets nothing while DOL has the question", () => {
    expect(due({ pwdDeterminationDate: "2026-12-01", pwdRedeterminationAskedDate: "2026-12-10" })).toEqual([]);
    expect(pwdReviewStanding({ pwdRedeterminationAskedDate: "2026-12-10" })).toMatchObject({ state: "waiting", since: "2026-12-10" });
  });

  it("is listed through its last day and gone the day after, when the PERM is filed, and with the case", () => {
    expect(due(redetermined, "2027-01-03")).toHaveLength(1);
    expect(due(redetermined, "2027-01-04")).toEqual([]);
    expect(due({ ...redetermined, eta9089FilingDate: "2026-12-20" })).toEqual([]);
    expect(due({ ...redetermined, caseStatus: "closed" })).toEqual([]);
  });

  it("leaves the first request a line on the case, which ends once a review begins", () => {
    expect(due({ pwdDeterminationDate: "2026-12-01" })).toEqual([]);
    expect(pwdReviewDue({ pwdDeterminationDate: "2026-12-01" }, TODAY)).toBe("2026-12-31");
    expect(pwdReviewDue({ pwdDeterminationDate: "2026-12-01", pwdRedeterminationAskedDate: "2026-12-10" }, TODAY)).toBeNull();
    expect(pwdReviewDue({ pwdDeterminationDate: "2026-12-01", pwdDirectorAskedDate: "2026-12-10" }, TODAY)).toBeNull();
  });
});

describe("supervised recruitment (20 CFR 656.21)", () => {
  const filed = { caseStatus: "eta9089", eta9089FilingDate: "2025-06-02" };

  it("gives 30 days from DOL's letter for the draft ad, and from its request for the report", () => {
    expect(due({ ...filed, supervisedNoticeDate: "2026-12-01" })).toEqual([["supervised_ad_due", "2026-12-31"]]);
    expect(due({ ...filed, supervisedNoticeDate: "2026-12-01", supervisedAdSentDate: "2026-12-15" })).toEqual([]);
    expect(due({ ...filed, supervisedReportAskedDate: "2026-12-10" })).toEqual([["supervised_report_due", "2027-01-09"]]);
    expect(due({ ...filed, supervisedReportAskedDate: "2026-12-10", supervisedReportSentDate: "2026-12-20" })).toEqual([]);
  });

  it("takes the day typed from the letter or an extension over the counted one", () => {
    expect(due({ ...filed, supervisedNoticeDate: "2026-12-01", supervisedAdDueDate: "2027-01-20" })).toEqual([["supervised_ad_due", "2027-01-20"]]);
    expect(due({ ...filed, supervisedReportDueDate: "2027-02-01" })).toEqual([["supervised_report_due", "2027-02-01"]]);
  });

  it("keeps a missed day, a counted one for 30 days more and a typed one for good", () => {
    expect(due({ ...filed, supervisedNoticeDate: "2026-10-23" })).toHaveLength(1);
    expect(due({ ...filed, supervisedNoticeDate: "2026-10-22" })).toEqual([]);
    expect(due({ ...filed, supervisedNoticeDate: "2026-06-01", supervisedAdDueDate: "2026-07-01" })).toHaveLength(1);
  });

  it("ends when DOL decides the case", () => {
    const open = { ...filed, supervisedNoticeDate: "2026-12-01", supervisedReportAskedDate: "2026-12-10" };
    expect(due(open)).toHaveLength(2);
    expect(due({ ...open, eta9089CertificationDate: "2026-12-21" })).toEqual([]);
    expect(due({ ...open, eta9089DenialDate: "2026-12-21" })).toEqual([]);
  });
});

describe("on every kind of case", () => {
  const all = { pwdRedeterminationAnsweredDate: "2026-12-04", supervisedNoticeDate: "2026-12-01", supervisedReportAskedDate: "2026-12-10" };

  it("belongs to a case with a PERM alone", () => {
    expect(due(all)).toHaveLength(3);
    for (const caseBasis of ["family", "asylum", ...NO_GREEN_CARD_BASES]) expect(due({ ...all, caseBasis }), caseBasis).toEqual([]);
    expect(due({ ...all, ebCategory: "EB-1A" })).toEqual([]);
    expect(due({ ...all, caseType: "h1b" })).toEqual([]);
  });

  it("leaves the app only while the switch is on", () => {
    const listed = DOL_REVIEW_DEADLINE_TYPES.map((type) => ({ type }));
    expect(whileSwitchesOpen(listed)).toEqual([]);
    expect(whileSwitchesOpen(listed, { dolReview: true })).toEqual(listed);
  });
});

describe("what a save refuses", () => {
  const fields = (c: Record<string, string>) => dolReviewProblems(c, TODAY).map((p) => p.field);

  it("takes days in the order they come, and a request older than a changed determination", () => {
    expect(fields({ pwdRedeterminationAskedDate: "2026-11-10", pwdRedeterminationAnsweredDate: "2026-12-04", pwdRedeterminationOutcome: "affirmed", pwdDirectorAskedDate: "2026-12-04" })).toEqual([]);
    expect(fields({ supervisedNoticeDate: "2026-12-01", supervisedAdDueDate: "2027-01-20" })).toEqual([]);
  });

  it("refuses the ones that can't be", () => {
    expect(fields({ pwdRedeterminationAskedDate: "2026-12-10", pwdRedeterminationAnsweredDate: "2026-12-04" })).toEqual(["pwdRedeterminationAnsweredDate"]);
    expect(fields({ pwdRedeterminationAnsweredDate: "2026-12-04", pwdDirectorAskedDate: "2026-12-03" })).toEqual(["pwdDirectorAskedDate"]);
    expect(fields({ pwdDirectorAskedDate: "2026-12-23" })).toEqual(["pwdDirectorAskedDate"]);
    expect(fields({ pwdDirectorOutcome: "affirmed" })).toEqual(["pwdDirectorAnsweredDate"]);
    expect(fields({ pwdBalcaAnsweredDate: "2026-12-04", pwdBalcaOutcome: "modified" })).toEqual(["pwdBalcaOutcome"]);
    expect(fields({ supervisedNoticeDate: "2026-12-01", supervisedAdDueDate: "2026-12-01", supervisedAdSentDate: "2026-11-30" })).toEqual(["supervisedAdDueDate", "supervisedAdSentDate"]);
  });
});
