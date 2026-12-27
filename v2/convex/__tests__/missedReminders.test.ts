/**
 * A stretch of failed runs: the run by hand with `since` sends each reminder whose day passed in it, once, with the days
 * left now, and never one from before the case was there, one already sent or one for a deadline that has passed.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { reminderMissed } from "../lib/missedReminders";

setupSchedulerTests();
afterEach(() => vi.useRealTimers());

const DAYS = [30, 7, 1];

describe("whether a reminder was missed", () => {
  it.each([
    ["the 30-day one, three days ago", { daysUntil: 27, daysSince: 10, told: [] }, true],
    ["its day came before the stretch", { daysUntil: 27, daysSince: 2, told: [] }, false],
    ["due today: the daily run's own", { daysUntil: 30, daysSince: 10, told: [] }, false],
    ["sent on its day", { daysUntil: 27, daysSince: 10, told: [30] }, false],
    ["sent late already", { daysUntil: 25, daysSince: 10, told: [27] }, false],
    ["the 7-day one, though the 30-day one went", { daysUntil: 5, daysSince: 10, told: [30] }, true],
    ["the deadline is today", { daysUntil: 0, daysSince: 10, told: [] }, false],
    ["the deadline has passed", { daysUntil: -3, daysSince: 40, told: [] }, false],
  ])("%s", (_name, history, missed) => {
    expect(reminderMissed({ reminderDays: DAYS, ...history })).toBe(missed);
  });
});

describe("the reminders of a stretch the run failed through", () => {
  it("go once, with the days left now, and only for a case that was there", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-03-01T15:00:00Z") });
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const email = "owner@example.com";
    await t.run(async (ctx) => {
      await ctx.db.patch(me.userId, { email });
      await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: email, emailVerified: email });
    });
    const withRequest = (responseDueDate: string) => ({
      employerName: "Acme",
      positionTitle: "Engineer",
      i140FilingDate: "2026-06-01",
      rfeEntries: [{ id: `rfe_${responseDueDate}`, receivedDate: "2027-02-20", responseDueDate, createdAt: 1 }],
    });
    // Due April 7: its 30-day reminder was March 8.
    const kept = await me.mutation(api.cases.create, withRequest("2027-04-07"));
    vi.setSystemTime(new Date("2027-03-11T15:00:00Z"));
    // Made on March 11, after its own 30-day day.
    await me.mutation(api.cases.create, withRequest("2027-04-06"));
    await finishScheduledFunctions(t);

    const due = async (args: { since?: string }) =>
      (await t.query(internal.scheduledJobs.getCasesNeedingReminders, args)).filter((r) => r.deadlineType === "rfe_due").map((r) => [r.caseId, r.deadlineDate, r.daysUntilDeadline]);
    expect(await due({})).toEqual([]);
    expect(await due({ since: "2027-03-10" })).toEqual([]);
    expect(await due({ since: "2027-03-05" })).toEqual([[kept, "2027-04-07", 27]]);

    await t.action(internal.deadlineDigest.runDeadlineReminders, { since: "2027-03-05" });
    expect(await due({ since: "2027-03-05" })).toEqual([]);
    vi.setSystemTime(new Date("2027-03-12T15:00:00Z"));
    expect(await due({ since: "2027-03-05" })).toEqual([]);
  });
});
