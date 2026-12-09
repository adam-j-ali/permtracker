/**
 * An H-2B case saved through the app reaches every place that lists deadlines: the dashboard's query, the calendar
 * query's row, the daily reminder run, and Google Calendar sync (the case it reads, the event ids it stores, and the
 * switch that takes the events off again). The dates are worked by hand from 20 CFR 655.15(b): an H-2B application
 * goes in 90 to 75 days before the date of need, so a date of need of March 1 2027 closes the window December 16 2026
 * and opened it December 1.
 */
import { describe, expect, it, vi } from "vitest";
import {
  createAuthenticatedContext,
  createTestContext,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarPreferencesOf, slotsForEvents } from "../lib/calendarTypes";
import { WORK_VISA_DEADLINE_TYPES } from "../lib/perm/deadlines/workVisaDeadlines";

setupSchedulerTests();

/** Noon in Washington on Wednesday Dec 9 2026: the same day for DOL and the person. */
const NOW = new Date("2026-12-09T17:00:00Z");

const H2B = {
  employerName: "Acme Farms",
  positionTitle: "Landscape laborer",
  caseType: "h2b" as const,
  h2DateOfNeed: "2027-03-01",
  h2RecruitmentReportDue: "2027-01-08",
};

/** A signed-in owner with a confirmed address, so the reminder run reads the account's cases. */
async function owner() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const email = "owner@example.com";
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
  });
  return { t, me };
}

describe("an H-2B case's dates, saved through the app", () => {
  it("are on the dashboard: the closing this week, the report this month, the opening that passed nowhere", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    await me.mutation(api.cases.create, H2B);
    await finishScheduledFunctions(t);

    const groups = await me.query(api.dashboard.getDeadlines, {});
    const pick = (list: { type: string; label: string; dueDate: string; daysUntil: number }[]) =>
      list.map((d) => [d.type, d.label, d.dueDate, d.daysUntil]);
    expect(pick(groups.thisWeek)).toEqual([["h2_application_closes", "H-2B application window closes", "2026-12-16", 7]]);
    expect(pick(groups.thisMonth)).toEqual([["h2_recruitment_report_due", "Recruitment report due", "2027-01-08", 30]]);
    expect(groups.overdue).toEqual([]);
    expect(groups.later).toEqual([]);
  });

  it("travel to the calendar page in its query's row", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, H2B);
    await finishScheduledFunctions(t);
    const rows = await me.query(api.calendar.getCalendarEvents, {});
    expect(rows.find((r) => r.id === id)).toMatchObject({ caseType: "h2b", h2DateOfNeed: "2027-03-01", h2RecruitmentReportDue: "2027-01-08" });
  });

  it("are reminded on the reminder days: the closing 7 days out, the report 30", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, H2B);
    await finishScheduledFunctions(t);
    const due = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {}))
      .filter((r) => r.caseId === id)
      .map((r) => [r.deadlineType, r.daysUntilDeadline, r.deadlineDate]);
    expect(due).toEqual([
      ["h2_application_closes", 7, "2026-12-16"],
      ["h2_recruitment_report_due", 30, "2027-01-08"],
    ]);
  });

  it("go to Google Calendar each in a slot the case keeps, and come off when the switch is turned off", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, H2B);
    await finishScheduledFunctions(t);

    const sync = await t.query(internal.googleCalendarSync.getCaseForCalendarSync, { caseId: id });
    const { events } = extractCalendarEvents(sync!, calendarPreferencesOf({}), "2026-12-09");
    expect(events.map((e) => [e.eventType, e.date])).toEqual([
      ["h2_application_closes", "2026-12-16"],
      ["h2_recruitment_report_due", "2027-01-08"],
    ]);
    const slots = slotsForEvents(events);
    expect(slots).toEqual(["h2_application_closes", "h2_recruitment_report_due"]);

    // The mutation that stores each event's id takes every slot, so none is ever created without one.
    await t.mutation(internal.googleCalendarSync.updateCaseCalendarEventIds, {
      caseId: id,
      calendarEventIds: Object.fromEntries(WORK_VISA_DEADLINE_TYPES.map((slot) => [slot, `evt-${slot}`])),
    });
    const stored = await t.run(async (ctx) => (await ctx.db.get(id))!.calendarEventIds);
    expect(stored).toMatchObject({ h2_application_closes: "evt-h2_application_closes", lca_filing_opens: "evt-lca_filing_opens" });

    // On by default; turning it off sends every H-1B and H-2 slot to be deleted, and nothing else.
    await me.mutation(api.users.updateUserProfile, { calendarSyncEnabled: true });
    const profile = await t.run(async (ctx) =>
      ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).unique(),
    );
    expect(calendarPreferencesOf(profile!).calendarSyncWorkVisa).toBe(true);
    await me.mutation(api.users.updateUserProfile, { calendarSyncWorkVisa: false });
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    const deletes = jobs.filter((j) => j.name.includes("bulkDeleteEventsByType"));
    expect(deletes).toHaveLength(1);
    expect([...(deletes[0]!.args[0] as { eventSchemaFields: string[] }).eventSchemaFields].sort()).toEqual(
      [...WORK_VISA_DEADLINE_TYPES].sort(),
    );
  });
});
