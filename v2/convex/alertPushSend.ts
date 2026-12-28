"use node";

import type { FunctionReturnType } from "convex/server";
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction, type ActionCtx } from "./_generated/server";
import { dueKeys } from "./blockAlerts";
import { PUSH_SEND_CAP } from "./lib/alertBudgets";
import { countRun } from "./channelSends";
import { notePass } from "./newsPasses";
import { recordError } from "./lib/errorRecording";
import { createLogger } from "./lib/logging";
import { pushKeysReady, sendPush, type PushOutcome } from "./lib/pushDelivery";
import { blockPush, receiptPush } from "./lib/uscisPushWords";
import { queuePush } from "./lib/queueReachedWords";
import { easternDay } from "./lib/time";
import { employerPush, freshMoves, groupMoveRows, readDoc, unheard } from "./employerAlerts";
import { queueValidator } from "./queuePushAlerts";
import { topicValidator } from "./followPushAlerts";
import { EMPLOYER_CHANNELS_ON, FOLLOW_PUSH_ON, QUEUE_CHANNELS_ON, USCIS_PUSH_ON } from "../src/lib/alertChannels";

/**
 * The sends for a USCIS receipt's, a receipt block's, DOL's queue's, an employer's and the other follows' browser
 * notifications (convex/uscisPushAlerts.ts, blockPushAlerts.ts, queuePushAlerts.ts, employerPushAlerts.ts,
 * followPushAlerts.ts),
 * through the one delivery path (convex/lib/pushDelivery.ts). Node only, because `web-push` is; the tables' functions
 * stay in their own files.
 *
 * Every row is claimed before its send and the claim is put back if the send fails, so two runs at once send once
 * and a failure is tried again at the next check. A subscription the push service calls gone is closed.
 */

const log = createLogger("AlertPushSend");

const counts = v.object({ sent: v.number(), closed: v.number(), failed: v.number() });
type Counts = { sent: number; closed: number; failed: number };

async function noteFailure(ctx: ActionCtx, where: string, outcome: PushOutcome): Promise<void> {
  if (outcome.outcome === "failed") await recordError(ctx, "action", where, outcome.error).catch(() => undefined);
}

/** Each receipt whose status moved since a browser watching it was last told. */
export const sendForReceipts = internalAction({
  args: { receipts: v.array(v.string()) },
  returns: counts,
  handler: async (ctx, a): Promise<Counts> => {
    const out = { sent: 0, closed: 0, failed: 0 };
    if (!USCIS_PUSH_ON || a.receipts.length === 0) return out;
    const all = await ctx.runQuery(internal.uscisPushAlerts.rowsFor, { receipts: a.receipts });
    if (!all.some((r) => r.rows.length > 0)) return out;
    if (!(await pushKeysReady(ctx, "alertPushSend.sendForReceipts"))) return out;
    for (const { receipt, status, rows } of all) {
      if (status === null) continue;
      for (const row of rows) {
        if (row.lastSeenStatus === undefined || row.lastSeenStatus === status) continue;
        if (out.sent >= PUSH_SEND_CAP) {
          log.error("receipt push send reached its cap; the rest wait for the next check", out);
          await countRun(ctx, "push", { ...out, held: 1 });
          return out;
        }
        const previous = await ctx.runMutation(internal.uscisPushAlerts.claim, { id: row.id, status });
        if (previous === null) continue;
        const outcome = await sendPush(row.subscription, receiptPush(receipt, previous, status));
        if (outcome.outcome === "sent") {
          out.sent++;
          await ctx.runMutation(internal.uscisPushAlerts.delivered, { id: row.id }).catch(() => undefined);
        } else if (outcome.outcome === "gone") {
          out.closed++;
          await ctx.runMutation(internal.uscisPushAlerts.close, { id: row.id });
        } else {
          out.failed++;
          await ctx.runMutation(internal.uscisPushAlerts.unclaim, { id: row.id, claimed: status, previous });
          await noteFailure(ctx, "alertPushSend.sendForReceipts.delivery", outcome);
        }
      }
    }
    log.info("receipt push send", out);
    await countRun(ctx, "push", out);
    return out;
  },
});

/** Each browser following a block: the news it has earned and not been told, in one notification. */
export const sendForBlock = internalAction({
  args: { block: v.string(), monday: v.optional(v.string()) },
  returns: counts,
  handler: async (ctx, a): Promise<Counts> => {
    const out = { sent: 0, closed: 0, failed: 0 };
    if (!USCIS_PUSH_ON) return out;
    const { snap, rows } = await ctx.runQuery(internal.blockPushAlerts.followsForBlock, { block: a.block });
    const owed = (snap ? rows : []).map((r) => ({ ...r, keys: snap ? dueKeys(snap, r.form, r.told, a.monday ?? null) : [] })).filter((r) => r.keys.length > 0);
    if (!snap || owed.length === 0) {
      await notePass(ctx, "push");
      return out;
    }
    if (!(await pushKeysReady(ctx, "alertPushSend.sendForBlock"))) return out;
    let held = 0;
    for (const row of owed) {
      if (out.sent >= PUSH_SEND_CAP) {
        log.error("block push send reached its cap; the rest wait for the next load", out);
        held = 1;
        break;
      }
      const keys = await ctx.runMutation(internal.blockPushAlerts.claim, { id: row.id, keys: row.keys });
      if (keys.length === 0) continue;
      const outcome = await sendPush(row.subscription, blockPush(a.block, row.form, keys, snap));
      if (outcome.outcome === "sent") {
        out.sent++;
        await ctx.runMutation(internal.blockPushAlerts.delivered, { id: row.id }).catch(() => undefined);
      } else if (outcome.outcome === "gone") {
        out.closed++;
        await ctx.runMutation(internal.blockPushAlerts.close, { id: row.id });
      } else {
        out.failed++;
        await ctx.runMutation(internal.blockPushAlerts.unclaim, { id: row.id, keys });
        await noteFailure(ctx, "alertPushSend.sendForBlock.delivery", outcome);
      }
    }
    log.info("block push send", out);
    await countRun(ctx, "push", { ...out, held });
    await notePass(ctx, "push");
    return out;
  },
});

/** Every browser whose month DOL's queue has now reached: its one notification, then the row is done. */
export const sendForQueue = internalAction({
  args: {
    frontier: v.string(),
    asOf: v.string(),
    queue: queueValidator,
    source: v.optional(v.union(v.literal("dol"), v.literal("check"))),
  },
  returns: counts,
  handler: async (ctx, a): Promise<Counts> => {
    const out = { sent: 0, closed: 0, failed: 0 };
    if (!QUEUE_CHANNELS_ON) return out;
    const rows = await ctx.runQuery(internal.queuePushAlerts.dueRows, { queue: a.queue, frontier: a.frontier });
    if (rows.length === 0) return out;
    if (!(await pushKeysReady(ctx, "alertPushSend.sendForQueue"))) return out;
    let held = 0;
    for (const row of rows) {
      if (out.sent >= PUSH_SEND_CAP) {
        log.error("queue push send reached its cap; the rest wait for the next run", out);
        held = 1;
        break;
      }
      if (!(await ctx.runMutation(internal.queuePushAlerts.claim, { id: row._id }))) continue;
      const outcome = await sendPush(row.subscription, queuePush({ queue: a.queue, frontier: a.frontier, filingMonth: row.filingMonth }));
      if (outcome.outcome === "sent") {
        out.sent++;
      } else if (outcome.outcome === "gone") {
        out.closed++;
        await ctx.runMutation(internal.queuePushAlerts.gone, { id: row._id });
      } else {
        out.failed++;
        await ctx.runMutation(internal.queuePushAlerts.unclaim, { id: row._id });
        await noteFailure(ctx, "alertPushSend.sendForQueue.delivery", outcome);
      }
    }
    log.info("queue push send", out);
    await countRun(ctx, "push", { ...out, held });
    return out;
  },
});

/** Every browser following a filing month, a posted time or policy kinds that has news (convex/followPushAlerts.ts). */
export const sendForFollows = internalAction({
  args: { topic: topicValidator, target: v.optional(v.string()) },
  returns: counts,
  handler: async (ctx, a): Promise<Counts> => {
    const out = { sent: 0, closed: 0, failed: 0 };
    if (!FOLLOW_PUSH_ON) return out;
    const day = easternDay();
    let cursor: string | null = null;
    let held = 0;
    let ready = false;
    for (let pages = 0; pages < FOLLOW_PAGES && held === 0; pages++) {
      const page: FollowPage = await ctx.runQuery(internal.followPushAlerts.due, { ...a, day, cursor });
      for (const row of page.owed) {
        if (out.sent >= PUSH_SEND_CAP) {
          log.error("follow push send reached its cap; the rest wait for the next run", out);
          held = 1;
          break;
        }
        if (row.message === null) {
          await ctx.runMutation(internal.followPushAlerts.claim, { id: row.id, told: row.told });
          continue;
        }
        if (!ready && !(ready = await pushKeysReady(ctx, "alertPushSend.sendForFollows"))) return out;
        const previous = await ctx.runMutation(internal.followPushAlerts.claim, { id: row.id, told: row.told, day });
        if (previous === null) continue;
        const outcome = await sendPush(row.subscription, row.message);
        if (outcome.outcome === "sent") {
          out.sent++;
          await ctx.runMutation(internal.followPushAlerts.delivered, { id: row.id });
        } else if (outcome.outcome === "gone") {
          out.closed++;
          await ctx.runMutation(internal.followPushAlerts.gone, { id: row.id });
        } else {
          out.failed++;
          await ctx.runMutation(internal.followPushAlerts.unclaim, { id: row.id, ...previous });
          await noteFailure(ctx, "alertPushSend.sendForFollows.delivery", outcome);
        }
      }
      if (page.isDone) break;
      cursor = page.cursor;
    }
    if (out.sent + out.closed + out.failed > 0) {
      log.info("follow push send", out);
      await countRun(ctx, "push", { ...out, held });
    }
    return out;
  },
});

/** Pages of follow rows read per run. */
const FOLLOW_PAGES = 50;

type FollowPage = FunctionReturnType<typeof internal.followPushAlerts.due>;

/** Pages of open employer rows read per run. */
const EMPLOYER_PAGES = 20;

function readEmployerPage(ctx: ActionCtx, cursor: string | null) {
  return ctx.runQuery(internal.employerPushAlerts.openRows, { cursor });
}

/**
 * Every browser following an employer: the employer-wide moves it hasn't been told (the email follow's group size), in
 * one notification. A few minutes after the email's twice-daily sweep, from the same census.
 */
export const sendForEmployers = internalAction({
  args: {},
  returns: counts,
  handler: async (ctx): Promise<Counts> => {
    const out = { sent: 0, closed: 0, failed: 0 };
    if (!EMPLOYER_CHANNELS_ON) return out;
    const rows: Awaited<ReturnType<typeof readEmployerPage>>["rows"] = [];
    let cursor: string | null = null;
    for (let pages = 0; pages < EMPLOYER_PAGES; pages++) {
      const page = await readEmployerPage(ctx, cursor);
      rows.push(...page.rows);
      if (page.isDone) break;
      cursor = page.cursor;
    }
    if (rows.length === 0) return out;
    const doc = await readDoc().catch(async (error: unknown) => {
      await recordError(ctx, "action", "alertPushSend.sendForEmployers.read", error);
      return null;
    });
    if (!doc) return out;
    const moves = freshMoves(doc, easternDay());
    const owed = rows.map((r) => ({ ...r, news: unheard(moves.get(r.slug), r.toldMoves, r.followingFrom) })).filter((r) => r.news.length > 0);
    if (owed.length === 0) return out;
    if (!(await pushKeysReady(ctx, "alertPushSend.sendForEmployers"))) return out;
    let held = 0;
    for (const row of owed) {
      if (out.sent >= PUSH_SEND_CAP) {
        log.error("employer push send reached its cap; the rest wait for the next sweep", out);
        held = 1;
        break;
      }
      const keys = await ctx.runMutation(internal.employerPushAlerts.claim, { id: row._id, keys: row.news.map((m) => m.key) });
      if (keys.length === 0) continue;
      const news = row.news.filter((m) => keys.includes(m.key));
      const outcome = await sendPush(row.subscription, employerPush({ slug: row.slug, employerName: row.employerName, rows: groupMoveRows(news) }));
      if (outcome.outcome === "sent") {
        out.sent++;
        await ctx.runMutation(internal.employerPushAlerts.delivered, { id: row._id }).catch(() => undefined);
      } else if (outcome.outcome === "gone") {
        out.closed++;
        await ctx.runMutation(internal.employerPushAlerts.close, { id: row._id });
      } else {
        out.failed++;
        await ctx.runMutation(internal.employerPushAlerts.unclaim, { id: row._id, keys });
        await noteFailure(ctx, "alertPushSend.sendForEmployers.delivery", outcome);
      }
    }
    log.info("employer push send", out);
    await countRun(ctx, "push", { ...out, held });
    return out;
  },
});
