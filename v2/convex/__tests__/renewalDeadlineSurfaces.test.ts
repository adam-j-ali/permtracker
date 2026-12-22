/**
 * A green card case's work permit and travel document dates, saved through the app and read back by the queries the
 * pages, the reminder run and Google Calendar sync use: the dashboard, the calendar page's row, the reminders due,
 * the stored event ids and the two switches. Also the save's own refusal of an expiry before its approval.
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
import { RENEWAL_DEADLINE_TYPES } from "../lib/perm/deadlines/renewalDeadlines";
import { PERSONAL_DOC_DEADLINE_TYPES } from "../lib/perm/deadlines/personalDocDeadlines";
import { I751_DEADLINE_TYPES } from "../lib/perm/deadlines/i751Deadlines";
import { clientCaseView } from "../lib/clientCaseLinks";
import { shouldSendEmail } from "../lib/notificationHelpers";
import { daysBetween } from "../lib/time";

setupSchedulerTests();

/** Noon in Washington on Wednesday Dec 9 2026: the same day for USCIS and the person. */
const NOW = new Date("2026-12-09T17:00:00Z");
const TODAY = "2026-12-09";

/** The I-485 pending, its travel document ending a week out and its work permit card in 30 days (two reminder days). */
const PENDING = {
  employerName: "Acme",
  positionTitle: "Engineer",
  pwdFilingDate: "2023-01-10",
  pwdDeterminationDate: "2023-04-10",
  eta9089FilingDate: "2023-08-01",
  eta9089CertificationDate: "2024-05-01",
  i140FilingDate: "2024-06-01",
  i140ApprovalDate: "2024-09-01",
  greenCardPath: "adjustment" as const,
  i485FilingDate: "2025-01-02",
  eadFilingDate: "2025-01-02",
  eadApprovalDate: "2025-06-02",
  eadExpirationDate: "2027-01-08",
  apFilingDate: "2025-01-02",
  apApprovalDate: "2025-06-02",
  apExpirationDate: "2026-12-16",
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

describe("a pending I-485's work permit and travel document, saved through the app", () => {
  it("keep both days on the case, and the client's view shows them like the approvals", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, PENDING);
    await finishScheduledFunctions(t);
    const doc = await t.run(async (ctx) => (await ctx.db.get(id))!);
    expect(doc).toMatchObject({ caseStatus: "i485", eadExpirationDate: "2027-01-08", apExpirationDate: "2026-12-16" });
    expect(clientCaseView(doc)).toMatchObject({ eadExpirationDate: "2027-01-08", apExpirationDate: "2026-12-16" });

    // An update clears one with null, as every date past the I-140.
    await me.mutation(api.cases.update, { id, apExpirationDate: null });
    expect((await t.run(async (ctx) => (await ctx.db.get(id))!)).apExpirationDate).toBeUndefined();
  });

  it("are refused when a card expires before it was approved, in plain words", async () => {
    vi.setSystemTime(NOW);
    const { me } = await owner();
    await expect(
      me.mutation(api.cases.create, { ...PENDING, eadExpirationDate: "2025-06-01" }),
    ).rejects.toThrow(/V-GC-20.*The work permit card can't expire before the day it was approved/);
    const id = await me.mutation(api.cases.create, PENDING);
    await expect(me.mutation(api.cases.update, { id, apExpirationDate: "2025-01-01" })).rejects.toThrow(
      /V-GC-21.*The travel document can't expire before the day it was approved/,
    );
  });

  it("are on the dashboard: the travel document this week, the work permit card this month, the passed renewal opening nowhere", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    await me.mutation(api.cases.create, PENDING);
    await finishScheduledFunctions(t);

    const groups = await me.query(api.dashboard.getDeadlines, {});
    const pick = (list: { type: string; label: string; dueDate: string; daysUntil: number }[]) =>
      list.map((d) => [d.type, d.label, d.dueDate, d.daysUntil]);
    expect(pick(groups.thisWeek)).toEqual([["ap_expiration", "Travel document expires", "2026-12-16", daysBetween(TODAY, "2026-12-16")]]);
    expect(pick(groups.thisMonth)).toEqual([["ead_expiration", "Work permit card expires", "2027-01-08", daysBetween(TODAY, "2027-01-08")]]);
    expect(groups.overdue).toEqual([]);
    expect(groups.later).toEqual([]);
  });

  it("travel to the calendar page in its query's row", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, PENDING);
    await finishScheduledFunctions(t);
    const rows = await me.query(api.calendar.getCalendarEvents, {});
    expect(rows.find((r) => r.id === id)).toMatchObject({
      i485FilingDate: "2025-01-02",
      eadExpirationDate: "2027-01-08",
      apExpirationDate: "2026-12-16",
    });
  });

  it("are reminded on the reminder days: the travel document 7 days out, the work permit card 30", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, PENDING);
    await finishScheduledFunctions(t);
    const due = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {}))
      .filter((r) => r.caseId === id)
      .map((r) => [r.deadlineType, r.daysUntilDeadline, r.deadlineDate]);
    expect(due).toEqual([
      ["ap_expiration", 7, "2026-12-16"],
      ["ead_expiration", 30, "2027-01-08"],
    ]);
  });

  it("stop once the I-485 is approved", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, { ...PENDING, i485ApprovalDate: "2026-12-01" });
    await finishScheduledFunctions(t);
    const groups = await me.query(api.dashboard.getDeadlines, {});
    expect([...groups.overdue, ...groups.thisWeek, ...groups.thisMonth, ...groups.later]).toEqual([]);
    const due = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id);
    expect(due).toEqual([]);
  });

  it("go to Google Calendar each in a slot the case keeps, and come off when the switch is turned off", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, PENDING);
    await finishScheduledFunctions(t);

    const sync = await t.query(internal.googleCalendarSync.getCaseForCalendarSync, { caseId: id });
    const { events } = extractCalendarEvents(sync!, calendarPreferencesOf({}), TODAY);
    expect(events.map((e) => [e.eventType, e.date])).toEqual([
      ["ap_expiration", "2026-12-16"],
      ["ead_expiration", "2027-01-08"],
    ]);
    expect(slotsForEvents(events)).toEqual(["ap_expiration", "ead_expiration"]);

    // The mutation that stores each event's id takes every slot, so none is ever created without one.
    await t.mutation(internal.googleCalendarSync.updateCaseCalendarEventIds, {
      caseId: id,
      calendarEventIds: Object.fromEntries(RENEWAL_DEADLINE_TYPES.map((slot) => [slot, `evt-${slot}`])),
    });
    const stored = await t.run(async (ctx) => (await ctx.db.get(id))!.calendarEventIds);
    expect(stored).toMatchObject({ ead_renewal_opens: "evt-ead_renewal_opens", ap_expiration: "evt-ap_expiration" });

    // On by default; turning it off sends every work permit and travel document slot to be deleted, with the person's
    // own passport, I-94 and visa stamp slots the same switch covers, and nothing else.
    await me.mutation(api.users.updateUserProfile, { calendarSyncEnabled: true });
    const profile = await t.run(async (ctx) =>
      ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).unique(),
    );
    expect(calendarPreferencesOf(profile!).calendarSyncEadAp).toBe(true);
    await me.mutation(api.users.updateUserProfile, { calendarSyncEadAp: false });
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    const deletes = jobs.filter((j) => j.name.includes("bulkDeleteEventsByType"));
    expect(deletes).toHaveLength(1);
    // The same switch holds the person's own documents and an I-751 case's two days.
    expect([...(deletes[0]!.args[0] as { eventSchemaFields: string[] }).eventSchemaFields].sort()).toEqual(
      // An I-539's answer goes with the other requests for evidence (calendarSyncRfe).
      [...RENEWAL_DEADLINE_TYPES, ...PERSONAL_DOC_DEADLINE_TYPES.filter((t) => t !== "i539_rfe_due"), ...I751_DEADLINE_TYPES].sort(),
    );
  });

  it("send no email once the email switch is off, as every deadline switch does (the in-app notice stays)", async () => {
    vi.setSystemTime(NOW);
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, PENDING);
    await finishScheduledFunctions(t);
    await me.mutation(api.users.updateUserProfile, { emailDeadlineReminderEadAp: false });
    const due = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id);
    // The run lists both; the sender (deadlineDigest.ts) asks shouldSendEmail with the prefs the run hands it.
    expect(due.map((r) => r.deadlineType)).toEqual(["ap_expiration", "ead_expiration"]);
    for (const r of due) {
      expect(r.userPrefs.emailDeadlineReminderEadAp).toBe(false);
      expect(shouldSendEmail("deadline_reminder", "urgent", r.userPrefs, r.deadlineType)).toBe(false);
    }
    await me.mutation(api.users.updateUserProfile, { emailDeadlineReminderEadAp: true });
    const back = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id);
    expect(back.map((r) => shouldSendEmail("deadline_reminder", "urgent", r.userPrefs, r.deadlineType))).toEqual([true, true]);
  });
});
