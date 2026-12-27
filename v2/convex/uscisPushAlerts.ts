import { v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { parseSubscription } from "./casePushAlerts";
import { PUSH_BUDGETS, PUSH_SUBSCRIBE_IP_LIMIT, pushWindowFor, RECEIPTS_PER_BROWSER } from "./lib/alertBudgets";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { closePushRow, openPushRows } from "./lib/uscisPushStore";
import { watchableReceipt } from "./lib/uscisWatch";
import { addWatcher, betaFull, receiptRow } from "./lib/uscisWatchStore";
import { FULL_REPLY } from "./uscisAlerts";
import { USCIS_PUSH_ON } from "../src/lib/alertChannels";

/**
 * A browser notification when USCIS changes a receipt's status, beside the email watch (convex/uscisAlerts.ts), for
 * people who'd rather not give an address. The browser's PushSubscription is the delivery address, as for a DOL
 * case (convex/casePushAlerts.ts, whose design and public-endpoint checklist this follows).
 *
 * - An open row holds its receipt in `uscisReceipts` like a confirmed email watch, so the private checker asks USCIS
 *   about it every hour; it counts against the beta's cap of receipts the same way.
 * - The baseline is the status held when the browser subscribes, or the first one the checker finds after, and is
 *   told nothing: the person just looked it up.
 * - `uscisAlerts.recordResults` notes each move (lib/uscisPushStore.ts `pushOwed`) and schedules the send
 *   (convex/alertPushSend.ts). Each row is claimed before it's sent, so overlapping runs send once, and a failed
 *   send puts the claim back for the next check.
 * - It ends when the person presses stop, when the browser's push service says the subscription is gone, after
 *   five failed deliveries in a row, or a year after a final decision with nothing new, with the email watches.
 *
 * Off until the Privacy Policy describes it (USCIS_PUSH_ON in src/lib/alertChannels.ts): the subscribe route
 * refuses and the forms show nothing. Stop always works.
 */

const CLOSE_AFTER_FAILURES = 5;
/** Rows read for one browser when it stops: twice what it may watch. */
const ENDPOINT_READ = 2 * RECEIPTS_PER_BROWSER;

export const OFF_REPLY = "Browser notifications for receipts aren't available yet. Email alerts work today.";
const ON_REPLY = "This browser will be notified when USCIS changes this receipt's status.";

const result = v.object({ ok: v.boolean(), message: v.string(), throttled: v.optional(v.boolean()), full: v.optional(v.boolean()) });

export const subscribe = internalMutation({
  args: {
    receipt: v.string(),
    subscription: v.string(),
    /** SHA-256 of the subscription endpoint, computed by the HTTP layer. */
    endpointHash: v.string(),
    /** SHA-256 of the forwarded address, computed by the HTTP layer. */
    ipHash: v.string(),
  },
  returns: result,
  handler: async (ctx, a) => {
    if (!USCIS_PUSH_ON) return { ok: false, message: OFF_REPLY };
    // Shape first, before any limit is charged.
    const receipt = watchableReceipt(a.receipt);
    if (!receipt) return { ok: false, message: "That doesn't look like a USCIS receipt number: three letters and ten digits." };
    if (!parseSubscription(a.subscription)) return { ok: false, message: "The browser didn't hand back a usable subscription." };
    if (a.endpointHash.length !== 64 || a.ipHash.length !== 64) return { ok: false, message: "Malformed request." };

    const perIp = await checkAndRecordRateLimit(ctx, a.ipHash, "uscis-push-subscribe", PUSH_SUBSCRIBE_IP_LIMIT);
    if (!perIp.allowed) return { ok: false, throttled: true, message: "That's enough for one hour. Try again later." };

    const existing = await ctx.db
      .query("uscisPushAlerts")
      .withIndex("by_endpoint_receipt", (q) => q.eq("endpointHash", a.endpointHash).eq("receipt", receipt))
      .first();
    if (existing && existing.closedAt === undefined) return { ok: true, message: "This browser is already watching that receipt." };

    const open = (await ctx.db.query("uscisPushAlerts").withIndex("by_endpoint", (q) => q.eq("endpointHash", a.endpointHash)).take(ENDPOINT_READ)).filter(
      (r) => r.closedAt === undefined,
    );
    if (open.length >= RECEIPTS_PER_BROWSER) {
      return { ok: false, message: `One browser can watch ${RECEIPTS_PER_BROWSER} receipts. Stop one to add another.` };
    }

    // A receipt nobody watches yet needs room in the beta. Read before the budget is charged, so a full beta
    // spends nothing.
    const held = await receiptRow(ctx, receipt);
    if (!held && (await betaFull(ctx))) return { ok: false, full: true, message: FULL_REPLY };

    // Charged last of the checks and before the write: a refusal leaves nothing behind.
    const budget = await checkAndRecordRateLimit(ctx, "all", PUSH_BUDGETS.receiptSubscribe.key, pushWindowFor("receiptSubscribe"));
    if (!budget.allowed) return { ok: false, throttled: true, message: "New browser alerts are paused for today. Try again tomorrow." };

    const holding = await addWatcher(ctx, receipt);
    if (!holding) return { ok: false, full: true, message: FULL_REPLY };
    const now = Date.now();
    const baseline = holding.status;
    if (existing) {
      // Back after stopping: its own row, a fresh baseline, so it's never told about the gap.
      await ctx.db.patch(existing._id, { closedAt: undefined, lastSeenStatus: baseline, subscription: a.subscription, failures: 0, createdAt: now });
      return { ok: true, message: ON_REPLY };
    }
    await ctx.db.insert("uscisPushAlerts", {
      receipt,
      subscription: a.subscription,
      endpointHash: a.endpointHash,
      lastSeenStatus: baseline,
      createdAt: now,
      failures: 0,
    });
    return { ok: true, message: ON_REPLY };
  },
});

/** This browser's open alert for one receipt, or null. */
export async function openReceiptRow(ctx: QueryCtx, endpointHash: string, receipt: string): Promise<Doc<"uscisPushAlerts"> | null> {
  const row = await ctx.db
    .query("uscisPushAlerts")
    .withIndex("by_endpoint_receipt", (q) => q.eq("endpointHash", endpointHash).eq("receipt", receipt))
    .first();
  return row && row.closedAt === undefined ? row : null;
}

/**
 * Stop every receipt this browser watches, or the one named. Works whatever the switch says: nobody is left without a
 * way out.
 */
export const stop = internalMutation({
  args: { endpointHash: v.string(), receipt: v.optional(v.string()) },
  returns: v.object({ ok: v.boolean(), message: v.string(), closed: v.number() }),
  handler: async (ctx, a) => {
    if (a.endpointHash.length !== 64) return { ok: false, message: "Malformed request.", closed: 0 };
    if (a.receipt !== undefined) {
      const row = await openReceiptRow(ctx, a.endpointHash, watchableReceipt(a.receipt) ?? "");
      const stopped = row !== null && (await closePushRow(ctx, row));
      return { ok: true, message: "This browser won't be notified about that receipt any more.", closed: stopped ? 1 : 0 };
    }
    const rows = await ctx.db.query("uscisPushAlerts").withIndex("by_endpoint", (q) => q.eq("endpointHash", a.endpointHash)).take(ENDPOINT_READ);
    let closed = 0;
    for (const r of rows) if (await closePushRow(ctx, r)) closed++;
    return { ok: true, message: closed > 0 ? "This browser won't be notified about receipts any more." : "This browser wasn't watching a receipt.", closed };
  },
});

const rowValidator = v.object({ id: v.id("uscisPushAlerts"), subscription: v.string(), lastSeenStatus: v.optional(v.string()) });

/** Each receipt's newest status and its open rows, for the send (convex/alertPushSend.ts). */
export const rowsFor = internalQuery({
  args: { receipts: v.array(v.string()) },
  returns: v.array(v.object({ receipt: v.string(), status: v.union(v.string(), v.null()), rows: v.array(rowValidator) })),
  handler: async (ctx, a) => {
    const out = [];
    for (const receipt of a.receipts.slice(0, 500)) {
      const held = await receiptRow(ctx, receipt);
      const rows = await openPushRows(ctx, receipt);
      out.push({
        receipt,
        status: held?.status ?? null,
        rows: rows.map((r) => ({ id: r._id, subscription: r.subscription, lastSeenStatus: r.lastSeenStatus })),
      });
    }
    return out;
  },
});

/**
 * Claim a notification before it's sent: the row takes the new status now, so a second send at the same moment
 * finds nothing new. Returns the status it held, or null when it already holds this one, has no baseline, or closed.
 */
export const claim = internalMutation({
  args: { id: v.id("uscisPushAlerts"), status: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined || row.lastSeenStatus === undefined || row.lastSeenStatus === a.status) return null;
    await ctx.db.patch(a.id, { lastSeenStatus: a.status, lastCheckedAt: Date.now() });
    return row.lastSeenStatus;
  },
});

/** A claimed notification that couldn't go: the old status back, so the next check tries again. */
export const unclaim = internalMutation({
  args: { id: v.id("uscisPushAlerts"), claimed: v.string(), previous: v.string() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.lastSeenStatus !== a.claimed) return null;
    const failures = row.failures + 1;
    await ctx.db.patch(a.id, { lastSeenStatus: a.previous, failures });
    if (failures >= CLOSE_AFTER_FAILURES) await closePushRow(ctx, { ...row, failures });
    return null;
  },
});

export const delivered = internalMutation({
  args: { id: v.id("uscisPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (row) await ctx.db.patch(a.id, { failures: 0, lastCheckedAt: Date.now() });
    return null;
  },
});

/** The browser or its push service ended the subscription. */
export const close = internalMutation({
  args: { id: v.id("uscisPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (row) await closePushRow(ctx, row);
    return null;
  },
});
