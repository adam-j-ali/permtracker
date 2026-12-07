/**
 * The day's count of browser notifications and Telegram messages, for the morning report (convex/dailyReport.ts).
 * Each send run adds its totals once, at its end; an empty run writes nothing. Counts only: never a receipt, a chat
 * or a browser.
 *
 * @module convex/channelSends
 */
import { v } from "convex/values";

import { internalMutation, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { createLogger } from "./lib/logging";
import { easternDay } from "./lib/time";

const log = createLogger("ChannelSends");

export type SendChannel = "push" | "telegram";

export interface ChannelRun {
  sent: number;
  failed: number;
  closed: number;
  /** 1 when the run stopped with messages still owed. */
  held?: number;
}

export const count = internalMutation({
  args: {
    channel: v.union(v.literal("push"), v.literal("telegram")),
    sent: v.number(),
    failed: v.number(),
    closed: v.number(),
    held: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, a) => {
    const day = easternDay(Date.now());
    const row = await ctx.db
      .query("channelSendDays")
      .withIndex("by_day_channel", (q) => q.eq("day", day).eq("channel", a.channel))
      .unique();
    if (row) {
      await ctx.db.patch(row._id, {
        sent: row.sent + a.sent,
        failed: row.failed + a.failed,
        closed: row.closed + a.closed,
        held: row.held + a.held,
      });
    } else {
      await ctx.db.insert("channelSendDays", { day, channel: a.channel, sent: a.sent, failed: a.failed, closed: a.closed, held: a.held });
    }
    return null;
  },
});

/** Add one run's totals. Never throws: a count that can't be written mustn't undo a run whose messages went. */
export async function countRun(ctx: Pick<ActionCtx, "runMutation">, channel: SendChannel, run: ChannelRun): Promise<void> {
  const held = run.held || 0;
  if (run.sent + run.failed + run.closed + held === 0) return;
  try {
    await ctx.runMutation(internal.channelSends.count, { channel, sent: run.sent, failed: run.failed, closed: run.closed, held });
  } catch (error) {
    log.error("the run's count wasn't written", { channel, error: error instanceof Error ? error.message : String(error) });
  }
}
