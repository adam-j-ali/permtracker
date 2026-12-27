import { describe, expect, it } from "vitest";

import { caseRoadView } from "@convex/lib/road/caseRoadView";
import { permFilingDays } from "@convex/lib/road/recruitmentDays";
import { roadDeadlines } from "@/lib/greenCard/doNow";
import { recruitmentStanding } from "@/lib/perm";

import { accountCalendar, type AccountCase } from "../accountCalendar";
import { myTimeline } from "../timeline";

const TODAY = "2026-09-10";
const DAYS = {
  pwdFilingDate: "2025-12-01",
  pwdDeterminationDate: "2026-06-01",
  pwdExpirationDate: "2027-05-31",
  jobOrderStartDate: "2026-08-03",
  jobOrderEndDate: "2026-09-04",
  sundayAdFirstDate: "2026-08-09",
  sundayAdSecondDate: "2026-08-16",
  noticeOfFilingStartDate: "2026-08-03",
  noticeOfFilingEndDate: "2026-08-17",
};
const { opens, closes } = recruitmentStanding(DAYS, TODAY) as { opens: string; closes: string };
const caseOf = (days: object): AccountCase => ({ _id: "c1", _creationTime: 1, caseBasis: "employment", caseStatus: "recruitment", ...days });
const FIRST = "First day to file the PERM";
const LAST = "Last day to file the PERM";
const FILE_IT = "Your employer has to file your PERM";

const onTimeline = (days: object, today = TODAY) => myTimeline(caseOf(days), today).events.map((e) => [e.label, e.date]);
const onRoad = (days: object) => caseRoadView(caseOf(days) as never).flatMap((s) => s.events.map((e) => [e.label, e.date]));
const calendar = (days: object, today = TODAY) => accountCalendar([caseOf(days)], [], today);

describe("the days a PERM can be filed, on a person's own road", () => {
  it("shows the calculator's two days on the timeline, the road and the calendar", () => {
    for (const shown of [onTimeline(DAYS), onRoad(DAYS), calendar(DAYS).ahead.map((d) => [d.words, d.date])]) {
      expect(shown).toContainEqual([FIRST, opens]);
      expect(shown).toContainEqual([LAST, closes]);
    }
  });

  it("gives the last day from the first step on, and no first day while a day is missing", () => {
    const missing = { ...DAYS, noticeOfFilingEndDate: undefined };
    // The job order still ends last, so the day it leaves is already the soonest the PERM could be filed.
    expect(permFilingDays(missing)).toEqual({ opens: undefined, soonest: opens, closes });
    expect(onTimeline(missing).map(([label]) => label)).not.toContain(FIRST);
  });

  it("gives neither before recruitment, once the PERM is filed, or when the days leave none", () => {
    expect(permFilingDays({ pwdDeterminationDate: "2026-06-01", pwdExpirationDate: "2027-05-31" })).toBeNull();
    expect(permFilingDays({ ...DAYS, eta9089FilingDate: "2026-10-20" })).toBeNull();
    expect(permFilingDays({ ...DAYS, sundayAdSecondDate: "2027-01-24" })).toBeNull();
    // Recruitment begun after the determination ended leaves none, whatever step is still missing.
    expect(permFilingDays({ ...DAYS, pwdExpirationDate: "2026-07-19", noticeOfFilingEndDate: undefined })).toBeNull();
  });

  it("is the employer's to do from the first day it can be filed to the last, never before or after", () => {
    const due = (today: string) => roadDeadlines(DAYS as never, today).filter((d) => d.what === FILE_IT).map((d) => d.due);
    expect([TODAY, opens, closes, "2027-06-01"].map(due)).toEqual([[], [closes], [closes], []]);
  });

  it("says the last day once on the calendar, as what's due, and never as something that happened", () => {
    expect(calendar(DAYS, opens).ahead.filter((d) => d.date === closes).map((d) => [d.words, d.due])).toEqual([[FILE_IT, true]]);
    expect(calendar(DAYS, "2027-06-01").past.map((d) => d.words)).not.toContain(LAST);
  });

  it("drops the wage determination's last day once recruitment began inside it, and keeps it while it still decides", () => {
    const wageEnds = ["Valid until", DAYS.pwdExpirationDate];
    expect(onTimeline(DAYS)).not.toContainEqual(wageEnds);
    expect(onTimeline({ pwdDeterminationDate: DAYS.pwdDeterminationDate, pwdExpirationDate: DAYS.pwdExpirationDate })).toContainEqual(wageEnds);
    // Recruitment begun before the determination: the PERM has to be in by its last day.
    expect(onTimeline({ ...DAYS, pwdDeterminationDate: "2026-08-20" })).toContainEqual(wageEnds);
  });

  it("dates the end of recruitment by its last step, a last extra step included", () => {
    const professional = {
      ...DAYS,
      isProfessionalOccupation: true,
      additionalRecruitmentMethods: ["2026-08-10", "2026-08-12", "2026-09-08"].map((date, i) => ({ method: ["local_newspaper", "job_fair", "campus_placement"][i]!, date })),
    };
    const { overOn } = recruitmentStanding(professional, TODAY);
    expect(overOn).toBe("2026-09-08");
    expect(onRoad(professional)).toContainEqual(["Last day of recruitment", overOn]);
    expect(onTimeline(professional)).toContainEqual(["Extra step: campus placement office", overOn]);
    // A job that needs no degree has no extra steps, whatever is left on the case from before.
    expect(onTimeline({ ...professional, isProfessionalOccupation: false }).map(([label]) => label)).not.toContain("Extra step: job fair");
  });
});
