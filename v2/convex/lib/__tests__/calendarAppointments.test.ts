/**
 * The green card's appointments on Google Calendar: the I-485 biometrics, the I-485 interview and the consular
 * interview, each by its own switch in Settings, through the same extraction the deadlines use.
 */
import { describe, it, expect } from "vitest";
import { extractCalendarEvents, getDefaultCalendarPreferences } from "../calendarEventExtractor";
import { formatCalendarEvent, ALL_CALENDAR_EVENT_TYPES } from "../calendarHelpers";
import {
  CALENDAR_EVENT_SLOTS,
  CALENDAR_SYNC_PREFERENCES,
  EVENT_TYPE_TO_PREF,
  EVENT_TYPE_TO_SLOT,
  calendarPreferencesOf,
  slotsForPreference,
  type CaseDataForCalendar,
} from "../calendarTypes";
import type { Id } from "../../_generated/dataModel";

const TODAY = "2026-06-15";
const ON = { appointments: true };

const caseOf = (over: Partial<CaseDataForCalendar> = {}): CaseDataForCalendar => ({
  _id: "case123" as Id<"cases">,
  employerName: "Acme",
  beneficiaryIdentifier: "J.D.",
  caseStatus: "i485",
  progressStatus: "filed",
  calendarSyncEnabled: true,
  i485BiometricsDate: "2026-07-01",
  i485InterviewDate: "2026-09-10",
  ...over,
});

const types = (r: ReturnType<typeof extractCalendarEvents>) => r.events.map((e) => [e.eventType, e.date]);

describe("appointments on Google Calendar", () => {
  it("adds the I-485 biometrics and interview while they're ahead", () => {
    expect(types(extractCalendarEvents(caseOf(), getDefaultCalendarPreferences(), TODAY, ON))).toEqual([
      ["biometrics_appointment", "2026-07-01"],
      ["i485_interview", "2026-09-10"],
    ]);
  });

  it("adds the consular interview", () => {
    const c = caseOf({ caseStatus: "consular", i485BiometricsDate: undefined, i485InterviewDate: undefined, consularInterviewDate: "2026-08-20" });
    expect(types(extractCalendarEvents(c, getDefaultCalendarPreferences(), TODAY, ON))).toEqual([
      ["consular_interview", "2026-08-20"],
    ]);
  });

  it("leaves out an appointment already past", () => {
    const r = extractCalendarEvents(caseOf({ i485BiometricsDate: "2026-06-01" }), getDefaultCalendarPreferences(), TODAY, ON);
    expect(types(r)).toEqual([["i485_interview", "2026-09-10"]]);
    expect(r.skippedPastDates).toContain("biometrics_appointment");
  });

  it("drops the I-485's appointments once it's decided, and the consulate's once the card is made", () => {
    expect(types(extractCalendarEvents(caseOf({ i485ApprovalDate: "2026-06-10" }), getDefaultCalendarPreferences(), TODAY, ON))).toEqual([]);
    expect(types(extractCalendarEvents(caseOf({ i485DenialDate: "2026-06-10" }), getDefaultCalendarPreferences(), TODAY, ON))).toEqual([]);
    expect(
      types(
        extractCalendarEvents(
          caseOf({ consularInterviewDate: "2026-08-20", i485BiometricsDate: undefined, i485InterviewDate: undefined, cardProducedDate: "2026-06-12" }),
          getDefaultCalendarPreferences(),
          TODAY,
          ON,
        ),
      ),
    ).toEqual([]);
  });

  it("follows each type's own switch, and the master switch", () => {
    const prefs = { ...getDefaultCalendarPreferences(), calendarSyncBiometrics: false };
    expect(types(extractCalendarEvents(caseOf(), prefs, TODAY, ON))).toEqual([["i485_interview", "2026-09-10"]]);
    const noInterviews = { ...getDefaultCalendarPreferences(), calendarSyncInterviews: false };
    expect(types(extractCalendarEvents(caseOf(), noInterviews, TODAY, ON))).toEqual([["biometrics_appointment", "2026-07-01"]]);
    const off = { ...getDefaultCalendarPreferences(), calendarSyncEnabled: false };
    expect(types(extractCalendarEvents(caseOf(), off, TODAY, ON))).toEqual([]);
  });

  it("adds none while appointment sync is closed (APPOINTMENT_SYNC_OPEN), whatever the switches say", () => {
    expect(types(extractCalendarEvents(caseOf(), getDefaultCalendarPreferences(), TODAY, { appointments: false }))).toEqual([]);
  });

  it("works for a family case too, with none of a PERM's deadlines", () => {
    const c = caseOf({ caseBasis: "family", pwdExpirationDate: "2030-06-30" });
    expect(types(extractCalendarEvents(c, getDefaultCalendarPreferences(), TODAY, ON))).toEqual([
      ["biometrics_appointment", "2026-07-01"],
      ["i485_interview", "2026-09-10"],
    ]);
  });
});

describe("an asylum case's appointments and an I-130's interview", () => {
  const none = { i485BiometricsDate: undefined, i485InterviewDate: undefined };
  const synced = (over: Partial<CaseDataForCalendar>) => types(extractCalendarEvents(caseOf({ ...none, ...over }), { ...getDefaultCalendarPreferences(), uscisAppointments: true }, TODAY, ON));
  const asylum = { caseBasis: "asylum", asylumBiometricsDate: "2026-07-01", asylumInterviewDate: "2026-08-01" } as const;

  it("go on while they're ahead, and come off once decided", () => {
    expect(synced(asylum)).toEqual([["asylum_biometrics", "2026-07-01"], ["asylum_interview", "2026-08-01"]]);
    expect(synced({ ...asylum, asylumDecisionDate: "2026-06-10" })).toEqual([]);
    expect(synced({ caseBasis: "family", i130InterviewDate: "2026-08-01" })).toEqual([["i130_interview", "2026-08-01"]]);
    expect(synced({ caseBasis: "family", i130InterviewDate: "2026-08-01", i130ApprovalDate: "2026-06-10" })).toEqual([]);
    expect(synced({ caseBasis: "family", i130InterviewDate: "2026-08-01", i130DenialDate: "2026-06-10" })).toEqual([]);
  });

  it("go on their own kind of case alone", () => {
    expect(synced({ ...asylum, caseBasis: "employment", i130InterviewDate: "2026-08-01" })).toEqual([]);
  });
});

describe("the appointment types' switches and slots", () => {
  it("has a switch per type, each with its own slots, so turning one off deletes only its events", () => {
    expect(CALENDAR_SYNC_PREFERENCES).toContain("calendarSyncBiometrics");
    expect(CALENDAR_SYNC_PREFERENCES).toContain("calendarSyncInterviews");
    expect(EVENT_TYPE_TO_PREF.biometrics_appointment).toBe("calendarSyncBiometrics");
    expect(EVENT_TYPE_TO_PREF.i485_interview).toBe("calendarSyncInterviews");
    expect(EVENT_TYPE_TO_PREF.consular_interview).toBe("calendarSyncInterviews");
    expect(slotsForPreference("calendarSyncBiometrics")).toEqual(["biometrics_appointment", "asylum_biometrics"]);
    expect(slotsForPreference("calendarSyncInterviews")).toEqual(["i485_interview", "consular_interview", "asylum_interview", "i130_interview"]);
    for (const type of ["biometrics_appointment", "i485_interview", "consular_interview", "asylum_biometrics", "asylum_interview", "i130_interview"] as const) {
      expect(ALL_CALENDAR_EVENT_TYPES).toContain(type);
      expect(CALENDAR_EVENT_SLOTS).toContain(EVENT_TYPE_TO_SLOT[type]);
    }
  });

  it("reads an unset appointment switch as off, so a person already syncing deadlines opts in", () => {
    const prefs = calendarPreferencesOf({
      calendarSyncEnabled: true,
      calendarSyncPwd: true,
      calendarSyncEta9089: true,
      calendarSyncFilingWindow: true,
      calendarSyncRecruitment: true,
      calendarSyncI140: true,
      calendarSyncRfi: true,
      calendarSyncRfe: false,
    });
    expect(prefs).toMatchObject({ calendarSyncBiometrics: false, calendarSyncInterviews: false, calendarSyncRfe: false });
    expect(calendarPreferencesOf({ calendarSyncEnabled: true, calendarSyncInterviews: true }).calendarSyncInterviews).toBe(true);
    expect(calendarPreferencesOf({ calendarSyncEnabled: true, calendarSyncInterviews: false }).calendarSyncInterviews).toBe(false);
  });

  it("still reads an unset deadline switch as on", () => {
    expect(calendarPreferencesOf({})).toMatchObject({ calendarSyncEnabled: true, calendarSyncPwd: true, calendarSyncRfe: true });
  });

  it("syncs no appointment for a profile that never turned one on, its deadlines still syncing", () => {
    const c = caseOf({ pwdExpirationDate: "2026-12-31", caseStatus: "pwd", progressStatus: "approved" });
    const r = extractCalendarEvents(c, calendarPreferencesOf({ calendarSyncEnabled: true }), TODAY, ON);
    expect(r.events.map((e) => e.eventType)).not.toContain("biometrics_appointment");
    expect(r.events.map((e) => e.eventType)).not.toContain("i485_interview");
    expect(r.skippedByPreference).toEqual(expect.arrayContaining(["biometrics_appointment", "i485_interview"]));
  });

  it("titles an appointment the way it titles a deadline, with the case's name", () => {
    const e = formatCalendarEvent({
      eventType: "i485_interview",
      date: "2026-09-10",
      caseId: "case123" as Id<"cases">,
      employerName: "Acme",
      beneficiaryIdentifier: "J.D.",
    });
    expect(e.summary).toBe("I-485 interview: Acme");
    expect(e.description.split("\n")[0]).toBe("I-485 interview");
    expect(e.start).toEqual({ date: "2026-09-10" });
  });
});
