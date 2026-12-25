import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { BUDGETS } from "../lib/alertBudgets";
import { withoutPersonalOnlyDetails } from "../lib/perm/greenCard";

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
  workVisaSwitch?: boolean;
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
  i140ReceiptNumber: "IOE0000000034",
};

/** The checker's read of the I-140's receipt on USCIS's Case Status page, as a watched receipt keeps it. */
async function uscisRead(t: Ctx, status: string, group: string, checkedAt: number, receipt = "IOE0000000034") {
  await t.run(async (ctx) => {
    const old = await ctx.db.query("uscisReceipts").withIndex("by_receipt", (q) => q.eq("receipt", receipt)).first();
    if (old) await ctx.db.delete(old._id);
    await ctx.db.insert("uscisReceipts", { receipt, watchers: 1, status, group, checkedAt });
  });
}
const STILL_WAITING = "Case Was Received and A Receipt Notice Was Sent";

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
      ...(opts.workVisaSwitch === false ? { emailDeadlineReminderWorkVisa: false } : {}),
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
  it("never says a refund is owed without USCIS's own page, read after the day, still showing it waiting", async () => {
    // Arrange: the day passed, and the case holds no decision or request for evidence
    const t = createTestContext();
    await makeAccount(t, "Sam Park");
    const owedOn = async (day: string) =>
      (await scheduledSends(t)).filter((j) => j.content.kind === "owed").length === 0 ? (await runOn(t, day), (await scheduledSends(t)).filter((j) => j.content.kind === "owed").length) : -1;

    // Act + Assert: no read of USCIS's page at all, nothing
    expect(await owedOn("2026-12-16")).toBe(0);
    // A read from before the day passed proves nothing either
    await uscisRead(t, STILL_WAITING, "waiting", Date.parse("2026-12-15T14:00:00Z"));
    expect(await owedOn("2026-12-17")).toBe(0);
    // USCIS approved it: nothing is owed, whatever the case's dates say
    await uscisRead(t, "Case Was Approved", "approved", Date.parse("2026-12-18T12:00:00Z"));
    expect(await owedOn("2026-12-18")).toBe(0);
    // A request for evidence stops the clock: nothing is owed
    await uscisRead(t, "Request for Additional Evidence Was Sent", "rfe", Date.parse("2026-12-19T12:00:00Z"));
    expect(await owedOn("2026-12-19")).toBe(0);
    // Still waiting on a read after the day: now it goes, naming the day of that read
    await uscisRead(t, STILL_WAITING, "waiting", Date.parse("2026-12-21T12:00:00Z"));
    expect(await owedOn("2026-12-21")).toBe(1);
    const [owed] = (await scheduledSends(t)).filter((j) => j.content.kind === "owed");
    expect(owed!.content).toMatchObject({ readOn: "2026-12-21", deadline: "2026-12-15" });
  });

  it("remind on USCIS's last day and the day after it passed, each once", async () => {
    // Arrange
    const t = createTestContext();
    const { email, caseId } = await makeAccount(t, "Jordan Lee");

    // Act + Assert: the day before, nothing
    expect(await runOn(t, "2026-12-14")).toMatchObject({ scheduled: 0 });

    // The day itself: one, and a second run that day sends nothing more
    expect(await runOn(t, "2026-12-15")).toMatchObject({ scheduled: 1 });
    expect(await runOn(t, "2026-12-15")).toMatchObject({ scheduled: 0 });

    // The day after, with nothing on the case and USCIS's page read that morning still waiting: the refund, once
    await uscisRead(t, STILL_WAITING, "waiting", Date.parse("2026-12-16T12:00:00Z"));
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

/** The other forms' premium clocks (perm/calculators/casePremium.ts), whose emails wait for PREMIUM_FORMS_OPEN. */
describe("the premium reminders on a form other than the I-140", () => {
  const NO_I140 = { i140PremiumProcessing: undefined, i140FilingDate: undefined, i140ReceiptDate: undefined, i140ReceiptNumber: undefined };
  const H1B = { ...NO_I140, caseType: "h1b", h1bFilingDate: "2026-11-02", premiumStartDate: "2026-11-23", h1bReceiptNumber: "IOE0000000042" };
  const O1 = { ...NO_I140, caseBasis: "o1", o1Premium: "yes", o1FilingDate: "2026-11-23", o1ReceiptNumber: "IOE0000000059" };
  const kinds = async (t: Ctx) => (await scheduledSends(t)).map((j) => [j.to, j.content.kind, j.content.petition]);

  it("send nothing until their switch is on, while the I-140's go as before", async () => {
    vi.stubEnv("PREMIUM_FORMS_OPEN", "");
    const t = createTestContext();
    await makeAccount(t, "Hana Visa", { case: H1B });
    await makeAccount(t, "Olu Ability", { case: O1 });
    const i140 = await makeAccount(t, "Ivy Petition");
    expect(await runOn(t, "2026-12-15")).toMatchObject({ scheduled: 1 });
    expect(await kinds(t)).toEqual([[i140.email, "due", "your I-140"]]);
  });

  it("go once it's on: the last day, then the refund only on USCIS's own page read for that case's receipt", async () => {
    vi.stubEnv("PREMIUM_FORMS_OPEN", "on");
    const t = createTestContext();
    const lawyer = await makeAccount(t, "Hana Visa", { jobTitle: "Immigration Attorney", case: H1B });
    const artist = await makeAccount(t, "Olu Ability", { case: O1 });
    await runOn(t, "2026-12-15");
    expect(await kinds(t)).toEqual([
      [lawyer.email, "due", "the H-1B petition for A. Person at Acme Corp"],
      [artist.email, "due", "your O-1 petition"],
    ]);
    // Only the O-1's receipt was read after the day: the H-1B has nothing to say a refund is owed on.
    await uscisRead(t, STILL_WAITING, "waiting", Date.parse("2026-12-16T12:00:00Z"), "IOE0000000059");
    expect(await runOn(t, "2026-12-16")).toMatchObject({ scheduled: 1 });
    expect(await runOn(t, "2026-12-17")).toMatchObject({ scheduled: 0 });
    expect((await kinds(t)).slice(2)).toEqual([[artist.email, "owed", "your O-1 petition"]]);
  });

  it("leave nothing for the assistant: the mark's day is counted from the premium start day it never reads", async () => {
    vi.stubEnv("PREMIUM_FORMS_OPEN", "on");
    const t = createTestContext();
    const { userId, caseId } = await makeAccount(t, "Hana Visa", { case: H1B });
    await runOn(t, "2026-12-15");
    const held = (await t.run((ctx) => ctx.db.get(caseId)))!;
    expect([held.premiumStartDate, held.premiumRemindersSent]).toEqual(["2026-11-23", { due: "2026-12-15" }]);
    const me = t.withIdentity({ subject: userId });
    const reads = {
      "the case on screen": withoutPersonalOnlyDetails(held),
      "the usual fields": await me.query(api.chatCaseData.queryCases, {}),
      "every field": await me.query(api.chatCaseData.queryCases, { returnAllFields: true }),
      "both by name": await me.query(api.chatCaseData.queryCases, { fields: ["employerName", "premiumRemindersSent", "premiumStartDate"] }),
    };
    for (const [asked, answer] of Object.entries(reads)) {
      const text = JSON.stringify(answer);
      expect(text, asked).toContain("Acme Corp");
      for (const kept of ["premiumRemindersSent", "premiumStartDate", "2026-11-23", "2026-12-15"]) expect(text, `${asked}: ${kept}`).not.toContain(kept);
    }
  });

  it("stop with the H-1B and H-2 switch for a work visa case, with a closed case, and with an H-2A, which can't have it", async () => {
    vi.stubEnv("PREMIUM_FORMS_OPEN", "on");
    const t = createTestContext();
    await makeAccount(t, "Switch Off", { workVisaSwitch: false, case: H1B });
    await makeAccount(t, "Closed Case", { case: { ...H1B, caseStatus: "closed" } });
    await makeAccount(t, "Farm Case", { case: { ...H1B, caseType: "h2a" } });
    await makeAccount(t, "Decided Case", { case: { ...H1B, h1bApprovalDate: "2026-12-10" } });
    // The I-140's switch isn't the H-1B's.
    const other = await makeAccount(t, "Other Switch", { i140Switch: false, case: H1B });
    await runOn(t, "2026-12-15");
    expect((await kinds(t)).map(([to]) => to)).toEqual([other.email]);
  });
});
