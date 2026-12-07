/**
 * An immigration court case's hearings on the person's calendar: one event per hearing still ahead, by its own
 * switch in Settings, through the extraction the Google sync and the case's private calendar address both read.
 */
import { describe, expect, it } from "vitest";

import { extractCalendarEvents, getDefaultCalendarPreferences } from "../calendarEventExtractor";
import { formatCalendarEvent } from "../calendarHelpers";
import {
  CALENDAR_EVENT_SLOTS,
  EVENT_TYPE_TO_PREF,
  HEARING_SLOTS,
  calendarPreferencesOf,
  slotsForEvents,
  slotsForPreference,
  type CaseDataForCalendar,
} from "../calendarTypes";
import { calendarSyncCase } from "../caseDates";
import type { CourtHearing } from "../courtHearings";
import type { Doc, Id } from "../../_generated/dataModel";

const TODAY = "2027-01-10";
const ON = { appointments: true, hearings: true };

const hearing = (date: string, kind: CourtHearing["kind"] = "master", n = date.replaceAll("-", "")): CourtHearing => ({
  id: `hearing-1765000000000-${n}`,
  date,
  kind,
});

const caseOf = (courtHearings: CourtHearing[], over: Partial<CaseDataForCalendar> = {}): CaseDataForCalendar => ({
  _id: "case123" as Id<"cases">,
  employerName: "Acme",
  beneficiaryIdentifier: "J.D.",
  caseStatus: "i485",
  progressStatus: "filed",
  calendarSyncEnabled: true,
  courtHearings,
  ...over,
});

const events = (r: ReturnType<typeof extractCalendarEvents>) =>
  r.events.filter((e) => e.eventType === "court_hearing").map((e) => [e.date, e.hearingKind, e.entryId]);

describe("hearings on the calendar", () => {
  it("adds each hearing still ahead, soonest first, with its kind and its own id", () => {
    const list = [hearing("2027-03-02", "individual"), hearing("2026-12-01"), hearing("2027-01-10", "other")];
    expect(events(extractCalendarEvents(caseOf(list), getDefaultCalendarPreferences(), TODAY, ON))).toEqual([
      ["2027-01-10", "other", "hearing-1765000000000-20270110"],
      ["2027-03-02", "individual", "hearing-1765000000000-20270302"],
    ]);
  });

  it("takes the nearest six, one for each slot the sync keeps", () => {
    const list = Array.from({ length: 8 }, (_, i) => hearing(`2027-0${i + 2}-01`));
    const got = events(extractCalendarEvents(caseOf(list), getDefaultCalendarPreferences(), TODAY, ON));
    expect(got.map(([d]) => d)).toEqual(["2027-02-01", "2027-03-01", "2027-04-01", "2027-05-01", "2027-06-01", "2027-07-01"]);
  });

  it("follows the hearings' own switch, opt-in like the appointments, and the master switch", () => {
    const c = caseOf([hearing("2027-02-01")]);
    expect(events(extractCalendarEvents(c, { ...getDefaultCalendarPreferences(), calendarSyncHearings: false }, TODAY, ON))).toEqual([]);
    expect(events(extractCalendarEvents(c, calendarPreferencesOf({ calendarSyncEnabled: true }), TODAY, ON))).toEqual([]);
    expect(events(extractCalendarEvents(c, calendarPreferencesOf({ calendarSyncHearings: true }), TODAY, ON))).toHaveLength(1);
    expect(events(extractCalendarEvents(c, { ...getDefaultCalendarPreferences(), calendarSyncEnabled: false }, TODAY, ON))).toEqual([]);
  });

  it("adds none while the switch the Privacy Policy holds is off, or for a closed case", () => {
    const c = caseOf([hearing("2027-02-01")]);
    expect(events(extractCalendarEvents(c, getDefaultCalendarPreferences(), TODAY, { appointments: true, hearings: false }))).toEqual([]);
    expect(events(extractCalendarEvents(caseOf([hearing("2027-02-01")], { caseStatus: "closed" }), getDefaultCalendarPreferences(), TODAY, ON))).toEqual([]);
  });

  it("names each event by the hearing's kind and the case", () => {
    const base = { date: "2027-02-01", caseId: "case123" as Id<"cases">, employerName: "Acme", beneficiaryIdentifier: "J.D." };
    expect(formatCalendarEvent({ ...base, eventType: "court_hearing", hearingKind: "master" }).summary).toBe("Master calendar hearing: Acme");
    expect(formatCalendarEvent({ ...base, eventType: "court_hearing", hearingKind: "individual" }).summary).toBe("Individual hearing: Acme");
    const other = formatCalendarEvent({ ...base, eventType: "court_hearing", hearingKind: "other" });
    expect(other.summary).toBe("Immigration court hearing: Acme");
    expect(other.description.split("\n")[0]).toBe("Immigration court hearing");
  });
});

describe("the hearings' slots and switch", () => {
  it("gives each hearing its own slot, and the deadlines theirs", () => {
    expect(slotsForEvents([{ eventType: "pwd_expiration" }, { eventType: "court_hearing" }, { eventType: "court_hearing" }])).toEqual([
      "pwd_expiration",
      "court_hearing_1",
      "court_hearing_2",
    ]);
    const seven = Array.from({ length: 7 }, () => ({ eventType: "court_hearing" as const }));
    expect(slotsForEvents(seven)).toEqual([...HEARING_SLOTS, null]);
  });

  it("turning the switch off reaches every hearing slot", () => {
    expect(EVENT_TYPE_TO_PREF.court_hearing).toBe("calendarSyncHearings");
    expect(slotsForPreference("calendarSyncHearings")).toEqual([...HEARING_SLOTS]);
    for (const slot of HEARING_SLOTS) expect(CALENDAR_EVENT_SLOTS).toContain(slot);
  });

  it("reads an unset hearing switch as off, and a set one as set", () => {
    expect(calendarPreferencesOf({}).calendarSyncHearings).toBe(false);
    expect(calendarPreferencesOf({ calendarSyncHearings: true }).calendarSyncHearings).toBe(true);
  });
});

describe("the case as the sync reads it", () => {
  it("carries its hearings", () => {
    const doc = {
      _id: "case123",
      employerName: "Acme",
      positionTitle: "Engineer",
      caseStatus: "i485",
      progressStatus: "filed",
      calendarSyncEnabled: true,
      isProfessionalOccupation: false,
      additionalRecruitmentMethods: [],
      courtHearings: [hearing("2027-02-01")],
    } as unknown as Doc<"cases">;
    expect(calendarSyncCase(doc).courtHearings).toEqual([hearing("2027-02-01")]);
  });
});
