/**
 * An OPT case's days ahead (optDeadlines.ts): the last day on the card, the last day inside the unemployment limit, and
 * a STEM extension's next report and self-evaluation. Every expected day is worked out apart from the code (Python's
 * datetime, federal holidays by hand).
 */
import { describe, expect, it } from "vitest";

import { buildDeadlineInput } from "./buildDeadlineInput";
import { extractActiveDeadlines } from "./extractActiveDeadlines";
import { isDeadlineActive } from "./isDeadlineActive";

const listed = (c: Record<string, unknown>, today: string) =>
  extractActiveDeadlines(buildDeadlineInput({ caseBasis: "opt", ...c } as never), today).map((d) => [d.type, d.date]);

/** Post-completion OPT, June 1 2026 to May 31 2027. */
const CARD = { optCategory: "c3b", optStartDate: "2026-06-01", optEndDate: "2027-05-31" };
/** A STEM extension, June 1 2026 to May 31 2028, working since its first day. */
const STEM = { optCategory: "c3c", optStartDate: "2026-06-01", optEndDate: "2028-05-31", optEmploymentStartDate: "2026-06-01" };

describe("the day the unemployment limit is reached", () => {
  it("is the 90th day without a job, less the days counted earlier", () => {
    expect(listed(CARD, "2026-06-10")).toContainEqual(["opt_unemployment_limit", "2026-08-29"]);
    expect(listed({ ...CARD, optUnemploymentDaysBefore: "5" }, "2026-06-10")).toContainEqual(["opt_unemployment_limit", "2026-08-24"]);
  });

  it("counts on from a job that ended, and is no day at all while a job goes on", () => {
    // 44 days before the job, so 46 are left from December 1.
    const between = { ...CARD, optEmploymentStartDate: "2026-07-15", optEmploymentEndDate: "2026-11-30" };
    expect(listed(between, "2026-12-14")).toContainEqual(["opt_unemployment_limit", "2027-01-15"]);
    expect(listed({ ...CARD, optEmploymentStartDate: "2026-07-15" }, "2026-12-14").map(([t]) => t)).toEqual(["opt_ends"]);
  });

  it("is 150 in all on a STEM extension, and unsaid until the first OPT's days are in", () => {
    const stem = { optCategory: "c3c", optStartDate: "2027-06-01", optEndDate: "2029-05-31" };
    expect(listed({ ...stem, optUnemploymentDaysBefore: "40" }, "2027-06-10")).toContainEqual(["opt_unemployment_limit", "2027-09-18"]);
    expect(listed(stem, "2027-06-10").map(([t]) => t)).not.toContain("opt_unemployment_limit");
  });

  it("is unsaid when the card ends first", () => {
    expect(listed({ ...CARD, optEndDate: "2026-07-31" }, "2026-06-10")).toEqual([["opt_ends", "2026-07-31"]]);
  });
});

describe("the day the OPT ends", () => {
  it("is listed through its own day, never after it, on a denied I-765, or on another kind of case", () => {
    expect(listed(CARD, "2027-05-31")).toEqual([["opt_ends", "2027-05-31"]]);
    expect(listed(CARD, "2027-06-01")).toEqual([]);
    expect(listed({ ...CARD, optDenialDate: "2026-05-01" }, "2026-06-10")).toEqual([]);
    expect(listed({ ...CARD, caseBasis: "family" }, "2026-06-10")).toEqual([]);
    expect(isDeadlineActive("opt_ends", { caseBasis: "opt", optEndDate: "2027-05-31", caseStatus: "closed" }).isActive).toBe(false);
  });
});

describe("a STEM extension's reports", () => {
  const reports = (extra: Record<string, unknown>, today: string) => listed({ ...STEM, ...extra }, today).filter(([t]) => String(t).startsWith("stem_"));

  it("lists the next validation report (10 business days after the mark) and the next self-evaluation (10 days)", () => {
    expect(reports({}, "2026-06-10")).toEqual([["stem_validation_due", "2026-12-15"], ["stem_evaluation_due", "2027-06-10"]]);
    // The six-month report's day has gone by: the twelve-month one is next.
    expect(reports({}, "2026-12-16")).toEqual([["stem_evaluation_due", "2027-06-10"], ["stem_validation_due", "2027-06-15"]]);
  });

  it("moves on once a report is marked done", () => {
    expect(reports({ optValidation6Date: "2026-12-03", optEvaluation12Date: "2026-12-04" }, "2026-12-05")).toEqual([
      ["stem_validation_due", "2027-06-15"],
      ["stem_evaluation_due", "2028-06-10"],
    ]);
  });

  it("owes the final evaluation 10 days after a job that ended early", () => {
    const left = { optEmploymentEndDate: "2026-12-04", optUnemploymentDaysBefore: "0" };
    expect(reports(left, "2026-12-07")).toEqual([["stem_evaluation_due", "2026-12-14"], ["stem_validation_due", "2026-12-15"]]);
    expect(reports({ ...left, optEvaluationFinalDate: "2026-12-05" }, "2026-12-07")).toEqual([["stem_validation_due", "2026-12-15"]]);
  });

  it("has none on post-completion OPT", () => {
    expect(listed({ ...CARD, optEmploymentStartDate: "2026-06-01" }, "2026-06-10")).toEqual([["opt_ends", "2027-05-31"]]);
  });
});
