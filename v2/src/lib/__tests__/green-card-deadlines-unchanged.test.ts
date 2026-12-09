/**
 * A green card case's deadlines, on every surface that lists them, exactly as they were before the H-1B and H-2
 * kinds joined the central deadline list (Dec 9 2026). The snapshot was written by the code before that change and is
 * read by the code after it, so any difference a green card case would see shows here: a date, a day count, a label,
 * a colour, a reminder's words, a calendar event, or a key added to what the rules read.
 *
 * Every field is printed, an undefined one too, so a key that appears with no value still changes the snapshot.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  ALL_DEADLINE_TYPES,
  buildDeadlineInput,
  extractActiveDeadlines,
  extractReminderDeadlines,
  getActiveDeadlineTypes,
  isDeadlineActive,
  type LooseDeadlineCaseData,
} from "@convex/lib/perm/deadlines";
import { caseToCalendarEvents } from "@/lib/calendar/event-mapper";
import { toCalendarCaseData } from "@/lib/calendar/fromQuery";
import type { CalendarCaseData } from "@/lib/calendar/types";
import { extractDeadlines } from "@convex/lib/dashboardHelpers";
import { calculateDerivedDates } from "@convex/lib/derivedCalculations";
import { calendarCaseRow, calendarSyncCase } from "@convex/lib/caseDates";
import { extractCalendarEvents, getDefaultCalendarPreferences } from "@convex/lib/calendarEventExtractor";
import { formatCalendarEvent } from "@convex/lib/calendarHelpers";
import { deadlineTitle, formatDeadlineType, generateNotificationMessage } from "@convex/lib/notificationHelpers";
import { formatDeadlineType as digestDeadlineName } from "@convex/lib/digestHelpers";
import type { Doc } from "@convex/_generated/dataModel";

const TODAY = "2025-01-15";

/** A saved case: raw dates plus the window dates the server derives on save. */
function saved(fields: Record<string, unknown>) {
  const doc: Record<string, unknown> = {
    _id: "case-1",
    employerName: "Acme",
    beneficiaryIdentifier: "J. Doe",
    positionTitle: "Engineer",
    progressStatus: "working",
    isProfessionalOccupation: false,
    calendarSyncEnabled: true,
    ...fields,
  };
  return { ...doc, ...calculateDerivedDates(doc as never) };
}

const recruitment = (first: string, secondAd: string, jobOrderEnd: string) => ({
  jobOrderStartDate: first,
  jobOrderEndDate: jobOrderEnd,
  noticeOfFilingStartDate: first,
  noticeOfFilingEndDate: jobOrderEnd,
  sundayAdFirstDate: first,
  sundayAdSecondDate: secondAd,
});

const CASES: Record<string, Record<string, unknown>> = {
  "PWD pending": saved({
    caseStatus: "pwd", pwdFilingDate: "2024-06-01", pwdDeterminationDate: "2024-09-01", pwdExpirationDate: "2025-06-30",
  }),
  "recruitment begun, its steps still due": saved({
    caseStatus: "recruitment", pwdDeterminationDate: "2024-11-01", pwdExpirationDate: "2025-06-30",
    jobOrderStartDate: "2025-01-05", sundayAdFirstDate: "2025-01-12",
  }),
  "professional job, its additional steps set the window": saved({
    caseStatus: "recruitment", isProfessionalOccupation: true,
    pwdDeterminationDate: "2024-08-01", pwdExpirationDate: "2025-06-30",
    ...recruitment("2024-09-01", "2024-09-08", "2024-10-08"),
    additionalRecruitmentMethods: [
      { method: "job_fair", date: "2024-10-15" },
      { method: "campus_placement", date: "2024-12-30" },
      { method: "local_newspaper", date: "2025-01-05" },
    ],
  }),
  "window opened, closing ahead": saved({
    caseStatus: "eta9089", pwdExpirationDate: "2025-06-30", ...recruitment("2024-09-01", "2024-09-08", "2024-10-08"),
  }),
  "filing window closed unfiled": saved({
    caseStatus: "eta9089", pwdExpirationDate: "2025-06-30", ...recruitment("2024-07-07", "2024-07-14", "2024-08-08"),
  }),
  "ETA 9089 filed, an RFI open": saved({
    caseStatus: "eta9089", eta9089FilingDate: "2024-10-01",
    rfiEntries: [{ id: "rfi-1", title: "Wage question", receivedDate: "2024-12-20", responseDueDate: "2025-01-19", createdAt: 1 }],
  }),
  "ETA 9089 denied, review not yet asked": saved({
    caseStatus: "eta9089", eta9089FilingDate: "2024-06-01", eta9089DenialDate: "2025-01-02",
  }),
  "certified, I-140 due, an RFE open": saved({
    caseStatus: "i140", eta9089FilingDate: "2024-06-01", eta9089CertificationDate: "2024-11-01",
    eta9089ExpirationDate: "2025-04-30",
    rfeEntries: [{ id: "rfe-1", receivedDate: "2025-01-02", responseDueDate: "2025-03-30", createdAt: 1 }],
  }),
  "kind named outright as a green card case": saved({
    caseType: "green-card", caseStatus: "pwd", pwdDeterminationDate: "2024-12-01", pwdExpirationDate: "2025-06-30",
  }),
  "family-based case with an RFE": saved({
    caseBasis: "family", caseStatus: "i130", i130FilingDate: "2024-08-01", pwdExpirationDate: "2025-06-30",
    rfeEntries: [{ id: "rfe-2", receivedDate: "2025-01-05", responseDueDate: "2025-02-20", createdAt: 1 }],
  }),
  "EB-1A keeping stale PERM dates": saved({
    ebCategory: "EB-1A", caseStatus: "i140", pwdExpirationDate: "2025-06-30", eta9089ExpirationDate: "2025-03-01",
  }),
  "sample case with passed dates": saved({
    isSample: true, caseStatus: "recruitment", pwdDeterminationDate: "2024-06-01", pwdExpirationDate: "2024-12-31",
  }),
  "closed case": saved({
    caseStatus: "closed", pwdExpirationDate: "2025-06-30", ...recruitment("2024-12-01", "2024-12-08", "2025-01-01"),
  }),
  // Pinned when a pending I-485's work permit and travel document dates joined the list (Dec 9 2026), by the code that
  // added them: the renewal opens 180 days before the card's end, ahead here, and both cards' ends are ahead.
  "I-485 pending, its work permit and travel document ending": saved({
    caseStatus: "i485", progressStatus: "filed", greenCardPath: "adjustment",
    eta9089FilingDate: "2023-08-01", eta9089CertificationDate: "2024-05-01", i140FilingDate: "2024-06-01",
    i140ApprovalDate: "2024-09-01", i485FilingDate: "2024-10-01", eadFilingDate: "2024-10-01",
    eadApprovalDate: "2024-12-02", eadExpirationDate: "2025-08-01", apFilingDate: "2024-10-01",
    apApprovalDate: "2024-12-02", apExpirationDate: "2025-03-15",
  }),
};

/** Every key printed, an undefined one as the word undefined, so a key added with no value shows. */
const print = (value: unknown) =>
  JSON.stringify(value, (_k, v: unknown) => (v === undefined ? "<undefined>" : v instanceof Date ? v.toISOString() : v), 1);

function surfaces(doc: Record<string, unknown>) {
  const input = buildDeadlineInput(doc as LooseDeadlineCaseData);
  const central = extractActiveDeadlines(input, TODAY);
  const reminders = extractReminderDeadlines(doc as LooseDeadlineCaseData);
  return {
    input,
    active: Object.fromEntries(ALL_DEADLINE_TYPES.map((t) => [t, isDeadlineActive(t, input)])),
    activeTypes: getActiveDeadlineTypes(input),
    central,
    reminders: reminders.map((d) => ({
      ...d,
      title: deadlineTitle(d.type, d.daysUntil),
      name: formatDeadlineType(d.type),
      digestName: digestDeadlineName(d.type),
      message: generateNotificationMessage("deadline_reminder", {
        deadlineType: d.type,
        daysUntilDeadline: d.daysUntil,
        deadlineDate: d.date,
        caseLabel: "J. Doe at Acme",
      }),
    })),
    dashboard: extractDeadlines(doc as never, TODAY),
    calendar: caseToCalendarEvents(doc as unknown as CalendarCaseData),
    calendarRow: calendarCaseRow(doc as unknown as Doc<"cases">),
    calendarPage: caseToCalendarEvents(toCalendarCaseData(calendarCaseRow(doc as unknown as Doc<"cases">) as never)),
    google: extractCalendarEvents(calendarSyncCase(doc as unknown as Doc<"cases">), getDefaultCalendarPreferences(), TODAY).events.map(
      (e) => ({ ...e, formatted: formatCalendarEvent(e) }),
    ),
  };
}

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`)); // 10 AM Eastern: the same date everywhere
});
afterAll(() => {
  vi.useRealTimers();
});

describe("a green card case's deadlines on every surface", () => {
  it.each(Object.keys(CASES))("%s: exactly as before the H-1B and H-2 kinds", async (name) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    await expect(print(surfaces(CASES[name]!))).toMatchFileSnapshot(`./__snapshots__/green-card-deadlines/${slug}.json`);
  });

  it("reads real cases: each has a deadline but the closed one and the EB-1A, which needs no labor certification", () => {
    const empty = Object.entries(CASES)
      .filter(([, doc]) => extractActiveDeadlines(buildDeadlineInput(doc as LooseDeadlineCaseData), TODAY).length === 0)
      .map(([name]) => name);
    expect(empty).toEqual(["EB-1A keeping stale PERM dates", "closed case"]);
  });
});
