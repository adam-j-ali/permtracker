/**
 * The dated reminders on DACA, TPS and asylum cases (convex/lib/roadDays.ts): which day, never a guess, and to nobody
 * until the switch is on and the account allows it. Expected days worked out with Python's datetime.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { digestRoadRowsOf } from "../lib/digestRoads";
import { copiesByCase } from "../lib/reminderRecipients";
import { asylumWeekLines, roadDays, roadDaysDue } from "../lib/roadDays";
import { ROAD_DAY_TYPES } from "../lib/roadDayWords";
import { deadlineReminderNote, formatDeadlineType, generateNotificationTitle } from "../lib/notificationHelpers";
import { ROAD_DAYS_VERSION, SAVED_FACTS_VERSION } from "../lib/policyConsent";
import * as designations from "../lib/tpsDesignations";

setupSchedulerTests();
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const day = (d: string) => d;
// date(2027, 8, 1) - 150 days == 2027-03-04.
const daca = { caseBasis: "daca", dacaExpirationDate: "2027-08-01" };
// date(2026, 8, 3) + 150 days == 2026-12-31; + 180 == 2027-01-30.
const asylum = { caseBasis: "asylum", i589FilingDate: "2026-08-03" };

describe("the days a reminder may name", () => {
  it("DACA: the recommended window's first day and the end, until a renewal is filed", () => {
    expect(roadDays(daca, "2027-01-01")).toEqual([
      { type: "daca_renewal_opens", date: "2027-03-04" },
      { type: "daca_ends", date: "2027-08-01" },
    ]);
    expect(roadDays(daca, "2027-03-05").map((d) => d.type)).toEqual(["daca_ends"]);
    expect(roadDays(daca, "2027-08-02")).toEqual([]);
    expect(roadDays({ ...daca, dacaRenewalFilingDate: "2027-03-10" }, "2027-03-11")).toEqual([]);
    expect(roadDays({ caseBasis: "daca" }, "2027-01-01")).toEqual([]);
  });

  it("TPS: the last day to re-register while its window is ahead or open, by the notice, until the person has", () => {
    const country = designations.DESIGNATIONS.find((d) => d.status === "designated" && d.reregistration)!;
    const { opens, closes } = country.reregistration!;
    const c = { caseBasis: "tps", tpsCountry: country.country };
    expect(roadDays(c, opens)).toEqual([{ type: "tps_reregistration_closes", date: closes }]);
    expect(roadDays({ ...c, tpsReregistrationDate: opens }, opens)).toEqual([]);
    expect(roadDays(c, "2099-01-01")).toEqual([]);
    expect(roadDays({ caseBasis: "tps" }, opens)).toEqual([]);
  });

  it("asylum: day 150, until the work permit is filed or the case is decided", () => {
    expect(roadDays(asylum, "2026-12-22")).toEqual([{ type: "asylum_work_permit_opens", date: "2026-12-31" }]);
    expect(roadDays(asylum, "2026-12-31")).toHaveLength(1);
    expect(roadDays(asylum, "2027-01-01")).toEqual([]);
    expect(roadDays({ ...asylum, eadReceiptNumber: "IOE0000000001" }, "2026-12-22")).toEqual([]);
    expect(roadDays({ ...asylum, asylumDecisionDate: "2026-12-01" }, "2026-12-22")).toEqual([]);
  });

  it("asylum in court: no day unless every hearing held has an outcome and the clock runs", () => {
    const hearing = (date: string, adjournment?: string) => ({ id: `h${date}`, date, kind: "master", ...(adjournment ? { adjournment } : {}) });
    const court = (...h: object[]) => ({ ...asylum, immigrationCourt: "NYC", courtHearings: h });
    expect(roadDays(court(), "2026-12-22", true)).toEqual([]);
    expect(roadDays(court(hearing("2026-10-01")), "2026-12-22", true)).toEqual([]);
    expect(roadDays(court(hearing("2026-10-01", "01")), "2026-12-22", true)).toEqual([]);
    expect(roadDays(court(hearing("2026-10-01", "13")), "2026-12-22", true)).toEqual([{ type: "asylum_work_permit_opens", date: "2026-12-31" }]);
    // Stopped October 1, running again November 1: 31 days later.
    expect(roadDays(court(hearing("2026-10-01", "01"), hearing("2026-11-01", "13")), "2026-12-22", true)).toEqual([{ type: "asylum_work_permit_opens", date: "2027-01-31" }]);
    // The outcomes can't be read while their own switch is off.
    expect(roadDays(court(hearing("2026-10-01", "13")), "2026-12-22", false)).toEqual([]);
  });

  it("is due on the person's own reminder days and on the day", () => {
    expect(roadDaysDue(asylum, "2026-12-24", [7, 1])).toEqual([{ type: "asylum_work_permit_opens", date: "2026-12-31", daysUntil: 7 }]);
    expect(roadDaysDue(asylum, "2026-12-31", [7, 1])[0]?.daysUntil).toBe(0);
    expect(roadDaysDue(asylum, "2026-12-25", [7, 1])).toEqual([]);
  });

  it("each has a name, a title and a line that says what to check, and reaches no second recipient", () => {
    for (const type of ROAD_DAY_TYPES) {
      expect(formatDeadlineType(type)).not.toBe(type);
      expect(deadlineReminderNote(type)).toBeTruthy();
      expect(generateNotificationTitle("deadline_reminder", { deadlineType: type, daysUntilDeadline: 7 })).toMatch(/in 7 days$/);
    }
    const prefs = { emailNotificationsEnabled: true, emailDeadlineReminders: true } as never;
    const copy = ROAD_DAY_TYPES.map((deadlineType) => ({ caseId: "c", deadlineType, deadlineDate: "2027-01-01", daysUntilDeadline: 7, userPrefs: prefs }));
    expect(copiesByCase(copy as never).size).toBe(0);
  });
});

describe("the Monday email's asylum line", () => {
  it("names day 150 when it's close, then day 180 once the work permit is filed", () => {
    expect(asylumWeekLines(asylum, "2026-10-05", day)).toEqual([]);
    expect(asylumWeekLines(asylum, "2026-12-21", day)[0]).toContain("from 2026-12-31, day 150");
    expect(asylumWeekLines(asylum, "2027-01-04", day)[0]).toContain("past day 150 if nothing stopped it");
    // Day 150 is 2026-12-31: the line's last day is two weeks later, 2027-01-14.
    expect(asylumWeekLines(asylum, "2027-01-14", day)).toHaveLength(1);
    expect(asylumWeekLines(asylum, "2027-01-15", day)).toEqual([]);
    const filed = { ...asylum, eadFilingDate: "2027-01-02" };
    expect(asylumWeekLines(filed, "2027-01-04", day)[0]).toContain("day 180 is 2027-01-30");
    expect(asylumWeekLines(filed, "2027-02-01", day)).toEqual([]);
  });

  it("goes only when the send says it may", () => {
    const c = { _id: "a", ownCase: true, caseStatus: "i485", ...asylum };
    const notes = (opts?: object) => digestRoadRowsOf([c as never], new Set(), "2026-12-21", null, [], opts)[0]?.notes ?? [];
    expect(notes()).toEqual([]);
    expect(notes({ roadDays: true }).join(" ")).toContain("day 150");
  });
});

describe("the daily reminder", () => {
  it("names the day once the switch is on, for an account that allows it, and nobody else", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T15:00:00Z"));
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Asylum");
    await t.run(async (ctx) => {
      await ctx.db.patch(me.userId, { email: "a@x.test" });
      await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: "a@x.test", emailVerified: "a@x.test" });
    });
    vi.stubEnv("FIRM_ROADS_OPEN", "on");
    const { api } = await import("../_generated/api");
    const id = await me.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: "asylum" });
    await me.mutation(api.cases.update, { id, i589FilingDate: "2026-08-03" });
    const due = async () => (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).map((r) => [r.deadlineType, r.deadlineDate, r.daysUntilDeadline]);
    vi.stubEnv("ROAD_DAYS_REMINDERS_OPEN", "");
    await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: ROAD_DAYS_VERSION }));
    expect(await due()).toEqual([]);
    vi.stubEnv("ROAD_DAYS_REMINDERS_OPEN", "on");
    expect(await due()).toEqual([["asylum_work_permit_opens", "2026-12-31", 7]]);
    // Signing up under the text before this one agreed to nothing about these days.
    await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: SAVED_FACTS_VERSION }));
    expect(await due()).toEqual([]);
    await me.mutation(api.savedFactUses.answer, { use: "roadDays", yes: true });
    expect(await due()).toHaveLength(1);
    await me.mutation(api.savedFactUses.answer, { use: "roadDays", yes: false });
    expect(await due()).toEqual([]);
  });
});
