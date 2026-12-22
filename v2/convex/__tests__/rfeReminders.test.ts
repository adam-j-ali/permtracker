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
import { copiesByCase } from "../lib/reminderRecipients";
import { groupRemindersByUser } from "../lib/reminderDigest";
import { transformDeadline } from "../lib/digestHelpers";
import { buildUserNotificationPrefs, generateNotificationMessage, generateNotificationTitle } from "../lib/notificationHelpers";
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

/**
 * A request on the work permit (I-765) or the travel document (I-131): due the day its notice prints, on the same rule
 * and the same switch as the other forms', and always named, since USCIS often sends two on the same day.
 */
describe("a request on the work permit or the travel document", () => {
  const DUE = daysFromNowET(7);
  const onForm = (id: string, form: "I-485" | "I-765" | "I-131", responseDueDate = DUE) => ({
    id,
    form,
    receivedDate: daysFromNowET(-20),
    responseDueDate,
    createdAt: 1,
  });
  const rfeDue = (rfeEntries: Parameters<typeof extractActiveDeadlines>[0]["rfeEntries"], today = daysFromNowET(0), extra = {}) =>
    extractActiveDeadlines({ rfeEntries, ...extra }, today).filter((d) => d.type === "rfe_due");

  it("is a deadline until it's answered, on the printed day whatever day of the week or year it is", () => {
    // January 2 2027 is a Saturday, the day after a holiday: a printed due date is never moved.
    const entry = { ...onForm("r1", "I-765", "2027-01-02"), receivedDate: "2026-10-07" };
    expect(rfeDue([entry], "2026-12-26").map((d) => [d.label, d.date, d.daysUntil])).toEqual([["I-765 RFE response due", "2027-01-02", 7]]);
    // Passed and still not answered: overdue, never dropped.
    expect(rfeDue([entry], "2027-01-05").map((d) => d.daysUntil)).toEqual([-3]);
    expect(rfeDue([{ ...entry, responseSubmittedDate: "2026-12-20" }], "2026-12-26")).toEqual([]);
    expect(rfeDue([{ ...entry, responseDueDate: "2027-01-20" }], "2026-12-26").map((d) => d.date)).toEqual(["2027-01-20"]);
    expect(rfeDue([entry], "2026-12-26", { caseStatus: "closed" })).toEqual([]);
    expect(rfeDue([entry], "2026-12-26", { deletedAt: 1 })).toEqual([]);
  });

  it("is still due after the I-485 is filed or decided, since the card is decided on its own", () => {
    expect(rfeDue([onForm("r1", "I-131")], daysFromNowET(0), { i485FilingDate: "2024-06-01" }).map((d) => d.label)).toEqual(["I-131 RFE response due"]);
  });

  it("is reminded beside the I-485's on the same day, each named, in the notification, the owner's email and the second person's", async () => {
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, { ...CASE, rfeEntries: [onForm("r1", "I-485"), onForm("r2", "I-765"), onForm("r3", "I-131")] });
    await finishScheduledFunctions(t);
    const due = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.caseId === id && r.deadlineType === "rfe_due");
    expect(due.map((r) => r.requestForm).sort()).toEqual(["I-131", "I-485", "I-765"]);

    const titles = due.map((r) => generateNotificationTitle("rfe_alert", { deadlineType: r.deadlineType, requestForm: r.requestForm, daysUntilDeadline: r.daysUntilDeadline }));
    expect(new Set(titles).size).toBe(3);
    expect(titles).toContain("I-765 RFE response due in 7 days");
    expect(generateNotificationMessage("rfe_alert", { requestForm: "I-131", daysUntilDeadline: 1, caseLabel: "your case" })).toBe(
      "I-131 RFE response for your case is due tomorrow. Prepare and submit your response soon.",
    );
    const rows = groupRemindersByUser(due.map((r) => ({ ...r, to: r.userEmail, userName: "Owner", daysUntil: r.daysUntilDeadline })))[0]!.items;
    expect(rows.map((r) => r.deadlineType).sort()).toEqual(["I-131 RFE response due", "I-485 RFE response due", "I-765 RFE response due"]);
    const copies = copiesByCase(due.map((r) => ({ ...r, caseId: String(r.caseId) }))).get(String(id))!;
    expect(copies.map((r) => r.deadlineType).sort()).toEqual(["I-131 RFE response due", "I-485 RFE response due", "I-765 RFE response due"]);
    const weekly = await t.query(internal.scheduledJobs.getDeadlinesForDigest, { userId: me.userId as Id<"users"> });
    expect(weekly.filter((d) => d.deadlineType === "rfe_due").map((d) => transformDeadline(d).deadlineType).sort()).toEqual([
      "I-131 RFE response due",
      "I-485 RFE response due",
      "I-765 RFE response due",
    ]);
  });

  it("goes by the same switch as the I-140's, and the I-140's keeps its plain name", () => {
    const prefs = buildUserNotificationPrefs({ emailDeadlineReminderI140: false } as never);
    const copy = (requestForm?: string) =>
      copiesByCase([{ caseId: "c", deadlineType: "rfe_due", requestForm, deadlineDate: DUE, daysUntilDeadline: 7, userPrefs: prefs }]).size;
    expect([copy(), copy("I-765")]).toEqual([0, 0]);
    expect(rfeDue([{ ...onForm("r1", "I-485"), form: undefined }]).map((d) => [d.label, d.requestForm])).toEqual([["RFE response due", undefined]]);
  });
});

describe("the work permit's and the travel document's own fingerprints and arrival days", () => {
  const DAYS = { eadBiometricsDate: "2024-07-10", eadReceivedDate: "2024-10-02", apBiometricsDate: "2024-07-11", apReceivedDate: "2024-10-03" };

  it("are saved and read back by the person, and reach neither the assistant nor a day after today", async () => {
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, { ...CASE, rfeEntries: [], eadFilingDate: "2024-06-01", apFilingDate: "2024-06-01", ...DAYS });
    await finishScheduledFunctions(t);
    expect(await me.query(api.cases.get, { id })).toMatchObject(DAYS);
    const chat = JSON.stringify(await me.query(api.chatCaseData.queryCases, {}));
    expect(chat).not.toMatch(/eadBiometrics|eadReceived|apBiometrics|apReceived|2024-07-1[01]|2024-10-0[23]/);
    await expect(me.mutation(api.cases.update, { id, eadReceivedDate: daysFromNowET(3) })).rejects.toThrow();
    // An appointment can be ahead.
    await me.mutation(api.cases.update, { id, eadBiometricsDate: daysFromNowET(9) });
    await finishScheduledFunctions(t);
  });
});
