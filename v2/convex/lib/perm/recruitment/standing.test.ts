import { describe, expect, it } from "vitest";
import { addDaysToISO } from "../../dateValidation";
import {
  ADDITIONAL_STEPS_REQUIRED,
  calculateFilingWindow,
  calculateRecruitmentWindowFromCase,
  FILING_WINDOW_CLOSE_DAYS,
  getFirstRecruitmentDate,
  getLastRecruitmentDate,
  getReadyToFileDate,
  getRecruitmentOverDate,
  pwdFilingLimitFromCase,
  pwdStepLimitFromCase,
  recruitmentDaysOf,
  recruitmentStanding,
  type RecruitmentDays,
} from "../index";

/** Every day the rule needs, for a job that needs no degree. */
const EVERY_DAY: RecruitmentDays = {
  pwdDeterminationDate: "2026-06-01",
  pwdExpirationDate: "2027-05-31",
  jobOrderStartDate: "2026-08-03",
  jobOrderEndDate: "2026-09-04",
  sundayAdFirstDate: "2026-08-09",
  sundayAdSecondDate: "2026-08-16",
  noticeOfFilingStartDate: "2026-08-03",
  noticeOfFilingEndDate: "2026-08-17",
};
const WEBSITE = { method: "employer_website", startDate: "2026-08-05", endDate: "2026-09-20" };
const FAIR = { method: "job_fair", date: "2026-08-20" };
const RADIO = { method: "radio_ad", subEntries: [{ date: "2026-08-12" }] };
const DEGREE: RecruitmentDays = { ...EVERY_DAY, isProfessionalOccupation: true, additionalRecruitmentMethods: [WEBSITE, FAIR, RADIO] };
const TODAY = "2026-08-25";

const partOf = (c: RecruitmentDays, key: string, today = TODAY) => recruitmentStanding(c, today).parts.find((p) => p.key === key);

describe("where recruitment stands", () => {
  it("gives the calculators' own days, for a job with and without a degree", () => {
    for (const c of [EVERY_DAY, DEGREE]) {
      const professional = c.isProfessionalOccupation ?? false;
      const first = getFirstRecruitmentDate(c);
      const standing = recruitmentStanding(c, TODAY);
      expect(standing).toMatchObject({ complete: true, begun: true, noDayToFile: false });
      expect(standing.opens).toBe(getReadyToFileDate(c));
      expect(standing.overOn).toBe(getRecruitmentOverDate(c, professional));
      expect(standing.finishBy).toEqual(calculateRecruitmentWindowFromCase(c));
      expect(standing.closes).toBe(
        calculateFilingWindow({ firstRecruitmentDate: first, lastRecruitmentDate: getLastRecruitmentDate(c, professional), pwdExpirationDate: pwdFilingLimitFromCase(c) })?.closes,
      );
    }
  });

  it("knows the last day to file from the first step on, and the first day only once every day is in", () => {
    const begun = recruitmentStanding({ jobOrderStartDate: "2026-08-03" }, TODAY);
    expect(begun.closes).toBe(addDaysToISO("2026-08-03", FILING_WINDOW_CLOSE_DAYS));
    expect(begun).toMatchObject({ complete: false, begun: true, opens: undefined, overOn: undefined, over: false });
  });

  it("names each day that's missing, and gives no first day to file while one is", () => {
    for (const field of ["jobOrderStartDate", "jobOrderEndDate", "sundayAdFirstDate", "sundayAdSecondDate", "noticeOfFilingStartDate", "noticeOfFilingEndDate"] as const) {
      const standing = recruitmentStanding({ ...EVERY_DAY, [field]: undefined }, TODAY);
      expect(standing.parts.flatMap((p) => p.missing)).toEqual([field]);
      expect(standing.opens).toBeUndefined();
      expect(standing.complete).toBe(false);
    }
  });

  it("asks a job that needs a degree for its extra steps, each counted once, and no other job", () => {
    expect(partOf(EVERY_DAY, "extraSteps")).toBeUndefined();
    const missing = (methods: RecruitmentDays["additionalRecruitmentMethods"]) => partOf({ ...DEGREE, additionalRecruitmentMethods: methods }, "extraSteps")?.stepsToAdd;
    expect(missing([])).toBe(ADDITIONAL_STEPS_REQUIRED);
    expect(missing([WEBSITE, FAIR])).toBe(1);
    // Radio and television are one step in the rule, and a step with no day isn't one yet.
    expect(missing([WEBSITE, RADIO, { method: "tv_ad", subEntries: [{ date: "2026-08-13" }] }])).toBe(1);
    expect(missing([WEBSITE, FAIR, { method: "campus_placement" }])).toBe(1);
    expect(missing([WEBSITE, FAIR, RADIO])).toBe(0);
  });

  it("reads each step against the day: a posting runs through its last day, an ad is out on its own", () => {
    expect(partOf(EVERY_DAY, "jobOrder", "2026-08-02")?.state).toBe("ahead");
    expect(partOf(EVERY_DAY, "jobOrder", "2026-09-04")?.state).toBe("running");
    expect(partOf(EVERY_DAY, "jobOrder", "2026-09-05")?.state).toBe("over");
    expect(partOf(EVERY_DAY, "sundayAds", "2026-08-16")?.state).toBe("over");
    expect(recruitmentStanding(EVERY_DAY, "2026-09-04").over).toBe(false);
    expect(recruitmentStanding(EVERY_DAY, "2026-09-05").over).toBe(true);
  });

  it("says when the days leave none to file on", () => {
    const late = { ...EVERY_DAY, sundayAdSecondDate: "2027-01-24" };
    const standing = recruitmentStanding(late, TODAY);
    expect(standing.noDayToFile).toBe(true);
    expect(standing.opens! > standing.closes!).toBe(true);
  });

  it("before any step, says the day the wage determination needs the first to begin by", () => {
    const wage = { pwdDeterminationDate: "2026-06-01", pwdExpirationDate: "2027-05-31" };
    const limit = pwdStepLimitFromCase(wage);
    expect(limit.kind).toBe("begin-by");
    expect(recruitmentStanding(wage, TODAY)).toMatchObject({ begun: false, beginBy: limit.kind === "begin-by" ? limit.date : "" });
    expect(recruitmentStanding(EVERY_DAY, TODAY).beginBy).toBeUndefined();
  });

  it("reads a cleared day as no day", () => {
    expect(recruitmentStanding(recruitmentDaysOf({ jobOrderStartDate: "", sundayAdFirstDate: null }), TODAY).begun).toBe(false);
  });
});
