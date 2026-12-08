/**
 * The admin panel's view of the Telegram bot (convex/telegramAlerts.ts, convex/telegramSend.ts): how many people use
 * it, what they follow, how many messages it sent against its daily budget, and what failed.
 *
 * SECURITY: requireAdmin(). A chat is named by its order of arrival ("Chat 3"), never by the ID Telegram gave it, and
 * a receipt by its block, never the number; a DOL case number is public record and is shown whole.
 *
 * @module convex/adminTelegram
 */

import { v } from "convex/values";

import { query } from "./_generated/server";
import { requireAdmin } from "./lib/admin";
import { TELEGRAM_BUDGETS, telegramWindowFor } from "./lib/alertBudgets";
import { lineName } from "./lib/bulletinLineNames";
import type { CountryKey } from "./lib/perm/calculators/priorityDate";
import { telegramToken } from "./lib/telegramDelivery";
import { telegramKind, type TelegramTarget } from "./lib/telegramKinds";
import { MS_PER_DAY } from "./lib/time";

/** Every follow ever made is read (a few hundred at most for a long while); past this the panel says so. */
const FOLLOWS_READ = 2000;
/** The newest follows listed. */
const FOLLOWS_SHOWN = 50;
/** A week of recorded errors read, of every sender, for the bot's own. */
const ERRORS_READ = 2000;

/** What a follow watches, in the panel's words. */
export function followTarget(f: TelegramTarget): string {
  switch (f.kind) {
    case "case":
      return f.caseNumber ?? "a DOL case";
    case "receipt":
      return f.receipt ? `a receipt in ${f.receipt.slice(0, 9)}` : "a receipt";
    case "block":
      return [f.block ?? "a receipt block", f.form ? `${f.form} only` : null].filter(Boolean).join(", ");
    case "bulletin":
      return f.category && f.country ? lineName(f.category, f.country as CountryKey) : "a bulletin line";
    case "queue":
      return [f.queue ?? "perm", f.filingMonth ?? "a month"].join(", ");
    case "employer":
      return f.employerName ?? f.employer ?? "an employer";
  }
}

const kindCounts = v.object({
  case: v.number(),
  receipt: v.number(),
  block: v.number(),
  bulletin: v.number(),
  queue: v.number(),
  employer: v.number(),
});

/** Open evening messages counted; past this the panel shows a floor. */
const DAILY_READ = 5000;

export const getTelegram = query({
  args: {},
  returns: v.object({
    /** Whether the bot's token is set on this deployment: without it nothing is sent. */
    botReady: v.boolean(),
    /** Chats with at least one open follow. */
    people: v.number(),
    /** Every chat that ever followed anything. */
    chatsEver: v.number(),
    /** Chats with the evening message (/daily) on. */
    daily: v.number(),
    open: kindCounts,
    stoppedLast7d: v.number(),
    sentLast24h: v.number(),
    sendLimit: v.number(),
    linksLast24h: v.number(),
    failedLast24h: v.number(),
    failedLast7d: v.number(),
    /** True when there were more follows than were read; the counts are then a floor. */
    capped: v.boolean(),
    follows: v.array(
      v.object({
        chat: v.string(),
        kind: telegramKind,
        target: v.string(),
        status: v.union(v.string(), v.null()),
        open: v.boolean(),
        createdAt: v.number(),
        lastCheckedAt: v.union(v.number(), v.null()),
        closedAt: v.union(v.number(), v.null()),
        failures: v.number(),
      }),
    ),
    recentFailures: v.array(v.object({ at: v.number(), operation: v.string(), message: v.string() })),
  }),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const now = Date.now();

    const rows = await ctx.db.query("telegramFollows").order("asc").take(FOLLOWS_READ + 1);
    const capped = rows.length > FOLLOWS_READ;
    const all = rows.slice(0, FOLLOWS_READ).sort((a, b) => a.createdAt - b.createdAt);

    // Chats numbered by their first follow, oldest first: stable as new chats arrive.
    const chatNo = new Map<string, number>();
    for (const f of all) if (!chatNo.has(f.chatId)) chatNo.set(f.chatId, chatNo.size + 1);

    const open = { case: 0, receipt: 0, block: 0, bulletin: 0, queue: 0, employer: 0 };
    const openChats = new Set<string>();
    let stoppedLast7d = 0;
    for (const f of all) {
      if (f.closedAt === undefined) {
        open[f.kind] += 1;
        openChats.add(f.chatId);
      } else if (f.closedAt >= now - 7 * MS_PER_DAY) {
        stoppedLast7d += 1;
      }
    }

    const follows = [...all]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, FOLLOWS_SHOWN)
      .map((f) => ({
        chat: `Chat ${chatNo.get(f.chatId)}`,
        kind: f.kind,
        target: followTarget(f),
        status: f.lastSeenStatus ?? null,
        open: f.closedAt === undefined,
        createdAt: f.createdAt,
        lastCheckedAt: f.lastCheckedAt ?? null,
        closedAt: f.closedAt ?? null,
        failures: f.failures,
      }));

    const used = async (key: string, limit: number) =>
      (
        await ctx.db
          .query("rateLimits")
          .withIndex("by_key_and_timestamp", (q) => q.eq("key", `${key}:all`).gte("timestamp", now - MS_PER_DAY))
          .take(limit + 50)
      ).length;
    const sendLimit = telegramWindowFor("send").limit;
    const sentLast24h = await used(TELEGRAM_BUDGETS.send.key, sendLimit);
    const linksLast24h = await used(TELEGRAM_BUDGETS.link.key, telegramWindowFor("link").limit);

    // The bot's own failures: every Telegram module records under its name (telegramSend.sweep, .reply, ...).
    const errors = (
      await ctx.db
        .query("systemErrors")
        .withIndex("by_created_at", (q) => q.gte("createdAt", now - 7 * MS_PER_DAY))
        .order("desc")
        .take(ERRORS_READ)
    ).filter((e) => e.operation.startsWith("telegram"));

    return {
      botReady: telegramToken() !== null,
      people: openChats.size,
      chatsEver: chatNo.size,
      daily: (await ctx.db.query("telegramDaily").withIndex("by_closed", (q) => q.eq("closedAt", undefined)).take(DAILY_READ)).length,
      open,
      stoppedLast7d,
      sentLast24h,
      sendLimit,
      linksLast24h,
      failedLast24h: errors.filter((e) => e.createdAt >= now - MS_PER_DAY).length,
      failedLast7d: errors.length,
      capped,
      follows,
      recentFailures: errors.slice(0, 10).map((e) => ({ at: e.createdAt, operation: e.operation, message: e.message.slice(0, 300) })),
    };
  },
});
