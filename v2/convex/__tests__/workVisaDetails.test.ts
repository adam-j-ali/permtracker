/**
 * The H-1B and H-2 facts the Privacy Policy doesn't name yet (lib/workVisaDetails.ts), saved through the app and read
 * back by what the reminder run, Google Calendar sync, the assistant and a firm's client view use.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { extractCalendarEvents } from "../lib/calendarEventExtractor";
import { calendarPreferencesOf, slotsForEvents } from "../lib/calendarTypes";
import { clientCaseView } from "../lib/clientCaseLinks";
import { copiesByCase } from "../lib/reminderRecipients";
import { H2_APPEAL_FIELDS, WORK_VISA_DETAIL_FIELDS } from "../lib/workVisaDetails";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

/** Noon in Washington on Wednesday Dec 9 2026. */
const NOW = new Date("2026-12-09T17:00:00Z");

async function visaCase(fields: Record<string, string>, caseType: "h1b" | "h2a" | "h2b" = "h1b") {
  vi.setSystemTime(NOW);
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const email = "owner@example.com";
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
  });
  const id = await me.mutation(api.cases.create, { employerName: "Example Employer", positionTitle: "Engineer", caseType, ...fields });
  await finishScheduledFunctions(t);
  const reminders = async () => (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id);
  const synced = async () => slotsForEvents(extractCalendarEvents((await t.query(internal.googleCalendarSync.getCaseForCalendarSync, { caseId: id }))!, calendarPreferencesOf({}), "2026-12-09").events) as string[];
  return { t, me, id, reminders, synced };
}

describe("the last day at an H-1B or H-2 job", () => {
  it("is refused on a new case and on a save while the switch is off; a clear is taken", async () => {
    const { me, id } = await visaCase({ h1bEndDate: "2028-09-30" });
    expect(await me.query(api.myRoad.workVisaDetailsOpen, {})).toBe(false);
    for (const f of WORK_VISA_DETAIL_FIELDS) await expect(me.mutation(api.cases.update, { id, [f]: "2026-12-01" })).rejects.toThrow(/V-WV-05/);
    await expect(me.mutation(api.cases.create, { employerName: "A", positionTitle: "B", caseType: "h1b", h1bJobEndedDate: "2026-12-01" })).rejects.toThrow(/V-WV-05/);
    await me.mutation(api.cases.update, { id, h1bJobEndedDate: null });
  });

  it("reminds 30 days before the grace period ends while it's on, and leaves the app no more once it's off", async () => {
    vi.stubEnv("WORK_VISA_DETAILS_OPEN", "on");
    // 60 days after Nov 9 2026 is Jan 8 2027 (Python: date(2026, 11, 9) + 60), 30 days out.
    const { t, me, id, reminders, synced } = await visaCase({ h1bEndDate: "2028-09-30", h1bJobEndedDate: "2026-11-09" });
    const due = await reminders();
    expect(due.map((r) => [r.deadlineType, r.deadlineDate, r.daysUntilDeadline])).toEqual([["work_visa_grace_ends", "2027-01-08", 30]]);
    expect(await synced()).toContain("work_visa_grace_ends");
    expect(copiesByCase(due.map((r) => ({ ...r, caseId: String(r.caseId) }))).size).toBe(0);
    const doc = await t.run(async (c) => (await c.db.get(id))!);
    expect(JSON.stringify(clientCaseView(doc))).not.toContain("2026-11-09");
    expect(JSON.stringify(await me.query(api.chatCaseData.queryCases, {}))).not.toContain("2026-11-09");
    vi.stubEnv("WORK_VISA_DETAILS_OPEN", "");
    expect(await reminders()).toEqual([]);
    expect(await synced()).not.toContain("work_visa_grace_ends");
  });
});

describe("DOL's notice of deficiency on an H-2 application", () => {
  it("reminds before the answer is due, and stops once it's in", async () => {
    vi.stubEnv("WORK_VISA_DETAILS_OPEN", "on");
    // Ten business days after Wednesday Dec 2 2026: Dec 3, 4, 7, 8, 9, 10, 11, 14, 15, 16 (no federal holiday), 7 days out.
    const { me, id, reminders, synced } = await visaCase({ h2ApplicationDate: "2026-11-20", h2DeficiencyDate: "2026-12-02" }, "h2b");
    expect((await reminders()).map((r) => [r.deadlineType, r.deadlineDate, r.daysUntilDeadline])).toEqual([["h2_deficiency_response_due", "2026-12-16", 7]]);
    expect(await synced()).toContain("h2_deficiency_response_due");
    await expect(me.mutation(api.cases.update, { id, h2DeficiencyResponseDate: "2026-12-01" })).rejects.toThrow(/V-WV-04/);
    await me.mutation(api.cases.update, { id, h2DeficiencyResponseDate: "2026-12-09" });
    expect(await reminders()).toEqual([]);
  });
});

describe("the appeal of DOL's decision on an H-2 application", () => {
  it("is refused while its own switch is off, whatever the other says", async () => {
    vi.stubEnv("WORK_VISA_DETAILS_OPEN", "on");
    const { me, id } = await visaCase({ h2ApplicationDate: "2026-11-20" }, "h2b");
    expect(await me.query(api.myRoad.h2AppealOpen, {})).toBe(false);
    for (const f of H2_APPEAL_FIELDS) await expect(me.mutation(api.cases.update, { id, [f]: "2026-12-01" })).rejects.toThrow(/V-WV-05/);
  });

  it("reminds before the last day, stays out of the assistant and the client view, and stops with the switch", async () => {
    vi.stubEnv("H2_APPEAL_OPEN", "on");
    // The same ten business days as the notice's: Dec 2 to Dec 16 2026.
    const { t, me, id, reminders, synced } = await visaCase({ h2ApplicationDate: "2026-11-20", h2DenialDate: "2026-12-02" }, "h2b");
    expect((await reminders()).map((r) => [r.deadlineType, r.deadlineDate, r.daysUntilDeadline])).toEqual([["h2_appeal_due", "2026-12-16", 7]]);
    expect(await synced()).toContain("h2_appeal_due");
    const doc = await t.run(async (c) => (await c.db.get(id))!);
    expect(JSON.stringify(clientCaseView(doc))).not.toContain("2026-12-02");
    expect(JSON.stringify(await me.query(api.chatCaseData.queryCases, {}))).not.toMatch(/2026-12-02|2026-12-16/);
    await expect(me.mutation(api.cases.update, { id, h2ReviewRequestDate: "2026-12-01" })).rejects.toThrow(/V-WV-04/);
    vi.stubEnv("H2_APPEAL_OPEN", "");
    expect(await reminders()).toEqual([]);
    expect(await synced()).not.toContain("h2_appeal_due");
  });
});
