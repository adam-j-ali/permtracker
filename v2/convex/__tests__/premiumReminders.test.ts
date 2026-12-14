import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { BUDGETS } from "../lib/alertBudgets";

/**
 * The premium processing reminders: one email on the day USCIS must act on a premium I-140, one the day after when it
 * passed with nothing on the case, each once per case and period, only to an account whose email, deadline reminders
 * and I-140 switch are on, never for the sample or a closed case, and each charged to its pool before it's scheduled.
 *
 * A receipt of Monday November 23 2026 gives USCIS a last day of Tuesday December 15 (premiumClock.test.ts).
 */

const sent = vi.hoisted(() => ({ mail: [] as { to: string[]; subject: string; html: string }[] }));
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (m: { to: string[]; subject: string; html: string }) => {
        sent.mail.push(m);
        return { data: { id: "sent" }, error: null, headers: null };
      },
    };
  },
}));

type Ctx = ReturnType<typeof createTestContext>;

interface AccountOpts {
  jobTitle?: string;
  i140Switch?: boolean;
  case?: Record<string, unknown>;
}

const PREMIUM_CASE = {
  caseStatus: "i140",
  progressStatus: "filed",
  employerName: "Acme Corp",
  beneficiaryIdentifier: "A. Person",
  i140PremiumProcessing: true,
  i140FilingDate: "2026-11-20",
  i140ReceiptDate: "2026-11-23",
};

/** An account with one case. */
async function makeAccount(t: Ctx, name: string, opts: AccountOpts = {}): Promise<{ userId: Id<"users">; email: string; caseId: Id<"cases"> }> {
  const email = `${name.toLowerCase().replace(/\s/g, ".")}@example.com`;
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name, email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId,
      userType: "individual",
      fullName: name,
      jobTitle: opts.jobTitle ?? "Waiting on my own case",
      emailNotificationsEnabled: true,
      smsNotificationsEnabled: false,
      pushNotificationsEnabled: false,
      urgentDeadlineDays: 7,
      reminderDaysBefore: [1, 3, 7, 14, 30],
      emailDeadlineReminders: true,
      ...(opts.i140Switch === false ? { emailDeadlineReminderI140: false } : {}),
      emailStatusUpdates: false,
      emailRfeAlerts: true,
      quietHoursEnabled: false,
      timezone: "America/New_York",
      calendarSyncEnabled: false,
      calendarSyncPwd: false,
      calendarSyncEta9089: false,
      calendarSyncI140: false,
      calendarSyncRfe: false,
      calendarSyncRfi: false,
      calendarSyncRecruitment: false,
      calendarSyncFilingWindow: false,
      googleCalendarConnected: false,
      gmailConnected: false,
      casesSortBy: "updatedAt",
      casesSortOrder: "desc",
      casesPerPage: 12,
      dismissedDeadlines: [],
      darkModeEnabled: false,
      autoDeadlineEnforcementEnabled: false,
      createdAt: now,
      updatedAt: now,
    });
    const caseId = await ctx.db.insert("cases", {
      userId,
      positionTitle: "Engineer",
      rfiEntries: [],
      rfeEntries: [],
      notes: [],
      isProfessionalOccupation: false,
      isFavorite: false,
      priorityLevel: "normal",
      tags: [],
      calendarSyncEnabled: false,
      documents: [],
      recruitmentApplicantsCount: 0,
      additionalRecruitmentMethods: [],
      createdAt: now,
      updatedAt: now,
      ...PREMIUM_CASE,
      ...opts.case,
    } as never);
    return { userId, email, caseId };
  });
}

const scheduledSends = (t: Ctx) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.name.includes("premiumReminders") && job.name.includes("send"))
      .map((job) => job.args[0] as { to: string; content: { kind: string; deadline: string; petition: string } }),
  );

async function runOn(t: Ctx, day: string) {
  vi.setSystemTime(Date.parse(`${day}T13:00:00Z`));
  return await t.action(internal.premiumReminders.runPremiumReminders, {});
}

beforeEach(() => {
  vi.stubEnv("PREMIUM_REMINDER_EMAIL", "on");
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-11-24T15:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("the premium processing reminders", () => {
  it("remind on USCIS's last day and the day after it passed, each once", async () => {
    // Arrange
    const t = createTestContext();
    const { email, caseId } = await makeAccount(t, "Jordan Lee");

    // Act + Assert: the day before, nothing
    expect(await runOn(t, "2026-12-14")).toMatchObject({ scheduled: 0 });

    // The day itself: one, and a second run that day sends nothing more
    expect(await runOn(t, "2026-12-15")).toMatchObject({ scheduled: 1 });
    expect(await runOn(t, "2026-12-15")).toMatchObject({ scheduled: 0 });

    // The day after, with nothing on the case: the refund, once
    expect(await runOn(t, "2026-12-16")).toMatchObject({ scheduled: 1 });
    expect(await runOn(t, "2026-12-17")).toMatchObject({ scheduled: 0 });

    const jobs = await scheduledSends(t);
    expect(jobs.map((j) => [j.to, j.content.kind, j.content.deadline, j.content.petition])).toEqual([
      [email, "due", "2026-12-15", "your I-140"],
      [email, "owed", "2026-12-15", "your I-140"],
    ]);
    const marked = await t.run(async (ctx) => (await ctx.db.get(caseId))?.premiumRemindersSent);
    expect(marked).toEqual({ due: "2026-12-15", owed: "2026-12-15" });
    const charged = await t.run(async (ctx) =>
      (await ctx.db.query("rateLimits").collect()).filter((r) => r.key === `${BUDGETS.premiumReminder.key}:all`).length,
    );
    expect(charged).toBe(2);
  });

  it("names a case manager's case, and skips the I-140 switch turned off, the sample, a closed case and a decided one", async () => {
    // Arrange
    const t = createTestContext();
    const manager = await makeAccount(t, "Priya Manager", { jobTitle: "Immigration Attorney" });
    await makeAccount(t, "Switch Off", { i140Switch: false });
    await makeAccount(t, "Sample Only", { case: { isSample: true } });
    await makeAccount(t, "Closed Case", { case: { caseStatus: "closed" } });
    await makeAccount(t, "Decided Case", { case: { i140ApprovalDate: "2026-12-10" } });

    // Act
    await runOn(t, "2026-12-15");

    // Assert
    const jobs = await scheduledSends(t);
    expect(jobs.map((j) => [j.to, j.content.petition])).toEqual([[manager.email, "the I-140 for A. Person at Acme Corp"]]);
  });

  it("sends nothing while its switch is off", async () => {
    vi.stubEnv("PREMIUM_REMINDER_EMAIL", "");
    const t = createTestContext();
    await makeAccount(t, "Switch Env Off");

    expect(await runOn(t, "2026-12-15")).toMatchObject({ scheduled: 0 });
    expect(await scheduledSends(t)).toEqual([]);
  });

  it("sends from the site's address with the day, and its way out to Settings", async () => {
    // Arrange
    const t = createTestContext();
    const { email } = await makeAccount(t, "Sam Ortiz");
    process.env.AUTH_RESEND_KEY = "re_test";
    sent.mail.length = 0;
    try {
      await runOn(t, "2026-12-15");

      // Act: the scheduled send runs
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      // Assert
      expect(sent.mail).toHaveLength(1);
      const [m] = sent.mail;
      expect(m!.to).toEqual([email]);
      expect(m!.subject).toBe("Premium processing: USCIS acts on your I-140 by today");
      const html = m!.html.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");
      expect(html).toContain("Tuesday, December 15");
      expect(html).toContain("/settings?tab=notifications");
    } finally {
      delete process.env.AUTH_RESEND_KEY;
    }
  });
});
