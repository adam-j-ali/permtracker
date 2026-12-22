/**
 * An OPT case's days ahead (lib/perm/deadlines/optDeadlines.ts) and the days a STEM student's reports went to the school
 * (lib/stemReports.ts), saved through the app and read back by what the pages, the reminder run and Google Calendar sync
 * use. The app's own pages list the days with the road; a reminder and an outside calendar wait for OPT_REMINDERS_OPEN,
 * and the report days for STEM_REPORTS_OPEN, since the Privacy Policy's OPT line names none of the three.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarPreferencesOf, slotsForEvents, slotsForPreference } from "../lib/calendarTypes";
import { clientCaseView } from "../lib/clientCaseLinks";
import { LATER_DATES_VERSION, SAVED_FACTS_VERSION } from "../lib/policyConsent";
import { OPT_DEADLINE_TYPES } from "../lib/perm/deadlines/optDeadlines";
import { copiesByCase } from "../lib/reminderRecipients";
import { STEM_REPORT_FIELDS } from "../lib/stemReports";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

/** Noon in Washington on Wednesday Dec 9 2026. */
const NOW = new Date("2026-12-09T17:00:00Z");
const TODAY = "2026-12-09";
/** The card ends 30 days out (Python: date(2026, 12, 9) + 30). */
const CARD = { optCategory: "c3b", optStartDate: "2026-01-09", optEndDate: "2027-01-08", optEmploymentStartDate: "2026-01-09" };
/** A STEM extension whose six-month report is due Dec 16 2026: June 2 plus six months is Dec 2, plus 10 business days. */
const STEM = { optCategory: "c3c", optStartDate: "2026-06-02", optEndDate: "2028-06-01", optEmploymentStartDate: "2026-06-02" };

async function owner(fields: Record<string, string>, accepted: string = SAVED_FACTS_VERSION) {
  vi.setSystemTime(NOW);
  vi.stubEnv("OPT_ROAD", "on");
  vi.stubEnv("FIRM_ROADS_OPEN", "on");
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const email = "owner@example.com";
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email, policyAcceptedVersion: accepted });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
  });
  const id = await me.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: "opt" });
  await me.mutation(api.cases.update, { id, ...fields });
  await finishScheduledFunctions(t);
  return { t, me, id };
}
type Ctx = Awaited<ReturnType<typeof owner>>;
const reminders = async ({ t, id }: Ctx) => (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id);
const synced = async ({ t, id }: Ctx, prefs = {}) =>
  extractCalendarEvents((await t.query(internal.googleCalendarSync.getCaseForCalendarSync, { caseId: id }))!, calendarPreferencesOf(prefs), TODAY).events;
const digest = async ({ t, me }: Ctx) => await t.query(internal.scheduledJobs.getDeadlinesForDigest, { userId: me.userId as Id<"users"> });
const onDashboard = async ({ me }: Ctx) => {
  const g = await me.query(api.dashboard.getDeadlines, {});
  return [...g.overdue, ...g.thisWeek, ...g.thisMonth, ...g.later].map((d) => [d.type, d.dueDate]);
};

describe("an OPT case's days ahead", () => {
  it("are on the dashboard and the calendar page, and leave the app only while their switch is on", async () => {
    const ctx = await owner(CARD);
    expect(await onDashboard(ctx)).toEqual([["opt_ends", "2027-01-08"]]);
    expect((await ctx.me.query(api.calendar.getCalendarEvents, {})).find((r) => r.id === ctx.id)).toMatchObject({ optEndDate: "2027-01-08" });
    for (const value of ["", "true", "ON"]) {
      vi.stubEnv("OPT_REMINDERS_OPEN", value);
      expect(await ctx.me.query(api.myRoad.optRemindersOpen, {})).toBe(false);
      expect(await reminders(ctx)).toEqual([]);
      expect(await synced(ctx)).toEqual([]);
      expect(await digest(ctx)).toEqual([]);
    }
    vi.stubEnv("OPT_REMINDERS_OPEN", "on");
    expect(await ctx.me.query(api.myRoad.optRemindersOpen, {})).toBe(true);
    expect((await reminders(ctx)).map((r) => [r.deadlineType, r.deadlineDate, r.daysUntilDeadline])).toEqual([["opt_ends", "2027-01-08", 30]]);
    const events = await synced(ctx);
    expect(slotsForEvents(events)).toEqual(["opt_ends"]);
    expect(await synced(ctx, { calendarSyncOpt: false })).toEqual([]);
    expect([...slotsForPreference("calendarSyncOpt")].sort()).toEqual([...OPT_DEADLINE_TYPES].sort());
    await ctx.t.mutation(internal.googleCalendarSync.updateCaseCalendarEventIds, { caseId: ctx.id, calendarEventIds: { opt_ends: "evt-o" } });
  });

  it("stay in the app for an account that hasn't accepted the policy naming the reminders, switch on or not", async () => {
    vi.stubEnv("OPT_REMINDERS_OPEN", "on");
    const ctx = await owner(CARD, LATER_DATES_VERSION);
    const forCalendar = async () => (await ctx.t.query(internal.googleCalendarSync.getUserCalendarPreferences, { userId: ctx.me.userId as Id<"users"> })).calendarSyncOpt;
    expect(await onDashboard(ctx)).toEqual([["opt_ends", "2027-01-08"]]);
    expect(await reminders(ctx)).toEqual([]);
    expect(await digest(ctx)).toEqual([]);
    expect(await forCalendar()).toBe(false);
    await ctx.t.run((c) => c.db.patch(ctx.me.userId, { policyAcceptedVersion: SAVED_FACTS_VERSION }));
    expect(await reminders(ctx)).toHaveLength(1);
    expect(await forCalendar()).toBe(true);
  });

  it("remind before the unemployment limit, and stop once a job starts", async () => {
    // 90 days from Oct 11 2026 is Jan 8 2027 (Python: date(2026, 10, 11) + 89).
    const ctx = await owner({ optCategory: "c3b", optStartDate: "2026-10-11", optEndDate: "2027-10-10" });
    vi.stubEnv("OPT_REMINDERS_OPEN", "on");
    expect((await reminders(ctx)).map((r) => [r.deadlineType, r.deadlineDate, r.daysUntilDeadline])).toEqual([["opt_unemployment_limit", "2027-01-08", 30]]);
    await ctx.me.mutation(api.cases.update, { id: ctx.id, optEmploymentStartDate: "2026-12-08" });
    await finishScheduledFunctions(ctx.t);
    expect(await reminders(ctx)).toEqual([]);
  });

  it("never reach a second reminder recipient or the assistant", async () => {
    const ctx = await owner(CARD);
    vi.stubEnv("OPT_REMINDERS_OPEN", "on");
    const due = await reminders(ctx);
    expect(due).toHaveLength(1);
    expect(copiesByCase(due.map((r) => ({ ...r, caseId: String(r.caseId) }))).size).toBe(0);
    expect((await ctx.me.query(api.chatCaseData.queryCases, { deadlineWithinDays: 60 })).count).toBe(0);
  });
});

describe("the days a STEM student's reports went to the school", () => {
  it("are refused while the switch is off, a clear is taken, and the due days show either way", async () => {
    const ctx = await owner(STEM);
    expect(await ctx.me.query(api.myRoad.stemReportsOpen, {})).toBe(false);
    for (const f of STEM_REPORT_FIELDS) await expect(ctx.me.mutation(api.cases.update, { id: ctx.id, [f]: "2026-12-02" })).rejects.toThrow(/V-STEM-01/);
    await ctx.me.mutation(api.cases.update, { id: ctx.id, optValidation6Date: null });
    expect(await onDashboard(ctx)).toContainEqual(["stem_validation_due", "2026-12-16"]);
  });

  it("are kept while it's on, end that report's reminder, and are judged as days that came", async () => {
    vi.stubEnv("STEM_REPORTS_OPEN", "on");
    vi.stubEnv("OPT_REMINDERS_OPEN", "on");
    const ctx = await owner(STEM);
    expect((await reminders(ctx)).map((r) => [r.deadlineType, r.daysUntilDeadline])).toEqual([["stem_validation_due", 7]]);
    await expect(ctx.me.mutation(api.cases.update, { id: ctx.id, optValidation6Date: "2026-12-10" })).rejects.toThrow(/V-STEM-02.*hasn't come yet/);
    await expect(ctx.me.mutation(api.cases.update, { id: ctx.id, optValidation6Date: "2026-06-01" })).rejects.toThrow(/V-STEM-02.*before your STEM extension starts/);
    await ctx.me.mutation(api.cases.update, { id: ctx.id, optValidation6Date: "2026-12-03", optTrainingPlanDate: "2026-03-01" });
    await finishScheduledFunctions(ctx.t);
    expect(await reminders(ctx)).toEqual([]);
  });

  it("are refused on an OPT that isn't a STEM extension", async () => {
    vi.stubEnv("STEM_REPORTS_OPEN", "on");
    const ctx = await owner(CARD);
    await expect(ctx.me.mutation(api.cases.update, { id: ctx.id, optValidation6Date: "2026-07-09" })).rejects.toThrow(/V-STEM-01.*Only a STEM OPT case/);
  });

  it("never reach the assistant or a firm's client view", async () => {
    vi.stubEnv("STEM_REPORTS_OPEN", "on");
    const ctx = await owner({ ...STEM, optValidation6Date: "2026-12-03" });
    const doc = await ctx.t.run(async (c) => (await c.db.get(ctx.id))!);
    expect(JSON.stringify(clientCaseView(doc))).not.toContain("2026-12-03");
    expect(JSON.stringify(await ctx.me.query(api.chatCaseData.queryCases, {}))).not.toContain("2026-12-03");
  });
});
