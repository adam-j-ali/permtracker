/**
 * The admin view of the Telegram bot (convex/adminTelegram.ts): who uses it, what they follow, what it sent and what
 * failed. A chat is shown by its order of arrival, never its Telegram ID, and a receipt by its block, never the number.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { followStatus } from "../adminTelegram";
import { TELEGRAM_BUDGETS } from "../lib/alertBudgets";

const ADMIN = "admin@telegram-test.com";
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

beforeEach(() => vi.stubEnv("ADMIN_EMAIL", ADMIN));
afterEach(() => vi.unstubAllEnvs());

describe("adminTelegram.getTelegram", () => {
  it("refuses everyone who is not the admin", async () => {
    const t = createTestContext();
    const id = await t.run(async (ctx) => ctx.db.insert("users", { email: "stranger@example.com" }));
    await expect(t.withIdentity({ subject: id, email: "stranger@example.com" }).query(api.adminTelegram.getTelegram, {})).rejects.toThrow(
      /Admin access required/,
    );
  });

  it("counts people, follows by kind, sends and failures, and never shows a chat ID or a receipt number", async () => {
    const t = createTestContext();
    const adminId = await t.run(async (ctx) => ctx.db.insert("users", { email: ADMIN }));
    const now = Date.now();
    await t.run(async (ctx) => {
      const follow = (chatId: string, over: Record<string, unknown>, ageH: number) =>
        ctx.db.insert("telegramFollows", { chatId, failures: 0, createdAt: now - ageH * HOUR, ...over } as never);
      await follow("5550000001", { kind: "case", caseNumber: "G-100-26123-456789", lastSeenStatus: "ANALYST REVIEW" }, 72);
      await follow("5550000001", { kind: "receipt", receipt: "IOE0000000012" }, 70);
      await follow("5550000002", { kind: "receipt", receipt: "IOE0000000034" }, 30);
      await follow("5550000002", { kind: "block", block: "IOE091234", form: "I-485" }, 29);
      await follow("5550000003", { kind: "bulletin", category: "EB2", country: "india" }, 5);
      // Stopped three days ago: counted as stopped this week, not as a person now.
      await follow("5550000004", { kind: "case", caseNumber: "G-100-26000-000001", closedAt: now - 3 * DAY, failures: 5 }, 200);
      for (let i = 0; i < 12; i++) {
        await ctx.db.insert("rateLimits", { key: `${TELEGRAM_BUDGETS.send.key}:all`, identifier: "all", action: TELEGRAM_BUDGETS.send.key, timestamp: now - i * HOUR });
      }
      await ctx.db.insert("rateLimits", { key: `${TELEGRAM_BUDGETS.send.key}:all`, identifier: "all", action: TELEGRAM_BUDGETS.send.key, timestamp: now - 2 * DAY });
      await ctx.db.insert("rateLimits", { key: `${TELEGRAM_BUDGETS.link.key}:all`, identifier: "all", action: TELEGRAM_BUDGETS.link.key, timestamp: now - HOUR });
      const err = (operation: string, ageH: number) =>
        ctx.db.insert("systemErrors", { source: "action", operation, message: "Telegram 400", resolved: false, createdAt: now - ageH * HOUR });
      await err("telegramSend.sweep", 2);
      await err("telegramSend.reply", 50);
      await err("caseAlerts.send", 1); // another sender's failure is not the bot's
      // Two chats with the evening message on, one that turned it off.
      await ctx.db.insert("telegramDaily", { chatId: "5550000001", parts: ["perm"], createdAt: now, failures: 0 });
      await ctx.db.insert("telegramDaily", { chatId: "5550000005", parts: ["uscis"], createdAt: now, failures: 0 });
      await ctx.db.insert("telegramDaily", { chatId: "5550000006", parts: ["perm"], createdAt: now, closedAt: now, failures: 0 });
    });

    const d = await t.withIdentity({ subject: adminId, email: ADMIN }).query(api.adminTelegram.getTelegram, {});
    expect(d.people).toBe(3);
    expect(d.chatsEver).toBe(4);
    expect(d.daily).toBe(2);
    expect(d.open).toEqual({ case: 1, receipt: 2, block: 1, bulletin: 1, queue: 0, month: 0, employer: 0 });
    expect(d.stoppedLast7d).toBe(1);
    expect(d.sentLast24h).toBe(12);
    expect(d.sendLimit).toBe(TELEGRAM_BUDGETS.send.limit);
    expect(d.linksLast24h).toBe(1);
    expect(d.failedLast24h).toBe(1);
    expect(d.failedLast7d).toBe(2);
    // Chats are numbered by their first follow, oldest first; the list is newest first.
    expect(d.follows.map((f) => f.chat)).toEqual(["Chat 4", "Chat 3", "Chat 3", "Chat 2", "Chat 2", "Chat 1"]);
    expect(d.follows[0]).toMatchObject({ chat: "Chat 4", kind: "bulletin", target: "EB-2 India", open: true });
    expect(d.follows.find((f) => f.kind === "case" && f.open)).toMatchObject({ chat: "Chat 2", target: "G-100-26123-456789", status: "ANALYST REVIEW" });
    expect(d.follows.find((f) => !f.open)).toMatchObject({ chat: "Chat 1", failures: 5 });
    const text = JSON.stringify(d);
    expect(text).not.toMatch(/555000000[1-4]/);
    expect(text).not.toMatch(/IOE0000000012|IOE0000000034/);
    expect(d.follows.filter((f) => f.kind === "receipt").map((f) => f.target)).toEqual(["a receipt in IOE000000", "a receipt in IOE000000"]);
    expect(d.follows.find((f) => f.kind === "block")?.target).toBe("IOE091234, I-485 only");
  });
});

describe("followStatus: what each kind of follow last saw", () => {
  it("reads a case's and a receipt's status, and nothing for one not read yet", () => {
    expect(followStatus({ kind: "case", lastSeenStatus: "Analyst Review" })).toBe("Analyst Review");
    expect(followStatus({ kind: "receipt" })).toBeNull();
  });

  it("reads a bulletin line's month and cutoff, never \"not read\" once it has them", () => {
    expect(followStatus({ kind: "bulletin", lastSeenBulletin: "2026-12", lastSeenCutoff: "2024-03-01" })).toMatch(/^December 2026 bulletin: /);
    expect(followStatus({ kind: "bulletin", lastSeenBulletin: "2026-12", lastSeenCutoff: "C" })).toBe("December 2026 bulletin: current");
    expect(followStatus({ kind: "bulletin" })).toBeNull();
  });

  it("says whether DOL reached a queue month, and that a block or an employer is being watched", () => {
    expect(followStatus({ kind: "queue", toldKeys: ["queue-reached"] })).toBe("DOL reached the month, told");
    expect(followStatus({ kind: "queue", lastCheckedAt: 1 })).toBe("Waiting for DOL to reach the month");
    expect(followStatus({ kind: "month" })).toBe("Waiting for USCIS to reach the month");
    expect(followStatus({ kind: "block", toldKeys: ["a"], lastCheckedAt: 1 })).toBe("Watching for moves");
    expect(followStatus({ kind: "employer" })).toBeNull();
  });
});
