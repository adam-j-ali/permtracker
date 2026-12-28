/**
 * The Telegram bot's evening message (/daily): the rows behind it and the counts only Convex holds. Each open row is
 * one chat's choice of parts (convex/lib/telegramDailyParts.ts); the evening sweep (`sweepDaily` in
 * convex/telegramSend.ts) reads the day's worded parts from the site once (/api/telegram-daily), adds the green card
 * timelines and consulate reports counted here, and sends each chat the parts it chose, claimed and charged before it
 * goes (its own daily pool, TELEGRAM_BUDGETS.daily, so it never spends what the alerts need), so overlapping runs
 * send once. A new bulletin, NVC reading or consulate update is told once a chat; a day with nothing in a chat's parts sends
 * nothing. /daily off, /stop, a blocked bot and five failed sends in a row close a row.
 */
import { v } from "convex/values";

import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { isGreenCardTimeline } from "./lib/communityTimeline";
import { easternDay } from "./lib/time";
import { chargeDailySend } from "./lib/telegramStore";

const CLOSE_AFTER_FAILURES = 5;
const PAGE = 200;

/** Close a chat's evening message: /stop, or Telegram refusing the chat for good. */
export async function closeDailyForChat(ctx: MutationCtx, chatId: string): Promise<boolean> {
  const row = await ctx.db.query("telegramDaily").withIndex("by_chat", (q) => q.eq("chatId", chatId)).first();
  if (!row || row.closedAt !== undefined) return false;
  await ctx.db.patch(row._id, { closedAt: Date.now() });
  return true;
}

const openRow = v.object({
  id: v.id("telegramDaily"),
  chatId: v.string(),
  parts: v.array(v.string()),
  lastSentDay: v.union(v.string(), v.null()),
  told: v.record(v.string(), v.string()),
});

/** One page of the open rows, for the evening sweep. */
export const openRows = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ rows: v.array(openRow), cursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, a) => {
    const page = await ctx.db
      .query("telegramDaily")
      .withIndex("by_closed", (q) => q.eq("closedAt", undefined))
      .paginate({ cursor: a.cursor, numItems: PAGE });
    return {
      rows: page.page.map((r) => ({
        id: r._id,
        chatId: r.chatId,
        parts: r.parts,
        lastSentDay: r.lastSentDay ?? null,
        told: { ...(r.lastBulletin ? { bulletin: r.lastBulletin } : {}), ...r.told },
      })),
      cursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

/** Claim a chat's message for the day before sending: false when it already went today, the row closed, or the day's
 * Telegram budget is spent (charged here, before the send). */
export const claimDaily = internalMutation({
  args: { id: v.id("telegramDaily"), day: v.string(), told: v.record(v.string(), v.string()) },
  returns: v.object({ send: v.boolean(), spent: v.boolean() }),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined || row.lastSentDay === a.day) return { send: false, spent: false };
    if (!(await chargeDailySend(ctx))) return { send: false, spent: true };
    await ctx.db.patch(a.id, { lastSentDay: a.day, told: { ...row.told, ...a.told } });
    return { send: true, spent: false };
  },
});

/** A failed send: the claim is put back for the next run, and five failures in a row close the row. */
export const unclaimDaily = internalMutation({
  args: {
    id: v.id("telegramDaily"),
    day: v.string(),
    lastSentDay: v.union(v.string(), v.null()),
    told: v.record(v.string(), v.string()),
    count: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.lastSentDay !== a.day) return null;
    const failures = row.failures + (a.count ? 1 : 0);
    await ctx.db.patch(a.id, {
      lastSentDay: a.lastSentDay ?? undefined,
      told: a.told,
      failures,
      ...(failures >= CLOSE_AFTER_FAILURES ? { closedAt: Date.now() } : {}),
    });
    return null;
  },
});

export const dailyDelivered = internalMutation({
  args: { id: v.id("telegramDaily") },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (row && row.failures !== 0) await ctx.db.patch(a.id, { failures: 0 });
    return null;
  },
});

/** The timelines part, counted where the timelines are kept: green card timelines shared and approved today, and
 * consulate reports posted today. Null when there were none. */
export const timelinesToday = internalQuery({
  args: { day: v.string() },
  returns: v.union(v.object({ timelines: v.number(), consulates: v.number() }), v.null()),
  handler: async (ctx, a) => {
    let timelines = 0;
    for await (const r of ctx.db.query("communityTimelines").order("desc")) {
      if (easternDay(r._creationTime) < a.day) break;
      if (easternDay(r._creationTime) === a.day && r.status === "approved" && r.hiddenAt === undefined && isGreenCardTimeline(r)) timelines++;
    }
    let consulates = 0;
    for await (const r of ctx.db.query("consularReports").order("desc")) {
      if (easternDay(r._creationTime) < a.day) break;
      if (easternDay(r._creationTime) === a.day && r.hidden !== true) consulates++;
    }
    return timelines + consulates > 0 ? { timelines, consulates } : null;
  },
});
