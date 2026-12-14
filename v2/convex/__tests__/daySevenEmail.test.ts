import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { BUDGETS } from "../lib/alertBudgets";

/**
 * The day-7 email: once to each account, on the Eastern day a week after it was made, written around its own case.
 * Never on day 6 or day 8, never twice, never to an account holding only the onboarding sample, never to one that
 * switched email off, and never a backlog (an account made a month ago gets nothing the day this first runs).
 *
 * The runner schedules the send, and most of these read the scheduled job and its words. The last runs the send
 * through a stub of Resend's SDK that keeps what it was handed.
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

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Monday, December 7 2026, 10:00 AM Eastern (15:00 UTC): when the account is made. */
const SIGNED_UP = Date.parse("2026-12-07T15:00:00Z");
/** The cron's hour on a given day after sign-up: 10:30 AM Eastern. */
const runDay = (n: number) => SIGNED_UP + n * DAY + HOUR / 2;

type Ctx = ReturnType<typeof createTestContext>;

interface AccountOpts {
  jobTitle?: string;
  emailOn?: boolean;
  verified?: boolean;
  /** The account's cases, inserted after it's made. */
  cases?: Record<string, unknown>[];
}

/** An account made at the clock's current time: the user row, its proved address, and its profile. */
async function makeAccount(t: Ctx, name: string, opts: AccountOpts = {}): Promise<{ userId: Id<"users">; email: string }> {
  const email = `${name.toLowerCase().replace(/\s/g, ".")}@example.com`;
  const userId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", { name, email });
    await ctx.db.insert("authAccounts", {
      userId: id,
      provider: "password",
      providerAccountId: email,
      ...(opts.verified === false ? {} : { emailVerified: email }),
    });
    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId: id,
      userType: "individual",
      fullName: name,
      jobTitle: opts.jobTitle ?? "Waiting on my own case",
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

/** Every day-7 send the runner scheduled, with its arguments. */
const scheduledSends = (t: Ctx) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.name.includes("daySevenEmail") && job.name.includes("send"))
      .map((job) => job.args[0] as { to: string; content: { side: string; body: Record<string, unknown> } }),
  );

const markerOf = (t: Ctx, userId: Id<"users">) =>
  t.run(async (ctx) => {
    const p = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    // undefined doesn't cross the test harness's boundary: it reads as null.
    return p?.daySevenEmailSentAt ?? null;
  });

async function runOn(t: Ctx, day: number) {
  vi.setSystemTime(runDay(day));
  return await t.action(internal.daySevenEmail.runDaySevenCheck, {});
}

// The whole clock is faked, timers included, so a scheduled send waits in the table and never reaches Resend.
beforeEach(() => {
  // On, as once its Privacy Policy line is live; the switch's own test turns it off.
  vi.stubEnv("DAY_SEVEN_EMAIL", "on");
  vi.useFakeTimers();
  vi.setSystemTime(SIGNED_UP);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("the day-7 email", () => {
  it("goes once, on the seventh day, and never on the sixth or the eighth", async () => {
    // Arrange: a waiting account with its own road, made on Monday December 7
    const t = createTestContext();
    const { userId, email } = await makeAccount(t, "Road Person", {
      cases: [{ ownRoad: true, caseStatus: "i140", i140FilingDate: "2026-11-02", i140ReceiptNumber: "IOE0000000034" }],
    });

    // Act + Assert: day 6 sends nothing
    expect(await runOn(t, 6)).toMatchObject({ scheduled: 0 });
    expect(await scheduledSends(t)).toEqual([]);
    expect(await markerOf(t, userId)).toBeNull();

    // Day 7 sends one, written around the road, and marks the account
    expect(await runOn(t, 7)).toMatchObject({ scheduled: 1 });
    const [job] = await scheduledSends(t);
    expect(job!.to).toBe(email);
    expect(job!.content.side).toBe("waiting");
    expect(job!.content.body).toMatchObject({ kind: "road", title: "Your green card", step: "Now: I-140" });
    expect(await markerOf(t, userId)).toBeTypeOf("number");

    // A second run the same day, and the next day, send nothing more
    expect(await runOn(t, 7)).toMatchObject({ scheduled: 0 });
    expect(await runOn(t, 8)).toMatchObject({ scheduled: 0 });
    expect(await scheduledSends(t)).toHaveLength(1);
  });

  it("gives an account holding only the onboarding sample the version that invites adding a case", async () => {
    const t = createTestContext();
    await makeAccount(t, "Sample Only", {
      jobTitle: "Immigration Attorney",
      cases: [{ isSample: true, caseStatus: "recruitment", employerName: "Acme Technology Inc." }],
    });

    expect(await runOn(t, 7)).toMatchObject({ scheduled: 1 });
    const [job] = await scheduledSends(t);
    expect(job!.content).toMatchObject({ side: "managing", body: { kind: "none" } });
  });

  it("sends nothing while its switch is off, and marks no one", async () => {
    vi.stubEnv("DAY_SEVEN_EMAIL", "");
    const t = createTestContext();
    const { userId } = await makeAccount(t, "Switch Off", { jobTitle: "Paralegal" });

    expect(await runOn(t, 7)).toMatchObject({ scheduled: 0 });
    expect(await scheduledSends(t)).toEqual([]);
    expect(await markerOf(t, userId)).toBeNull();
  });

  it("gives an account with no case the short version, in its own side's words", async () => {
    const t = createTestContext();
    await makeAccount(t, "No Case Manager", { jobTitle: "Paralegal" });

    expect(await runOn(t, 7)).toMatchObject({ scheduled: 1 });
    const [job] = await scheduledSends(t);
    expect(job!.content).toMatchObject({ side: "managing", body: { kind: "none" } });
  });

  it("writes a case manager's around their cases, never counting the sample", async () => {
    const t = createTestContext();
    await makeAccount(t, "Firm Person", {
      jobTitle: "Immigration Attorney",
      cases: [
        { isSample: true, caseStatus: "recruitment" },
        { caseStatus: "eta9089", eta9089FilingDate: "2026-10-01", caseNumber: "G-100-26274-123456", employerName: "Acme Corp" },
      ],
    });

    await runOn(t, 7);
    const [job] = await scheduledSends(t);
    expect(job!.content).toMatchObject({ side: "managing", body: { kind: "cases", count: 1 } });
  });

  it("respects the email switch and an unproved address", async () => {
    const t = createTestContext();
    await makeAccount(t, "Email Off", { emailOn: false });
    await makeAccount(t, "Not Proved", { verified: false });

    expect(await runOn(t, 7)).toMatchObject({ scheduled: 0 });
    expect(await scheduledSends(t)).toEqual([]);
  });

  it("never sends a backlog: an account made a month before the first run gets nothing", async () => {
    // Arrange: made 30 days before the run, its seventh day long past
    const t = createTestContext();
    vi.setSystemTime(SIGNED_UP - 23 * DAY);
    await makeAccount(t, "Old Account");

    // Act
    const out = await runOn(t, 7);

    // Assert
    expect(out).toMatchObject({ scheduled: 0 });
    expect(await scheduledSends(t)).toEqual([]);
  });

  it("charges its daily pool before scheduling, and a spent pool sends nothing and leaves the account unmarked", async () => {
    // Arrange: the pool already spent today
    const t = createTestContext();
    const { userId } = await makeAccount(t, "Pool Spent");
    vi.setSystemTime(runDay(7));
    await t.run(async (ctx) => {
      for (let i = 0; i < BUDGETS.daySeven.limit; i++) {
        await ctx.db.insert("rateLimits", { key: `${BUDGETS.daySeven.key}:all`, identifier: "all", action: BUDGETS.daySeven.key, timestamp: Date.now() - i });
      }
    });

    // Act
    const out = await runOn(t, 7);

    // Assert
    expect(out).toMatchObject({ scheduled: 0, refused: 1 });
    expect(await scheduledSends(t)).toEqual([]);
    expect(await markerOf(t, userId)).toBeNull();
  });

  it("sends nothing to an address that turned product updates off", async () => {
    // Arrange
    const t = createTestContext();
    await makeAccount(t, "Sam Ortiz", {
      cases: [{ ownRoad: true, caseStatus: "i140", i140FilingDate: "2026-11-02", i140ReceiptNumber: "IOE0000000035" }],
    });
    process.env.AUTH_RESEND_KEY = "re_test";
    sent.mail.length = 0;
    updates.off = true;
    try {
      // Act
      await runOn(t, 7);
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      // Assert
      expect(sent.mail).toHaveLength(0);
    } finally {
      updates.off = false;
      delete process.env.AUTH_RESEND_KEY;
    }
  });

  it("sends from the site's address, replies to the support inbox, counts in the day's ledger, and asks its question", async () => {
    // Arrange
    const t = createTestContext();
    const { email } = await makeAccount(t, "Jordan Lee", {
      cases: [{ ownRoad: true, caseStatus: "i140", i140FilingDate: "2026-11-02", i140ReceiptNumber: "IOE0000000034" }],
    });
    process.env.AUTH_RESEND_KEY = "re_test";
    sent.mail.length = 0;
    try {
      await runOn(t, 7);

      // Act: the scheduled send runs
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      // Assert
      expect(sent.mail).toHaveLength(1);
      const [m] = sent.mail;
      expect(m!.to).toEqual([email]);
      expect(m!.replyTo).toBe("support@permtracker.app");
      expect(m!.subject).toBe("A week in: where your green card stands");
      // React marks the seams between text pieces with empty comments.
      const html = m!.html.replace(/<!-- -->/g, "");
      expect(html).toContain("Hi Jordan,");
      expect(html).toContain("How is PERM Tracker working for you so far, and what would you like it to do?");
      const counted = await t.run(async (ctx) => (await ctx.db.query("emailDays").collect()).reduce((n, d) => n + d.sent, 0));
      expect(counted).toBe(1);
    } finally {
      delete process.env.AUTH_RESEND_KEY;
    }
  });

  it("charges one attempt against the pool for each email it schedules", async () => {
    const t = createTestContext();
    await makeAccount(t, "Charged");

    await runOn(t, 7);

    const charged = await t.run(async (ctx) =>
      (await ctx.db.query("rateLimits").collect()).filter((r) => r.key === `${BUDGETS.daySeven.key}:all`).length,
    );
    expect(charged).toBe(1);
  });
});

describe("the one catch-up note to waiting accounts made before the day-7 email existed", () => {
  it("goes once to a waiting account made before Dec 7, never to a case manager, a newer account, or on a Monday", async () => {
    vi.setSystemTime(Date.parse("2026-11-20T15:00:00Z"));
    const t = createTestContext();
    const waiting = await makeAccount(t, "Early Waiter", { cases: [{ ownRoad: true, caseStatus: "i485", i485FilingDate: "2026-06-01" }] });
    await makeAccount(t, "Early Manager", { jobTitle: "Immigration Attorney", cases: [{ caseStatus: "pwd" }] });
    vi.setSystemTime(Date.parse("2026-12-08T15:00:00Z"));
    await makeAccount(t, "New Waiter", { cases: [{ ownRoad: true, caseStatus: "i485", i485FilingDate: "2026-06-01" }] });

    // Monday Dec 14, the Monday summary's day: nothing.
    vi.setSystemTime(Date.parse("2026-12-14T16:15:00Z"));
    await t.action(internal.daySevenEmail.runDaySevenCatchUp, {});
    expect(await scheduledSends(t)).toHaveLength(0);

    // Tuesday: the waiting account made before Dec 7, and only it.
    vi.setSystemTime(Date.parse("2026-12-15T16:15:00Z"));
    await t.action(internal.daySevenEmail.runDaySevenCatchUp, {});
    expect((await scheduledSends(t)).map((s) => s.to)).toEqual([waiting.email]);

    // Wednesday: never twice.
    vi.setSystemTime(Date.parse("2026-12-16T16:15:00Z"));
    await t.action(internal.daySevenEmail.runDaySevenCatchUp, {});
    expect(await scheduledSends(t)).toHaveLength(1);
  });

  it("sends nothing while the switch is off", async () => {
    vi.setSystemTime(Date.parse("2026-11-20T15:00:00Z"));
    const t = createTestContext();
    await makeAccount(t, "Early Waiter", { cases: [{ ownRoad: true, caseStatus: "i485", i485FilingDate: "2026-06-01" }] });
    vi.stubEnv("DAY_SEVEN_EMAIL", "");
    vi.setSystemTime(Date.parse("2026-12-15T16:15:00Z"));
    await t.action(internal.daySevenEmail.runDaySevenCatchUp, {});
    expect(await scheduledSends(t)).toHaveLength(0);
  });
});
