/**
 * An H-1B or H-2 case's dates in the central deadline list, and on every surface that reads it: the dashboard, the
 * in-app calendar (both its paths), Google Calendar sync, the reminders and their words, and the weekly summary's
 * names. Every map keyed by a deadline type names each of the twelve kinds.
 *
 * The dates are worked by hand from the regulations (read Dec 9 2026):
 *   20 CFR 655.15(b): an H-2B application goes in "no more than 90 calendar days and no less than 75 calendar days
 *     before the employer's date of need". A date of need of April 1 2027 opens it January 1 and closes it January 16.
 *   20 CFR 655.121(b) and 655.130(b): the H-2A job order 75 to 60 days before the first date of need, the application
 *     no less than 45. A date of need of April 1 2027: the job order January 16 to January 31, the application by
 *     February 15.
 *   8 CFR 214.2(h)(2)(i)(J): an H-1B petition "may not be filed earlier than 6 months before the date of actual need";
 *     20 CFR 655.730(b): an LCA "no earlier than six months before the beginning date". A start of October 1 2027:
 *     both open April 1 2027.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ALL_DEADLINE_TYPES,
  buildDeadlineInput,
  DEADLINE_LABELS,
  DEADLINE_TIMEZONE_RULES,
  extractActiveDeadlines,
  extractReminderDeadlines,
  isDeadlineActive,
  isFilingOpening,
  isWorkVisaDeadlineType,
  SUPERSESSION_REASONS,
  WORK_VISA_DEADLINE_LABELS,
  WORK_VISA_DEADLINE_TYPES,
  WORK_VISA_OPENINGS,
  type LooseDeadlineCaseData,
} from "@convex/lib/perm/deadlines";
import { caseToCalendarEvents, CENTRAL_TO_CALENDAR } from "@/lib/calendar/event-mapper";
import { toCalendarCaseData } from "@/lib/calendar/fromQuery";
import {
  CALENDAR_STAGE_COLORS,
  DEADLINE_TYPE_LABELS,
  STAGE_COLORS,
  WORK_VISA_STAGE_NAME,
  type CalendarCaseData,
} from "@/lib/calendar/types";
import { extractDeadlines, mapDeadlineType } from "@convex/lib/dashboardHelpers";
import { calendarCaseRow, calendarSyncCase } from "@convex/lib/caseDates";
import {
  CENTRAL_TO_EVENT,
  extractCalendarEvents,
  getDefaultCalendarPreferences,
} from "@convex/lib/calendarEventExtractor";
import {
  CALENDAR_EVENT_LABELS,
  CALENDAR_EVENT_SLOTS,
  CALENDAR_SYNC_PREFERENCES,
  calendarPreferencesOf,
  EVENT_TYPE_TO_PREF,
  EVENT_TYPE_TO_SLOT,
  slotsForEvents,
  slotsForPreference,
} from "@convex/lib/calendarTypes";
import { ALL_CALENDAR_EVENT_TYPES, formatCalendarEvent } from "@convex/lib/calendarHelpers";
import {
  buildUserNotificationPrefs,
  deadlineTitle,
  DEADLINE_REMINDER_SWITCH,
  formatDeadlineType,
  generateNotificationMessage,
  remindsAbout,
  shouldSendEmail,
} from "@convex/lib/notificationHelpers";
import { formatDeadlineType as digestDeadlineName } from "@convex/lib/digestHelpers";
import { DEFAULT_NOTIFICATION_PREFS } from "@convex/lib/userDefaults";
import type { Doc } from "@convex/_generated/dataModel";

const H2B = {
  _id: "case-h2b",
  employerName: "Acme Farms",
  beneficiaryIdentifier: "Crew 4",
  positionTitle: "Landscape laborer",
  caseStatus: "pwd",
  progressStatus: "working",
  caseType: "h2b",
  h2DateOfNeed: "2027-04-01",
  h2RecruitmentReportDue: "2027-02-20",
  calendarSyncEnabled: true,
} as const;

const H2A = { ...H2B, _id: "case-h2a", caseType: "h2a", h2RecruitmentReportDue: undefined } as const;

const H1B = {
  _id: "case-h1b",
  employerName: "Acme",
  beneficiaryIdentifier: "J. Doe",
  positionTitle: "Engineer",
  caseStatus: "pwd",
  progressStatus: "working",
  caseType: "h1b",
  lcaStartDate: "2027-10-01",
  h1bStartDate: "2027-10-01",
  h1bEndDate: "2030-09-30",
  calendarSyncEnabled: true,
} as const;

const central = (doc: object, today: string) => extractActiveDeadlines(buildDeadlineInput(doc as LooseDeadlineCaseData), today);
const brief = (list: { type: string; date: string; daysUntil: number }[]) => list.map((d) => [d.type, d.date, d.daysUntil]);

/** Noon Eastern on the day, so the DOL's day and the person's are the same. */
function at(day: string) {
  vi.setSystemTime(new Date(`${day}T17:00:00Z`));
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("every map keyed by a deadline type names each H-1B and H-2 kind", () => {
  it("the central list: a label (the rule's own), a time zone, and an active rule outside the PERM switch", () => {
    for (const type of WORK_VISA_DEADLINE_TYPES) {
      expect(DEADLINE_LABELS[type]).toBe(WORK_VISA_DEADLINE_LABELS[type]);
      expect(["local", "dol"]).toContain(DEADLINE_TIMEZONE_RULES[type]);
      expect(isWorkVisaDeadlineType(type)).toBe(true);
      expect(ALL_DEADLINE_TYPES).not.toContain(type);
    }
    expect(isWorkVisaDeadlineType("pwd_expiration")).toBe(false);
    expect(new Set(Object.values(WORK_VISA_DEADLINE_LABELS)).size).toBe(WORK_VISA_DEADLINE_TYPES.length);
  });

  it("the DOL's day for what FLAG takes (the LCA, the H-2 job order and application), the person's for the rest", () => {
    const dol = WORK_VISA_DEADLINE_TYPES.filter((t) => DEADLINE_TIMEZONE_RULES[t] === "dol");
    expect(dol).toEqual([
      "lca_filing_opens",
      "h2_job_order_opens",
      "h2_job_order_closes",
      "h2_application_opens",
      "h2_application_closes",
      "h2a_application_due",
      "h2_deficiency_response_due",
      "h2_appeal_due",
    ]);
  });

  it("the openings, each one a day to act from", () => {
    expect([...WORK_VISA_OPENINGS].every((t) => t.endsWith("_opens"))).toBe(true);
    expect(WORK_VISA_DEADLINE_TYPES.filter((t) => t.endsWith("_opens"))).toEqual([...WORK_VISA_OPENINGS]);
    expect(WORK_VISA_DEADLINE_TYPES.filter(isFilingOpening)).toEqual([...WORK_VISA_OPENINGS]);
    expect(isFilingOpening("filing_window_opens")).toBe(true);
    expect(isFilingOpening("h2_application_closes")).toBe(false);
  });

  it("Google Calendar: an event type by the central name, its label, the one switch, and a slot of its own", () => {
    for (const type of WORK_VISA_DEADLINE_TYPES) {
      expect(CENTRAL_TO_EVENT[type]).toBe(type);
      expect(CALENDAR_EVENT_LABELS[type]).toBe(WORK_VISA_DEADLINE_LABELS[type]);
      expect(EVENT_TYPE_TO_PREF[type]).toBe("calendarSyncWorkVisa");
      expect(EVENT_TYPE_TO_SLOT[type]).toBe(type);
      expect(CALENDAR_EVENT_SLOTS).toContain(type);
      expect(ALL_CALENDAR_EVENT_TYPES).toContain(type);
    }
    expect(CALENDAR_SYNC_PREFERENCES).toContain("calendarSyncWorkVisa");
    // Turning the switch off deletes every event it put in a calendar, and nothing else.
    expect([...slotsForPreference("calendarSyncWorkVisa")].sort()).toEqual([...WORK_VISA_DEADLINE_TYPES].sort());
    const slots = ALL_CALENDAR_EVENT_TYPES.map((t) => EVENT_TYPE_TO_SLOT[t]);
    expect(new Set(slots).size).toBe(slots.length);
  });

  it("the switch is on unless switched off, as every deadline switch is", () => {
    expect(calendarPreferencesOf({}).calendarSyncWorkVisa).toBe(true);
    expect(calendarPreferencesOf({ calendarSyncWorkVisa: false }).calendarSyncWorkVisa).toBe(false);
    expect(getDefaultCalendarPreferences().calendarSyncWorkVisa).toBe(true);
  });

  it("the in-app calendar: its own kind, a short label, and the one neutral stage, never a PERM stage's colour", () => {
    const kinds = WORK_VISA_DEADLINE_TYPES.map((t) => CENTRAL_TO_CALENDAR[t].type);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const type of WORK_VISA_DEADLINE_TYPES) {
      const { type: kind, stage } = CENTRAL_TO_CALENDAR[type];
      expect(stage).toBe("workVisa");
      expect(DEADLINE_TYPE_LABELS[kind]).toMatch(/^[A-Z0-9]/);
    }
    expect(Object.values(STAGE_COLORS)).not.toContain(CALENDAR_STAGE_COLORS.workVisa);
    expect(CALENDAR_STAGE_COLORS.workVisa).toBe("var(--foreground)");
    expect(WORK_VISA_STAGE_NAME).toBe("H-1B and H-2");
    // No PERM date takes the work visa stage.
    const perm = Object.entries(CENTRAL_TO_CALENDAR).filter(([t]) => !isWorkVisaDeadlineType(t));
    expect(perm.every(([, v]) => v.stage !== "workVisa")).toBe(true);
  });

  it("the reminders: the one switch, and words of its own for each", () => {
    for (const type of WORK_VISA_DEADLINE_TYPES) {
      expect(DEADLINE_REMINDER_SWITCH[type]).toBe("emailDeadlineReminderWorkVisa");
      expect(deadlineTitle(type, 5)).not.toMatch(/^Deadline/);
      expect(formatDeadlineType(type)).toBe(WORK_VISA_DEADLINE_LABELS[type]);
      expect(digestDeadlineName(type)).toBe(WORK_VISA_DEADLINE_LABELS[type]);
    }
  });
});

describe("the central list for an H-1B or H-2 case", () => {
  it("an H-2B application window: 90 to 75 days before the date of need, on DOL's day", () => {
    expect(
      central(H2B, "2026-12-15").map((d) => [d.type, d.label, d.date, d.daysUntil, d.timezoneRule]),
    ).toEqual([
      ["h2_application_opens", "Labor certification filing opens", "2027-01-01", 17, "dol"],
      ["h2_application_closes", "H-2B application window closes", "2027-01-16", 32, "dol"],
      ["h2_recruitment_report_due", "Recruitment report due", "2027-02-20", 67, "local"],
    ]);
  });

  it("drops the opening once it has passed (the window is open), and shows a missed closing as late", () => {
    expect(brief(central(H2B, "2027-01-05"))).toEqual([
      ["h2_application_closes", "2027-01-16", 11],
      ["h2_recruitment_report_due", "2027-02-20", 46],
    ]);
    expect(brief(central(H2B, "2027-01-20"))[0]).toEqual(["h2_application_closes", "2027-01-16", -4]);
    expect(brief(central({ ...H2B, h2ApplicationDate: "2027-01-10" }, "2027-01-20"))).toEqual([
      ["h2_recruitment_report_due", "2027-02-20", 31],
    ]);
  });

  it("an H-2A job order 75 to 60 days before, and the application 45", () => {
    expect(brief(central(H2A, "2027-01-01"))).toEqual([
      ["h2_job_order_opens", "2027-01-16", 15],
      ["h2_job_order_closes", "2027-01-31", 30],
      ["h2a_application_due", "2027-02-15", 45],
    ]);
  });

  it("an H-1B petition and its LCA six months before the start; the stay's end and the extension's opening", () => {
    expect(brief(central(H1B, "2027-01-15"))).toEqual([
      ["lca_filing_opens", "2027-04-01", 76],
      ["h1b_petition_filing_opens", "2027-04-01", 76],
      ["h1b_extension_filing_opens", "2030-04-01", 1172],
      ["h1b_stay_ends", "2030-09-30", 1354],
    ]);
  });

  it("counts each date from today in its own time zone: DOL's for a FLAG filing, the person's for the rest", () => {
    // 4 PM UTC on Dec 31: 11 AM in Washington, already Jan 1 in Tokyo.
    vi.setSystemTime(new Date("2026-12-31T16:00:00Z"));
    const list = extractActiveDeadlines(buildDeadlineInput(H2B as LooseDeadlineCaseData), undefined, "Asia/Tokyo");
    expect(list.find((d) => d.type === "h2_application_closes")?.daysUntil).toBe(16); // from Dec 31
    expect(list.find((d) => d.type === "h2_recruitment_report_due")?.daysUntil).toBe(50); // from Jan 1
  });

  it("has none once the case is closed or deleted", () => {
    expect(central({ ...H2B, caseStatus: "closed" }, "2026-12-15")).toEqual([]);
    expect(central({ ...H1B, deletedAt: 1 }, "2027-01-15")).toEqual([]);
  });

  it("is the only list such a case has: no PERM deadline on it, and none of its kinds on a green card case", () => {
    const input = buildDeadlineInput({ ...H1B, pwdExpirationDate: "2027-06-30" } as LooseDeadlineCaseData);
    expect(isDeadlineActive("pwd_expiration", input)).toEqual({ isActive: false, supersededReason: SUPERSESSION_REASONS.WORK_VISA_CASE });
    expect(isDeadlineActive("h1b_stay_ends", input)).toEqual({ isActive: true });
    const greenCard = buildDeadlineInput({ caseStatus: "pwd", pwdExpirationDate: "2027-06-30" } as LooseDeadlineCaseData);
    expect(isDeadlineActive("h1b_stay_ends", greenCard)).toEqual({
      isActive: false,
      supersededReason: SUPERSESSION_REASONS.NOT_WORK_VISA_CASE,
    });
  });

  it("carries only an H-1B or H-2 case's own fields into the rules", () => {
    expect(buildDeadlineInput(H2B as LooseDeadlineCaseData)).toMatchObject({ caseType: "h2b", h2DateOfNeed: "2027-04-01" });
    const greenCard = buildDeadlineInput({ caseType: "green-card", h2DateOfNeed: "2027-04-01" } as LooseDeadlineCaseData);
    expect("caseType" in greenCard).toBe(false);
    expect("h2DateOfNeed" in greenCard).toBe(false);
  });
});

describe("an H-2B case on every surface", () => {
  it("the dashboard lists exactly the central dates", () => {
    const dashboard = extractDeadlines(H2B as never, "2026-12-15");
    expect(dashboard).toEqual(central(H2B, "2026-12-15").map(({ type, label, date, daysUntil }) => ({ type, label, date, daysUntil })));
    expect(dashboard.map((d) => mapDeadlineType(d.type, d.daysUntil))).toEqual([
      "h2_application_opens",
      "h2_application_closes",
      "h2_recruitment_report_due",
    ]);
  });

  it("the in-app calendar shows each date in the ink, named, from the case and from what its query sends", () => {
    at("2026-12-15");
    const events = caseToCalendarEvents(H2B as unknown as CalendarCaseData);
    expect(events.map((e) => [e.deadlineType, e.title, e.stage, e.daysUntil, e.urgency])).toEqual([
      ["h2ApplicationOpens", "DOL filing opens: Acme Farms", "workVisa", 17, "soon"],
      ["h2ApplicationCloses", "H-2B filing closes: Acme Farms", "workVisa", 32, "normal"],
      ["h2RecruitmentReportDue", "DOL report due: Acme Farms", "workVisa", 67, "normal"],
    ]);
    const row = calendarCaseRow(H2B as unknown as Doc<"cases">);
    expect(row).toMatchObject({ caseType: "h2b", h2DateOfNeed: "2027-04-01", h2RecruitmentReportDue: "2027-02-20" });
    const fromRow = caseToCalendarEvents(toCalendarCaseData(row as never));
    expect(fromRow.map((e) => [e.deadlineType, e.daysUntil])).toEqual(events.map((e) => [e.deadlineType, e.daysUntil]));
  });

  it("Google Calendar gets each date still ahead, each in its own slot, and none with the switch off", () => {
    const sync = calendarSyncCase(H2B as unknown as Doc<"cases">);
    const { events } = extractCalendarEvents(sync, getDefaultCalendarPreferences(), "2026-12-15");
    expect(events.map((e) => [e.eventType, e.date])).toEqual([
      ["h2_application_opens", "2027-01-01"],
      ["h2_application_closes", "2027-01-16"],
      ["h2_recruitment_report_due", "2027-02-20"],
    ]);
    expect(slotsForEvents(events)).toEqual(["h2_application_opens", "h2_application_closes", "h2_recruitment_report_due"]);
    expect(formatCalendarEvent(events[1]!).summary).toBe("H-2B application window closes: Acme Farms");

    // Once the opening has passed, Google gets the closing and the report only.
    expect(extractCalendarEvents(sync, getDefaultCalendarPreferences(), "2027-01-05").events.map((e) => e.eventType)).toEqual([
      "h2_application_closes",
      "h2_recruitment_report_due",
    ]);

    const off = extractCalendarEvents(sync, { ...getDefaultCalendarPreferences(), calendarSyncWorkVisa: false }, "2026-12-15");
    expect(off.events).toEqual([]);
    expect(off.skippedByPreference).toEqual(["h2_application_opens", "h2_application_closes", "h2_recruitment_report_due"]);
  });

  it("a reminder names the closing and the report, never the opening, in its own words", () => {
    at("2026-12-15");
    const reminders = extractReminderDeadlines(H2B as unknown as LooseDeadlineCaseData);
    expect(brief(reminders)).toEqual([
      ["h2_application_closes", "2027-01-16", 32],
      ["h2_recruitment_report_due", "2027-02-20", 67],
    ]);
    expect(deadlineTitle("h2_application_closes", 7)).toBe("H-2B application window closes in 7 days");
    expect(deadlineTitle("h2_application_closes", -1)).toBe("H-2B application window closed");
    expect(deadlineTitle("h2_recruitment_report_due", 1)).toBe("Recruitment report due tomorrow");
    expect(
      generateNotificationMessage("deadline_reminder", {
        deadlineType: "h2_application_closes",
        daysUntilDeadline: 32,
        deadlineDate: "2027-01-16",
        caseLabel: "Crew 4 at Acme Farms",
      }),
    ).toBe("H-2B application window for Crew 4 at Acme Farms closes on January 16, 2027.");
  });

  it("an H-1B case's reminders leave out every opening, and read in its own words", () => {
    at("2027-01-15");
    expect(extractReminderDeadlines(H1B as unknown as LooseDeadlineCaseData).map((d) => d.type)).toEqual(["h1b_stay_ends"]);
    expect(deadlineTitle("h1b_stay_ends", 0)).toBe("H-1B stay ends today");
    expect(deadlineTitle("h1b_six_years_end", 30)).toBe("Six years in H-1B end in 30 days");
    expect(deadlineTitle("h2_three_years_end", -1)).toBe("Three years in H-2 ended");
    expect(
      generateNotificationMessage("deadline_reminder", {
        deadlineType: "h1b_stay_ends",
        daysUntilDeadline: 2,
        deadlineDate: "2030-09-30",
        caseLabel: "J. Doe at Acme",
      }),
    ).toBe("H-1B stay for J. Doe at Acme ends on September 30, 2030.");
  });

  it("the reminder email follows the H-1B and H-2 switch, on unless switched off", () => {
    const on = buildUserNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS });
    expect(remindsAbout("h2_application_closes", on)).toBe(true);
    expect(shouldSendEmail("deadline_reminder", "normal", on, "h1b_stay_ends")).toBe(true);
    const off = buildUserNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS, emailDeadlineReminderWorkVisa: false });
    expect(off.emailDeadlineReminderWorkVisa).toBe(false);
    expect(remindsAbout("h2_application_closes", off)).toBe(false);
    expect(shouldSendEmail("deadline_reminder", "normal", off, "h1b_stay_ends")).toBe(false);
    // A green card case's reminders don't read it.
    expect(shouldSendEmail("deadline_reminder", "normal", off, "pwd_expiration")).toBe(true);
  });
});
