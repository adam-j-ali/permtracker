/**
 * The days the person's own passport, I-94 and visa stamp end (lib/personalDocDates.ts), saved through the app and read
 * back by what the pages, the reminder run and Google Calendar sync use, behind PERSONAL_DOC_DATES_OPEN: refused while
 * it's off, reminded on the work permit card's reminder days while it's on, and never handed to the assistant, a
 * firm's client view, a second reminder recipient or a public figure.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAuthenticatedContext,
  createTestContext,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarPreferencesOf, slotsForEvents } from "../lib/calendarTypes";
import { clientCaseView } from "../lib/clientCaseLinks";
import { PERSONAL_DOC_DATE_FIELDS } from "../lib/personalDocDates";
import { PERSONAL_DOC_DEADLINE_NOTES } from "../lib/perm/deadlines/personalDocDeadlines";
import { reminderToDigestItem } from "../lib/reminderDigest";
import { copiesByCase } from "../lib/reminderRecipients";
import { buildDefaultProfile } from "../lib/userDefaults";
import { daysBetween } from "../lib/time";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

/** Noon in Washington on Wednesday Dec 9 2026. */
const NOW = new Date("2026-12-09T17:00:00Z");
const TODAY = "2026-12-09";

/** An employment case at the I-140; the visa stamp ends a week out, the I-94 in 30 days (two reminder days), the passport inside its early reminder's window. */
const WAITING = {
  employerName: "Acme",
  positionTitle: "Engineer",
  pwdFilingDate: "2023-01-10",
  pwdDeterminationDate: "2023-04-10",
  eta9089FilingDate: "2023-08-01",
  eta9089CertificationDate: "2024-05-01",
  i140FilingDate: "2024-06-01",
};
const DAYS = { passportExpirationDate: "2027-06-30", i94ExpirationDate: "2027-01-08", visaStampExpirationDate: "2026-12-16" };

const open = (on: boolean) => vi.stubEnv("PERSONAL_DOC_DATES_OPEN", on ? "on" : "");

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

type Ctx = Awaited<ReturnType<typeof owner>>;
const docTypes = ["passport_expiration", "i94_expiration", "visa_stamp_expiration"];

async function reminded({ t }: Ctx, id: Id<"cases">) {
  return (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {}))
    .filter((r) => r.caseId === id && docTypes.includes(r.deadlineType))
    .map((r) => [r.deadlineType, r.daysUntilDeadline, r.deadlineDate]);
}

async function onDashboard({ me }: Ctx) {
  const g = await me.query(api.dashboard.getDeadlines, {});
  return [...g.overdue, ...g.thisWeek, ...g.thisMonth, ...g.later].filter((d) => docTypes.includes(d.type)).map((d) => [d.type, d.dueDate]);
}

async function synced({ t }: Ctx, id: Id<"cases">) {
  const sync = await t.query(internal.googleCalendarSync.getCaseForCalendarSync, { caseId: id });
  return extractCalendarEvents(sync!, calendarPreferencesOf({}), TODAY).events.filter((e) => docTypes.includes(e.eventType));
}

describe("the days a passport, an I-94 and a visa stamp end, while the switch is off", () => {
  it("are refused on every save in a plain sentence, a clear is taken, and the page is told they're closed", async () => {
    vi.setSystemTime(NOW);
    open(false);
    const ctx = await owner();
    const { me } = ctx;
    expect(await me.query(api.personalDocDates.isOpen, {})).toBe(false);
    await expect(me.mutation(api.cases.create, { ...WAITING, i94ExpirationDate: "2027-01-08" })).rejects.toThrow(
      /V-DOC-01.*The days your passport, I-94 and visa stamp end can't be kept yet/,
    );
    const id = await me.mutation(api.cases.create, WAITING);
    await expect(me.mutation(api.cases.update, { id, passportExpirationDate: "2027-06-30" })).rejects.toThrow(/V-DOC-01/);
    await me.mutation(api.cases.update, { id, passportExpirationDate: null, visaStampExpirationDate: null });
    const doc = await ctx.t.run(async (c) => (await c.db.get(id))!);
    for (const f of PERSONAL_DOC_DATE_FIELDS) expect(doc[f] ?? undefined).toBeUndefined();
    await finishScheduledFunctions(ctx.t);
  });

  it("reach no reminder, no list and no calendar when a case kept them from before", async () => {
    vi.setSystemTime(NOW);
    open(true);
    const ctx = await owner();
    const id = await ctx.me.mutation(api.cases.create, { ...WAITING, ...DAYS });
    await finishScheduledFunctions(ctx.t);
    expect(await reminded(ctx, id)).toHaveLength(3);

    open(false);
    expect(await reminded(ctx, id)).toEqual([]);
    expect(await onDashboard(ctx)).toEqual([]);
    expect(await synced(ctx, id)).toEqual([]);
    const row = (await ctx.me.query(api.calendar.getCalendarEvents, {})).find((r) => r.id === id)!;
    for (const f of PERSONAL_DOC_DATE_FIELDS) expect(row).not.toHaveProperty(f);
  });
});

describe("the days a passport, an I-94 and a visa stamp end, while the switch is on", () => {
  it("are kept as real days, and a day that isn't one is refused", async () => {
    vi.setSystemTime(NOW);
    open(true);
    const ctx = await owner();
    expect(await ctx.me.query(api.personalDocDates.isOpen, {})).toBe(true);
    const id = await ctx.me.mutation(api.cases.create, { ...WAITING, ...DAYS });
    expect(await ctx.t.run(async (c) => (await c.db.get(id))!)).toMatchObject(DAYS);
    await expect(ctx.me.mutation(api.cases.update, { id, i94ExpirationDate: "2027-02-30" })).rejects.toThrow(/V-DT-01/);
    await finishScheduledFunctions(ctx.t);
  });

  it("are reminded on the work permit card's reminder days, the I-94's with its line, to the account alone", async () => {
    vi.setSystemTime(NOW);
    open(true);
    const ctx = await owner();
    const id = await ctx.me.mutation(api.cases.create, { ...WAITING, ...DAYS });
    await finishScheduledFunctions(ctx.t);
    expect(await reminded(ctx, id)).toEqual([
      ["visa_stamp_expiration", daysBetween(TODAY, "2026-12-16"), "2026-12-16"],
      ["i94_expiration", daysBetween(TODAY, "2027-01-08"), "2027-01-08"],
      // Its one early reminder (earlyDocReminders.test.ts).
      ["passport_expiration", daysBetween(TODAY, "2027-06-30"), "2027-06-30"],
    ]);
    expect((await reminded(ctx, id)).map(([, days]) => days)).toEqual([7, 30, 203]);

    const due = (await ctx.t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id);
    const i94 = due.find((r) => r.deadlineType === "i94_expiration")!;
    const item = reminderToDigestItem({ ...i94, to: "owner@example.com", userName: "Owner", daysUntil: i94.daysUntilDeadline });
    expect(item).toMatchObject({ deadlineType: "I-94 expires", note: PERSONAL_DOC_DEADLINE_NOTES.i94_expiration });
    // A second person the owner added gets the case's other reminders (an RFE's here), never these.
    const other = { caseId: String(id), deadlineType: "rfe_due", deadlineDate: "2026-12-16", daysUntilDeadline: 7, userPrefs: i94.userPrefs };
    const copies = copiesByCase([...due.map((r) => ({ ...r, caseId: String(r.caseId) })), other]).get(String(id)) ?? [];
    expect(copies.map((c) => c.deadlineType)).toEqual(["RFE response due"]);
  });

  it("are on the dashboard, the calendar page's row and Google Calendar, each in a slot the case keeps", async () => {
    vi.setSystemTime(NOW);
    open(true);
    const ctx = await owner();
    const id = await ctx.me.mutation(api.cases.create, { ...WAITING, ...DAYS });
    await finishScheduledFunctions(ctx.t);
    expect(await onDashboard(ctx)).toEqual([
      ["visa_stamp_expiration", "2026-12-16"],
      ["i94_expiration", "2027-01-08"],
      ["passport_expiration", "2027-06-30"],
    ]);
    const row = (await ctx.me.query(api.calendar.getCalendarEvents, {})).find((r) => r.id === id);
    expect(row).toMatchObject(DAYS);

    const events = await synced(ctx, id);
    expect(events.map((e) => [e.eventType, e.date])).toEqual([
      ["visa_stamp_expiration", "2026-12-16"],
      ["i94_expiration", "2027-01-08"],
      ["passport_expiration", "2027-06-30"],
    ]);
    expect(slotsForEvents(events)).toEqual(["visa_stamp_expiration", "i94_expiration", "passport_expiration"]);
    await ctx.t.mutation(internal.googleCalendarSync.updateCaseCalendarEventIds, {
      caseId: id,
      calendarEventIds: { passport_expiration: "evt-p", i94_expiration: "evt-i", visa_stamp_expiration: "evt-v" },
    });
    expect((await ctx.t.run(async (c) => (await c.db.get(id))!)).calendarEventIds).toMatchObject({ i94_expiration: "evt-i" });
    // The work permit and travel document switch covers them too.
    const sync = await ctx.t.query(internal.googleCalendarSync.getCaseForCalendarSync, { caseId: id });
    expect(extractCalendarEvents(sync!, calendarPreferencesOf({ calendarSyncEadAp: false }), TODAY).events).toEqual([]);
  });

  it("never reach the assistant, a firm's client view or a public figure", async () => {
    vi.setSystemTime(NOW);
    open(true);
    vi.stubEnv("WATCHED_CASES_SECRET", "test-watched-secret-0123456789");
    const ctx = await owner();
    const id = await ctx.me.mutation(api.cases.create, { ...WAITING, ...DAYS, visaStampExpirationDate: "2026-12-01" });
    await finishScheduledFunctions(ctx.t);
    const doc = await ctx.t.run(async (c) => (await c.db.get(id))!);

    // The assistant: neither the fields nor a passed day as an overdue deadline.
    const all = (await ctx.me.query(api.chatCaseData.queryCases, { returnAllFields: true })) as { cases: Record<string, unknown>[] };
    const asked = (await ctx.me.query(api.chatCaseData.queryCases, { fields: [...PERSONAL_DOC_DATE_FIELDS, "employerName"] })) as {
      cases: Record<string, unknown>[];
    };
    for (const f of PERSONAL_DOC_DATE_FIELDS) {
      expect(all.cases[0]).not.toHaveProperty(f);
      expect(asked.cases[0]).not.toHaveProperty(f);
    }
    expect(asked.cases[0]).toHaveProperty("employerName", "Acme");
    const overdue = (await ctx.me.query(api.chatCaseData.queryCases, { hasOverdueDeadline: true })) as { cases?: unknown[]; count?: number };
    expect(overdue.cases ?? []).toEqual([]);

    // A firm's client.
    for (const f of PERSONAL_DOC_DATE_FIELDS) expect(clientCaseView(doc)).not.toHaveProperty(f);

    // The public figures, for an account that counts its cases.
    await ctx.t.run(async (c) => {
      const held = await c.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", ctx.me.userId)).unique();
      if (held) await c.db.patch(held._id, { countCaseDates: true, countCaseDatesAt: 1 });
      else await c.db.insert("userProfiles", { ...buildDefaultProfile(ctx.me.userId), countCaseDates: true, countCaseDatesAt: 1 });
    });
    const res = await ctx.t.fetch("/reported-export", { headers: { "x-watched-secret": "test-watched-secret-0123456789" } });
    const text = JSON.stringify(((await res.json()) as { cases: unknown[] }).cases);
    expect(text).toContain("2024-05-01");
    for (const never of [...PERSONAL_DOC_DATE_FIELDS, "2027-06-30", "2027-01-08", "2026-12-01"]) expect(text).not.toContain(never);
  });
});
