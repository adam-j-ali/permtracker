/**
 * A pending I-485's work permit and travel document dates in the central deadline list, and on every surface that
 * reads it: the dashboard and the case cards, the in-app calendar (both its paths), Google Calendar sync, the
 * reminders and their words, and the weekly summary's names. Every map keyed by a deadline type names each of the
 * three kinds.
 *
 * The renewal's first day is the card's expiry less USCIS's 180 days (calculators/eadRenewal.ts); each expected day
 * here comes from that helper and the central day count, never typed by hand.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ALL_DEADLINE_TYPES,
  DEADLINE_LABELS,
  RENEWAL_DEADLINE_LABELS,
  RENEWAL_DEADLINE_NOTES,
  RENEWAL_DEADLINE_TYPES,
  PERSONAL_DOC_DEADLINE_TYPES,
  I751_DEADLINE_TYPES,
  buildDeadlineInput,
  extractActiveDeadlines,
  extractReminderDeadlines,
  type LooseDeadlineCaseData,
} from "@convex/lib/perm/deadlines";
import { eadRenewalOpens } from "@/lib/perm";
import { daysBetween } from "@convex/lib/time";
import { caseToCalendarEvents, CENTRAL_TO_CALENDAR, DEADLINE_TYPE_NOTES } from "@/lib/calendar/event-mapper";
import { toCalendarCaseData } from "@/lib/calendar/fromQuery";
import { DEADLINE_TYPE_LABELS, STAGE_COLORS, type CalendarCaseData } from "@/lib/calendar/types";
import { extractDeadlines } from "@convex/lib/dashboardHelpers";
import { projectCaseForCard } from "@convex/lib/caseListHelpers";
import { calendarCaseRow, calendarSyncCase } from "@convex/lib/caseDates";
import { CENTRAL_TO_EVENT, extractCalendarEvents, getDefaultCalendarPreferences } from "@convex/lib/calendarEventExtractor";
import {
  CALENDAR_EVENT_LABELS,
  CALENDAR_EVENT_SLOTS,
  CALENDAR_SYNC_PREFERENCES,
  EVENT_TYPE_TO_PREF,
  EVENT_TYPE_TO_SLOT,
  calendarPreferencesOf,
  slotsForEvents,
  slotsForPreference,
} from "@convex/lib/calendarTypes";
import { ALL_CALENDAR_EVENT_TYPES, formatCalendarEvent } from "@convex/lib/calendarHelpers";
import {
  DEADLINE_REMINDER_SWITCH,
  buildUserNotificationPrefs,
  deadlineTitle,
  formatDeadlineType,
  generateNotificationMessage,
  remindsAbout,
  shouldSendEmail,
} from "@convex/lib/notificationHelpers";
import { formatDeadlineType as digestDeadlineName } from "@convex/lib/digestHelpers";
import { DEFAULT_NOTIFICATION_PREFS } from "@convex/lib/userDefaults";
import type { Doc } from "@convex/_generated/dataModel";

const TODAY = "2026-12-09";

/** A family-based case at the I-485 (no PERM to muddy the list), its work permit and travel document approved. */
const PENDING = {
  _id: "case-ead",
  employerName: "",
  beneficiaryIdentifier: "Priya",
  positionTitle: "",
  caseStatus: "i485",
  progressStatus: "filed",
  caseBasis: "family",
  i130FilingDate: "2024-02-01",
  i130ApprovalDate: "2025-01-15",
  i485FilingDate: "2025-03-01",
  eadFilingDate: "2025-03-01",
  eadApprovalDate: "2025-08-01",
  eadExpirationDate: "2027-07-31",
  apFilingDate: "2025-03-01",
  apApprovalDate: "2025-08-01",
  apExpirationDate: "2027-03-15",
  calendarSyncEnabled: true,
  isProfessionalOccupation: false,
  additionalRecruitmentMethods: [],
  rfiEntries: [],
  rfeEntries: [],
} as const;

const OPENS = eadRenewalOpens(PENDING.eadExpirationDate);
const central = (doc: object) => extractActiveDeadlines(buildDeadlineInput(doc as LooseDeadlineCaseData), TODAY);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T17:00:00Z`)); // noon Eastern: the same day for everyone in the Americas
});
afterEach(() => vi.useRealTimers());

describe("every map keyed by a deadline type names each of the three", () => {
  it("the central list: its label and a green card kind outside the PERM list", () => {
    for (const type of RENEWAL_DEADLINE_TYPES) {
      expect(DEADLINE_LABELS[type]).toBe(RENEWAL_DEADLINE_LABELS[type]);
      expect(ALL_DEADLINE_TYPES).not.toContain(type);
    }
  });

  it("Google Calendar: an event type by the central name, its label, the one switch and a slot of its own", () => {
    for (const type of RENEWAL_DEADLINE_TYPES) {
      expect(CENTRAL_TO_EVENT[type]).toBe(type);
      expect(CALENDAR_EVENT_LABELS[type]).toBe(RENEWAL_DEADLINE_LABELS[type]);
      expect(EVENT_TYPE_TO_PREF[type]).toBe("calendarSyncEadAp");
      expect(EVENT_TYPE_TO_SLOT[type]).toBe(type);
      expect(CALENDAR_EVENT_SLOTS).toContain(type);
      expect(ALL_CALENDAR_EVENT_TYPES).toContain(type);
    }
    expect(CALENDAR_SYNC_PREFERENCES).toContain("calendarSyncEadAp");
    // Turning the switch off deletes every event it put in a calendar (the person's own passport, I-94 and visa stamp
    // too, and an I-751 case's two days, the same switch's: personalDocDeadlines.ts, i751Deadlines.ts), and nothing else.
    expect([...slotsForPreference("calendarSyncEadAp")].sort()).toEqual(
      // An I-539's answer goes with the other requests for evidence (calendarSyncRfe).
      [...RENEWAL_DEADLINE_TYPES, ...PERSONAL_DOC_DEADLINE_TYPES.filter((t) => t !== "i539_rfe_due"), ...I751_DEADLINE_TYPES].sort(),
    );
    const slots = ALL_CALENDAR_EVENT_TYPES.map((t) => EVENT_TYPE_TO_SLOT[t]);
    expect(new Set(slots).size).toBe(slots.length);
  });

  it("the switch is on unless switched off, as every deadline switch is", () => {
    expect(calendarPreferencesOf({}).calendarSyncEadAp).toBe(true);
    expect(calendarPreferencesOf({ calendarSyncEadAp: false }).calendarSyncEadAp).toBe(false);
    expect(getDefaultCalendarPreferences().calendarSyncEadAp).toBe(true);
  });

  it("the in-app calendar: its own kind, a short label, in the I-485's colour, the renewal's note beside it", () => {
    const kinds = RENEWAL_DEADLINE_TYPES.map((t) => CENTRAL_TO_CALENDAR[t].type);
    expect(kinds).toEqual(["eadRenewalOpens", "eadExpires", "apExpires"]);
    for (const type of RENEWAL_DEADLINE_TYPES) {
      const { type: kind, stage } = CENTRAL_TO_CALENDAR[type];
      expect(stage).toBe("i485");
      expect(DEADLINE_TYPE_LABELS[kind]).toMatch(/^[A-Z]/);
    }
    // Beside the renewal's, the two personal document notes (an I-94's end, a visa stamp's: personalDocDeadlines.ts) and
    // an I-751 case's two (i751Deadlines.ts) and the first day to file an N-400 (n400Deadlines.ts)
    // and an I-539's answer due, and an OPT case's four (optDeadlines.ts), and the quiet period before an ETA 9089,
    // and a DACA, TPS or asylum case's six (roadDays.ts), and a K-1 couple's day to marry by (k1Deadlines.ts).
    expect(DEADLINE_TYPE_NOTES).toMatchObject({ eadRenewalOpens: RENEWAL_DEADLINE_NOTES.ead_renewal_opens });
    expect(Object.keys(DEADLINE_TYPE_NOTES).sort()).toEqual(["asylumWorkPermitOpens", "conditionalCardEnds", "dacaEnds", "dacaRenewalOpens", "eadRenewalOpens", "filingWindowOpens", "i539RfeDue", "i751WindowOpens", "i94Expires", "marryBy", "n400FilingOpens", "optEnds", "optUnemploymentLimit", "stemEvaluationDue", "stemValidationDue", "tpsEnds", "tpsReregistrationCloses", "tpsReregistrationOpens", "visaStampExpires"]);
  });

  it("the reminders: the one switch, and words of their own", () => {
    for (const type of RENEWAL_DEADLINE_TYPES) {
      expect(DEADLINE_REMINDER_SWITCH[type]).toBe("emailDeadlineReminderEadAp");
      expect(deadlineTitle(type, 5)).not.toMatch(/^Deadline/);
      expect(formatDeadlineType(type)).toBe(RENEWAL_DEADLINE_LABELS[type]);
      expect(digestDeadlineName(type)).toBe(RENEWAL_DEADLINE_LABELS[type]);
    }
  });
});

describe("a pending I-485's dates on every surface", () => {
  const expected = [
    ["ead_renewal_opens", OPENS, daysBetween(TODAY, OPENS)],
    ["ap_expiration", "2027-03-15", daysBetween(TODAY, "2027-03-15")],
    ["ead_expiration", "2027-07-31", daysBetween(TODAY, "2027-07-31")],
  ];

  it("the central list holds the three on a family case, and nothing else", () => {
    expect(central(PENDING).map((d) => [d.type, d.date, d.daysUntil])).toEqual(expected);
  });

  it("the dashboard lists exactly the central dates, and the case card names the soonest", () => {
    const dashboard = extractDeadlines(PENDING as never, TODAY);
    expect(dashboard).toEqual(central(PENDING).map(({ type, label, date, daysUntil }) => ({ type, label, date, daysUntil })));
    const card = projectCaseForCard(PENDING as unknown as Doc<"cases">, TODAY);
    expect([card.nextDeadline, card.nextDeadlineLabel]).toEqual([OPENS, "Work permit renewal opens"]);
  });

  it("the in-app calendar shows each in the I-485's colour, from the case and from what its query sends", () => {
    const events = caseToCalendarEvents(PENDING as unknown as CalendarCaseData).filter((e) =>
      ["eadRenewalOpens", "eadExpires", "apExpires"].includes(e.deadlineType),
    );
    expect(events.map((e) => [e.deadlineType, e.title, e.stage, e.daysUntil])).toEqual([
      ["eadRenewalOpens", "Work permit renewal opens: Priya", "i485", expected[0]![2]],
      ["apExpires", "Travel document expires: Priya", "i485", expected[1]![2]],
      ["eadExpires", "Work permit expires: Priya", "i485", expected[2]![2]],
    ]);
    expect(STAGE_COLORS.i485).toMatch(/^#/);
    const row = calendarCaseRow(PENDING as unknown as Doc<"cases">);
    expect(row).toMatchObject({ eadExpirationDate: "2027-07-31", apExpirationDate: "2027-03-15", i485FilingDate: "2025-03-01" });
    const fromRow = caseToCalendarEvents(toCalendarCaseData(row as never)).filter((e) =>
      ["eadRenewalOpens", "eadExpires", "apExpires"].includes(e.deadlineType),
    );
    expect(fromRow.map((e) => [e.deadlineType, e.daysUntil])).toEqual(events.map((e) => [e.deadlineType, e.daysUntil]));
  });

  it("Google Calendar gets each date still ahead, in its own slot, the renewal's with USCIS's note, none with the switch off", () => {
    const sync = calendarSyncCase(PENDING as unknown as Doc<"cases">);
    const { events } = extractCalendarEvents(sync, getDefaultCalendarPreferences(), TODAY);
    expect(events.map((e) => [e.eventType, e.date])).toEqual([
      ["ead_renewal_opens", OPENS],
      ["ap_expiration", "2027-03-15"],
      ["ead_expiration", "2027-07-31"],
    ]);
    expect(slotsForEvents(events)).toEqual(["ead_renewal_opens", "ap_expiration", "ead_expiration"]);
    const renewal = formatCalendarEvent(events[0]!);
    expect(renewal.summary).toBe("Work permit renewal opens: Priya");
    expect(renewal.description.split("\n").slice(0, 2)).toEqual([
      "Work permit renewal opens",
      RENEWAL_DEADLINE_NOTES.ead_renewal_opens,
    ]);
    // The expiries carry no note: USCIS gives no window for them.
    expect(formatCalendarEvent(events[1]!).description.split("\n")[1]).toBe("");

    const off = extractCalendarEvents(sync, { ...getDefaultCalendarPreferences(), calendarSyncEadAp: false }, TODAY);
    expect(off.events).toEqual([]);
    expect(off.skippedByPreference).toEqual(["ead_renewal_opens", "ap_expiration", "ead_expiration"]);
    // Once the I-485 is approved, nothing goes.
    const approved = calendarSyncCase({ ...PENDING, i485ApprovalDate: "2026-12-01" } as unknown as Doc<"cases">);
    expect(extractCalendarEvents(approved, getDefaultCalendarPreferences(), TODAY).events).toEqual([]);
  });

  it("a reminder names the renewal's first day and the two expiries, in their own words", () => {
    // The person files the renewal themselves, so the day they may first file is reminded, unlike a filing window
    // an attorney opens.
    expect(extractReminderDeadlines(PENDING as unknown as LooseDeadlineCaseData).map((d) => [d.type, d.date])).toEqual([
      ["ead_renewal_opens", OPENS],
      ["ap_expiration", "2027-03-15"],
      ["ead_expiration", "2027-07-31"],
    ]);
    expect(deadlineTitle("ead_renewal_opens", 7)).toBe("Work permit renewal opens in 7 days");
    expect(deadlineTitle("ead_expiration", 30)).toBe("Work permit card expires in 30 days");
    expect(deadlineTitle("ead_expiration", -1)).toBe("Work permit card expired");
    expect(deadlineTitle("ap_expiration", 1)).toBe("Travel document expires tomorrow");
    expect(
      generateNotificationMessage("deadline_reminder", {
        deadlineType: "ead_expiration",
        daysUntilDeadline: 30,
        deadlineDate: "2027-07-31",
        caseLabel: "Priya",
      }),
    ).toBe("Work permit card for Priya expires on July 31, 2027.");
    expect(
      generateNotificationMessage("deadline_reminder", {
        deadlineType: "ap_expiration",
        daysUntilDeadline: -1,
        deadlineDate: "2026-12-08",
        caseLabel: "Priya",
      }),
    ).toBe("Travel document for Priya expired 1 day ago. Review the case now.");
  });

  it("the reminder email follows the work permit and travel document switch, on unless switched off", () => {
    const on = buildUserNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS });
    expect(remindsAbout("ead_expiration", on)).toBe(true);
    expect(shouldSendEmail("deadline_reminder", "normal", on, "ap_expiration")).toBe(true);
    const off = buildUserNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS, emailDeadlineReminderEadAp: false });
    expect(off.emailDeadlineReminderEadAp).toBe(false);
    expect(remindsAbout("ead_expiration", off)).toBe(false);
    expect(shouldSendEmail("deadline_reminder", "normal", off, "ap_expiration")).toBe(false);
    // Every other deadline's reminder doesn't read it.
    expect(shouldSendEmail("deadline_reminder", "normal", off, "rfe_due")).toBe(true);
  });
});
