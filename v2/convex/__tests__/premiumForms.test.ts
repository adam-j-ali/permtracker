/**
 * The day premium processing started on a form other than the I-140 (lib/premiumForms.ts), saved through the app behind
 * PREMIUM_FORMS_OPEN: refused while it's off, checked against the case's own days while it's on. Where it never goes
 * (the assistant, a firm's client view, a public figure) is held by chatCaseData.test.ts, clientCaseLinks.test.ts and
 * caseFigures.test.ts; its emails by premiumReminders.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { caseToCalendarEvents } from "../../src/lib/calendar/event-mapper";
import { toCalendarCaseData } from "../../src/lib/calendar/fromQuery";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarPreferencesOf } from "../lib/calendarTypes";

setupSchedulerTests();
beforeEach(() => void vi.setSystemTime(new Date("2026-12-22T17:00:00Z")));
afterEach(() => vi.unstubAllEnvs());

const H1B = { employerName: "Acme", positionTitle: "Engineer", caseType: "h1b" as const, h1bFilingDate: "2026-11-02" };
const open = (on: boolean) => vi.stubEnv("PREMIUM_FORMS_OPEN", on ? "on" : "");
const setup = async () => {
  const t = createTestContext();
  return { t, me: await createAuthenticatedContext(t, "Owner") };
};

describe("the day premium processing started", () => {
  it("is refused on every save while the switch is off, a clear is taken, and the page is told it's closed", async () => {
    open(false);
    const { t, me } = await setup();
    expect(await me.query(api.myRoad.premiumFormsOpen, {})).toBe(false);
    await expect(me.mutation(api.cases.create, { ...H1B, premiumStartDate: "2026-11-23" })).rejects.toThrow(/V-PRM-01/);
    const id = await me.mutation(api.cases.create, H1B);
    await expect(me.mutation(api.cases.update, { id, premiumStartDate: "2026-11-23" })).rejects.toThrow(/V-PRM-01/);
    await me.mutation(api.cases.update, { id, premiumStartDate: null });
    // One kept from before: the case form sends it back with every save, and that save is taken.
    await t.run(async (c) => c.db.patch(id, { premiumStartDate: "2026-11-23" }));
    await me.mutation(api.cases.update, { id, premiumStartDate: "2026-11-23", positionTitle: "Lead engineer" });
    await expect(me.mutation(api.cases.update, { id, premiumStartDate: "2026-11-24" })).rejects.toThrow(/V-PRM-01/);
    await finishScheduledFunctions(t);
  });

  it("is kept while the switch is on, judged against the days the case already holds, and cleared by a null", async () => {
    open(true);
    const { t, me } = await setup();
    expect(await me.query(api.myRoad.premiumFormsOpen, {})).toBe(true);
    const stored = async (id: Id<"cases">) => (await t.run(async (c) => (await c.db.get(id))!)).premiumStartDate;
    const id = await me.mutation(api.cases.create, { ...H1B, premiumStartDate: "2026-11-23" });
    expect(await stored(id)).toBe("2026-11-23");
    // Sent alone, against the stored filing day; and a filing day moved past it.
    await expect(me.mutation(api.cases.update, { id, premiumStartDate: "2026-11-01" })).rejects.toThrow(/V-PRM-02.*before the petition was filed/);
    await expect(me.mutation(api.cases.update, { id, h1bFilingDate: "2026-11-30" })).rejects.toThrow(/V-PRM-02/);
    await expect(me.mutation(api.cases.update, { id, premiumStartDate: "2026-12-23" })).rejects.toThrow(/V-PRM-02.*hasn't come yet/);
    expect(await stored(id)).toBe("2026-11-23");
    await me.mutation(api.cases.update, { id, premiumStartDate: null });
    expect(await stored(id)).toBeUndefined();
    await finishScheduledFunctions(t);
  });

  it("is refused on a kind of case that can't have it: an H-2A, or an I-140's, which has its own field", async () => {
    open(true);
    const { t, me } = await setup();
    await expect(me.mutation(api.cases.create, { employerName: "Farm", positionTitle: "Picker", caseType: "h2a", premiumStartDate: "2026-11-23" })).rejects.toThrow(/V-PRM-01.*Only an H-1B/);
    const green = await me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
    await expect(me.mutation(api.cases.update, { id: green, premiumStartDate: "2026-11-23" })).rejects.toThrow(/V-PRM-01/);
    await finishScheduledFunctions(t);
  });
});

/**
 * USCIS's last day on each kind, through the queries the pages and the runs use. From Mon Nov 30 2026, 15 business days
 * are Dec 1-4, 7-11, 14-18 and Mon Dec 21; from Mon Dec 7, Dec 8-11, 14-18, 21-23, then Dec 28, 29 and Wed Dec 30 (Dec 24 is
 * closed by Executive Order 14444). From Mon Nov 16 2026, 30 are Nov 17-20, 23-25, 27, 30, Dec 1-4, 7-11, 14-18, 21-23, 28-31
 * and Thu Dec 31 is the 30th.
 */
describe("USCIS's premium day in the lists", () => {
  const H1B_PREMIUM = { caseType: "h1b", h1bFilingDate: "2026-11-02", premiumStartDate: "2026-12-07" };
  const O1_PREMIUM = { caseBasis: "o1", o1Premium: "yes", o1FilingDate: "2026-12-07" };
  const OPT_PREMIUM = { caseBasis: "opt", optFilingDate: "2026-11-02", premiumStartDate: "2026-11-16" };

  it.each([
    ["an H-1B petition", H1B_PREMIUM, "2026-12-30", "I-129", "workVisa"],
    ["an O-1 petition", O1_PREMIUM, "2026-12-30", "I-129", "i485"],
    ["an OPT work permit", OPT_PREMIUM, "2026-12-31", "I-765", "i485"],
  ] as const)("%s: on the dashboard and the app's calendar, never on a reminder, an outside calendar or the assistant", async (_, fields, day, form, stage) => {
    open(true);
    const { t, me } = await setup();
    const id = await me.mutation(api.cases.create, { employerName: "", positionTitle: "" });
    await t.run(async (c) => c.db.patch(id, fields as never));

    const groups = await me.query(api.dashboard.getDeadlines, {});
    const listed = [...groups.overdue, ...groups.thisWeek, ...groups.thisMonth, ...groups.later];
    expect(listed.map((d) => [d.label, d.dueDate])).toEqual([[`USCIS acts on the premium ${form} by`, day]]);

    const row = (await me.query(api.calendar.getCalendarEvents, {})).find((r) => r.id === id)!;
    const shown = caseToCalendarEvents(toCalendarCaseData(row)).filter((e) => e.deadlineType === "premiumActionDue");
    expect(shown.map((e) => [e.stage, e.start.toISOString().slice(0, 10)])).toEqual([[stage, day]]);

    const forSync = (await t.query(internal.googleCalendarSync.getCaseForCalendarSync, { caseId: id }))!;
    expect(extractCalendarEvents(forSync, calendarPreferencesOf({}), "2026-12-22").events).toEqual([]);
    expect((await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id)).toEqual([]);
    expect(await t.query(internal.scheduledJobs.getDeadlinesForDigest, { userId: me.userId as Id<"users"> })).toEqual([]);
    expect((await me.query(api.chatCaseData.queryCases, { deadlineWithinDays: 60 })).count).toBe(0);
    await finishScheduledFunctions(t);
  });
});
