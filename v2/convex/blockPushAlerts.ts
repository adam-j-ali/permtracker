import { v } from "convex/values";

import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { earnedKeys } from "./blockAlerts";
import { parseSubscription } from "./casePushAlerts";
import { BLOCKS_PER_BROWSER, PUSH_BUDGETS, PUSH_SUBSCRIBE_IP_LIMIT, pushWindowFor } from "./lib/alertBudgets";
import { FORM_RE } from "./lib/blockUpdate";
import { isBlock } from "./lib/receiptBlocks";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { USCIS_PUSH_ON } from "../src/lib/alertChannels";

/**
 * A browser notification for a USCIS receipt block's news, beside the email follow (convex/blockAlerts.ts): the same
 * news (every number checked, a quarter, a half and three quarters approved, the Monday summary), each told once
 * through `toldKeys`, with no email. The browser's PushSubscription is the delivery address, as for a DOL case
 * (convex/casePushAlerts.ts, whose public-endpoint checklist this follows).
 *
 * What the block's page showed when the browser subscribed is never news: the keys already earned are marked told
 * then, as an email follow's are at its confirming click. `blockAlerts.recordUpdate` schedules the send after each
 * sample load (convex/alertPushSend.ts); each row is claimed before it's sent, and a failed send puts the claim back.
 *
 * Off until the Privacy Policy describes it (USCIS_PUSH_ON in src/lib/alertChannels.ts). Stop always works.
 */

const CLOSE_AFTER_FAILURES = 5;
const ENDPOINT_READ = 2 * BLOCKS_PER_BROWSER;
/** Open rows read for one block's send. */
export const FOLLOWS_READ = 2000;
const TOLD_CAP = 100;

export const OFF_REPLY = "Browser notifications for receipt blocks aren't available yet. Email follows work today.";

const result = v.object({ ok: v.boolean(), message: v.string(), throttled: v.optional(v.boolean()) });

function onReply(block: string, form: string | undefined): string {
  return `This browser will be notified when there's news about ${form ? `the ${form} cases in ${block}` : `every form's cases in ${block}`}.`;
}

async function snapshotOf(ctx: MutationCtx, block: string) {
  return await ctx.db.query("blockSnapshots").withIndex("by_block", (q) => q.eq("block", block)).first();
}

export const subscribe = internalMutation({
  args: {
    block: v.string(),
    form: v.optional(v.string()),
    subscription: v.string(),
    endpointHash: v.string(),
    ipHash: v.string(),
  },
  returns: result,
  handler: async (ctx, a) => {
    if (!USCIS_PUSH_ON) return { ok: false, message: OFF_REPLY };
    if (!isBlock(a.block)) return { ok: false, message: "That isn't a receipt block." };
    const form = a.form && FORM_RE.test(a.form) ? a.form : undefined;
    if (!parseSubscription(a.subscription)) return { ok: false, message: "The browser didn't hand back a usable subscription." };
    if (a.endpointHash.length !== 64 || a.ipHash.length !== 64) return { ok: false, message: "Malformed request." };

    const perIp = await checkAndRecordRateLimit(ctx, a.ipHash, "block-push-subscribe", PUSH_SUBSCRIBE_IP_LIMIT);
    if (!perIp.allowed) return { ok: false, throttled: true, message: "That's enough for one hour. Try again later." };

    const existing = await ctx.db
      .query("blockPushAlerts")
      .withIndex("by_endpoint_block", (q) => q.eq("endpointHash", a.endpointHash).eq("block", a.block))
      .first();
    const snap = await snapshotOf(ctx, a.block);
    if (existing && existing.closedAt === undefined) {
      if (existing.form === form) return { ok: true, message: "This browser already follows that block." };
      // Another form of the same block: the row follows the new one, and what that form has earned isn't news.
      await ctx.db.patch(existing._id, { form, toldKeys: earnedKeys(snap, form) });
      return { ok: true, message: onReply(a.block, form) };
    }

    const open = (await ctx.db.query("blockPushAlerts").withIndex("by_endpoint", (q) => q.eq("endpointHash", a.endpointHash)).take(ENDPOINT_READ)).filter(
      (r) => r.closedAt === undefined,
    );
    if (open.length >= BLOCKS_PER_BROWSER) return { ok: false, message: `One browser can follow ${BLOCKS_PER_BROWSER} blocks. Stop one to add another.` };

    // Charged last of the checks and before the write: a refusal leaves nothing behind.
    const budget = await checkAndRecordRateLimit(ctx, "all", PUSH_BUDGETS.blockSubscribe.key, pushWindowFor("blockSubscribe"));
    if (!budget.allowed) return { ok: false, throttled: true, message: "New browser alerts are paused for today. Try again tomorrow." };

    const fresh = { form, subscription: a.subscription, toldKeys: earnedKeys(snap, form), failures: 0, createdAt: Date.now() };
    if (existing) {
      await ctx.db.patch(existing._id, { ...fresh, closedAt: undefined });
      return { ok: true, message: onReply(a.block, form) };
    }
    await ctx.db.insert("blockPushAlerts", { block: a.block, endpointHash: a.endpointHash, ...fresh });
    return { ok: true, message: onReply(a.block, form) };
  },
});

/** Stop every block this browser follows. Works whatever the switch says. */
export const stop = internalMutation({
  args: { endpointHash: v.string() },
  returns: v.object({ ok: v.boolean(), message: v.string(), closed: v.number() }),
  handler: async (ctx, a) => {
    if (a.endpointHash.length !== 64) return { ok: false, message: "Malformed request.", closed: 0 };
    const rows = await ctx.db.query("blockPushAlerts").withIndex("by_endpoint", (q) => q.eq("endpointHash", a.endpointHash)).take(ENDPOINT_READ);
    let closed = 0;
    for (const r of rows) {
      if (r.closedAt === undefined) {
        await ctx.db.patch(r._id, { closedAt: Date.now() });
        closed++;
      }
    }
    return { ok: true, message: closed > 0 ? "This browser won't be notified about receipt blocks any more." : "This browser wasn't following a block.", closed };
  },
});

const countsValidator = v.object({ total: v.number(), approved: v.number(), denied: v.number(), rfe: v.number(), waiting: v.number() });

export const followsForBlock = internalQuery({
  args: { block: v.string() },
  returns: v.object({
    snap: v.union(
      v.null(),
      v.object({
        every: v.boolean(),
        byForm: v.record(v.string(), countsValidator),
        summaryOf: v.optional(v.string()),
        summaryFrom: v.optional(v.string()),
        summaryByForm: v.optional(v.record(v.string(), countsValidator)),
      }),
    ),
    rows: v.array(v.object({ id: v.id("blockPushAlerts"), subscription: v.string(), form: v.optional(v.string()), told: v.array(v.string()) })),
  }),
  handler: async (ctx, a) => {
    const s = await ctx.db.query("blockSnapshots").withIndex("by_block", (q) => q.eq("block", a.block)).first();
    const rows = await ctx.db
      .query("blockPushAlerts")
      .withIndex("by_block_closed", (q) => q.eq("block", a.block).eq("closedAt", undefined))
      .take(FOLLOWS_READ);
    return {
      snap: s ? { every: s.every, byForm: s.byForm, summaryOf: s.summaryOf, summaryFrom: s.summaryFrom, summaryByForm: s.summaryByForm } : null,
      rows: rows.map((r) => ({ id: r._id, subscription: r.subscription, form: r.form, told: r.toldKeys })),
    };
  },
});

/**
 * Claim news before telling a row about it: the keys it hasn't been told are marked told now, so a second send at
 * the same moment finds nothing new. Returns the keys claimed: empty when the row closed or was told them already.
 */
export const claim = internalMutation({
  args: { id: v.id("blockPushAlerts"), keys: v.array(v.string()) },
  returns: v.array(v.string()),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined) return [];
    const fresh = a.keys.filter((k) => !row.toldKeys.includes(k));
    if (fresh.length === 0) return [];
    await ctx.db.patch(a.id, { toldKeys: [...row.toldKeys, ...fresh].slice(-TOLD_CAP), lastCheckedAt: Date.now() });
    return fresh;
  },
});

/** Claimed news that couldn't go: the keys come off, so the next sample load tries again. */
export const unclaim = internalMutation({
  args: { id: v.id("blockPushAlerts"), keys: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    const failures = row.failures + 1;
    await ctx.db.patch(a.id, {
      toldKeys: row.toldKeys.filter((k) => !a.keys.includes(k)),
      failures,
      ...(failures >= CLOSE_AFTER_FAILURES && row.closedAt === undefined ? { closedAt: Date.now() } : {}),
    });
    return null;
  },
});

export const delivered = internalMutation({
  args: { id: v.id("blockPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (row) await ctx.db.patch(a.id, { failures: 0, lastCheckedAt: Date.now() });
    return null;
  },
});

export const close = internalMutation({
  args: { id: v.id("blockPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row: Doc<"blockPushAlerts"> | null = await ctx.db.get(a.id);
    if (row && row.closedAt === undefined) await ctx.db.patch(a.id, { closedAt: Date.now() });
    return null;
  },
});
