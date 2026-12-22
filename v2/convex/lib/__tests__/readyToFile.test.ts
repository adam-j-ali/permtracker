/**
 * The first day an ETA 9089 can be filed is called "ready to file" wherever it's named, with the 30-day quiet period
 * beside it (20 CFR 656.17(e)(1)(i): the mandatory steps "at least 30 days ... before the filing of the application").
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectCaseForCard } from "../caseListHelpers";
import { formatEventDescription } from "../calendarHelpers";
import { DEADLINE_LABELS, extractActiveDeadlines, extractReminderDeadlines, buildDeadlineInput, type LooseDeadlineCaseData } from "../perm/deadlines";
import { QUIET_PERIOD_NOTE } from "../perm";
import { deadlineReminderNote, deadlineTitle, formatDeadlineType, generateNotificationMessage } from "../notificationHelpers";
import { DEADLINE_TYPE_LABELS } from "../../../src/lib/calendar/types";
import { DEADLINE_TYPE_NOTES } from "../../../src/lib/calendar/event-mapper";

/** Recruitment finished Jan 30 2099, so the ETA 9089 can be filed from Mar 1 2099. */
const DONE = {
  _id: "c1",
  caseStatus: "recruitment",
  progressStatus: "working",
  pwdDeterminationDate: "2098-12-01",
  pwdExpirationDate: "2099-06-30",
  sundayAdFirstDate: "2099-01-04",
  sundayAdSecondDate: "2099-01-11",
  jobOrderStartDate: "2099-01-01",
  jobOrderEndDate: "2099-01-30",
  noticeOfFilingStartDate: "2099-01-05",
  noticeOfFilingEndDate: "2099-01-20",
  recruitmentStartDate: "2099-01-01",
  recruitmentEndDate: "2099-01-30",
  filingWindowOpens: "2099-03-01",
  filingWindowCloses: "2099-06-30",
} as unknown as LooseDeadlineCaseData;

afterEach(() => vi.unstubAllEnvs());

describe("the day an ETA 9089 is ready to file", () => {
  it("has one name on every list, card, calendar and notice", () => {
    const names = [
      DEADLINE_LABELS.filing_window_opens,
      formatDeadlineType("filing_window_opens"),
      DEADLINE_TYPE_LABELS.filingWindowOpens,
      projectCaseForCard(DONE as never, "2099-02-20").nextDeadlineLabel ?? "",
      deadlineTitle("filing_window_opens", 7),
    ];
    for (const n of names) expect(n.toLowerCase()).toContain("ready to file");
  });

  it("words its notice as a day to file from, with the quiet period", () => {
    expect(deadlineTitle("filing_window_opens", 7)).toBe("ETA 9089 ready to file in 7 days");
    expect(deadlineTitle("filing_window_opens", 0)).toBe("ETA 9089 ready to file today");
    const message = generateNotificationMessage("deadline_reminder", {
      caseLabel: "Acme", deadlineType: "filing_window_opens", deadlineDate: "2099-03-01", daysUntilDeadline: 7,
    } as never);
    expect(message).toBe(`ETA 9089 for Acme is ready to file on March 1, 2099. ${QUIET_PERIOD_NOTE}`);
    expect(deadlineReminderNote("filing_window_opens")).toBe(QUIET_PERIOD_NOTE);
    expect(QUIET_PERIOD_NOTE).toContain("30-day quiet period");
  });

  it("carries the quiet period into both calendars", () => {
    expect(DEADLINE_TYPE_NOTES.filingWindowOpens).toBe(QUIET_PERIOD_NOTE);
    const description = formatEventDescription({
      eventType: "filing_window_opens", employerName: "Acme", beneficiaryIdentifier: "", date: "2099-03-01", caseId: "c1",
    } as never);
    expect(description).toContain(QUIET_PERIOD_NOTE);
  });

  it("is on the deadline list, and in the reminder emails only while its switch is on", () => {
    expect(extractActiveDeadlines(buildDeadlineInput(DONE)).map((d) => d.type)).toContain("filing_window_opens");
    expect(extractReminderDeadlines(DONE).map((d) => d.type)).not.toContain("filing_window_opens");
    vi.stubEnv("READY_TO_FILE_REMINDER_OPEN", "on");
    expect(extractReminderDeadlines(DONE).map((d) => d.type)).toContain("filing_window_opens");
    expect(extractReminderDeadlines({ ...DONE, eta9089FilingDate: "2099-03-02" } as LooseDeadlineCaseData).map((d) => d.type)).not.toContain("filing_window_opens");
  });
});
