import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";

/**
 * A waiting account's own emails set its PERM beside the month DOL is deciding: the Monday summary, the day-7 note and
 * the check-in, end to end to what Resend is handed. The line goes to the account's own address alone, and a record
 * that can't be read costs the line, never the email.
 */
interface Mail { to: string[]; cc?: unknown; bcc?: unknown; subject: string; html: string }
const sent = vi.hoisted(() => ({ mail: [] as Mail[] }));
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (m: Mail) => {
        sent.mail.push(m);
        return { data: { id: "sent" }, error: null, headers: null };
      },
    };
  },
}));
vi.mock("../lib/productUpdates", () => ({ productUpdatesOff: async () => false }));

const mirror = vi.hoisted(() => ({ broken: false, asOf: "2026-12-14" }));
vi.mock("../lib/publicMirror", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/publicMirror")>()),
  one: async (sql: string, args: unknown[] = []) => {
    if (mirror.broken) throw new Error("database unreachable");
    if (!args.includes("live_census")) return null;
    const cell = (month: string, status: string, is_final: number, n: number) => ({ month, status, is_final, n });
    return { json: JSON.stringify({ asOf: mirror.asOf, matrix: [cell("2026-01", "CERTIFIED", 1, 900), cell("2026-02", "CERTIFIED", 1, 600), cell("2026-02", "ANALYST REVIEW", 0, 900)] }) };
  },
  rows: async () => {
    if (mirror.broken) throw new Error("database unreachable");
    return [];
  },
}));

const LINE = "You filed in April 2026. DOL is deciding PERM cases filed in February 2026, by our daily check of December 14, 2026.";
const DAY = 86_400_000;
/** Monday, December 14 2026, 10 AM Eastern: a Monday summary's day, and the seventh for an account made Dec 7. */
const MONDAY = Date.parse("2026-12-14T15:00:00Z");

type Ctx = ReturnType<typeof createTestContext>;

async function account(t: Ctx, email: string, jobTitle: string, fields: Record<string, unknown>) {
  return await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", { name: "Jordan Lee", email });
    await ctx.db.insert("authAccounts", { userId: id, provider: "password", providerAccountId: email, emailVerified: email });
    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId: id, userType: "individual", fullName: "Jordan Lee", jobTitle,
      emailNotificationsEnabled: true, smsNotificationsEnabled: false, pushNotificationsEnabled: false,
      urgentDeadlineDays: 7, reminderDaysBefore: [1, 3, 7, 14, 30], emailDeadlineReminders: true,
      emailStatusUpdates: true, emailRfeAlerts: true, emailWeeklyDigest: true, quietHoursEnabled: false,
      timezone: "America/New_York", calendarSyncEnabled: false, calendarSyncPwd: false, calendarSyncEta9089: false,
      calendarSyncI140: false, calendarSyncRfe: false, calendarSyncRfi: false, calendarSyncRecruitment: false,
      calendarSyncFilingWindow: false, googleCalendarConnected: false, gmailConnected: false, casesSortBy: "updatedAt",
      casesSortOrder: "desc", casesPerPage: 12, dismissedDeadlines: [], darkModeEnabled: false,
      autoDeadlineEnforcementEnabled: false, createdAt: now, updatedAt: now,
    } as never);
    await ctx.db.insert("cases", {
      userId: id, employerName: "Acme Corp", positionTitle: "", beneficiaryIdentifier: "", progressStatus: "filed", rfiEntries: [], rfeEntries: [],
      notes: [], isProfessionalOccupation: false, isFavorite: false, priorityLevel: "normal", tags: [], calendarSyncEnabled: false,
      documents: [], recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [], createdAt: now, updatedAt: now,
      ...fields,
    } as never);
    return id;
  });
}

const PERM = { ownRoad: true, caseBasis: "employment", caseStatus: "eta9089", caseNumber: "G-100-26100-000001" };
const waiting = (t: Ctx, fields: Record<string, unknown> = {}) => account(t, "waiting@example.com", "Waiting on my own case", { ...PERM, ...fields });

const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/[\u2011]/g, "-").replace(/\s+/g, " ");

type Send = "monday" | "daySeven" | "checkIn";
async function run(t: Ctx, which: Send): Promise<Mail[]> {
  sent.mail.length = 0;
  if (which === "monday") await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
  if (which === "daySeven") await t.action(internal.daySevenEmail.runDaySevenCheck, {});
  if (which === "checkIn") await t.action(internal.checkInEmail.runCheckIns, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return [...sent.mail];
}

/** The account made on a day each email reaches, and the clock on that email's own day. */
async function on(which: Send, make: (t: Ctx) => Promise<unknown>): Promise<Ctx> {
  const t = createTestContext();
  const send = which === "checkIn" ? MONDAY + DAY : MONDAY;
  vi.setSystemTime(which === "checkIn" ? send - 70 * DAY : MONDAY - 7 * DAY);
  await make(t);
  if (which === "checkIn") await t.run(async (ctx) => { const p = (await ctx.db.query("userProfiles").first())!; await ctx.db.patch(p._id, { daySevenEmailSentAt: send - 63 * DAY, lastActiveAt: send - DAY }); });
  vi.setSystemTime(send);
  return t;
}

beforeEach(() => {
  vi.useFakeTimers();
  mirror.broken = false;
  mirror.asOf = "2026-12-14";
  for (const [k, v] of Object.entries({ DAY_SEVEN_EMAIL: "on", CHECK_IN_EMAIL: "on", AUTH_RESEND_KEY: "re_test", UNSUBSCRIBE_SECRET: "test-secret", EMAIL_DAILY_LIMIT: "1600" })) vi.stubEnv(k, v);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe.each(["monday", "daySeven", "checkIn"] as const)("the %s email", (which) => {
  it("carries the line, once, to the account's own address and nobody else's", async () => {
    const mail = await run(await on(which, waiting), which);
    expect(mail).toHaveLength(1);
    expect(mail[0]!.to).toEqual(["waiting@example.com"]);
    expect(mail[0]!.cc).toBeUndefined();
    expect(mail[0]!.bcc).toBeUndefined();
    expect(text(mail[0]!.html).split(LINE)).toHaveLength(2);
  });

  it("goes out without the line when the record can't be read or is too old", async () => {
    const t = await on(which, waiting);
    mirror.broken = true;
    const [unread] = await run(t, which);
    expect(text(unread!.html)).toContain("Now: PERM");
    expect(text(unread!.html)).not.toContain("DOL is deciding");
    const old = await on(which, waiting);
    mirror.broken = false;
    mirror.asOf = "2026-12-10";
    const [stale] = await run(old, which);
    expect(text(stale!.html)).not.toContain("DOL is deciding");
  });

  it("never carries it to someone managing a client's case", async () => {
    const mail = await run(await on(which, (t) => account(t, "firm@example.com", "Immigration Attorney", { ...PERM, ownRoad: undefined })), which);
    expect(mail).toHaveLength(1);
    expect(text(mail[0]!.html)).not.toMatch(/You filed|DOL is deciding/);
  });
});
