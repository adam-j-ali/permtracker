/**
 * One late case, read through every place that speaks about its filing: the case page, the dashboard, the cases list,
 * the calendar, the timeline and the assistant. The rule is filingShut (lib/perm/recruitment/filingShut.ts): where one of
 * them says a reason it's that sentence, where one gives a last day it's that day, and none offers a day to file.
 */
import { format } from "date-fns";
import { describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { calculateNextAction } from "../../src/components/cases/detail/next-up-section.utils";
import { checkRecruitment } from "../../src/lib/ai/recruitmentCheck";
import { caseToCalendarEvents } from "../../src/lib/calendar/event-mapper";
import { toCalendarCaseData } from "../../src/lib/calendar/fromQuery";
import { calculateRecruitmentStatus } from "../../src/lib/recruitment/statusCalculator";
import { extractMilestones, extractRangeBars } from "../../src/lib/timeline/milestones";
import { api } from "../_generated/api";
import { cantFileLine, filingShut } from "../lib/perm";

setupSchedulerTests();

/** Every step from Aug 18 to Sep 16, 2026: the first day to file is Oct 16, 2026, and day 180 is Feb 14, 2027. */
const STEPS = {
  jobOrderStartDate: "2026-08-18",
  jobOrderEndDate: "2026-09-16",
  sundayAdFirstDate: "2026-08-23",
  sundayAdSecondDate: "2026-08-30",
  noticeOfFilingStartDate: "2026-08-18",
  noticeOfFilingEndDate: "2026-09-01",
  recruitmentStartDate: "2026-08-18",
  recruitmentEndDate: "2026-09-16",
};
const FIRST_DAY = "2026-10-16";
const DAY_180 = "2027-02-14";

const isoDay = (at?: Date) => at && format(at, "yyyy-MM-dd");

/** What each place says, on one day, of a case with these steps and this wage determination. */
async function readEverywhere(today: string, pwdDeterminationDate: string, pwdExpirationDate: string) {
  vi.setSystemTime(new Date(`${today}T17:00:00.000Z`));
  const t = createTestContext();
  const asUser = await createAuthenticatedContext(t, "Test User");
  const id = await asUser.run((ctx) =>
    ctx.db.insert("cases", {
      employerName: "Acme",
      positionTitle: "Engineer",
      caseStatus: "eta9089",
      progressStatus: "working",
      isProfessionalOccupation: false,
      isFavorite: false,
      priorityLevel: "normal",
      calendarSyncEnabled: true,
      additionalRecruitmentMethods: [],
      recruitmentApplicantsCount: 0,
      rfiEntries: [],
      rfeEntries: [],
      notes: [],
      documents: [],
      tags: [],
      ...STEPS,
      pwdDeterminationDate,
      pwdExpirationDate,
      userId: asUser.userId,
      createdAt: 1,
      updatedAt: 1,
    }),
  );
  const saved = (await asUser.query(api.cases.get, { id }))!;
  const { overdue, thisWeek, thisMonth, later } = await asUser.query(api.dashboard.getDeadlines, {});
  const dashboard = [...overdue, ...thisWeek, ...thisMonth, ...later];
  const [row] = (await asUser.query(api.cases.listFiltered, {})).cases;
  const [event] = await asUser.query(api.calendar.getCalendarEvents, {});
  const chat = (await asUser.query(api.chatCaseData.queryCases, {})) as unknown as { cases: { cantFileEta9089?: string }[] };
  const status = calculateRecruitmentStatus(saved as never);
  const calendar = caseToCalendarEvents(toCalendarCaseData(event!));
  const drawn = extractMilestones(saved as never);
  return {
    saved,
    /** The places that give the reason. */
    reasons: {
      nextUp: calculateNextAction(saved as never)?.description,
      resultsCard: status.message,
      assistantCase: chat.cases[0]!.cantFileEta9089,
      assistantCheck: (checkRecruitment({}, saved, today).filing as { cantFile?: string }).cantFile,
    },
    /** The day each place says the ETA 9089 can first go in. The dashboard gives only the last one. */
    firstDays: {
      list: row!.dates.etaWindowOpens,
      resultsCard: status.filingWindowOpens,
      calendar: isoDay(calendar.find((e) => e.deadlineType === "filingWindowOpens")?.start),
      timeline: drawn.find((m) => m.field === "readyToFile")?.date,
      timelineBar: extractRangeBars(saved as never).find((b) => b.field === "filingWindow")?.startDate,
    },
    /** The last day each place says it could. */
    lastDays: {
      dashboard: dashboard.find((d) => d.type === "recruitment_window")?.dueDate,
      list: row!.nextDeadline,
      calendar: isoDay(calendar.find((e) => e.deadlineType === "filingWindowCloses")?.start),
      timeline: drawn.find((m) => m.field === "recruitmentExpires")?.date,
    },
  };
}

describe("whether an ETA 9089 can be filed", () => {
  it.each([
    ["the wage determination ended before recruitment began", "2026-12-27", "2026-04-20", "2026-07-19", "2026-07-19"],
    ["recruitment began before the determination, which ended inside the 30 days after it", "2026-12-27", "2026-08-25", "2026-10-01", "2026-10-01"],
    ["the first step is over 180 days old", "2027-03-01", "2026-04-20", "2027-06-30", DAY_180],
  ])("%s: every place gives the one reason and the one last day", async (_name, today, determined, expires, lastDay) => {
    const { saved, reasons, firstDays, lastDays } = await readEverywhere(today, determined, expires);
    const line = cantFileLine(saved, today);
    expect(line).toBeTruthy();
    expect(reasons).toEqual({ nextUp: line, resultsCard: line, assistantCase: line, assistantCheck: line });
    expect(filingShut(saved, today)!.on).toBe(lastDay);
    expect(lastDays).toEqual({ dashboard: lastDay, list: lastDay, calendar: lastDay, timeline: lastDay });
    // With no first day before the last one, none of them offers a day to file.
    if (lastDay < FIRST_DAY) expect(Object.values(firstDays).filter(Boolean)).toEqual([]);
  });

  it("can be, so none gives a reason and each names the same first and last day", async () => {
    const { reasons, firstDays, lastDays } = await readEverywhere("2026-10-01", "2026-04-20", "2027-06-30");
    expect([reasons.assistantCase, reasons.assistantCheck]).toEqual([undefined, undefined]);
    expect([reasons.nextUp, reasons.resultsCard].join(" ")).not.toMatch(/can't be filed|new wage determination/);
    expect(new Set(Object.values(firstDays))).toEqual(new Set([FIRST_DAY]));
    expect([lastDays.dashboard, lastDays.calendar, lastDays.timeline]).toEqual([DAY_180, DAY_180, DAY_180]);
  });
});
