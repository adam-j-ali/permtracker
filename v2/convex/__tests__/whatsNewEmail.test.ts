import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { BUDGETS, windowFor } from "../lib/alertBudgets";
import { WHATS_NEW_SUBJECT } from "../lib/whatsNew";

/**
 * The one email to older accounts: once each, in the version for their side, never to an address that turned product
 * updates off, never beside another note, and with a way out that needs no sign-in and holds.
 */
const sent = vi.hoisted(() => ({ mail: [] as { to: string[]; replyTo?: string; subject: string; html: string; text: string; headers: Record<string, string> }[] }));
const updates = vi.hoisted(() => ({ off: new Set<string>() }));
vi.mock("../lib/productUpdates", () => ({ productUpdatesOff: async (email: string) => updates.off.has(email) }));
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (m: (typeof sent.mail)[number]) => {
        sent.mail.push(m);
        return { data: { id: "sent" }, error: null, headers: null };
      },
    };
  },
}));

type Ctx = ReturnType<typeof createTestContext>;
/** Tuesday, December 29 2026, noon Eastern. */
const NOW = Date.parse("2026-12-29T17:00:00Z");
const OLD = "2026-10-05T15:00:00Z";

async function makeAccount(t: Ctx, name: string, { made = OLD, role = "Waiting on my own case", proved = true, ...profile }: Record<string, unknown> & { made?: string; role?: string; proved?: boolean } = {}): Promise<{ userId: Id<"users">; email: string }> {
  const email = `${name.toLowerCase().replace(/\s/g, ".")}@example.com`;
  vi.setSystemTime(Date.parse(made));
  const userId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", { name, email });
    await ctx.db.insert("authAccounts", { userId: id, provider: "password", providerAccountId: email, ...(proved ? { emailVerified: email } : {}) });
    await ctx.db.insert("userProfiles", {
      userId: id, userType: "individual", fullName: name, jobTitle: role, emailNotificationsEnabled: true,
      smsNotificationsEnabled: false, pushNotificationsEnabled: false, urgentDeadlineDays: 7, reminderDaysBefore: [7],
      emailDeadlineReminders: true, emailStatusUpdates: false, emailRfeAlerts: true, quietHoursEnabled: false,
      timezone: "America/New_York", calendarSyncEnabled: false, calendarSyncPwd: false, calendarSyncEta9089: false,
      calendarSyncI140: false, calendarSyncRfe: false, calendarSyncRfi: false, calendarSyncRecruitment: false,
      calendarSyncFilingWindow: false, googleCalendarConnected: false, gmailConnected: false, casesSortBy: "updatedAt",
      casesSortOrder: "desc", casesPerPage: 12, dismissedDeadlines: [], darkModeEnabled: false,
      autoDeadlineEnforcementEnabled: false, createdAt: Date.now(), updatedAt: Date.now(),
      ...profile,
    } as never);
    return id;
  });
  vi.setSystemTime(NOW);
  return { userId, email };
}

const realTurn = globalThis.setImmediate;

/** The page's pauses run on the faked clock, a second at a time, with a real turn between for the email to be drawn. */
async function sendAll(t: Ctx, side?: "waiting" | "managing") {
  let done = false;
  const run = t.action(internal.whatsNewEmail.sendPage, { cursor: null, side }).finally(() => (done = true));
  while (!done) {
    await vi.advanceTimersByTimeAsync(1000);
    await new Promise<void>((next) => realTurn(() => next()));
  }
  return await run;
}

beforeEach(() => {
  vi.stubEnv("WHATS_NEW_EMAIL", "on");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-secret-for-links");
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  sent.mail.length = 0;
  updates.off.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("the what's-new email", () => {
  it("goes once, in the version for the person's side, with a way out that needs no sign-in", async () => {
    const t = createTestContext();
    const waiting = await makeAccount(t, "Jordan Lee");
    const managing = await makeAccount(t, "Priya Shah", { role: "Managing cases" });

    expect(await sendAll(t)).toEqual({ sent: 2, skipped: 0 });
    const to = (email: string) => sent.mail.find((m) => m.to[0] === email)!;
    expect(to(waiting.email).text).toContain("permtracker.app/uscis-case-status");
    expect(to(managing.email).text).toContain("permtracker.app/cases?open=import");
    for (const m of sent.mail) {
      expect(m.subject).toBe(WHATS_NEW_SUBJECT);
      expect(m.replyTo).toBe("support@permtracker.app");
      expect(m.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
      const stop = m.headers["List-Unsubscribe"]!.slice(1, -1);
      expect(stop).toMatch(/\/prefs\/unsubscribe\?token=.+&kind=news$/);
      expect(m.html.replace(/&amp;/g, "&")).toContain(stop);
      expect(m.text).toContain(stop);
    }

    // A second run mails nobody again.
    expect((await sendAll(t)).sent).toBe(0);
    expect(sent.mail).toHaveLength(2);
  });

  it("never goes to an account that's new, unproved, off, or just had another note", async () => {
    const t = createTestContext();
    // The one account that's owed it, so an empty answer can't pass for every reason at once.
    const owed = await makeAccount(t, "Owed It");
    await makeAccount(t, "Not Proved", { proved: false });
    await makeAccount(t, "Email Off", { emailNotificationsEnabled: false });
    await makeAccount(t, "Noted Today", { daySevenEmailSentAt: NOW - 86_400_000 });
    await makeAccount(t, "Asked Lately", { lastCheckInAt: NOW - 3 * 86_400_000 });
    updates.off.add((await makeAccount(t, "Updates Off")).email);
    // Last: the test database never gives a later row an earlier creation time.
    await makeAccount(t, "Under Two Weeks", { made: "2026-12-20T15:00:00Z" });

    expect(await sendAll(t)).toEqual({ sent: 1, skipped: 1 });
    expect(sent.mail.map((m) => m.to[0])).toEqual([owed.email]);
    // Passed over, never marked: turning updates back on isn't held against a later run.
    const marked = await t.run(async (ctx) => (await ctx.db.query("userProfiles").collect()).filter((p) => p.whatsNewSentAt !== undefined).map((p) => p.fullName));
    expect(marked).toEqual(["Owed It"]);
  });

  it("never goes to an account made on or after December 26, however old it gets", async () => {
    const t = createTestContext();
    await makeAccount(t, "Joined After", { made: "2026-12-26T15:00:00Z" });
    vi.setSystemTime(Date.parse("2027-02-02T17:00:00Z"));
    expect((await sendAll(t)).sent).toBe(0);
  });

  it("stops at its pool, mails nobody past it, and runs the same page again when the pool resets", async () => {
    const t = createTestContext();
    const { limit } = windowFor("whatsNew");
    for (let i = 0; i <= limit; i++) await makeAccount(t, `Person ${i}`);

    expect((await sendAll(t)).sent).toBe(limit);
    const jobs = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("sendPage")));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]!.args[0]).toEqual({ cursor: null });
    expect(BUDGETS.whatsNew.key).toBe("whats_new_global");
  });

  it("sent to one side, leaves the other owed it, and begins at the time given", async () => {
    const t = createTestContext();
    const waiting = await makeAccount(t, "Jordan Lee");
    const managing = await makeAccount(t, "Priya Shah", { role: "Managing cases" });

    expect(await sendAll(t, "waiting")).toEqual({ sent: 1, skipped: 0 });
    expect(sent.mail.map((m) => m.to[0])).toEqual([waiting.email]);

    const at = "2027-01-05T10:00:00-05:00";
    expect(await t.mutation(internal.whatsNewEmail.start, { side: "managing", at })).toEqual({ started: true, begins: "2027-01-05T15:00:00.000Z" });
    const [job] = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("sendPage")));
    expect(job).toMatchObject({ scheduledTime: Date.parse(at), args: [{ cursor: null, side: "managing" }] });

    expect(await sendAll(t, "managing")).toEqual({ sent: 1, skipped: 0 });
    expect(sent.mail.map((m) => m.to[0])).toEqual([waiting.email, managing.email]);
  });

  it.each(["2027-01-05T10:00:00", "2026-12-29T10:00:00-05:00", "Tuesday"])("refuses a start time with no zone, already past or unreadable: %s", async (at) => {
    const t = createTestContext();
    await expect(t.mutation(internal.whatsNewEmail.start, { at })).rejects.toThrow("still ahead");
  });

  it("sends nothing while its switch is off", async () => {
    vi.stubEnv("WHATS_NEW_EMAIL", "");
    const t = createTestContext();
    await makeAccount(t, "Switch Off");
    expect(await t.mutation(internal.whatsNewEmail.start, {})).toEqual({ started: false });
    expect(await t.action(internal.whatsNewEmail.sendPage, { cursor: null })).toEqual({ sent: 0, skipped: 0 });
    expect(sent.mail).toEqual([]);
  });

  it("its way out is recorded for an account the mail provider has no contact for", async () => {
    const t = createTestContext();
    const { email } = await makeAccount(t, "Never Listed");
    const { makeUnsubscribeToken } = await import("../lib/unsubscribeToken");
    const token = await makeUnsubscribeToken(email, "test-secret-for-links", "prefs");
    await t.mutation(internal.emailPrefs.disableByToken, { token, kind: "news" });
    const [job] = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("setContactUnsubscribed")));
    expect(job!.args[0]).toEqual({ email, createIfMissing: true });
  });
});
