/**
 * One email on a Monday. The day's deadline reminders run an hour before the weekly case summary, so someone with a
 * reminder that Monday had two emails. The summary carries the reminders now, first, and the reminders' own email goes
 * only when the summary doesn't: a reminder is never lost to a summary that was skipped, failed or was switched off.
 *
 * Resend is a stub: what it was handed is kept, and it can be told to fail.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";

const resend = vi.hoisted(() => ({ mail: [] as { to: string[]; subject: string; html: string }[], failWeekly: false }));
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (m: { to: string[]; subject: string; html: string }) => {
        if (resend.failWeekly && /week/i.test(m.subject)) return { data: null, error: { name: "validation_error", message: "no", statusCode: 422 }, headers: null };
        resend.mail.push(m);
        return { data: { id: "sent" }, error: null, headers: null };
      },
    };
  },
}));

const ENV = { AUTH_RESEND_KEY: "re_test", UNSUBSCRIBE_SECRET: "test-secret", EMAIL_DAILY_LIMIT: "1600", BLOCKED_EMAILS: "blocked@example.com" };
beforeAll(() => {
  for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v);
});
afterAll(() => {
  vi.unstubAllEnvs();
});

const REMINDERS_AT = Date.parse("2026-12-14T14:00:00Z");
const HOUR = 60 * 60 * 1000;
const EMAIL = "owner@example.com";
type Ctx = ReturnType<typeof createTestContext>;

/** An H-1B whose request for evidence is due seven days on, and another due in thirty: past the summary's two weeks. */
async function account(t: Ctx, opts: { weekly?: boolean; userType?: "individual" | "beneficiary" } = {}): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const userId = await ctx.db.insert("users", { name: "Jordan Lee", email: EMAIL });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: EMAIL, emailVerified: EMAIL });
    await ctx.db.insert("userProfiles", {
      userId, userType: "individual", fullName: "Jordan Lee", jobTitle: "Immigration Attorney",
      emailNotificationsEnabled: true, smsNotificationsEnabled: false, pushNotificationsEnabled: false,
      urgentDeadlineDays: 7, reminderDaysBefore: [1, 7, 30], emailDeadlineReminders: true, emailStatusUpdates: false,
      emailRfeAlerts: true, emailWeeklyDigest: opts.weekly ?? true, quietHoursEnabled: false, timezone: "America/New_York",
      calendarSyncEnabled: false, calendarSyncPwd: false, calendarSyncEta9089: false, calendarSyncI140: false,
      calendarSyncRfe: false, calendarSyncRfi: false, calendarSyncRecruitment: false, calendarSyncFilingWindow: false,
      googleCalendarConnected: false, gmailConnected: false, casesSortBy: "updatedAt", casesSortOrder: "desc",
      casesPerPage: 12, dismissedDeadlines: [], darkModeEnabled: false, autoDeadlineEnforcementEnabled: false,
      createdAt: now, updatedAt: now,
    });
    for (const [employerName, due] of [["Soon Corp", "2026-12-21"], ["Later Corp", "2027-01-13"]] as const) {
      await ctx.db.insert("cases", {
        userId, employerName, beneficiaryIdentifier: "A. Person", positionTitle: "Engineer", caseType: "h1b",
        caseStatus: "pwd", progressStatus: "working", h1bFilingDate: "2026-10-01",
        rfiEntries: [], rfeEntries: [{ id: "r1", form: "I-129", receivedDate: "2026-11-02", responseDueDate: due, createdAt: 1 }],
        notes: [], isProfessionalOccupation: false, isFavorite: false, priorityLevel: "normal", tags: [],
        calendarSyncEnabled: false, documents: [], recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [],
        createdAt: now, updatedAt: now,
      } as never);
    }
    return userId;
  });
}

/** Run what's scheduled up to `ms` from now, a step at a time so the jobs in between finish. */
async function pass(t: Ctx, ms: number) {
  for (let left = ms; left > 0; left -= 60_000 * 5) {
    vi.advanceTimersByTime(60_000 * 5);
    await t.finishInProgressScheduledFunctions();
  }
}

const reminderMail = () => resend.mail.filter((m) => /need.* your attention$/.test(m.subject));
const weeklyMail = () => resend.mail.filter((m) => /week/i.test(m.subject));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(REMINDERS_AT);
  resend.mail.length = 0;
  resend.failWeekly = false;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a Monday with reminders due", () => {
  it("sends one email: the summary, its subject and first section the reminders, and their own email never goes", async () => {
    const t = createTestContext();
    await account(t);
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    // In the app at once, as on any other day.
    expect(await t.run(async (ctx) => (await ctx.db.query("notifications").collect()).length)).toBe(2);
    await pass(t, HOUR);
    expect(resend.mail).toHaveLength(0);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    await pass(t, 5 * HOUR);

    expect(resend.mail).toHaveLength(1);
    const { subject, html } = resend.mail[0]!;
    expect(subject).toBe("2 PERM deadlines need your attention, and your weekly case summary");
    expect(html.indexOf("Your reminders today (2)")).toBeGreaterThan(-1);
    expect(html.indexOf("Your reminders today (2)")).toBeLessThan(html.indexOf("Active cases"));
    // The thirty-day reminder is past the summary's two weeks: it's in the email only because the reminders are.
    expect(html).toContain("Later Corp");
    // A reminder isn't repeated in the lists under it.
    expect(html.match(/Soon Corp/g)!.length).toBe(html.split("Recent activity")[1]!.match(/Soon Corp/g)!.length + 1);
  });

  it("sends the reminders on their own when the summary never comes", async () => {
    const t = createTestContext();
    await account(t);
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    await pass(t, 3 * HOUR);
    expect(resend.mail).toHaveLength(1);
    expect(reminderMail()).toHaveLength(1);
  });

  it("sends the reminders on their own when the summary couldn't be sent", async () => {
    const t = createTestContext();
    await account(t);
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    await pass(t, HOUR);
    resend.failWeekly = true;
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    await pass(t, 3 * HOUR);
    expect(weeklyMail()).toHaveLength(0);
    expect(reminderMail()).toHaveLength(1);
  });

  it("sends the reminders on their own when they turn the summary off in between", async () => {
    const t = createTestContext();
    const userId = await account(t);
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    await pass(t, HOUR);
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).first();
      await ctx.db.patch(profile!._id, { emailWeeklyDigest: false });
    });
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    await pass(t, 3 * HOUR);
    expect(weeklyMail()).toHaveLength(0);
    expect(reminderMail()).toHaveLength(1);
  });

  it("doesn't carry last Monday's reminders into a summary with none of its own", async () => {
    const t = createTestContext();
    await account(t);
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    await pass(t, 3 * HOUR);
    resend.mail.length = 0;
    vi.setSystemTime(REMINDERS_AT + 7 * 24 * HOUR + HOUR);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    await pass(t, HOUR);
    expect(resend.mail).toHaveLength(1);
    expect(resend.mail[0]!.html).not.toContain("Your reminders today");
  });
});

describe("when the reminders go at once", () => {
  it.each([
    ["on a Tuesday", { at: REMINDERS_AT - 6 * 24 * HOUR + 24 * HOUR * 7, weekly: true }],
    ["on a Monday to someone who doesn't take the summary", { at: REMINDERS_AT, weekly: false }],
    ["on a Monday after the summary's hour", { at: REMINDERS_AT + 2 * HOUR, weekly: true }],
  ])("%s", async (name, { at, weekly }) => {
    vi.setSystemTime(at);
    const t = createTestContext();
    const userId = await account(t, { weekly });
    if (name.includes("Tuesday")) {
      // Due seven days after that Tuesday.
      await t.run(async (ctx) => {
        for (const c of await ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", userId)).collect()) {
          await ctx.db.patch(c._id, { rfeEntries: [{ ...c.rfeEntries![0]!, responseDueDate: "2026-12-22" }] });
        }
      });
    }
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    await pass(t, 10 * 60_000);
    expect(reminderMail()).toHaveLength(1);
  });
});
