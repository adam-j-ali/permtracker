import { describe, expect, it } from "vitest";

import { createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { RETENTION_DAYS } from "../retention";

const DAY = 86_400_000;

describe("operational log retention", () => {
  setupSchedulerTests();

  async function seed(t: ReturnType<typeof createTestContext>) {
    await t.run(async (ctx) => {
      await ctx.db.insert("systemErrors", { source: "cron", operation: "x", message: "m", resolved: false, createdAt: Date.now() });
      await ctx.db.insert("apiUsage", { provider: "tavily", date: "2026-09-29", count: 3 });
      await ctx.db.insert("marketingEvents", {
        svixId: "msg_1", email: "a@example.com", contactId: "c1", eventType: "contact.created",
        unsubscribed: false, occurredAt: Date.now(), rawPayload: "{}",
      });
    });
  }

  const counts = (t: ReturnType<typeof createTestContext>) =>
    t.run(async (ctx) => ({
      systemErrors: (await ctx.db.query("systemErrors").collect()).length,
      apiUsage: (await ctx.db.query("apiUsage").collect()).length,
      marketingEvents: (await ctx.db.query("marketingEvents").collect()).length,
    }));

  it("keeps everything inside its horizon", async () => {
    const t = createTestContext();
    await seed(t);
    await t.mutation(internal.retention.pruneOperationalLogs, { now: Date.now() + 30 * DAY });
    expect(await counts(t)).toEqual({ systemErrors: 1, apiUsage: 1, marketingEvents: 1 });
  });

  it("deletes each table's rows once they pass that table's own horizon", async () => {
    const t = createTestContext();
    await seed(t);
    const past = (d: number) => Date.now() + (d + 1) * DAY;
    await t.mutation(internal.retention.pruneOperationalLogs, { now: past(RETENTION_DAYS.apiUsage) });
    expect(await counts(t)).toEqual({ systemErrors: 1, apiUsage: 0, marketingEvents: 1 });
    await t.mutation(internal.retention.pruneOperationalLogs, { now: past(RETENTION_DAYS.systemErrors) });
    expect(await counts(t)).toEqual({ systemErrors: 0, apiUsage: 0, marketingEvents: 1 });
    await t.mutation(internal.retention.pruneOperationalLogs, { now: past(RETENTION_DAYS.marketingEvents) });
    expect(await counts(t)).toEqual({ systemErrors: 0, apiUsage: 0, marketingEvents: 0 });
  });
});

describe("unconfirmed case-alert sign-ups", () => {
  setupSchedulerTests();

  it("drops a sign-up nobody confirmed past the horizon, and keeps confirmed and recent ones", async () => {
    const t = createTestContext();
    const { UNCONFIRMED_CASE_ALERT_DAYS } = await import("../retention");
    await t.run(async (ctx) => {
      const base = { caseNumber: "G-100-25324-425560", createdAt: Date.now() };
      await ctx.db.insert("caseStatusAlerts", { ...base, email: "never@example.com" });
      await ctx.db.insert("caseStatusAlerts", { ...base, email: "yes@example.com", confirmedAt: Date.now() });
    });
    await t.mutation(internal.retention.pruneOperationalLogs, { now: Date.now() + 10 * DAY });
    expect(await t.run(async (ctx) => (await ctx.db.query("caseStatusAlerts").collect()).length)).toBe(2);
    const res = await t.mutation(internal.retention.pruneOperationalLogs, {
      now: Date.now() + (UNCONFIRMED_CASE_ALERT_DAYS + 1) * DAY,
    });
    expect(res.unconfirmedCaseAlerts).toBe(1);
    const left = await t.run(async (ctx) => (await ctx.db.query("caseStatusAlerts").collect()).map((r) => r.email));
    expect(left).toEqual(["yes@example.com"]);
  });

  it("never reschedules itself over young sign-ups it can't delete yet", async () => {
    // More than a run reads, all inside the horizon: rescheduling on them would read the same rows forever.
    const t = createTestContext();
    await t.run(async (ctx) => {
      for (let i = 0; i < 2_001; i++) {
        await ctx.db.insert("caseStatusAlerts", { caseNumber: "G-100-25324-425560", email: `n${i}@example.com`, createdAt: Date.now() });
      }
    });
    const res = await t.mutation(internal.retention.pruneOperationalLogs, { now: Date.now() });
    expect(res.unconfirmedCaseAlerts).toBe(0);
    const again = await t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("pruneOperationalLogs")),
    );
    expect(again).toEqual([]);
  }, 120_000);
});

describe("unconfirmed queue, bulletin and employer sign-ups", () => {
  setupSchedulerTests();

  it("go past the same horizon; confirmed, stopped and recent ones stay", async () => {
    const t = createTestContext();
    const { UNCONFIRMED_CASE_ALERT_DAYS } = await import("../retention");
    const now = Date.now();
    const old = now - (UNCONFIRMED_CASE_ALERT_DAYS + 1) * DAY;
    await t.run(async (ctx) => {
      await ctx.db.insert("dolQueueAlerts", { email: "q-never@example.com", filingMonth: "2026-01", createdAt: old });
      await ctx.db.insert("dolQueueAlerts", { email: "q-yes@example.com", filingMonth: "2026-01", createdAt: old, confirmedAt: old });
      await ctx.db.insert("dolQueueAlerts", { email: "q-new@example.com", filingMonth: "2026-01", createdAt: now });
      await ctx.db.insert("bulletinAlerts", { email: "b-never@example.com", category: "EB2", country: "INDIA", createdAt: old });
      await ctx.db.insert("bulletinAlerts", { email: "b-stopped@example.com", category: "EB2", country: "INDIA", createdAt: old, unsubscribedAt: old });
      await ctx.db.insert("employerAlerts", { email: "e-never@example.com", slug: "acme", employerName: "Acme", createdAt: old });
      await ctx.db.insert("employerAlerts", { email: "e-yes@example.com", slug: "acme", employerName: "Acme", createdAt: old, confirmedAt: old });
    });
    const res = await t.mutation(internal.retention.pruneOperationalLogs, { now });
    expect(res.unconfirmedOtherAlerts).toBe(3);
    const left = await t.run(async (ctx) => [
      ...(await ctx.db.query("dolQueueAlerts").collect()),
      ...(await ctx.db.query("bulletinAlerts").collect()),
      ...(await ctx.db.query("employerAlerts").collect()),
    ].map((r) => r.email).sort());
    expect(left).toEqual(["b-stopped@example.com", "e-yes@example.com", "q-new@example.com", "q-yes@example.com"]);
  });

  it("reach an unconfirmed sign-up behind more confirmed ones than a run reads", async () => {
    // Confirmed rows are never deleted, so a read of the oldest rows would stop on them every day.
    const t = createTestContext();
    const { UNCONFIRMED_CASE_ALERT_DAYS } = await import("../retention");
    const now = Date.now();
    const old = now - (UNCONFIRMED_CASE_ALERT_DAYS + 1) * DAY;
    await t.run(async (ctx) => {
      for (let i = 0; i < 2_001; i++) {
        await ctx.db.insert("dolQueueAlerts", { email: `q${i}@example.com`, filingMonth: "2026-01", createdAt: old - 1, confirmedAt: old });
      }
      await ctx.db.insert("dolQueueAlerts", { email: "q-never@example.com", filingMonth: "2026-01", createdAt: old });
    });
    const res = await t.mutation(internal.retention.pruneOperationalLogs, { now });
    expect(res.unconfirmedOtherAlerts).toBe(1);
    const never = await t.run(async (ctx) =>
      ctx.db.query("dolQueueAlerts").withIndex("by_email", (q) => q.eq("email", "q-never@example.com")).first(),
    );
    expect(never).toBeNull();
  }, 120_000);
});

describe("unconfirmed digest and product-news sign-ups", () => {
  setupSchedulerTests();

  // The Privacy Policy says an email sign-up nobody confirms is deleted after 30 days.
  // These two lists are sign-ups too.
  it("go past the same horizon; confirmed, stopped and recent ones stay", async () => {
    const t = createTestContext();
    const { UNCONFIRMED_CASE_ALERT_DAYS } = await import("../retention");
    const now = Date.now();
    const old = now - (UNCONFIRMED_CASE_ALERT_DAYS + 1) * DAY;
    await t.run(async (ctx) => {
      for (const table of ["newsSubscribers", "newsletterSubscribers"] as const) {
        await ctx.db.insert(table, { email: `${table}-never@example.com`, createdAt: old });
        await ctx.db.insert(table, { email: `${table}-yes@example.com`, createdAt: old, confirmedAt: old });
        await ctx.db.insert(table, { email: `${table}-stopped@example.com`, createdAt: old, unsubscribedAt: old });
        await ctx.db.insert(table, { email: `${table}-new@example.com`, createdAt: now });
      }
    });
    const res = await t.mutation(internal.retention.pruneOperationalLogs, { now });
    expect(res.unconfirmedOtherAlerts).toBe(2);
    const left = await t.run(async (ctx) => [
      ...(await ctx.db.query("newsSubscribers").collect()),
      ...(await ctx.db.query("newsletterSubscribers").collect()),
    ].map((r) => r.email).sort());
    expect(left).toEqual([
      "newsSubscribers-new@example.com",
      "newsSubscribers-stopped@example.com",
      "newsSubscribers-yes@example.com",
      "newsletterSubscribers-new@example.com",
      "newsletterSubscribers-stopped@example.com",
      "newsletterSubscribers-yes@example.com",
    ]);
  });
});

describe("tool cache cleanup", () => {
  setupSchedulerTests();

  async function seedCache(t: ReturnType<typeof createTestContext>, expiresAt: number[]) {
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { email: "cache@example.com" });
      const conversationId = await ctx.db.insert("conversations", {
        userId, title: "c", isArchived: false, createdAt: Date.now(), updatedAt: Date.now(),
      });
      for (const [i, at] of expiresAt.entries()) {
        await ctx.db.insert("toolCache", {
          conversationId, toolName: "query_cases", queryHash: `h${i}`, queryParams: "{}",
          result: "{}", createdAt: Date.now(), expiresAt: at,
        });
      }
    });
  }

  const remaining = (t: ReturnType<typeof createTestContext>) =>
    t.run(async (ctx) => (await ctx.db.query("toolCache").collect()).map((r) => r.queryHash).sort());

  it("the daily retention run removes expired entries and keeps live ones", async () => {
    const t = createTestContext();
    await seedCache(t, [Date.now() - 1000, Date.now() + DAY]);
    await t.mutation(internal.retention.pruneOperationalLogs, {});
    await finishScheduledFunctions(t);
    expect(await remaining(t)).toEqual(["h1"]);
  });

  it("keeps going while it finds a full batch", async () => {
    const t = createTestContext();
    await seedCache(t, [1, 2, 3, 4, 5].map((n) => Date.now() - n * 1000));
    expect(await t.mutation(internal.toolCache.cleanExpired, { batchSize: 2 })).toBe(2);
    await finishScheduledFunctions(t);
    expect(await remaining(t)).toEqual([]);
  });
});

describe("stopped browser notifications", () => {
  setupSchedulerTests();

  it("deletes a stopped subscription 90 days after it stopped, and keeps open and recently stopped ones", async () => {
    const t = createTestContext();
    const { STOPPED_PUSH_DAYS } = await import("../retention");
    expect(STOPPED_PUSH_DAYS).toBe(90);
    const now = Date.now();
    await t.run(async (ctx) => {
      const base = { subscription: "{}", failures: 0, createdAt: now - 200 * DAY };
      await ctx.db.insert("caseStatusPushAlerts", { ...base, caseNumber: "G-100-25001-000001", endpointHash: "old" , closedAt: now - 91 * DAY });
      await ctx.db.insert("caseStatusPushAlerts", { ...base, caseNumber: "G-100-25001-000002", endpointHash: "recent", closedAt: now - 30 * DAY });
      await ctx.db.insert("caseStatusPushAlerts", { ...base, caseNumber: "G-100-25001-000003", endpointHash: "open" });
      await ctx.db.insert("bulletinPushAlerts", { ...base, category: "EB2", country: "INDIA", endpointHash: "old", closedAt: now - 120 * DAY });
      await ctx.db.insert("bulletinPushAlerts", { ...base, category: "EB3", country: "INDIA", endpointHash: "open" });
    });
    const out = await t.mutation(internal.retention.pruneOperationalLogs, { now });
    expect(out.stoppedPush).toBe(2);
    const left = await t.run(async (ctx) => ({
      cases: (await ctx.db.query("caseStatusPushAlerts").collect()).map((r) => r.endpointHash).sort(),
      lines: (await ctx.db.query("bulletinPushAlerts").collect()).map((r) => r.endpointHash).sort(),
    }));
    expect(left).toEqual({ cases: ["open", "recent"], lines: ["open"] });
  });

  it("deletes a Telegram evening message 90 days after it was turned off, and keeps open and recently closed ones", async () => {
    // Arrange
    const t = createTestContext();
    const now = Date.now();
    await t.run(async (ctx) => {
      const base = { parts: ["perm"], failures: 0, createdAt: now - 200 * DAY };
      await ctx.db.insert("telegramDaily", { ...base, chatId: "old", closedAt: now - 91 * DAY });
      await ctx.db.insert("telegramDaily", { ...base, chatId: "recent", closedAt: now - 30 * DAY });
      await ctx.db.insert("telegramDaily", { ...base, chatId: "open" });
    });
    // Act
    const out = await t.mutation(internal.retention.pruneOperationalLogs, { now });
    // Assert
    expect(out.stoppedPush).toBe(1);
    const left = await t.run(async (ctx) => (await ctx.db.query("telegramDaily").collect()).map((r) => r.chatId).sort());
    expect(left).toEqual(["open", "recent"]);
  });
});

describe("deleted cases' copies", () => {
  setupSchedulerTests();

  it("erases a deleted case's copy and its change history 30 days after the deletion, and keeps who deleted it and when", async () => {
    const t = createTestContext();
    const { DELETED_CASE_DAYS } = await import("../lib/deletedCases");
    expect(DELETED_CASE_DAYS).toBe(30);
    const now = Date.now();
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { name: "Owner" });
      const row = (documentId: string, action: "create" | "update" | "delete", timestamp: number, tableName = "cases") =>
        ctx.db.insert("auditLogs", {
          userId, tableName, documentId, action, timestamp,
          changes: [{ field: "employerName", oldValue: '"Acme Corp"', newValue: '"Acme Corp"' }],
        });
      return {
        userId,
        oldCreate: await row("case-old", "create", now - 60 * DAY),
        oldUpdate: await row("case-old", "update", now - 50 * DAY),
        oldDelete: await row("case-old", "delete", now - (DELETED_CASE_DAYS + 1) * DAY),
        recentCreate: await row("case-recent", "create", now - 40 * DAY),
        recentDelete: await row("case-recent", "delete", now - (DELETED_CASE_DAYS - 1) * DAY),
        liveUpdate: await row("case-live", "update", now - 90 * DAY),
        oldNote: await row("note-old", "delete", now - 90 * DAY, "notifications"),
      };
    });
    await t.mutation(internal.retention.pruneOperationalLogs, { now });
    await finishScheduledFunctions(t);

    const after = await t.run(async (ctx) => {
      const get = async (id: (typeof ids)["oldCreate"]) => await ctx.db.get(id);
      return {
        oldCreate: await get(ids.oldCreate),
        oldUpdate: await get(ids.oldUpdate),
        oldDelete: await get(ids.oldDelete),
        recentCreate: await get(ids.recentCreate),
        recentDelete: await get(ids.recentDelete),
        liveUpdate: await get(ids.liveUpdate),
        oldNote: await get(ids.oldNote),
      };
    });
    // The case deleted more than 30 days ago: its history is gone, and its deletion keeps who and when, no copy.
    expect(after.oldCreate).toBeNull();
    expect(after.oldUpdate).toBeNull();
    expect(after.oldDelete).toMatchObject({ userId: ids.userId, action: "delete", documentId: "case-old" });
    expect(after.oldDelete!.changes).toBeUndefined();
    expect(after.oldDelete!.erasedAt).toBe(now);
    // Still inside the 30 days, a live case, and other tables' rows are untouched.
    expect(after.recentCreate!.changes).toHaveLength(1);
    expect(after.recentDelete!.changes).toHaveLength(1);
    expect(after.liveUpdate!.changes).toHaveLength(1);
    expect(after.oldNote!.changes).toHaveLength(1);

    // A second run finds nothing left to erase and doesn't start another.
    const out = await t.mutation(internal.retention.eraseDeletedCaseCopies, { now });
    expect(out).toEqual({ copies: 0, history: 0 });
    const pending = await t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).filter(
        (j) => j.name.includes("eraseDeletedCaseCopies") && j.state.kind === "pending",
      ),
    );
    expect(pending).toEqual([]);
  });

  it("keeps going over a long history, a batch at a time", async () => {
    const t = createTestContext();
    const { DELETED_CASE_DAYS } = await import("../lib/deletedCases");
    const { ERASE_BATCH } = await import("../retention");
    const now = Date.now();
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { name: "Owner" });
      for (let i = 0; i < ERASE_BATCH + 5; i++) {
        await ctx.db.insert("auditLogs", { userId, tableName: "cases", documentId: "busy", action: "update", timestamp: now - 90 * DAY });
      }
      await ctx.db.insert("auditLogs", {
        userId, tableName: "cases", documentId: "busy", action: "delete", timestamp: now - (DELETED_CASE_DAYS + 2) * DAY,
        changes: [{ field: "employerName", oldValue: '"Busy Co"' }],
      });
    });
    const first = await t.mutation(internal.retention.eraseDeletedCaseCopies, { now });
    expect(first).toEqual({ copies: 0, history: ERASE_BATCH });
    await finishScheduledFunctions(t);
    const left = await t.run(async (ctx) => await ctx.db.query("auditLogs").collect());
    expect(left).toHaveLength(1);
    expect(left[0]!.changes).toBeUndefined();
    expect(left[0]!.erasedAt).toBe(now);
  });
});

describe("eraseLoggedWords", () => {
  const val = (field: string, oldValue: string) => ({ field, oldValue });
  async function seeded() {
    const t = createTestContext();
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { name: "Owner" });
      const row = (tableName: string, action: "create" | "update" | "delete", documentId: string, changes: { field: string; oldValue?: string; newValue?: string }[]) =>
        ctx.db.insert("auditLogs", { userId, tableName, documentId, action, timestamp: 1, changes });
      await row("notifications", "delete", "n1", [val("title", '"T"'), val("message", '"M"'), val("isRead", "true")]);
      await row("notifications", "delete", "n2", [val("type", '"system"'), val("isRead", "false")]);
      await row("conversations", "delete", "c1", [val("title", '"First words"'), val("summary", '"S"'), val("createdAt", "1")]);
      await row("jobDescriptionTemplates", "delete", "j1", [val("name", '"N"'), val("description", '"D"'), val("usageCount", "2")]);
      // A template's making holds its words too; a notification's or another table's row is never touched.
      await row("jobDescriptionTemplates", "create", "j2", [{ field: "name", newValue: '"N2"' }, { field: "usageCount", newValue: "0" }]);
      // Logged since by the field's name alone: it holds no word.
      await row("jobDescriptionTemplates", "update", "j3", [{ field: "description" }]);
      await row("notifications", "create", "n3", [{ field: "title", newValue: '"Kept"' }]);
      await row("cases", "delete", "k1", [val("title", '"Kept"')]);
    });
    const rows = () => t.run(async (ctx) => await ctx.db.query("auditLogs").collect());
    return { t, rows };
  }

  it("counts the rows and changes nothing when only asked to count, or when the count isn't the one approved", async () => {
    const { t, rows } = await seeded();
    const before = await rows();
    const counted = { rows: 4, erased: 0, byTable: { notifications: 1, conversations: 1, jobDescriptionTemplates: 2 } };
    expect(await t.mutation(internal.retention.eraseLoggedWords, {})).toEqual(counted);
    await expect(t.mutation(internal.retention.eraseLoggedWords, { approvedRows: 5 })).rejects.toThrow("4 rows hold words, 5 were approved");
    expect(await rows()).toEqual(before);
  });

  it("takes the words out of those rows, keeps every other fact and row, and finds none the second time", async () => {
    const { t, rows } = await seeded();
    expect(await t.mutation(internal.retention.eraseLoggedWords, { approvedRows: 4 })).toMatchObject({ rows: 4, erased: 4 });
    const after = await rows();
    expect(after).toHaveLength(8);
    const of = (id: string) => after.find((r) => r.documentId === id)!.changes;
    expect(of("n1")).toEqual([{ field: "title" }, { field: "message" }, val("isRead", "true")]);
    expect(of("n2")).toEqual([val("type", '"system"'), val("isRead", "false")]);
    expect(of("c1")).toEqual([{ field: "title" }, { field: "summary" }, val("createdAt", "1")]);
    expect(of("j1")).toEqual([{ field: "name" }, { field: "description" }, val("usageCount", "2")]);
    expect(of("j2")).toEqual([{ field: "name" }, { field: "usageCount", newValue: "0" }]);
    expect(of("j3")).toEqual([{ field: "description" }]);
    expect(of("n3")).toEqual([{ field: "title", newValue: '"Kept"' }]);
    expect(of("k1")).toEqual([val("title", '"Kept"')]);
    expect(await t.mutation(internal.retention.eraseLoggedWords, {})).toMatchObject({ rows: 0 });
  });
});
