import { describe, expect, it } from "vitest";

import { shortDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";
import { recruitmentStanding } from "@/lib/perm";

import { partDays, recruitmentAnswer } from "../answer";
import { GUIDE_PAGES, guidePageOf, PERM_PAGE } from "../guide";

const DAYS = {
  pwdDeterminationDate: "2026-06-01",
  pwdExpirationDate: "2027-05-31",
  jobOrderStartDate: "2026-08-03",
  jobOrderEndDate: "2026-09-04",
  sundayAdFirstDate: "2026-08-09",
  sundayAdSecondDate: "2026-08-16",
  noticeOfFilingStartDate: "2026-08-03",
  noticeOfFilingEndDate: "2026-08-17",
};
const { opens, closes } = recruitmentStanding(DAYS, "2026-09-10");

describe("what a person's own case says about recruitment", () => {
  it("gives the first and last day to file, before, during and after them", () => {
    expect(recruitmentAnswer(DAYS, "2026-09-10")).toMatchObject({ kind: "ahead", line: `Your PERM can be filed from ${shortDate(opens)}, in ${daysBetween("2026-09-10", opens!)} days, and by ${shortDate(closes)}.` });
    expect(recruitmentAnswer(DAYS, opens!)).toMatchObject({ kind: "open", line: `Your PERM can be filed now, and by ${shortDate(closes)}, in ${daysBetween(opens!, closes!)} days.` });
    expect(recruitmentAnswer(DAYS, closes!)).toMatchObject({ kind: "open", line: "Today is the last day your PERM can be filed." });
    expect(recruitmentAnswer(DAYS, "2027-05-01")).toMatchObject({ kind: "passed", line: `The last day to file was ${shortDate(closes)}.` });
  });

  it("says when the wage determination, and not the first step, sets the last day", () => {
    // Recruitment begun before the determination doesn't count as begun while it was valid (20 CFR 656.40(c)).
    const early = { ...DAYS, pwdDeterminationDate: "2026-08-20", pwdExpirationDate: "2026-12-15" };
    const { closes: last, closesByWage } = recruitmentStanding(early, "2026-09-10");
    expect([last, closesByWage]).toEqual(["2026-12-15", true]);
    expect(recruitmentAnswer(early, "2026-09-10").notes[0]).toContain("wage determination ends on that last day");
    expect(recruitmentStanding(DAYS, "2026-09-10").closesByWage).toBe(false);
  });

  it("names the day that's missing in place of a date it can't know", () => {
    const { noticeOfFilingEndDate: _, ...partly } = DAYS;
    const answer = recruitmentAnswer(partly, "2026-09-10");
    expect(answer).toMatchObject({ kind: "missing", line: "Add the notice of filing's last day to see the day your PERM can be filed." });
    expect(answer.notes.join(" ")).toContain(shortDate(closes)!);
  });

  it("says so when the days leave none to file on", () => {
    expect(recruitmentAnswer({ ...DAYS, sundayAdSecondDate: "2027-01-24" }, "2027-01-25").kind).toBe("trouble");
  });

  it("never offers a day to file on a wage determination that ended before recruitment began", () => {
    const late = { ...DAYS, pwdDeterminationDate: "2026-04-20", pwdExpirationDate: "2026-07-19", isProfessionalOccupation: true };
    expect(recruitmentAnswer(late, "2026-09-10")).toEqual({
      kind: "trouble",
      line: "Your wage determination ended Jul 19, 2026, before recruitment began on Aug 3, 2026, so your PERM can't be filed on it.",
      notes: ["Your employer needs a new wage determination, and has to recruit again unless your PERM is filed by Jan 30, 2027.", "Check each day with your law firm."],
    });
  });

  it("asks nothing about a PERM that's filed, whatever is missing", () => {
    expect(recruitmentAnswer({ eta9089FilingDate: "2026-10-20" }, "2026-12-01").kind).toBe("filed");
    expect(recruitmentAnswer({ ...DAYS, sundayAdSecondDate: undefined, eta9089FilingDate: "2026-10-20" }, "2026-12-01").kind).toBe("filed");
  });

  it("gives each step's days, and what it still needs", () => {
    const said = (c: Record<string, unknown>) => recruitmentStanding(c, "2026-09-10").parts.map((p) => partDays(p, c));
    expect(said(DAYS)).toEqual([
      `${shortDate("2026-08-03")} to ${shortDate("2026-09-04")}`,
      `${shortDate("2026-08-09")} and ${shortDate("2026-08-16")}`,
      `${shortDate("2026-08-03")} to ${shortDate("2026-08-17")}`,
    ]);
    expect(said({ sundayAdFirstDate: "2026-08-09" })).toEqual([null, `${shortDate("2026-08-09")}. Add the second Sunday ad.`, null]);
  });
});

describe("the guide's pages", () => {
  it("find a mistake's page by its field or the path under it", () => {
    expect(guidePageOf("sundayAdSecondDate")?.key).toBe("sunday-ads");
    expect(guidePageOf("additionalRecruitmentMethods.1.endDate")?.key).toBe("extra-steps");
    expect(guidePageOf("rfiEntries.0.receivedDate")?.key).toBe("perm");
    expect(guidePageOf("i140FilingDate")).toBeUndefined();
  });

  it("ask each field once", () => {
    const fields = [...GUIDE_PAGES, PERM_PAGE].flatMap((p) => p.fields);
    expect(new Set(fields).size).toBe(fields.length);
  });
});
