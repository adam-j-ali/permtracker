import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { BUDGETS } from "../lib/alertBudgets";
import { CHECK_IN_PER_DAY } from "../lib/checkIn";
import { CHECK_IN_QUESTION } from "../lib/daySeven";

/**
 * The check-in note: about every 60 days to each active account, written around its own cases. Never within 60 days of
 * the day-7 note or the last check-in, only Tuesday to Thursday, never in a week the Monday summary carried news for the
 * person, never to an account nobody used in 60 days, never to an address that turned product updates off, and at most
 * 40 a day, each charged to its pool before it's scheduled.
 *
 * The runner schedules the send, and most of these read the scheduled job. The last runs the send through a stub of
 * Resend's SDK that keeps what it was handed.
 */

const sent = vi.hoisted(() => ({ mail: [] as { to: string[]; replyTo?: string; subject: string; html: string }[] }));
const updates = vi.hoisted(() => ({ off: false }));
vi.mock("../lib/productUpdates", () => ({ productUpdatesOff: async () => updates.off }));
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (m: { to: string[]; replyTo?: string; subject: string; html: string }) => {
        sent.mail.push(m);
        return { data: { id: "sent" }, error: null, headers: null };
      },
    };
  },
}));

/** Monday, September 28 2026, 11:00 AM Eastern: when the accounts are made. */
const MADE = Date.parse("2026-09-28T15:00:00Z");
/** The cron's hour (17:45 UTC) on a day in December. */
const at = (day: string) => Date.parse(`${day}T17:45:00Z`);
/** Signed in on Thursday, December 10. */
const RECENTLY = Date.parse("2026-12-10T15:00:00Z");

type Ctx = ReturnType<typeof createTestContext>;

interface AccountOpts {
  /** The day-7 note's day: October 5 unless said, so the check-in is owed from December 4; null for never sent. */
  daySevenAt?: number | null;
  lastActiveAt?: number;
  emailOn?: boolean;
  mondayNewsWeekOf?: string;
  cases?: Record<string, unknown>[];
}

/** An account made at MADE: its user row, its proved address, its profile and its cases. */
async function makeAccount(t: Ctx, name: string, opts: AccountOpts = {}): Promise<{ userId: Id<"users">; email: string }> {
  const email = `${name.toLowerCase().replace(/\s/g, ".")}@example.com`;
  vi.setSystemTime(MADE);
  const userId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", { name, email });
    await ctx.db.insert("authAccounts", { userId: id, provider: "password", providerAccountId: email, emailVerified: email });
    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId: id,
      userType: "individual",
      fullName: name,
      jobTitle: "Waiting on my own case",
      emailNotificationsEnabled: opts.emailOn ?? true,
      smsNotificationsEnabled: false,
      pushNotificationsEnabled: false,
      urgentDeadlineDays: 7,
      reminderDaysBefore: [1, 3, 7, 14, 30],
      emailDeadlineReminders: true,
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
      ...(opts.daySevenAt === null ? {} : { daySevenEmailSentAt: opts.daySevenAt ?? Date.parse("2026-10-05T15:30:00Z") }),
      lastActiveAt: opts.lastActiveAt ?? RECENTLY,
      ...(opts.mondayNewsWeekOf ? { mondayNewsWeekOf: opts.mondayNewsWeekOf } : {}),
      createdAt: now,
      updatedAt: now,
    });
    for (const extra of opts.cases ?? []) {
      await ctx.db.insert("cases", {
        userId: id,
        employerName: "",
        beneficiaryIdentifier: "",
        positionTitle: "",
        caseStatus: "pwd",
        progressStatus: "working",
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
        ...extra,
      } as never);
    }
    return id;
  });
  return { userId, email };
}

const ROAD_CASE = { ownRoad: true, caseStatus: "i140", i140FilingDate: "2026-11-02", i140ReceiptNumber: "IOE0000000034" };

/** Every check-in the runner scheduled, with its arguments, oldest first. */
const scheduledSends = (t: Ctx) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.name.includes("checkInEmail") && job.name.includes("send"))
      .map((job) => ({ ...(job.args[0] as { to: string; content: { body: Record<string, unknown> } }), at: job.scheduledTime })),
  );

const markerOf = (t: Ctx, userId: Id<"users">) =>
  t.run(async (ctx) => {
    const p = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    // undefined doesn't cross the test harness's boundary: it reads as null.
    return p?.lastCheckInAt ?? null;
  });

async function runOn(t: Ctx, day: string) {
  vi.setSystemTime(at(day));
  return await t.action(internal.checkInEmail.runCheckIns, {});
}

// The whole clock is faked, timers included, so a scheduled send waits in the table and never reaches Resend.
beforeEach(() => {
  // On, as once its Privacy Policy line is live; the switch's own test turns it off.
  vi.stubEnv("CHECK_IN_EMAIL", "on");
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("the check-in note", () => {
  it("goes 60 days after the day-7 note, only Tuesday to Thursday, and then not again for 60 days", async () => {
    // Arrange: one account owed from Friday December 4, one from Saturday December 19
    const t = createTestContext();
    const early = await makeAccount(t, "Early Person", { cases: [ROAD_CASE] });
    const later = await makeAccount(t, "Later Person", { daySevenAt: Date.parse("2026-10-20T15:30:00Z"), cases: [ROAD_CASE] });

    // Act + Assert: Monday sends nothing
    expect(await runOn(t, "2026-12-14")).toMatchObject({ scheduled: 0 });

    // Tuesday: the account owed since December 4, written around its road, and marked
    expect(await runOn(t, "2026-12-15")).toMatchObject({ scheduled: 1 });
    const [job] = await scheduledSends(t);
    expect(job!.to).toBe(early.email);
    expect(job!.content.body).toMatchObject({ kind: "road", step: "Now: I-140" });
    expect(await markerOf(t, early.userId)).toBe(at("2026-12-15"));
    expect(await markerOf(t, later.userId)).toBeNull();

    // Wednesday: never twice
    expect(await runOn(t, "2026-12-16")).toMatchObject({ scheduled: 0 });

    // The next Tuesday: the second account's turn, and still not the first's
    expect(await runOn(t, "2026-12-22")).toMatchObject({ scheduled: 1 });
    expect((await scheduledSends(t)).map((s) => s.to)).toEqual([early.email, later.email]);
  });

  it("waits for the one catch-up note an older waiting account is owed, so nobody gets both days apart", async () => {
    // Arrange: two waiting accounts made September 28, before the day-7 note existed, neither sent it
    vi.stubEnv("DAY_SEVEN_EMAIL", "on");
    const t = createTestContext();
    const owed = await makeAccount(t, "Owed Person", { daySevenAt: null, cases: [ROAD_CASE] });
    const checked = await makeAccount(t, "Checked Person", { daySevenAt: null, cases: [ROAD_CASE] });
    await t.run(async (ctx) => {
      const p = await ctx.db
        .query("userProfiles")
        .withIndex("by_user_id", (q) => q.eq("userId", checked.userId))
        .first();
      await ctx.db.patch(p!._id, { lastCheckInAt: Date.parse("2026-12-01T17:45:00Z") });
    });

    // Act + Assert: Tuesday's check-in skips the account the catch-up still owes
    expect(await runOn(t, "2026-12-15")).toMatchObject({ scheduled: 0 });
    expect(await markerOf(t, owed.userId)).toBeNull();

    // The catch-up reaches it, and skips the account that already had a check-in
    vi.setSystemTime(Date.parse("2026-12-15T17:00:00Z"));
    const claim = (userId: Id<"users">) =>
      t.mutation(internal.daySevenEmail.claimFor, { userId, today: "2026-12-15", delayMs: 0, catchUp: true });
    expect(await claim(owed.userId)).toBe("scheduled");
    expect(await claim(checked.userId)).toBe("skipped");

    // The day-7 note now counts as sent: the check-in waits its 60 days
    expect(await runOn(t, "2026-12-16")).toMatchObject({ scheduled: 0 });
    expect(await markerOf(t, owed.userId)).toBeNull();
  });

  it("waits a week when the Monday summary carried news for the person", async () => {
    // Arrange: a case updated this week, so Monday's summary carries it
    const t = createTestContext();
    const { email } = await makeAccount(t, "News Person", { cases: [{ ...ROAD_CASE }] });
    vi.setSystemTime(Date.parse("2026-12-14T14:00:00Z"));
    await t.run(async (ctx) => {
      const c = await ctx.db.query("cases").first();
      await ctx.db.patch(c!._id, { updatedAt: Date.now() });
    });

    // Act: Monday's summary runs, then Tuesday's check-ins
    vi.setSystemTime(Date.parse("2026-12-14T15:00:00Z"));
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const tuesday = await runOn(t, "2026-12-15");

    // Assert: nothing this week, the note the next
    expect(tuesday).toMatchObject({ scheduled: 0 });
    expect(await runOn(t, "2026-12-22")).toMatchObject({ scheduled: 1 });
    expect((await scheduledSends(t)).map((s) => s.to)).toEqual([email]);
  });

  it("skips an account nobody used in 60 days, unless a case alert reached it, and one with email off", async () => {
    // Arrange
    const t = createTestContext();
    const longAgo = Date.parse("2026-09-01T15:00:00Z");
    await makeAccount(t, "Quiet Person", { lastActiveAt: longAgo });
    const alerted = await makeAccount(t, "Alerted Person", { lastActiveAt: longAgo });
    await makeAccount(t, "Email Off", { emailOn: false });
    vi.setSystemTime(Date.parse("2026-12-05T12:00:00Z"));
    await t.run(async (ctx) => {
      await ctx.db.insert("notifications", {
        userId: alerted.userId,
        type: "status_change",
        title: "Your PERM was certified",
        message: "DOL certified your case.",
        priority: "high",
        isRead: false,
        emailSent: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });

    // Act
    const out = await runOn(t, "2026-12-15");

    // Assert
    expect(out).toMatchObject({ scheduled: 1 });
    expect((await scheduledSends(t)).map((s) => s.to)).toEqual([alerted.email]);
  });

  it("sends nothing while its switch is off, and marks no one", async () => {
    vi.stubEnv("CHECK_IN_EMAIL", "");
    const t = createTestContext();
    const { userId } = await makeAccount(t, "Switch Off");

    expect(await runOn(t, "2026-12-15")).toMatchObject({ scheduled: 0 });
    expect(await scheduledSends(t)).toEqual([]);
    expect(await markerOf(t, userId)).toBeNull();
  });

  it("sends at most 40 a day, each charged to its pool before it's scheduled, a few minutes apart", async () => {
    // Arrange: one more account owed than a day allows
    const t = createTestContext();
    for (let i = 0; i <= CHECK_IN_PER_DAY; i++) await makeAccount(t, `Person ${i}`);

    // Act
    const out = await runOn(t, "2026-12-15");

    // Assert
    expect(out).toMatchObject({ scheduled: CHECK_IN_PER_DAY });
    const jobs = await scheduledSends(t);
    expect(jobs).toHaveLength(CHECK_IN_PER_DAY);
    expect(jobs[jobs.length - 1]!.at - jobs[0]!.at).toBeGreaterThanOrEqual(60 * 60 * 1000);
    const charged = await t.run(async (ctx) =>
      (await ctx.db.query("rateLimits").collect()).filter((r) => r.key === `${BUDGETS.checkIn.key}:all`).length,
    );
    expect(charged).toBe(CHECK_IN_PER_DAY);
    // The one left over goes the next day
    expect(await runOn(t, "2026-12-16")).toMatchObject({ scheduled: 1 });
  });

  it("sends the check-in's words, replies to the support inbox, and skips an address that turned product updates off", async () => {
    // Arrange
    const t = createTestContext();
    const { email } = await makeAccount(t, "Jordan Lee", { cases: [ROAD_CASE] });
    await makeAccount(t, "Updates Off", { cases: [ROAD_CASE] });
    process.env.AUTH_RESEND_KEY = "re_test";
    sent.mail.length = 0;
    try {
      await runOn(t, "2026-12-15");

      // Act: the scheduled sends run, the second to an address with product updates off
      updates.off = false;
      const [first] = await scheduledSends(t);
      await t.action(internal.checkInEmail.send, { to: first!.to, content: first!.content as never });
      updates.off = true;
      await t.action(internal.checkInEmail.send, { to: "updates.off@example.com", content: first!.content as never });

      // Assert
      expect(sent.mail).toHaveLength(1);
      const [m] = sent.mail;
      expect(m!.to).toEqual([email]);
      expect(m!.replyTo).toBe("support@permtracker.app");
      expect(m!.subject).toBe("Checking in: where your green card stands");
      // React marks the seams between text pieces with empty comments; an apostrophe is an entity.
      const html = m!.html.replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");
      expect(html).toContain("Hi Jordan,");
      expect(html).toContain(CHECK_IN_QUESTION);
      expect(html).toContain("/settings?tab=notifications");
    } finally {
      updates.off = false;
      delete process.env.AUTH_RESEND_KEY;
    }
  });
});
