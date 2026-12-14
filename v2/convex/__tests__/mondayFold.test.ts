import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { DigestData } from "../lib/newsletterCompose";

/**
 * One Monday email per person. An account holder who also takes the weekly digest gets that week's issue inside their
 * Monday case summary, after their cases, and isn't sent it again on Tuesday. Everyone else keeps the Tuesday email:
 * a subscriber with no account, and an account holder whose Monday summary didn't go that week. The issue is built
 * once, on Monday morning, and both emails carry that one issue, so a section that's news once (a bulletin's moves,
 * USCIS's quarter) reaches every reader exactly once whichever email carries it.
 *
 * Resend is a stub here: what it was handed is kept, so the Monday email's words can be read.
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

const ENV = { AUTH_RESEND_KEY: "re_test", NEWSLETTER_ENABLED: "1", UNSUBSCRIBE_SECRET: "test-secret", EMAIL_DAILY_LIMIT: "1600" } as const;
const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
beforeAll(() => {
  Object.assign(process.env, ENV);
});
afterAll(() => {
  for (const [k, v] of Object.entries(before)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

/** Monday, December 14 2026, 15:00 UTC: the Monday summary's hour. The issue was built at 14:00. */
const MONDAY = Date.parse("2026-12-14T15:00:00Z");
const WEEK_OF = "2026-12-14";
const DAY = 24 * 60 * 60 * 1000;

const ISSUE: DigestData = {
  weekOf: WEEK_OF,
  dolAsOf: "2026-12-01",
  frontierMonth: "2025-12",
  averageDays: 471,
  pendingCases: 96210,
  bulletinMonth: "2027-01",
  bulletinMoves: { advanced: 6, held: 22, retrogressed: 2, total: 30 },
  bulletinRepeat: false,
  notices: [],
  ruleMoves: [
    {
      rin: "1205-AC00",
      kind: "oira-received",
      date: "2026-12-09",
      sentence: "OIRA received the PERM modernization rule for review on December 9.",
      url: "https://www.reginfo.gov/public/do/eAgendaViewRule?RIN=1205-AC00",
    },
  ],
};

type Ctx = ReturnType<typeof createTestContext>;

async function storeIssue(t: Ctx, status: "preview" | "skipped" | "sent" = "preview", weekOf = WEEK_OF) {
  await t.run(async (ctx) => {
    await ctx.db.insert("newsletterIssues", {
      weekOf,
      data: JSON.stringify({ ...ISSUE, weekOf }),
      subject: "DOL at Dec 2025 · week of Dec 14",
      text: "",
      html: "",
      builtAt: Date.now() - 60 * 60 * 1000,
      status,
      sentCount: 0,
    });
  });
}

async function subscribe(t: Ctx, email: string, opts: { confirmed?: boolean; unsubscribed?: boolean } = {}) {
  await t.run(async (ctx) => {
    await ctx.db.insert("newsletterSubscribers", {
      email,
      createdAt: Date.now() - 30 * DAY,
      ...(opts.confirmed === false ? {} : { confirmedAt: Date.now() - 29 * DAY }),
      ...(opts.unsubscribed ? { unsubscribedAt: Date.now() - DAY } : {}),
    });
  });
}

/** A verified account with the weekly summary on and one live case updated this week, so its summary goes. */
async function account(t: Ctx, name: string, opts: { summaryOn?: boolean; caseNumber?: string } = {}): Promise<{ userId: Id<"users">; email: string }> {
  const email = `${name.toLowerCase().replace(/\s/g, ".")}@example.com`;
  const userId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", { name, email });
    await ctx.db.insert("authAccounts", { userId: id, provider: "password", providerAccountId: email, emailVerified: email });
    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId: id,
      userType: "individual",
      fullName: name,
      jobTitle: "Immigration Attorney",
      emailNotificationsEnabled: true,
      smsNotificationsEnabled: false,
      pushNotificationsEnabled: false,
      urgentDeadlineDays: 7,
      reminderDaysBefore: [1, 3, 7, 14, 30],
      emailDeadlineReminders: true,
      emailStatusUpdates: false,
      emailRfeAlerts: true,
      emailWeeklyDigest: opts.summaryOn ?? true,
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
    await ctx.db.insert("cases", {
      userId: id,
      employerName: "Acme Corp",
      beneficiaryIdentifier: "A. Person",
      positionTitle: "Engineer",
      caseStatus: "eta9089",
      progressStatus: "filed",
      eta9089FilingDate: "2026-10-01",
      ...(opts.caseNumber ? { caseNumber: opts.caseNumber } : {}),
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
    } as never);
    return id;
  });
  return { userId, email };
}

/** The Monday summaries the cron scheduled, with their arguments. */
const mondayJobs = (t: Ctx) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.name.includes("sendWeeklyDigestEmail"))
      .map((job) => job.args[0] as { to: string; fold?: { weekOf: string; watchedCase: unknown } }),
  );

const foldedWeekOf = (t: Ctx, email: string) =>
  t.run(async (ctx) => {
    const row = await ctx.db
      .query("newsletterSubscribers")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    return row?.foldedWeekOf ?? null;
  });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(MONDAY);
  sent.mail.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the Monday summary folds in the week's digest", () => {
  it("folds this week's issue into the summary of an account holder who takes the digest", async () => {
    // Arrange
    const t = createTestContext();
    await storeIssue(t);
    const { email } = await account(t, "Folded Person");
    await subscribe(t, email);

    // Act
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});

    // Assert
    const [job] = await mondayJobs(t);
    expect(job!.to).toBe(email);
    expect(job!.fold).toEqual({ weekOf: WEEK_OF, watchedCase: null });
  });

  it("folds nothing for an account holder who doesn't take the digest, or stopped it, or never confirmed it", async () => {
    const t = createTestContext();
    await storeIssue(t);
    await account(t, "Not Subscribed");
    const { email: stopped } = await account(t, "Stopped");
    await subscribe(t, stopped, { unsubscribed: true });
    const { email: unconfirmed } = await account(t, "Unconfirmed");
    await subscribe(t, unconfirmed, { confirmed: false });

    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});

    const jobs = await mondayJobs(t);
    expect(jobs).toHaveLength(3);
    for (const job of jobs) expect(job.fold).toBeUndefined();
  });

  it("folds nothing when the issue won't go on Tuesday: sending off, a week with nothing new, or no issue this week", async () => {
    for (const setup of [
      async (t: Ctx) => {
        await storeIssue(t);
        process.env.NEWSLETTER_ENABLED = "0";
      },
      async (t: Ctx) => storeIssue(t, "skipped"),
      async (t: Ctx) => storeIssue(t, "preview", "2026-12-07"),
    ]) {
      const t = createTestContext();
      await setup(t);
      const { email } = await account(t, "Reader");
      await subscribe(t, email);

      await t.action(internal.scheduledJobs.sendWeeklyDigest, {});

      const [job] = await mondayJobs(t);
      expect(job!.fold).toBeUndefined();
      process.env.NEWSLETTER_ENABLED = "1";
    }
  });

  it("opens the folded part with the case they watch, unless it's one of their saved cases", async () => {
    const t = createTestContext();
    await storeIssue(t);
    const { email: watcher } = await account(t, "Watcher");
    await subscribe(t, watcher);
    const { email: saver } = await account(t, "Saver", { caseNumber: "G-100-26274-123456" });
    await subscribe(t, saver);
    await t.run(async (ctx) => {
      for (const email of [watcher, saver]) {
        await ctx.db.insert("caseStatusAlerts", {
          email,
          caseNumber: "G-100-26274-123456",
          confirmedAt: Date.now() - 20 * DAY,
          createdAt: Date.now() - 21 * DAY,
          lastSeenStatus: "ANALYST REVIEW",
        } as never);
      }
    });

    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});

    const jobs = await mondayJobs(t);
    const byTo = Object.fromEntries(jobs.map((j) => [j.to, j.fold]));
    expect(byTo[watcher]).toEqual({
      weekOf: WEEK_OF,
      watchedCase: {
        caseNumber: "G-100-26274-123456",
        status: "ANALYST REVIEW",
        url: "https://permtracker.app/perm-case-status?case=G-100-26274-123456",
      },
    });
    expect(byTo[saver]).toEqual({ weekOf: WEEK_OF, watchedCase: null });
  });

  it("sends the summary with the week after the cases, and marks the subscriber so Tuesday skips them", async () => {
    // Arrange
    const t = createTestContext();
    await storeIssue(t);
    const { email } = await account(t, "Sent Person");
    await subscribe(t, email);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});

    // Act: the scheduled Monday email runs
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    // Assert
    expect(sent.mail).toHaveLength(1);
    const html = sent.mail[0]!.html;
    expect(html).toContain("The week in PERM and the visa bulletin");
    expect(html).toContain("OIRA received the PERM modernization rule for review on December 9.");
    expect(html).toContain("Analyst review is deciding cases filed in");
    expect(html.indexOf("Acme Corp")).toBeLessThan(html.indexOf("The week in PERM and the visa bulletin"));
    expect(html).not.toContain("/prefs?token=");
    expect(await foldedWeekOf(t, email)).toBe(WEEK_OF);
  });
});

describe("Tuesday keeps the digest for everyone the Monday summary didn't carry it to", () => {
  it("skips only the subscribers whose Monday summary carried this issue", async () => {
    // Arrange: one folded on Monday, one without an account, one whose summary is off
    const t = createTestContext();
    await storeIssue(t);
    const { email: folded } = await account(t, "Folded");
    await subscribe(t, folded);
    await subscribe(t, "no.account@example.com");
    const { email: summaryOff } = await account(t, "Summary Off", { summaryOn: false });
    await subscribe(t, summaryOff);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    // Act
    const tuesday = await t.query(internal.newsletter.confirmedAfter, { limit: 50, weekOf: WEEK_OF });

    // Assert
    expect(tuesday.sort()).toEqual(["no.account@example.com", summaryOff].sort());
    // A later week's issue goes to all three again.
    expect((await t.query(internal.newsletter.confirmedAfter, { limit: 50, weekOf: "2026-12-21" })).sort()).toEqual(
      [folded, "no.account@example.com", summaryOff].sort(),
    );
  });

  it("sends Tuesday's batch for the issue built on Monday", async () => {
    const t = createTestContext();
    await storeIssue(t);
    vi.setSystemTime(Date.parse("2026-12-15T13:00:00Z"));

    expect(await t.mutation(internal.newsletter.sendThisWeek, {})).toEqual({ weekOf: WEEK_OF, action: "send" });
  });

  it("builds and sends at once when Monday's build didn't happen, and sends nothing for a skipped or sent week", async () => {
    const t1 = createTestContext();
    await storeIssue(t1, "preview", "2026-12-07");
    vi.setSystemTime(Date.parse("2026-12-15T13:00:00Z"));
    expect(await t1.mutation(internal.newsletter.sendThisWeek, {})).toEqual({ weekOf: null, action: "build" });

    const t2 = createTestContext();
    await storeIssue(t2, "skipped");
    expect(await t2.mutation(internal.newsletter.sendThisWeek, {})).toEqual({ weekOf: WEEK_OF, action: "none" });

    const t3 = createTestContext();
    await storeIssue(t3, "sent");
    expect(await t3.mutation(internal.newsletter.sendThisWeek, {})).toEqual({ weekOf: WEEK_OF, action: "none" });
  });
});
