/**
 * The daily operator report's Convex half: the counts it adds, and the store
 * behind the admin page's Monitor tab. The pure rules (verdict, subject,
 * section statuses) are in convex/lib/__tests__/dailyReportCompose.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { easternDay } from "../lib/time";
import { buildDefaultProfile } from "../lib/userDefaults";
import { spamSection, visaPageSection } from "../lib/dailyReportCompose";

const ADMIN = "admin@report-test.com";
beforeEach(() => vi.stubEnv("ADMIN_EMAIL", ADMIN));
afterEach(() => vi.unstubAllEnvs());

describe("dailyReport.facts", () => {
  it("counts the last 24 hours and holds no address", async () => {
    const t = createTestContext();
    const now = Date.now();
    await t.run(async (ctx) => {
      await ctx.db.insert("users", { email: "a@x.com" });
      const base = { subject: "s", summary: { title: "T", line: "L", url: "https://permtracker.app" }, createdAt: now };
      await ctx.db.insert("alertOutbox", { ...base, email: "a@x.com", kind: "case", ref: "case:1", status: "sent", sentAt: now - 60_000, bundleSize: 1, direct: true });
      await ctx.db.insert("alertOutbox", { ...base, email: "b@x.com", kind: "case", ref: "case:2", status: "sent", sentAt: now - 30 * 3_600_000, bundleSize: 1, direct: true });
      await ctx.db.insert("alertOutbox", { ...base, email: "c@x.com", kind: "queue", ref: "queue:1", status: "failed", lastError: "x" });
      await ctx.db.insert("alertOutbox", { ...base, email: "d@x.com", kind: "bulletin", ref: "bulletin:1", status: "queued" });
      await ctx.db.insert("systemErrors", { source: "action", operation: "sweep", message: "m", resolved: false, createdAt: now - 1000 });
      await ctx.db.insert("systemErrors", { source: "action", operation: "sweep", message: "m", resolved: false, createdAt: now - 2 * 86_400_000 });
      // The routing list keeps a database timeout alone (errors.blip) on the admin page: counted apart, never a look.
      await ctx.db.insert("systemErrors", { source: "cron", operation: "pwd", message: "libsql HTTP 502", resolved: false, createdAt: now - 500, route: "errors.blip" });
      await ctx.db.insert("systemErrors", { source: "cron", operation: "old", message: "libsql HTTP 503 x", resolved: false, createdAt: now - 400 });
      const userId = await ctx.db.insert("users", { email: "dev@x.com", deletedAt: now });
      await ctx.db.insert("apiKeys", { userId, account: "acct_1", keyHash: "h1", keyId: "AAAAAAAA", name: "ci", createdAt: now, scopes: ["read", "export"] });
      await ctx.db.insert("apiKeys", { userId, account: "acct_1", keyHash: "h2", keyId: "BBBBBBBB", name: "old", createdAt: now, revokedAt: now });
      await ctx.db.insert("webhookEndpoints", {
        userId, account: "acct_1", url: "https://hooks.example.org/perm", events: ["queue.moved"], secretEnc: "x", secretHint: "abcd", createdAt: now,
      });
    });
    const f = await t.query(internal.dailyReport.facts, {});
    expect(f.users).toBe(1);
    expect(f.outbox).toMatchObject({ sent24h: 1, failed24h: 1, queued: 1 });
    expect(f.errors, "a row from before the list is judged by the same rule").toEqual({ count: 1, top: [["sweep", 1]], quiet: 2 });
    expect(f.developers.keys).toMatchObject({ live: 1, sandbox: 0, byScope: { read: 1, export: 1, webhooks: 0 } });
    expect(f.developers.webhooks).toMatchObject({ endpoints: 1, paused: 0, watches: 0 });
    expect(JSON.stringify(f)).not.toMatch(/@|hooks\.example\.org|acct_1/);
  });

  it("reads the browser-notification and Telegram counts since yesterday, and no older day", async () => {
    const t = createTestContext();
    const now = Date.now();
    await t.run(async (ctx) => {
      await ctx.db.insert("channelSendDays", { day: easternDay(now), channel: "telegram", sent: 3, failed: 1, closed: 0, held: 1 });
      await ctx.db.insert("channelSendDays", { day: easternDay(now - 86_400_000), channel: "push", sent: 9, failed: 0, closed: 2, held: 0 });
      await ctx.db.insert("channelSendDays", { day: easternDay(now - 3 * 86_400_000), channel: "push", sent: 50, failed: 5, closed: 0, held: 0 });
    });
    const f = await t.query(internal.dailyReport.facts, {});
    expect(f.channels).toHaveLength(2);
    expect(f.channels.reduce((n, r) => n + r.sent, 0)).toBe(12);
  });

  it("counts yesterday's and today's visa pages the extension couldn't read", async () => {
    const t = createTestContext();
    const now = Date.now();
    const [today, yesterday, older] = [0, 1, 2].map((n) => easternDay(now - n * 86_400_000));
    await t.run(async (ctx) => {
      await ctx.db.insert("authOutcomes", { day: today!, kind: "visaLayout", count: 2 });
      await ctx.db.insert("authOutcomes", { day: yesterday!, kind: "visaUnknownStatus", count: 1 });
      await ctx.db.insert("authOutcomes", { day: older!, kind: "visaLayout", count: 9 });
    });
    const f = await t.query(internal.dailyReport.facts, {});
    expect(f.visaPage).toEqual([{ day: yesterday, what: "unknown-status", count: 1 }, { day: today, what: "layout", count: 2 }]);
    const section = visaPageSection(f)!;
    expect([section.status, section.lines.length]).toEqual(["warn", 2]);
    expect(visaPageSection({ ...f, visaPage: [] })).toBeNull();
  });

  it("reads when the server last posted block counts and receipt results", async () => {
    const t = createTestContext();
    const now = Date.now();
    expect((await t.query(internal.dailyReport.facts, {})).feeds).toEqual({ blockDayAt: null, receiptResultsAt: null, receiptsWatched: 0, receiptLag: null, receiptGap: null, passes: [] });
    await t.run(async (ctx) => {
      await ctx.db.insert("blockDayMoves", { day: "2026-11-29", total: 5, blocks: 1, top: [], createdAt: now - 50 * 3_600_000 });
      await ctx.db.insert("blockDayMoves", { day: "2026-11-30", total: 9, blocks: 2, top: [], createdAt: now - 2 * 3_600_000 });
      await ctx.db.insert("uscisWatchMeta", { key: "main", receipts: 7, lastResultsAt: now - 3_600_000 });
    });
    expect((await t.query(internal.dailyReport.facts, {})).feeds).toEqual({
      blockDayAt: now - 2 * 3_600_000,
      receiptResultsAt: now - 3_600_000,
      receiptsWatched: 7, receiptLag: null, receiptGap: null, passes: [],
    });
  });

  it("measures how long after the checker read a change its email went, over the week's alerts", async () => {
    const t = createTestContext();
    const now = Date.now();
    const MIN = 60_000;
    await t.run(async (ctx) => {
      const add = async (i: number, changedAt: number, lastAlertedAt: number | undefined, told = "Case Was Approved") => {
        const receipt = `LIN590000000${i}`;
        await ctx.db.insert("uscisReceipts", { receipt, watchers: 1, status: "Case Was Approved", group: "approved", changedAt, checkedAt: now });
        await ctx.db.insert("uscisWatches", { email: `a${i}@example.com`, receipt, createdAt: 1, confirmedAt: 1, lastAlertedAt, lastAlertedStatus: told });
      };
      await add(1, now - 100 * MIN, now - 98 * MIN);
      await add(2, now - 100 * MIN, now - 90 * MIN);
      await add(3, now - 100 * MIN, now - 40 * MIN);
      // Left out: a week old, never told, and one whose status moved again after its email.
      await add(4, now - 9 * 86_400_000, now - 8 * 86_400_000);
      await add(5, now - 100 * MIN, undefined);
      await add(6, now - 5 * MIN, now - 50 * MIN, "Case Was Received");
    });
    expect((await t.query(internal.dailyReport.facts, {})).feeds.receiptLag).toEqual({ alerts: 3, medianMs: 10 * MIN, longestMs: 60 * MIN });
  });

  it("measures how long a change could have waited for us: the gap before the check that saw it, a minute count alone", async () => {
    const t = createTestContext();
    const now = Date.now();
    const MIN = 60_000;
    await t.run(async (ctx) => {
      const base = { watchers: 1, status: "Case Was Received", group: "waiting", form: "I-485" };
      await ctx.db.insert("uscisWatchMeta", { key: "main", receipts: 4 });
      await ctx.db.insert("uscisReceipts", { ...base, receipt: "LIN5900000001", checkedAt: now - 58 * MIN });
      await ctx.db.insert("uscisReceipts", { ...base, receipt: "LIN5900000002", checkedAt: now - 168 * MIN });
      // No move this time, and a first reading: neither is a wait.
      await ctx.db.insert("uscisReceipts", { ...base, receipt: "LIN5900000003", checkedAt: now - 300 * MIN });
      await ctx.db.insert("uscisReceipts", { receipt: "LIN5900000004", watchers: 1 });
    });
    const read = (receipt: string, status: string) => ({ receipt, status, group: "approved" as const, form: "I-485", checkedAt: now });
    await t.mutation(internal.uscisAlerts.recordResults, {
      results: [
        read("LIN5900000001", "Case Was Approved"),
        read("LIN5900000002", "Case Was Approved"),
        read("LIN5900000003", "Case Was Received"),
        read("LIN5900000004", "Case Was Approved"),
      ],
    });
    expect((await t.query(internal.dailyReport.facts, {})).feeds.receiptGap).toEqual({ changes: 2, medianMinutes: 113, longestMinutes: 168 });
  });

  it("counts held mail by subject and domain, never an address", async () => {
    const t = createTestContext();
    const now = Date.now();
    await t.run(async (ctx) => {
      const base = { toEmail: "support@permtracker.app", resendEmailId: "x", createdAt: now };
      await ctx.db.insert("supportEmails", { ...base, fromEmail: "sales@vendor.example", subject: "Reply to boss@vendor.example", messageId: "<1>", status: "held", heldAt: now - 1000 });
      await ctx.db.insert("supportEmails", { ...base, fromEmail: "old@vendor.example", subject: "Old", messageId: "<2>", status: "held", heldAt: now - 3 * 86_400_000 });
    });
    const f = await t.query(internal.dailyReport.facts, {});
    expect(f.spamFilter).toEqual({
      heldSince: 1,
      waiting: 2,
      newest: [{ subject: "Reply to (an address)", domain: "vendor.example" }],
      forwardFailedSince: 0,
      aiFailedSince: 0,
    });
    expect(JSON.stringify(f.spamFilter)).not.toMatch(/@/);
    const section = spamSection(f);
    expect(section).toMatchObject({ key: "spam", status: "ok", summary: "1 held in 24 h, 2 on the held list" });
    expect(
      spamSection({ ...f, spamFilter: { heldSince: 0, waiting: 0, newest: [], forwardFailedSince: 0, aiFailedSince: 0 } }),
    ).toBeNull();
  });

  it("warns when a message never reached the owner or the AI check failed, held list or not", async () => {
    const t = createTestContext();
    const now = Date.now();
    await t.run(async (ctx) => {
      const base = { toEmail: "support@permtracker.app", resendEmailId: "x", fromEmail: "person@example.org", subject: "Hi" };
      await ctx.db.insert("supportEmails", { ...base, messageId: "<f1>", status: "received", createdAt: now - 1000, forwardFailed: true });
      await ctx.db.insert("supportEmails", { ...base, messageId: "<a1>", status: "forwarded", createdAt: now - 2000, aiFailed: true });
      await ctx.db.insert("supportEmails", { ...base, messageId: "<a2>", status: "forwarded", createdAt: now - 3000, aiFailed: true });
      await ctx.db.insert("supportEmails", { ...base, messageId: "<old>", status: "received", createdAt: now - 3 * 86_400_000, forwardFailed: true });
    });
    const f = await t.query(internal.dailyReport.facts, {});
    expect(f.spamFilter).toMatchObject({ waiting: 0, forwardFailedSince: 1, aiFailedSince: 2 });
    const section = spamSection(f);
    expect(section).toMatchObject({ key: "spam", status: "warn" });
    expect(section?.summary).toMatch(/1 message never reached your inbox/);
    expect(section?.summary).toMatch(/the AI check failed on 2/);
  });
});

describe("dailyReport.store and latest", () => {
  it("keeps one report per day, prunes past 60 days, and shows them only to the admin", async () => {
    const t = createTestContext();
    // Days relative to now: pruning reads the clock, so fixed dates would age out of the test.
    const today = easternDay(Date.now());
    const yesterday = easternDay(Date.now() - 86_400_000);
    const ancient = easternDay(Date.now() - 400 * 86_400_000);
    const report = (day: string, status: string) => ({ day, generatedAt: 1, sections: [{ key: "a", title: "A", status, summary: "s", lines: [] }] });
    await t.mutation(internal.dailyReport.store, { day: yesterday, overall: "warn", report: report(yesterday, "warn") });
    await t.mutation(internal.dailyReport.store, { day: yesterday, overall: "ok", report: report(yesterday, "ok") });
    await t.mutation(internal.dailyReport.store, { day: ancient, overall: "ok", report: report(ancient, "ok") });
    await t.mutation(internal.dailyReport.store, { day: today, overall: "fail", report: report(today, "fail") });

    const adminId = await t.run(async (ctx) => ctx.db.insert("users", { email: ADMIN }));
    const admin = t.withIdentity({ subject: adminId, email: ADMIN });
    const got = await admin.query(api.dailyReport.latest, {});
    // A red day says which part of the report was red; a day with nothing failing names nothing.
    expect(got.history).toEqual([
      { day: today, overall: "fail", failing: ["A"], red: [{ title: "A", status: "fail", summary: "s", lines: [] }] },
      { day: yesterday, overall: "ok", failing: [], red: [] },
    ]);
    expect(got.report.day).toBe(today);

    const strangerId = await t.run(async (ctx) => ctx.db.insert("users", { email: "s@x.com" }));
    await expect(t.withIdentity({ subject: strangerId, email: "s@x.com" }).query(api.dailyReport.latest, {})).rejects.toThrow(/Admin access required/);
  });
});

describe("dailyReport growth counts", () => {
  it("counts signed-in people by day, week and month, and new accounts beside the week before", async () => {
    const t = createTestContext();
    const day = 24 * 60 * 60 * 1000;
    await t.run(async (ctx) => {
      for (const ago of [0, 3, 20]) {
        const userId = await ctx.db.insert("users", { email: `u${ago}@example.com` });
        await ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId), lastActiveAt: Date.now() - ago * day - 1000, lastLoginAt: undefined });
      }
    });
    const f = await t.query(internal.dailyReport.facts, {});
    expect(f.growth.active).toEqual({ day: 1, week: 2, month: 3 });
    expect(f.growth.accounts).toEqual({ week: 3, before: 0 });
    expect(f.growth.alerts).toEqual({ week: 0, before: 0 });
  });
});
