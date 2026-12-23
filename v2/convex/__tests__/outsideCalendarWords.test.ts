/**
 * What a calendar outside the app says about an asylum, immigration court, TPS or DACA case: its dates, never what the
 * case is. Whoever shares the calendar reads its titles, so this holds the title, the description and the feed's name.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Doc } from "../_generated/dataModel";
import { extractCalendarEvents, getDefaultCalendarPreferences } from "../lib/calendarEventExtractor";
import { formatCalendarEvent } from "../lib/calendarHelpers";
import { calendarSyncCase } from "../lib/caseDates";

const TODAY = "2027-01-10";
const TELLS = /asyl|removal|deport|daca|\btps\b|immigration court|master calendar/i;

const LABELS = { employerName: "", positionTitle: "", beneficiaryIdentifier: "", isProfessionalOccupation: false, additionalRecruitmentMethods: [] };
const textOf = (over: Record<string, unknown>) => {
  const doc = { _id: "case123", ...LABELS, caseStatus: "i485", progressStatus: "working", calendarSyncEnabled: true, ...over } as unknown as Doc<"cases">;
  return extractCalendarEvents(calendarSyncCase(doc), { ...getDefaultCalendarPreferences(), uscisAppointments: true }, TODAY).events.map(formatCalendarEvent);
};
const said = (events: { summary: string; description: string }[]) => events.map((e) => `${e.summary}\n${e.description}`).join("\n");

/** Everything of the case's own that reaches an outside calendar: a work permit's end, the I-94, a hearing. */
const DAYS = {
  i485FilingDate: "2026-01-05",
  eadExpirationDate: "2028-01-05",
  i94ExpirationDate: "2028-03-05",
  courtHearings: [
    { id: "hearing-1765000000000-a1", date: "2027-02-01", kind: "master" },
    { id: "hearing-1765000000000-b2", date: "2027-05-01", kind: "individual" },
    { id: "hearing-1765000000000-c3", date: "2027-06-01", kind: "other" },
  ],
};

describe("a calendar outside the app", () => {
  beforeEach(() => {
    vi.stubEnv("CALENDAR_CASE_NAMES_OPEN", "on");
    vi.stubEnv("STEP_DETAILS_OPEN", "on");
    vi.stubEnv("PERSONAL_DOC_DATES_OPEN", "on");
  });
  afterEach(() => void vi.unstubAllEnvs());

  it("titles an asylum case's two appointments without saying what they're for", () => {
    const events = textOf({ caseBasis: "asylum", roadName: "Maryam's case", asylumBiometricsDate: "2027-02-01", asylumInterviewDate: "2027-03-01" });
    expect(events.map((e) => e.summary)).toEqual(["USCIS biometrics appointment", "USCIS interview"]);
    expect(said(events)).not.toMatch(TELLS);
  });

  it.each([
    ["asylum", "My asylum case"],
    ["tps", "Our TPS"],
    ["daca", "DACA renewal"],
    ["employment", "Dad's removal case"],
    ["family", "Deportation defense"],
  ])("says nothing of it on a %s case, whatever its owner typed", (caseBasis, name) => {
    const events = textOf({
      ...DAYS,
      caseBasis,
      roadName: name,
      beneficiaryIdentifier: name,
      internalCaseNumber: `${name} 14`,
      asylumBiometricsDate: "2027-02-01",
      asylumInterviewDate: "2027-03-01",
    });
    expect(events.filter((e) => e.summary === "Court hearing")).toHaveLength(3);
    expect(said(events)).not.toMatch(TELLS);
  });

  it("keeps a plain name, and a company that happens to hold the letters", () => {
    const [named] = textOf({ ...DAYS, caseBasis: "employment", roadName: "Maryam's green card" });
    expect(named!.summary).toContain("Maryam's green card");
    const plain = textOf({ caseBasis: "employment", employerName: "TPS Logistics", i485InterviewDate: "2027-02-01" });
    expect(plain[0]!.summary).toBe("I-485 interview: TPS Logistics");
    const firm = textOf({ caseBasis: "asylum", beneficiaryIdentifier: "J.D.", asylumInterviewDate: "2027-03-01" });
    expect(firm[0]!.summary).toBe("USCIS interview: J.D.");
  });

  it("names an EB-5 case's own petition, the I-526", () => {
    const request = { id: "rfe-1", receivedDate: "2026-12-01", responseDueDate: "2027-02-22" };
    const events = textOf({ caseBasis: "employment", ebCategory: "EB-5", caseStatus: "i140", employerName: "Example Co", i140FilingDate: "2026-06-01", rfeEntries: [request] });
    expect(said(events)).not.toMatch(/I-140/);
    expect(events.length).toBeGreaterThan(0);
  });
});
