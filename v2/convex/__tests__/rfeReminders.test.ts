/**
 * Evidence request reminders: a case with an open request on the I-140 and another on the I-485 is reminded about
 * each, and a reminder already sent for an earlier request never stands in for a later one due on another day. A
 * reminder row from before reminders kept their day still counts for any day, so nothing goes twice.
 */
import { describe, expect, it } from "vitest";
import {
  createAuthenticatedContext,
  createTestContext,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { getTodayInTimezone } from "../lib/perm/deadlines/timezones";
import { extractActiveDeadlines } from "../lib/perm/deadlines";
import { addDays, formatISO } from "../../test-utils/dashboard-fixtures";
import type { Id } from "../_generated/dataModel";

setupSchedulerTests();

function daysFromNowET(days: number): string {
  return formatISO(addDays(new Date(getTodayInTimezone("America/New_York") + "T00:00:00Z"), days));
}

const I140_RFE = { id: "rfe_a", receivedDate: daysFromNowET(-20), responseDueDate: daysFromNowET(7), createdAt: 1 };
const I485_RFE = { id: "rfe_b", form: "I-485" as const, receivedDate: daysFromNowET(-10), responseDueDate: daysFromNowET(30), createdAt: 2 };

const CASE = {
  employerName: "Acme",
  positionTitle: "Engineer",
  i140FilingDate: "2024-06-01",
  i485FilingDate: "2024-06-01",
  ebCategory: "EB-1A" as const,
  greenCardPath: "adjustment" as const,
  rfeEntries: [I140_RFE, I485_RFE],
};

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

describe("evidence request reminders", () => {
  it("gives each form's open request its own deadline, the I-485's named", () => {
    const due = extractActiveDeadlines({ rfeEntries: [I140_RFE, I485_RFE] }, daysFromNowET(0)).filter((d) => d.type === "rfe_due");
    expect(due.map((d) => [d.entryId, d.date])).toEqual([
      ["rfe_a", I140_RFE.responseDueDate],
      ["rfe_b", I485_RFE.responseDueDate],
    ]);
    expect(due[1]!.label).toMatch(/I-485/);
    // Once the I-140's is answered, only the I-485's stays.
    const answered = extractActiveDeadlines(
      { rfeEntries: [{ ...I140_RFE, responseSubmittedDate: daysFromNowET(-1) }, I485_RFE] },
      daysFromNowET(0),
    ).filter((d) => d.type === "rfe_due");
    expect(answered.map((d) => d.entryId)).toEqual(["rfe_b"]);
  });

  it("reminds about both, and an earlier request's reminder on another day never stands in", async () => {
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    const rfeDue = async () =>
      (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {}))
        .filter((r) => r.caseId === id && r.deadlineType === "rfe_due")
        .map((r) => [r.daysUntilDeadline, r.deadlineDate])
        .sort((a, b) => Number(a[0]) - Number(b[0]));
    expect(await rfeDue()).toEqual([
      [7, I140_RFE.responseDueDate],
      [30, I485_RFE.responseDueDate],
    ]);

    const reminded = (deadlineDate: string | undefined, days: number) =>
      t.run(async (ctx) => {
        await ctx.db.insert("notifications", {
          userId: me.userId as Id<"users">,
          caseId: id,
          type: "rfe_alert",
          title: "RFE response due in 7 days",
          message: "An earlier request",
          priority: "high",
          ...(deadlineDate ? { deadlineDate } : {}),
          deadlineType: "rfe_due",
          daysUntilDeadline: days,
          isRead: false,
          emailSent: true,
          createdAt: 1,
          updatedAt: 1,
        });
      });

    // An earlier request was reminded 7 days before its own day: today's request, due on another day, still goes.
    await reminded(daysFromNowET(-60), 7);
    expect((await rfeDue()).map((r) => r[0])).toEqual([7, 30]);

    // This request's own 7-day reminder went: not again.
    await reminded(I140_RFE.responseDueDate, 7);
    expect((await rfeDue()).map((r) => r[0])).toEqual([30]);
  });

  it("counts a reminder row with no day as sent for any day, so nothing goes twice", async () => {
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("notifications", {
        userId: me.userId as Id<"users">,
        caseId: id,
        type: "rfe_alert",
        title: "RFE response due in 30 days",
        message: "From before reminders kept their day",
        priority: "normal",
        deadlineType: "rfe_due",
        daysUntilDeadline: 30,
        isRead: false,
        emailSent: true,
        createdAt: 1,
        updatedAt: 1,
      });
    });
    const due = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter(
      (r) => r.caseId === id && r.deadlineType === "rfe_due",
    );
    expect(due.map((r) => r.daysUntilDeadline)).toEqual([7]);
  });
});
