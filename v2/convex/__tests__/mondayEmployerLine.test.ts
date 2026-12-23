import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { OWN_CASE_ROLE } from "../lib/audience";
import { employersWeek, EMPLOYERS_NAMED_MAX } from "../lib/employerWeek";
import type { EmployerMove } from "../../src/lib/employerStages";

/**
 * The Monday email's employer line, end to end: a waiting account's road carries its DOL case number to the send, the
 * send reads the road's employer from DOL's record and the week's employer-wide moves from the daily sweep's document,
 * and the scheduled email says what DOL did with that employer's cases. The database is stubbed; the number never
 * reaches the email.
 */

const sent = vi.hoisted(() => [] as string[]);
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (mail: { html: string }) => {
        sent.push(mail.html);
        return { data: { id: "sent" }, error: null, headers: null };
      },
    };
  },
}));

const mirror = vi.hoisted(() => ({ broken: false }));
const CASE = "G-100-26059-671463";
const MONDAY = Date.parse("2026-12-14T15:00:00Z");

/** The daily sweep's employer_stages document: one employer, and DOL certifying 44 of its cases on Friday. */
const STAGES = JSON.stringify({
  asOf: "2026-12-14",
  pendingTotal: 400,
  nationwide: { "ANALYST REVIEW": 380, "RFI ISSUED": 20 },
  minPending: 5,
  employers: [{ name: "Acme Corp", slug: "acme-corp", pending: 400, review: 20, share: 0.05, byStatus: { "ANALYST REVIEW": 380, "RFI ISSUED": 20 } }],
  holdMoves: [],
  decisionMoves: [{ date: "2026-12-11", name: "Acme Corp", slug: "acme-corp", to: "CERTIFIED", n: 44 }],
});

vi.mock("../lib/publicMirror", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/publicMirror")>();
  return {
    ...real,
    one: async (sql: string, args: unknown[] = []) => {
      if (mirror.broken) throw new Error("database unreachable");
      return sql.includes("perm_docs") && args.includes("employer_stages") ? { json: STAGES, computed_at: Date.now() } : null;
    },
    rows: async (sql: string, args: unknown[]) => {
      if (mirror.broken) throw new Error("database unreachable");
      return sql.includes("perm_live_recent") && args.includes(CASE) ? [{ case_number: CASE, employer_slug: "acme-corp", pick: 0 }] : [];
    },
  };
});

const ENV = { AUTH_RESEND_KEY: "re_test", UNSUBSCRIBE_SECRET: "test-secret", EMAIL_DAILY_LIMIT: "1600" } as const;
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
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(MONDAY);
  mirror.broken = false;
  sent.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

type Ctx = ReturnType<typeof createTestContext>;

/** A verified account with the weekly summary on and one live PERM case: its own, or a client's for a firm's role. */
async function waiting(t: Ctx, role: string = OWN_CASE_ROLE): Promise<void> {
  await t.run(async (ctx) => {
    const email = "waiting@example.com";
    const id = await ctx.db.insert("users", { name: "Priya", email });
    await ctx.db.insert("authAccounts", { userId: id, provider: "password", providerAccountId: email, emailVerified: email });
    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId: id, userType: "individual", fullName: "Priya", jobTitle: role,
      emailNotificationsEnabled: true, smsNotificationsEnabled: false, pushNotificationsEnabled: false,
      urgentDeadlineDays: 7, reminderDaysBefore: [1, 3, 7, 14, 30], emailDeadlineReminders: true,
      emailStatusUpdates: false, emailRfeAlerts: true, emailWeeklyDigest: true, quietHoursEnabled: false,
      timezone: "America/New_York", calendarSyncEnabled: false, calendarSyncPwd: false, calendarSyncEta9089: false,
      calendarSyncI140: false, calendarSyncRfe: false, calendarSyncRfi: false, calendarSyncRecruitment: false,
      calendarSyncFilingWindow: false, googleCalendarConnected: false, gmailConnected: false, casesSortBy: "updatedAt",
      casesSortOrder: "desc", casesPerPage: 12, dismissedDeadlines: [], darkModeEnabled: false,
      autoDeadlineEnforcementEnabled: false, createdAt: now, updatedAt: now,
    } as never);
    await ctx.db.insert("cases", {
      userId: id, employerName: "Acme Corp", positionTitle: "Engineer", caseStatus: "eta9089", progressStatus: "filed",
      eta9089FilingDate: "2025-09-01", caseNumber: CASE, ...(role === OWN_CASE_ROLE ? { ownRoad: true } : {}), rfiEntries: [], rfeEntries: [], notes: [],
      isProfessionalOccupation: false, isFavorite: false, priorityLevel: "normal", tags: [], calendarSyncEnabled: false,
      documents: [], recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [], createdAt: now, updatedAt: now,
    } as never);
  });
}

/** The Monday emails the run scheduled. */
const scheduled = (t: Ctx) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.name.includes("sendWeeklyDigestEmail"))
      .map((job) => (job.args[0] as { digestContent: Record<string, unknown> }).digestContent),
  );

const ACME = "Acme Corp: DOL certified 44 of its cases, Friday, December 11.";

/** The roads in the Monday emails the run scheduled. */
const scheduledRoads = (t: Ctx) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.name.includes("sendWeeklyDigestEmail"))
      .map((job) => (job.args[0] as { digestContent: { roads?: Record<string, unknown>[] } }).digestContent.roads ?? []),
  );

describe("the Monday email's employer line", () => {
  it("says under the road what DOL did this week with its employer's cases, and never carries the case number", async () => {
    const t = createTestContext();
    await waiting(t);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [roads] = await scheduledRoads(t);
    expect(roads).toHaveLength(1);
    expect(roads![0]!.employer).toEqual(["Acme Corp: DOL certified 44 of its cases, Friday, December 11."]);
    expect(roads![0]).not.toHaveProperty("caseNumber");
  });

  it("still sends the email, without the line, when the database can't be read", async () => {
    mirror.broken = true;
    const t = createTestContext();
    await waiting(t);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [roads] = await scheduledRoads(t);
    expect(roads).toHaveLength(1);
    expect(roads![0]).not.toHaveProperty("employer");
    expect(roads![0]).not.toHaveProperty("caseNumber");
  });
});

describe("your employers this week", () => {
  const FIRM = "Immigration Attorney";
  /** The person's answer to the question about this use. */
  const answered = (t: Ctx, yes: boolean) =>
    t.run(async (ctx) => {
      const user = (await ctx.db.query("users").first())!;
      await ctx.db.patch(user._id, { savedFactUses: { employerWeek: { yes, at: 1, version: "2026-12-25" } } });
      return user._id;
    });
  const follow = (t: Ctx, over: Record<string, unknown> = {}) =>
    t.run((ctx) => ctx.db.insert("employerAlerts", { email: "waiting@example.com", slug: "acme-corp", employerName: "Acme Corp", confirmedAt: 1, createdAt: 1, ...over }));

  it("says nothing while its switch is off", async () => {
    const t = createTestContext();
    await waiting(t, FIRM);
    await follow(t);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [email] = await scheduled(t);
    expect(email).toBeDefined();
    expect(email).not.toHaveProperty("employers");
  });

  it("tells a firm about the employer on a client's case, never with the case number", async () => {
    vi.stubEnv("EMPLOYER_WEEK_OPEN", "on");
    const t = createTestContext();
    await waiting(t, FIRM);
    await answered(t, true);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [email] = await scheduled(t);
    expect(email!.roads).toBeUndefined();
    expect(email!.employers).toEqual([ACME]);
    expect(JSON.stringify(email)).not.toContain(CASE);
  });

  it("leaves it out of the email for an account that hasn't answered, or said no", async () => {
    vi.stubEnv("EMPLOYER_WEEK_OPEN", "on");
    for (const no of [false, true]) {
      const t = createTestContext();
      await waiting(t, FIRM);
      await follow(t);
      if (no) await answered(t, false);
      await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
      const [email] = await scheduled(t);
      expect(email).toBeDefined();
      expect(email).not.toHaveProperty("employers");
    }
  });

  it("reads the answer again as the email goes, so a no given after it was built is kept", async () => {
    vi.stubEnv("EMPLOYER_WEEK_OPEN", "on");
    const t = createTestContext();
    await waiting(t, FIRM);
    const userId = await answered(t, true);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const args = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).find((job) => job.name.includes("sendWeeklyDigestEmail"))!.args[0] as never);
    await t.action(internal.notificationActions.sendWeeklyDigestEmail, args);
    expect(sent[0]).toContain("DOL certified 44");
    await answered(t, false);
    await t.action(internal.notificationActions.sendWeeklyDigestEmail, args);
    expect(sent).toHaveLength(2);
    expect(sent[1]).not.toContain("DOL certified 44");
    expect(await t.query(internal.employerWeek.allowed, { userId })).toBe(false);
  });

  it("doesn't repeat the employer already under a waiting person's road", async () => {
    vi.stubEnv("EMPLOYER_WEEK_OPEN", "on");
    const t = createTestContext();
    await waiting(t);
    await answered(t, true);
    await follow(t);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [email] = await scheduled(t);
    expect(email).not.toHaveProperty("employers");
    expect((email!.roads as { employer: string[] }[])[0]!.employer).toEqual([ACME]);
  });

  it("reads only this address's confirmed, running follows of an employer", async () => {
    vi.stubEnv("EMPLOYER_WEEK_OPEN", "on");
    const t = createTestContext();
    await waiting(t);
    const userId = await answered(t, true);
    await follow(t);
    await follow(t, { slug: "never-confirmed", confirmedAt: undefined });
    await follow(t, { slug: "stopped", unsubscribedAt: 2 });
    await follow(t, { slug: "someone-elses", email: "other@example.com" });
    const got = await t.query(internal.employerWeek.sourcesFor, { userId, email: "Waiting@example.com", withCases: false });
    expect(got).toEqual({ followed: ["acme-corp"], caseNumbers: [] });
  });

  it("leaves out last week's moves and names at most the cap, newest first", () => {
    const move = (slug: string, date: string) => ({ slug, name: slug, date, n: 5, sentence: "DOL certified 5 of its cases", worked: [date], key: slug }) as unknown as EmployerMove;
    const moves = new Map([["old", [move("old", "2026-12-01")]], ...Array.from({ length: 12 }, (_, i) => [`e${i}`, [move(`e${i}`, i === 7 ? "2026-12-14" : "2026-12-11")]] as [string, EmployerMove[]])]);
    const lines = employersWeek(moves.keys(), moves, "2026-12-14");
    expect(lines).toHaveLength(EMPLOYERS_NAMED_MAX);
    expect(lines[0]).toMatch(/^e7:/);
    expect(lines.join()).not.toContain("old");
  });
});
