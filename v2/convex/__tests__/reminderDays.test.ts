/**
 * When deadline reminders go out, by the owner's PERM workflow (perm_flow.md, Design, Notifications): "for all
 * deadlines when they are month, week, and day before (week and day are urgent)".
 *
 * A new account, or one with no profile yet, follows that default. A list a profile already holds is the person's
 * own and is never rewritten: every profile stores its list from the day it was made, so the old default and a
 * deliberate choice look the same, and only new accounts take the new one.
 */
import { beforeEach, describe, it, expect, vi } from "vitest";
import {
  createTestContext,
  createAuthenticatedContext,
  setupSchedulerTests,
  finishScheduledFunctions,
} from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { getTodayInTimezone } from "../lib/perm/deadlines/timezones";
import { addDays, formatISO } from "../../test-utils/dashboard-fixtures";
import { DEFAULT_REMINDER_DAYS, DEFAULT_URGENT_DAYS, REMINDER_DAY_OPTIONS } from "../lib/userDefaults";
import { calculatePriority } from "../lib/notificationHelpers";

const MONTH = 30;
const WEEK = 7;
const DAY = 1;

function daysFromNowET(days: number): string {
  return formatISO(addDays(new Date(getTodayInTimezone("America/New_York") + "T00:00:00Z"), days));
}

describe("reminder days", () => {
  setupSchedulerTests();
  // Midday Eastern: running what a new case schedules moves the clock on, and near midnight it would reach the next day.
  beforeEach(() => vi.setSystemTime(new Date("2026-12-14T17:00:00Z")));

  it("a new account is reminded a month, a week and a day before each deadline", async () => {
    const t = createTestContext();
    const userId = await t.run((ctx) => ctx.db.insert("users", { name: "New", email: "new@example.com" }));
    await t.mutation(internal.users.ensureUserProfileInternal, { userId });
    const profile = await t.run((ctx) =>
      ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique(),
    );
    expect([...profile!.reminderDaysBefore].sort((a, b) => a - b)).toEqual([DAY, WEEK, MONTH]);
  });

  it("the week's and the day's reminders are urgent, the month's is not", () => {
    for (const days of DEFAULT_REMINDER_DAYS) {
      const priority = calculatePriority(days, "deadline_reminder", DEFAULT_URGENT_DAYS);
      expect(priority === "urgent", `${days} days before`).toBe(days !== MONTH);
    }
  });

  it("Settings still offers every day an account may already hold, so a list of 3 and 14 shows as chosen", () => {
    for (const days of [1, 3, 7, 14, 30, ...DEFAULT_REMINDER_DAYS]) {
      expect(REMINDER_DAY_OPTIONS).toContain(days);
    }
  });

  it("an account with no profile is reminded a month, a week and a day before, never 14 or 3", async () => {
    const t = createTestContext();
    const authT = await createAuthenticatedContext(t, "No Profile");
    const userId = authT.userId;
    const email = "no.profile@example.com";
    await t.run(async (ctx) => {
      await ctx.db.patch(userId, { email });
      await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    });

    const caseAt: Record<number, Id<"cases">> = {};
    for (const days of [MONTH, 14, WEEK, 3, DAY]) {
      caseAt[days] = await authT.mutation(api.cases.create, {
        employerName: `Employer ${days}`,
        beneficiaryIdentifier: `Person ${days}`,
        positionTitle: "Engineer",
        caseStatus: "pwd",
        pwdExpirationDate: daysFromNowET(days),
        rfiEntries: [],
        rfeEntries: [],
      });
    }
    await finishScheduledFunctions(t);
    const profiles = await t.run((ctx) =>
      ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).collect(),
    );
    expect(profiles).toHaveLength(0);

    const reminders = await t.query(internal.scheduledJobs.getCasesNeedingReminders, {});
    const remindedDays = reminders
      .filter((r) => r.userId === userId && r.deadlineType === "pwd_expiration")
      .map((r) => r.daysUntilDeadline)
      .sort((a, b) => a - b);
    expect(remindedDays).toEqual([DAY, WEEK, MONTH]);
    expect(reminders.some((r) => r.caseId === caseAt[14])).toBe(false);
    expect(reminders.some((r) => r.caseId === caseAt[3])).toBe(false);
  });

  // Kept by the owner's Dec 1 2026 answer: a reminder on the deadline's own day, and one more the day after it passes.
  it("reminds on a deadline's own day, once the day after it passes, and not again", async () => {
    const t = createTestContext();
    const authT = await createAuthenticatedContext(t, "Due Day");
    const userId = authT.userId;
    const email = "due.day@example.com";
    await t.run(async (ctx) => {
      await ctx.db.patch(userId, { email });
      await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    });
    await t.mutation(internal.users.ensureUserProfileInternal, { userId });

    const caseAt: Record<number, Id<"cases">> = {};
    for (const days of [0, -1, -2, 2]) {
      caseAt[days] = await authT.mutation(api.cases.create, {
        employerName: `Employer ${days}`,
        beneficiaryIdentifier: `Person ${days}`,
        positionTitle: "Engineer",
        caseStatus: "pwd",
        pwdExpirationDate: daysFromNowET(days),
        rfiEntries: [],
        rfeEntries: [],
      });
    }
    await finishScheduledFunctions(t);

    const reminders = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter(
      (r) => r.userId === userId && r.deadlineType === "pwd_expiration",
    );
    const dayOf = (days: number) => reminders.filter((r) => r.caseId === caseAt[days]).map((r) => r.daysUntilDeadline);
    expect(dayOf(0)).toEqual([0]);
    expect(dayOf(-1)).toEqual([-1]);
    expect(dayOf(-2)).toEqual([]);
    // Two days out is none of a month, a week or a day: no reminder.
    expect(dayOf(2)).toEqual([]);

    // Each goes once: a second run the same day finds the first run's notice and skips it.
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    await finishScheduledFunctions(t);
    const again = (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter(
      (r) => r.userId === userId && r.deadlineType === "pwd_expiration",
    );
    expect(again).toEqual([]);
  });

  it("a list an account already holds is kept: the old five days are still reminded at 14 and 3", async () => {
    const t = createTestContext();
    const userId = await t.run((ctx) => ctx.db.insert("users", { name: "Older", email: "older@example.com" }));
    await t.mutation(internal.users.ensureUserProfileInternal, { userId });
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique();
      await ctx.db.patch(profile!._id, { reminderDaysBefore: [1, 3, 7, 14, 30] });
      await ctx.db.insert("authAccounts", {
        userId,
        provider: "password",
        providerAccountId: "older@example.com",
        emailVerified: "older@example.com",
      });
    });
    const authT = t.withIdentity({ subject: userId, name: "Older" });
    for (const days of [14, 3]) {
      await authT.mutation(api.cases.create, {
        employerName: `Employer ${days}`,
        beneficiaryIdentifier: `Person ${days}`,
        positionTitle: "Engineer",
        caseStatus: "pwd",
        pwdExpirationDate: daysFromNowET(days),
        rfiEntries: [],
        rfeEntries: [],
      });
    }
    await finishScheduledFunctions(t);

    const reminders = await t.query(internal.scheduledJobs.getCasesNeedingReminders, {});
    const remindedDays = reminders
      .filter((r) => r.userId === userId && r.deadlineType === "pwd_expiration")
      .map((r) => r.daysUntilDeadline)
      .sort((a, b) => a - b);
    expect(remindedDays).toEqual([3, 14]);
  });
});
