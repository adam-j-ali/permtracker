/**
 * A naturalization case's first day to file, saved through the app and read back by the queries the pages, the reminder
 * run and Google Calendar sync use. The app's own pages list it with the road. A reminder and a calendar outside the app
 * wait for N400_REMINDERS_OPEN, since the Privacy Policy's line for these details names neither yet.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarPreferencesOf, slotsForEvents, slotsForPreference } from "../lib/calendarTypes";
import { LATER_DATES_VERSION, SAVED_FACTS_VERSION } from "../lib/policyConsent";
import { copiesByCase } from "../lib/reminderRecipients";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

/** Noon in Washington on Wednesday Dec 9 2026. */
const NOW = new Date("2026-12-09T17:00:00Z");
const TODAY = "2026-12-09";
// Python: date(2027, 4, 8) - timedelta(90) == date(2027, 1, 8), 30 days from Dec 9 2026 (a reminder day).
const CASE = { employerName: "", positionTitle: "", caseBasis: "n400" as const };
const DAY = "2027-01-08";

async function owner(signedUpUnder: string | undefined = SAVED_FACTS_VERSION) {
  vi.setSystemTime(NOW);
  vi.stubEnv("N400_ROAD", "on");
  vi.stubEnv("FIRM_ROADS_OPEN", "on");
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const email = "owner@example.com";
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email, signupPolicyVersion: signedUpUnder });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
  });
  const id = await me.mutation(api.cases.create, CASE);
  await me.mutation(api.cases.update, { id, residentSinceDate: "2022-04-08" });
  await finishScheduledFunctions(t);
  return { t, me, id };
}
type Ctx = Awaited<ReturnType<typeof owner>>;
const reminders = async ({ t, id }: Ctx) => (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id);
const synced = async ({ t, id }: Ctx, prefs = {}) =>
  extractCalendarEvents((await t.query(internal.googleCalendarSync.getCaseForCalendarSync, { caseId: id }))!, calendarPreferencesOf(prefs), TODAY).events;
const digest = async ({ t, me }: Ctx) => await t.query(internal.scheduledJobs.getDeadlinesForDigest, { userId: me.userId as Id<"users"> });

describe("a naturalization case's first day to file", () => {
  it("is on the dashboard and in the calendar page's row whether or not it may leave the app", async () => {
    const ctx = await owner();
    const groups = await ctx.me.query(api.dashboard.getDeadlines, {});
    expect(groups.thisMonth.map((d) => [d.type, d.label, d.dueDate, d.daysUntil])).toEqual([["n400_filing_opens", "N-400 filing opens", DAY, 30]]);
    const row = (await ctx.me.query(api.calendar.getCalendarEvents, {})).find((r) => r.id === ctx.id);
    expect(row).toMatchObject({ caseBasis: "n400", residentSinceDate: "2022-04-08" });
  });

  it("reaches no reminder, no summary and no outside calendar while its switch is off, or set to anything but on", async () => {
    const ctx = await owner();
    for (const value of ["", "true", "ON"]) {
      vi.stubEnv("N400_REMINDERS_OPEN", value);
      expect(await ctx.me.query(api.myRoad.n400RemindersOpen, {})).toBe(false);
      expect(await reminders(ctx)).toEqual([]);
      expect(await synced(ctx)).toEqual([]);
      expect(await digest(ctx)).toEqual([]);
    }
  });

  it("is reminded and synced once the switch is on: 30 days out, in a slot of its own, by its own preference", async () => {
    const ctx = await owner();
    vi.stubEnv("N400_REMINDERS_OPEN", "on");
    expect(await ctx.me.query(api.myRoad.n400RemindersOpen, {})).toBe(true);
    expect((await reminders(ctx)).map((r) => [r.deadlineType, r.deadlineDate, r.daysUntilDeadline])).toEqual([["n400_filing_opens", DAY, 30]]);
    const events = await synced(ctx);
    expect(events.map((e) => [e.eventType, e.date])).toEqual([["n400_filing_opens", DAY]]);
    expect(slotsForEvents(events)).toEqual(["n400_filing_opens"]);
    await ctx.t.mutation(internal.googleCalendarSync.updateCaseCalendarEventIds, { caseId: ctx.id, calendarEventIds: { n400_filing_opens: "evt-n" } });
    expect((await ctx.t.run(async (c) => (await c.db.get(ctx.id))!)).calendarEventIds).toMatchObject({ n400_filing_opens: "evt-n" });
    expect(await synced(ctx, { calendarSyncN400: false })).toEqual([]);
    expect(await synced(ctx, { calendarSyncEadAp: false })).toHaveLength(1);
    // Turning the preference off deletes that one event, and no other.
    expect(slotsForPreference("calendarSyncN400")).toEqual(["n400_filing_opens"]);
  });

  it("stays in the app for an account from before until it says yes, switch on or not, and leaves again after a no", async () => {
    vi.stubEnv("N400_REMINDERS_OPEN", "on");
    const ctx = await owner(LATER_DATES_VERSION);
    // A week out, so the summary's window holds it too.
    await ctx.me.mutation(api.cases.update, { id: ctx.id, residentSinceDate: "2022-03-16" });
    const forCalendar = async () => (await ctx.t.query(internal.googleCalendarSync.getUserCalendarPreferences, { userId: ctx.me.userId as Id<"users"> })).calendarSyncN400;
    expect((await ctx.me.query(api.dashboard.getDeadlines, {})).thisWeek).toHaveLength(1);
    expect([await reminders(ctx), await digest(ctx), await forCalendar()]).toEqual([[], [], false]);
    expect(await ctx.me.query(api.myRoad.n400RemindersOpen, {})).toBe(false);
    await ctx.me.mutation(api.savedFactUses.answer, { use: "n400", yes: true });
    expect([(await reminders(ctx)).length, (await digest(ctx)).length, await forCalendar()]).toEqual([1, 1, true]);
    expect(await ctx.me.query(api.myRoad.n400RemindersOpen, {})).toBe(true);
    await ctx.me.mutation(api.savedFactUses.answer, { use: "n400", yes: false });
    expect([await reminders(ctx), await digest(ctx), await forCalendar()]).toEqual([[], [], false]);
  });

  it("moves with a changed day, and stops the day the N-400 is filed", async () => {
    const ctx = await owner();
    vi.stubEnv("N400_REMINDERS_OPEN", "on");
    // Python: date(2027, 3, 16) - timedelta(90) == date(2026, 12, 16), a week out.
    await ctx.me.mutation(api.cases.update, { id: ctx.id, residentSinceDate: "2022-03-16" });
    expect((await reminders(ctx)).map((r) => [r.deadlineDate, r.daysUntilDeadline])).toEqual([["2026-12-16", 7]]);
    await ctx.me.mutation(api.cases.update, { id: ctx.id, n400FilingDate: TODAY });
    await finishScheduledFunctions(ctx.t);
    expect(await reminders(ctx)).toEqual([]);
    expect(await synced(ctx)).toEqual([]);
    const groups = await ctx.me.query(api.dashboard.getDeadlines, {});
    expect([...groups.overdue, ...groups.thisWeek, ...groups.thisMonth, ...groups.later]).toEqual([]);
  });

  it("never reaches a second reminder recipient or the assistant's filters", async () => {
    const ctx = await owner();
    vi.stubEnv("N400_REMINDERS_OPEN", "on");
    const due = await reminders(ctx);
    expect(due).toHaveLength(1);
    expect(copiesByCase(due.map((r) => ({ ...r, caseId: String(r.caseId) }))).size).toBe(0);
    expect((await ctx.me.query(api.chatCaseData.queryCases, { deadlineWithinDays: 60 })).count).toBe(0);
    expect(JSON.stringify(await ctx.me.query(api.chatCaseData.queryCases, {}))).not.toMatch(/n400|residentSince/i);
  });
});
