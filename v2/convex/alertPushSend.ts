"use node";

import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction, type ActionCtx } from "./_generated/server";
import { dueKeys } from "./blockAlerts";
import { PUSH_SEND_CAP } from "./lib/alertBudgets";
import { countRun } from "./channelSends";
import { recordError } from "./lib/errorRecording";
import { createLogger } from "./lib/logging";
import { pushKeysReady, sendPush, type PushOutcome } from "./lib/pushDelivery";
import { blockPush, receiptPush } from "./lib/uscisPushWords";
import { USCIS_PUSH_ON } from "../src/lib/alertChannels";

/**
 * The sends for a USCIS receipt's and a receipt block's browser notifications (convex/uscisPushAlerts.ts,
 * convex/blockPushAlerts.ts), through the one delivery path (convex/lib/pushDelivery.ts). Node only, because
 * `web-push` is; the tables' functions stay in their own files.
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
    if (!snap || rows.length === 0) return out;
    const owed = rows.map((r) => ({ ...r, keys: dueKeys(snap, r.form, r.told, a.monday ?? null) })).filter((r) => r.keys.length > 0);
    if (owed.length === 0) return out;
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
    return out;
  },
});
