import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { OWN_CASE_ROLE } from "../lib/audience";

/**
 * The Monday email's employer line, end to end: a waiting account's road carries its DOL case number to the send, the
 * send reads the road's employer from DOL's record and the week's employer-wide moves from the daily sweep's document,
 * and the scheduled email says what DOL did with that employer's cases. The database is stubbed; the number never
 * reaches the email.
 */

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: async () => ({ data: { id: "sent" }, error: null, headers: null }) };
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
});
afterEach(() => {
  vi.useRealTimers();
});

type Ctx = ReturnType<typeof createTestContext>;

/** A verified account waiting on its own case, the weekly summary on, one live PERM case of its own. */
async function waiting(t: Ctx): Promise<void> {
  await t.run(async (ctx) => {
    const email = "waiting@example.com";
    const id = await ctx.db.insert("users", { name: "Priya", email });
    await ctx.db.insert("authAccounts", { userId: id, provider: "password", providerAccountId: email, emailVerified: email });
    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId: id, userType: "individual", fullName: "Priya", jobTitle: OWN_CASE_ROLE,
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
      eta9089FilingDate: "2025-09-01", caseNumber: CASE, ownRoad: true, rfiEntries: [], rfeEntries: [], notes: [],
      isProfessionalOccupation: false, isFavorite: false, priorityLevel: "normal", tags: [], calendarSyncEnabled: false,
      documents: [], recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [], createdAt: now, updatedAt: now,
    } as never);
  });
}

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
