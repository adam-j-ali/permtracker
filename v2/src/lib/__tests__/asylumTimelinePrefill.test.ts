/** What a saved asylum case offers the share form, and that only what's ticked reaches it. */
import { describe, expect, it } from "vitest";

import { ASYLUM_FIELDS, type AsylumField } from "@convex/lib/asylumTimeline";
import { validateTimeline } from "@convex/lib/communityTimeline";

import { asylumPicksOf, asylumTimelineFrom } from "../asylumTimelinePrefill";

const TODAY = "2026-12-20";
const CASE = {
  caseBasis: "asylum", i589FilingDate: "2024-01-10", asylumBiometricsDate: "2024-02-01", asylumInterviewDate: "2026-03-05",
  asylumDecisionDate: "2026-04-02", asylumOfficeOutcome: "referred", asylumOffice: "newark",
  // Never offered: none of these is a timeline's answer.
  i589ReceiptNumber: "IOE0000000012", judgeOutcome: "granted", asylumJudgeDecisionDate: "2026-06-06", noticeToAppearDate: "2026-05-01",
  countryOfBirth: "XX", beneficiaryIdentifier: "a name",
};
const fields = (c: Record<string, unknown>, open = true) => asylumPicksOf(c, TODAY, open).map((p) => p.field);

describe("what a saved asylum case offers", () => {
  it("its six facts and no other", () => {
    expect([...fields(CASE)].sort()).toEqual([...ASYLUM_FIELDS].sort());
    const said = JSON.stringify(asylumPicksOf(CASE, TODAY, true));
    for (const kept of ["IOE", "2026-06-06", "2026-05-01", "XX", "a name"]) expect(said, kept).not.toContain(kept);
  });

  it("nothing while the switch is off, on another kind of case, or on a family member's case under the main one", () => {
    expect(fields(CASE, false)).toEqual([]);
    expect(fields({ ...CASE, caseBasis: "family" })).toEqual([]);
    expect(fields({ ...CASE, caseBasis: undefined })).toEqual([]);
    expect(fields({ ...CASE, derivative: true, householdOf: "main" })).toEqual([]);
  });

  it("a day only once it has come, and what was decided only with its day", () => {
    expect(fields({ ...CASE, asylumInterviewDate: "2026-12-21", asylumDecisionDate: undefined })).toEqual(["i589FiledOn", "asylumBiometricsOn", "asylumOffice"]);
    expect(fields({ ...CASE, asylumInterviewDate: TODAY })).toContain("asylumInterviewOn");
    expect(fields({ caseBasis: "asylum", asylumOffice: "newark" })).toEqual([]);
    expect(fields({ ...CASE, asylumOffice: "elsewhere", asylumOfficeOutcome: "other" })).not.toContain("asylumOffice");
  });
});

describe("what's copied", () => {
  const picks = asylumPicksOf(CASE, TODAY, true);
  const from = (...f: AsylumField[]) => asylumTimelineFrom(picks, new Set(f));

  it("only what's ticked", () => {
    expect(from()).toEqual({ category: "asylum" });
    expect(from("i589FiledOn", "asylumOffice")).toEqual({ category: "asylum", i589FiledOn: "2024-01-10", asylumOffice: "newark" });
    expect(from("i589FiledOn", "asylumOutcome")).toEqual({ category: "asylum", i589FiledOn: "2024-01-10" });
  });

  it("all of it is a timeline the save takes, and stays private", () => {
    expect(validateTimeline(from(...ASYLUM_FIELDS), TODAY)).toMatchObject({ ok: true, value: { public: false, asylumOutcome: "referred" } });
  });
});
