/**
 * Mutation-side helpers for the Telegram alerts (convex/telegramAlerts.ts), shared with the modules that find the
 * changes: the USCIS checker's results (convex/uscisAlerts.ts) and the block loads (convex/blockAlerts.ts).
 *
 * An open receipt follow holds its receipt in `uscisReceipts` exactly as a confirmed email watch or a browser
 * notification does (one of its `watchers`), so the checker asks USCIS about it; closing it lets go
 * (`dropWatcher`). A closed follow is kept, marked, and deleted 90 days on (convex/retention.ts).
 */
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { TELEGRAM_BUDGETS, TELEGRAM_CHAT_REPLY_LIMIT, telegramWindowFor } from "./alertBudgets";
import { checkAndRecordRateLimit } from "./rateLimit";
import { dropWatcher } from "./uscisWatchStore";

type Reader = Pick<QueryCtx, "db">;

/**
 * Whether the bot may answer this chat now: its hourly share of replies, then the day's sends, both charged here.
 * False means silence, so a stranger can't make the bot talk on.
 */
export async function mayReply(ctx: MutationCtx, chatHash: string): Promise<boolean> {
  const perChat = await checkAndRecordRateLimit(ctx, chatHash, "telegram-chat-reply", TELEGRAM_CHAT_REPLY_LIMIT);
  if (!perChat.allowed) return false;
  return await chargeSend(ctx);
}

/** The account a chat is linked to (convex/telegramAccount.ts), or null. */
export async function chatAccount(ctx: Reader, chatId: string): Promise<Doc<"telegramAccounts"> | null> {
  return await ctx.db
    .query("telegramAccounts")
    .withIndex("by_chat", (q) => q.eq("chatId", chatId))
    .first();
}

/** Undo a chat's link to an account: the row goes, a code waiting on it with it. True when there was one. */
export async function unlinkChatAccount(ctx: MutationCtx, chatId: string): Promise<boolean> {
  const rows = await ctx.db
    .query("telegramAccounts")
    .withIndex("by_chat", (q) => q.eq("chatId", chatId))
    .take(10);
  for (const row of rows) await ctx.db.delete(row._id);
  return rows.length > 0;
}

/** Open follows read for one receipt or block: past this many chats on one, the rest wait for the next check. */
export const OPEN_FOLLOWS_READ = 500;

/**
 * Charge one message against the day's Telegram sends, before it goes. False when the day is spent: nothing is
 * sent, and whatever owed it stays owed for the next run.
 */
export async function chargeSend(ctx: MutationCtx): Promise<boolean> {
  return (await checkAndRecordRateLimit(ctx, "all", TELEGRAM_BUDGETS.send.key, telegramWindowFor("send"))).allowed;
}

/** Charge one evening message (/daily) against its own day's pool, before it goes: false when the day is spent. */
export async function chargeDailySend(ctx: MutationCtx): Promise<boolean> {
  return (await checkAndRecordRateLimit(ctx, "all", TELEGRAM_BUDGETS.daily.key, telegramWindowFor("daily"))).allowed;
}

/** Charge one answer to /today (or /daily now) against its own day's pool, before it's scheduled: false when spent. */
export async function chargeDailyNow(ctx: MutationCtx): Promise<boolean> {
  return (await checkAndRecordRateLimit(ctx, "all", TELEGRAM_BUDGETS.dailyNow.key, telegramWindowFor("dailyNow"))).allowed;
}

/** Charge one lookup (/office, /nvc, /consulate) against its own day's pool, before it's scheduled: false when spent. */
export async function chargeLookup(ctx: MutationCtx): Promise<boolean> {
  return (await checkAndRecordRateLimit(ctx, "all", TELEGRAM_BUDGETS.lookup.key, telegramWindowFor("lookup"))).allowed;
}

/** Close one follow, and let go of its receipt. A follow already closed is left as it is. */
export async function closeFollow(ctx: MutationCtx, row: Doc<"telegramFollows">): Promise<boolean> {
  if (row.closedAt !== undefined) return false;
  await ctx.db.patch(row._id, { closedAt: Date.now() });
  if (row.kind === "receipt" && row.receipt) await dropWatcher(ctx, row.receipt);
  return true;
}

export async function openReceiptFollows(ctx: Reader, receipt: string): Promise<Doc<"telegramFollows">[]> {
  return await ctx.db
    .query("telegramFollows")
    .withIndex("by_receipt_closed", (q) => q.eq("receipt", receipt).eq("closedAt", undefined))
    .take(OPEN_FOLLOWS_READ);
}

/**
 * What the checker found for `receipt`, as its Telegram follows read it. A follow with no baseline yet takes this
 * status silently. True when any open follow was last told a different status: a message is owed.
 */
export async function telegramOwed(ctx: MutationCtx, receipt: string, status: string): Promise<boolean> {
  let owed = false;
  for (const row of await openReceiptFollows(ctx, receipt)) {
    if (row.lastSeenStatus === undefined) {
      await ctx.db.patch(row._id, { lastSeenStatus: status, lastCheckedAt: Date.now() });
      continue;
    }
    if (row.lastSeenStatus !== status) owed = true;
  }
  return owed;
}

/** A receipt decided a year ago with nothing new: its Telegram follows end with its email watches. */
export async function retireTelegramFollows(ctx: MutationCtx, receipt: string): Promise<number> {
  let closed = 0;
  for (const row of await openReceiptFollows(ctx, receipt)) if (await closeFollow(ctx, row)) closed++;
  return closed;
}

/** True when any chat follows `block`, so a load knows to schedule the send. */
export async function blockHasTelegram(ctx: Reader, block: string): Promise<boolean> {
  const row = await ctx.db
    .query("telegramFollows")
    .withIndex("by_block_closed", (q) => q.eq("block", block).eq("closedAt", undefined))
    .first();
  return row !== null;
}
