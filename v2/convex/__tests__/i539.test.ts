/**
 * An I-539 on the person's own case (lib/i539.ts), saved through the app and read back by what the pages, the reminder
 * run, Google Calendar sync, the assistant and a firm's client view use. Every part waits for I539_OPEN, since the
 * Privacy Policy doesn't name the form.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarPreferencesOf, slotsForEvents } from "../lib/calendarTypes";
import { clientCaseView } from "../lib/clientCaseLinks";
import { I539_FIELDS } from "../lib/i539";
import { reconcileCase } from "../lib/receiptReconcile";
import { copiesByCase } from "../lib/reminderRecipients";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

/** Noon in Washington on Wednesday Dec 9 2026. */
const NOW = new Date("2026-12-09T17:00:00Z");
const TODAY = "2026-12-09";
/** Answer due 7 days out (Python: date(2026, 12, 9) + 7). */
const PENDING = { i539ReceiptNumber: "IOE0000000078", i539FilingDate: "2026-09-01", i539BiometricsDate: "2026-12-20", i539RfeDate: "2026-11-16", i539RfeDueDate: "2026-12-16" };

async function owner(fields: Record<string, string> = {}, basis: "employment" | "opt" | "n400" = "employment") {
  vi.setSystemTime(NOW);
  vi.stubEnv("OPT_ROAD", "on");
  vi.stubEnv("FIRM_ROADS_OPEN", "on");
  vi.stubEnv("N400_ROAD", "on");
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const email = "owner@example.com";
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
  });
  const id = await me.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: basis });
  if (Object.keys(fields).length > 0) await me.mutation(api.cases.update, { id, ...fields });
  await finishScheduledFunctions(t);
  return { t, me, id };
}
type Ctx = Awaited<ReturnType<typeof owner>>;
const reminders = async ({ t, id }: Ctx) => (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id);
const synced = async ({ t, id }: Ctx) =>
  extractCalendarEvents((await t.query(internal.googleCalendarSync.getCaseForCalendarSync, { caseId: id }))!, calendarPreferencesOf({}), TODAY).events;
const digest = async ({ t, me }: Ctx) => await t.query(internal.scheduledJobs.getDeadlinesForDigest, { userId: me.userId as Id<"users"> });
const onDashboard = async ({ me }: Ctx) => {
  const g = await me.query(api.dashboard.getDeadlines, {});
  return [...g.overdue, ...g.thisWeek, ...g.thisMonth, ...g.later].map((d) => [d.type, d.dueDate]);
};
const save = async (ctx: Ctx, fields: Record<string, string | null>) => {
  await ctx.me.mutation(api.cases.update, { id: ctx.id, ...fields });
  await finishScheduledFunctions(ctx.t);
};

describe("an I-539 on a case", () => {
  it("is refused until its switch is on, and a clear is always taken", async () => {
    const ctx = await owner();
    for (const value of ["", "true", "ON"]) {
      vi.stubEnv("I539_OPEN", value);
      expect(await ctx.me.query(api.myRoad.i539Open, {})).toBe(false);
      for (const f of I539_FIELDS) {
        await expect(ctx.me.mutation(api.cases.update, { id: ctx.id, [f]: f === "i539ReceiptNumber" ? "IOE0000000078" : "2026-09-01" })).rejects.toThrow(/V-I539-01/);
      }
      await expect(ctx.me.mutation(api.cases.create, { employerName: "", positionTitle: "", i539FilingDate: "2026-09-01" })).rejects.toThrow(/V-I539-01/);
    }
    await save(ctx, { i539FilingDate: null });
    vi.stubEnv("I539_OPEN", "on");
    expect(await ctx.me.query(api.myRoad.i539Open, {})).toBe(true);
    await save(ctx, PENDING);
    expect(await ctx.t.run(async (c) => await c.db.get(ctx.id))).toMatchObject(PENDING);
  });

  it("sits on any case but a permanent resident's, and moves no stage", async () => {
    vi.stubEnv("I539_OPEN", "on");
    const opt = await owner(PENDING, "opt");
    const before = await owner({}, "opt");
    const stage = async (c: Ctx) => await c.t.run(async (x) => { const d = (await x.db.get(c.id))!; return [d.caseStatus, d.progressStatus]; });
    expect(await stage(opt)).toEqual(await stage(before));
    const resident = await owner({}, "n400");
    await expect(resident.me.mutation(api.cases.update, { id: resident.id, i539FilingDate: "2026-09-01" })).rejects.toThrow(/V-I539-01/);
  });

  it("keeps its days in order", async () => {
    vi.stubEnv("I539_OPEN", "on");
    const ctx = await owner(PENDING);
    for (const wrong of [
      { i539RfeDueDate: "2026-11-16" },
      { i539RfeAnsweredDate: "2026-11-15" },
      { i539BiometricsDate: "2026-08-31" },
      { i539ApprovalDate: "2026-12-10" },
      { i539ApprovalDate: "2026-12-01", i539DenialDate: "2026-12-01" },
      { i539FilingDate: "2026-02-30" },
    ]) {
      await expect(ctx.me.mutation(api.cases.update, { id: ctx.id, ...wrong })).rejects.toThrow(/V-I539-0[23]/);
    }
  });

  it("lists and reminds about the answer until it's sent or the I-539 is decided", async () => {
    vi.stubEnv("I539_OPEN", "on");
    const ctx = await owner(PENDING);
    expect(await onDashboard(ctx)).toEqual([["i539_rfe_due", "2026-12-16"]]);
    expect((await reminders(ctx)).map((r) => [r.deadlineType, r.deadlineDate, r.daysUntilDeadline])).toEqual([["i539_rfe_due", "2026-12-16", 7]]);
    expect(slotsForEvents(await synced(ctx))).toEqual(["i539_rfe_due"]);
    expect((await digest(ctx)).map((d) => d.deadlineType)).toEqual(["i539_rfe_due"]);
    await ctx.t.mutation(internal.googleCalendarSync.updateCaseCalendarEventIds, { caseId: ctx.id, calendarEventIds: { i539_rfe_due: "evt" } });
    const over: Record<string, string | null>[] = [{ i539RfeAnsweredDate: "2026-12-08" }, { i539RfeAnsweredDate: null, i539DenialDate: "2026-12-08" }];
    for (const done of over) {
      await save(ctx, done);
      expect(await onDashboard(ctx)).toEqual([]);
      expect(await reminders(ctx)).toEqual([]);
      expect(await synced(ctx)).toEqual([]);
    }
  });

  it("leaves the app no more once the switch goes off", async () => {
    vi.stubEnv("I539_OPEN", "on");
    const ctx = await owner(PENDING);
    vi.stubEnv("I539_OPEN", "");
    expect(await reminders(ctx)).toEqual([]);
    expect(await synced(ctx)).toEqual([]);
    expect(await digest(ctx)).toEqual([]);
  });

  it("never reaches the assistant, a firm's client or a second reminder recipient", async () => {
    vi.stubEnv("I539_OPEN", "on");
    const ctx = await owner(PENDING);
    const due = await reminders(ctx);
    expect(due).toHaveLength(1);
    expect(copiesByCase(due as never).size).toBe(0);
    const doc = await ctx.t.run(async (c) => (await c.db.get(ctx.id))!);
    const asked = await ctx.me.query(api.chatCaseData.queryCases, { fields: [...I539_FIELDS, "employerName"] });
    const soon = (await ctx.me.query(api.chatCaseData.queryCases, { deadlineWithinDays: 30 })) as { cases?: unknown[] };
    const text = JSON.stringify([asked, clientCaseView(doc)]);
    for (const never of [...I539_FIELDS, ...Object.values(PENDING)]) expect(text).not.toContain(never);
    expect(soon.cases ?? []).toEqual([]);
  });

  it("is never moved to or from another form's step by USCIS's record", () => {
    const fact = (form: string) => ({ receipt: "IOE0000000078", form, status: null, receivedOn: "2026-09-01", checkedAt: 1 });
    const onWorkPermit = reconcileCase({ eadReceiptNumber: "IOE0000000078" } as never, fact("I-539"), { correct: true });
    expect(onWorkPermit.patch).not.toHaveProperty("i539ReceiptNumber");
    expect(onWorkPermit.notices.map((n) => n.title)).toEqual(["Check this receipt number"]);
    const onI539 = reconcileCase({ i539ReceiptNumber: "IOE0000000078" } as never, fact("I-765"), { correct: true });
    expect(onI539.patch).not.toHaveProperty("eadReceiptNumber");
    const right = reconcileCase({ i539ReceiptNumber: "IOE0000000078" } as never, fact("I-539"), { correct: true });
    expect(right.patch).toMatchObject({ i539FilingDate: "2026-09-01" });
  });
});
