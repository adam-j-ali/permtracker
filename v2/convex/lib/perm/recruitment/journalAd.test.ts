/**
 * A professional journal ad in place of one of the two Sunday ads, 20 CFR 656.17(e)(1)(i)(B)(4): only on a
 * professional occupation, only when the person says so, and every other rule about the two ads kept as it was.
 */
import { describe, expect, it } from "vitest";
import { getDay, parseISO } from "date-fns";
import {
  buildDeadlineInput,
  calculateFilingWindowFromCase,
  calculateRecruitmentWindowFromCase,
  extractActiveDeadlines,
  getFirstRecruitmentDate,
  getLastRecruitmentDate,
  mapToValidatorFormat,
  secondAdInJournal,
  validateCase,
} from "../index";
import { deadlineTitle } from "../../notificationHelpers";
import { formatDeadlineType } from "../../digestHelpers";

const FIRST_SUNDAY = "2026-03-01";
const WEDNESDAY = "2026-03-04"; // three days after it: neither a Sunday nor a week later
const BEFORE = "2026-02-18"; // a Wednesday before it

const adErrors = (c: Record<string, unknown>) =>
  validateCase(mapToValidatorFormat(c), { today: "2026-12-22" }).errors.filter((e) => /^V-REC-0[123]$/.test(e.ruleId)).map((e) => e.ruleId);

describe("when the second ad counts as a journal ad", () => {
  it("needs the professional box and the person's own choice", () => {
    expect(secondAdInJournal({ isProfessionalOccupation: true, sundayAdSecondInJournal: true })).toBe(true);
    expect(secondAdInJournal({ isProfessionalOccupation: true })).toBe(false);
    expect(secondAdInJournal({ isProfessionalOccupation: false, sundayAdSecondInJournal: true })).toBe(false);
    expect(secondAdInJournal({ sundayAdSecondInJournal: true })).toBe(false);
  });
});

describe("the save's own check", () => {
  const ads = (second: string, more: Record<string, unknown>) => adErrors({ sundayAdFirstDate: FIRST_SUNDAY, sundayAdSecondDate: second, ...more });

  it("refuses a newspaper ad on another day, professional or not", () => {
    expect(ads(WEDNESDAY, {})).toEqual(["V-REC-02"]);
    expect(ads(WEDNESDAY, { isProfessionalOccupation: true })).toEqual(["V-REC-02"]);
  });
  it("takes a journal ad on any day, before or after the Sunday ad", () => {
    const journal = { isProfessionalOccupation: true, sundayAdSecondInJournal: true };
    expect(ads(WEDNESDAY, journal)).toEqual([]);
    expect(ads(BEFORE, journal)).toEqual([]);
  });
  it("refuses it again once the job isn't a professional occupation", () => {
    expect(ads(WEDNESDAY, { isProfessionalOccupation: false, sundayAdSecondInJournal: true })).toEqual(["V-REC-02"]);
  });
  it("still holds the newspaper ad to a Sunday when the other ad is in a journal", () => {
    expect(adErrors({ sundayAdFirstDate: WEDNESDAY, sundayAdSecondDate: BEFORE, isProfessionalOccupation: true, sundayAdSecondInJournal: true })).toEqual(["V-REC-01"]);
  });
});

describe("the 30 to 180 days", () => {
  const rest = { jobOrderStartDate: "2026-02-24", jobOrderEndDate: "2026-02-26" };
  const journalFirst = { ...rest, sundayAdFirstDate: FIRST_SUNDAY, sundayAdSecondDate: BEFORE, isProfessionalOccupation: true, sundayAdSecondInJournal: true };

  it("runs the 180 days from a journal ad that came first, and the 30 from the Sunday ad after it", () => {
    expect(getFirstRecruitmentDate(journalFirst)).toBe(BEFORE);
    expect(getLastRecruitmentDate(journalFirst, true)).toBe(FIRST_SUNDAY);
    expect(calculateFilingWindowFromCase(journalFirst)).toMatchObject({ opens: "2026-03-31", closes: "2026-08-17" });
    expect(calculateRecruitmentWindowFromCase(journalFirst)?.closes).toBe("2026-07-18");
  });
  it("leaves two Sunday ads in order as they were", () => {
    const papers = { ...rest, sundayAdFirstDate: FIRST_SUNDAY, sundayAdSecondDate: "2026-03-08" };
    expect(getFirstRecruitmentDate(papers)).toBe("2026-02-24");
    expect(getLastRecruitmentDate(papers)).toBe("2026-03-08");
  });
  it("starts from a journal ad that ran before any other step, but not from a second newspaper ad with no first", () => {
    expect(getFirstRecruitmentDate({ sundayAdSecondDate: BEFORE, isProfessionalOccupation: true, sundayAdSecondInJournal: true })).toBe(BEFORE);
    expect(getFirstRecruitmentDate({ sundayAdSecondDate: BEFORE })).toBeUndefined();
  });
  it("counts no end from a first ad alone", () => {
    expect(getLastRecruitmentDate({ sundayAdFirstDate: FIRST_SUNDAY })).toBeUndefined();
  });
});

describe("the day the second ad is due by", () => {
  const c = {
    caseStatus: "recruitment" as const,
    pwdDeterminationDate: "2026-01-05",
    pwdExpirationDate: "2026-12-31",
    jobOrderStartDate: "2026-02-24",
    sundayAdFirstDate: FIRST_SUNDAY,
  };
  const due = (more: object) => extractActiveDeadlines(buildDeadlineInput({ ...c, ...more }), "2026-03-02").find((d) => d.type === "second_sunday_ad_deadline")!;

  it("is a Sunday for a newspaper, and the 150th day itself for a journal", () => {
    const paper = due({ isProfessionalOccupation: true });
    expect(getDay(parseISO(paper.date))).toBe(0);
    expect(paper.label).toBe("Second Sunday ad by");
    const journal = due({ isProfessionalOccupation: true, sundayAdSecondInJournal: true });
    expect(journal.date).toBe("2026-07-24");
    expect(journal.label).toBe("Professional journal ad by");
    expect(journal.journalAd).toBe(true);
  });
  it("is named the same in a reminder", () => {
    expect(deadlineTitle("second_sunday_ad_deadline", 7, true)).toBe("Professional journal ad due in 7 days");
    expect(deadlineTitle("second_sunday_ad_deadline", 7)).toBe("Second Sunday ad due in 7 days");
    expect(formatDeadlineType("second_sunday_ad_deadline", undefined, true)).toBe("Professional journal ad by");
    expect(formatDeadlineType("second_sunday_ad_deadline")).toBe("Second Sunday ad by");
  });
});
