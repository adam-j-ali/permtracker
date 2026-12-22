import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation, internalQuery } from "./_generated/server";
import { parseSubscription } from "./casePushAlerts";
import { frontierFor, isPlausibleFilingMonth } from "./queueAlerts";
import { PUSH_BUDGETS, PUSH_SEND_CAP, PUSH_SUBSCRIBE_IP_LIMIT, QUEUES_PER_BROWSER, pushWindowFor } from "./lib/alertBudgets";
import { type DolQueue, isDolQueue, queueLabel } from "./lib/mailKinds";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { QUEUE_CHANNELS_ON } from "../src/lib/alertChannels";
import { formatMonth } from "../src/lib/dolFormat";

/**
 * A browser notification when DOL's queue reaches the month someone filed, beside the email alert
 * (convex/queueAlerts.ts): the same one alert, with no email. The browser's PushSubscription is the delivery address,
 * as for a DOL case (convex/casePushAlerts.ts, whose public-endpoint checklist this follows).
 *
 * One notification, ever: the send claims the row by closing it (`claim`), and a failed send opens it again for the
 * next run. One month per queue per browser, as one email address holds: a new month replaces the old one. The send
 * (convex/alertPushSend.ts `sendForQueue`) runs wherever the email's does: each DOL publication, our twice-daily
 * check of DOL's case status for the PERM month (`scheduleQueueChannels`), and at once when DOL's latest month has
 * already reached the month asked about.
 *
 * Off until the Privacy Policy describes it (QUEUE_CHANNELS_ON in src/lib/alertChannels.ts). Stop always works.
 */

const CLOSE_AFTER_FAILURES = 5;
/** Rows read for one browser: a few times what it may hold, closed ones included. */
const ENDPOINT_READ = 4 * QUEUES_PER_BROWSER;

export const OFF_REPLY = "Browser notifications for DOL's queue aren't available yet. Email alerts work today.";

export const queueValidator = v.union(
  v.literal("perm"),
  v.literal("pwd-oews"),
  v.literal("pwd-nonoews"),
  v.literal("h1b-oews"),
  v.literal("h1b-nonoews"),
);

const result = v.object({ ok: v.boolean(), message: v.string(), throttled: v.optional(v.boolean()) });

/** What a browser hears once it's on. */
export function queueOnReply(queue: DolQueue, filingMonth: string): string {
  return `This browser will be notified once, when DOL's ${queueLabel(queue)} reaches ${formatMonth(filingMonth) ?? filingMonth}.`;
}

export function isQueue(q: string): q is DolQueue {
  return isDolQueue(q);
}

export const subscribe = internalMutation({
  args: {
    queue: v.string(),
    filingMonth: v.string(),
    subscription: v.string(),
    endpointHash: v.string(),
    ipHash: v.string(),
  },
  returns: result,
  handler: async (ctx, a) => {
    if (!QUEUE_CHANNELS_ON) return { ok: false, message: OFF_REPLY };
    // Shape first, before any limit is charged.
    if (!isQueue(a.queue)) return { ok: false, message: "Pick one of DOL's queues." };
    const queue = a.queue;
    if (!isPlausibleFilingMonth(a.filingMonth)) return { ok: false, message: "Pick the month your case was filed." };
    if (!parseSubscription(a.subscription)) return { ok: false, message: "The browser didn't hand back a usable subscription." };
    if (a.endpointHash.length !== 64 || a.ipHash.length !== 64) return { ok: false, message: "Malformed request." };

    const perIp = await checkAndRecordRateLimit(ctx, a.ipHash, "queue-push-subscribe", PUSH_SUBSCRIBE_IP_LIMIT);
    if (!perIp.allowed) return { ok: false, throttled: true, message: "That's enough for one hour. Try again later." };

    const existing = await ctx.db
      .query("queuePushAlerts")
      .withIndex("by_endpoint_queue", (q) => q.eq("endpointHash", a.endpointHash).eq("queue", queue))
      .first();
    if (existing && existing.closedAt === undefined && existing.filingMonth === a.filingMonth) {
      return { ok: true, message: "This browser already watches that month." };
    }

    // Charged last of the checks and before the write: a refusal leaves nothing behind. A browser holds one row a
    // queue, so QUEUES_PER_BROWSER can't be passed.
    const budget = await checkAndRecordRateLimit(ctx, "all", PUSH_BUDGETS.queueSubscribe.key, pushWindowFor("queueSubscribe"));
    if (!budget.allowed) return { ok: false, throttled: true, message: "New browser alerts are paused for today. Try again tomorrow." };

    const fresh = { filingMonth: a.filingMonth, subscription: a.subscription, createdAt: Date.now(), failures: 0, notifiedAt: undefined, closedAt: undefined };
    if (existing) await ctx.db.patch(existing._id, fresh);
    else await ctx.db.insert("queuePushAlerts", { queue, endpointHash: a.endpointHash, ...fresh });

    // Most months asked about are behind DOL already: tell this one now rather than at the next publication, as the
    // email's confirm does. The PERM month since Oct 31 2026 comes from our check, which tells it within half a day.
    const latest = await ctx.db.query("dolProcessingTimes").withIndex("by_fetched").order("desc").first();
    const frontier = latest ? frontierFor(queue, latest) : null;
    if (latest && frontier !== null && a.filingMonth <= frontier) {
      await ctx.scheduler.runAfter(0, internal.alertPushSend.sendForQueue, {
        frontier,
        asOf: queue === "perm" ? latest.permAsOf : (latest.pwdAsOf ?? latest.permAsOf),
        queue,
        source: "dol",
      });
    }
    return { ok: true, message: queueOnReply(queue, a.filingMonth) };
  },
});

/** Stop every queue alert this browser holds. */
export const stop = internalMutation({
  args: { endpointHash: v.string() },
  returns: v.object({ ok: v.boolean(), message: v.string(), closed: v.number() }),
  handler: async (ctx, a) => {
    if (a.endpointHash.length !== 64) return { ok: false, message: "Malformed request.", closed: 0 };
    const rows = await ctx.db.query("queuePushAlerts").withIndex("by_endpoint", (q) => q.eq("endpointHash", a.endpointHash)).take(ENDPOINT_READ);
    let closed = 0;
    const now = Date.now();
    for (const r of rows) {
      if (r.closedAt === undefined) {
        await ctx.db.patch(r._id, { closedAt: now });
        closed++;
      }
    }
    return { ok: true, message: closed > 0 ? "This browser won't be told about DOL's queue any more." : "This browser wasn't watching a month.", closed };
  },
});

/** The open rows DOL's month has reached in one queue, oldest month first: the send's list. */
export const dueRows = internalQuery({
  args: { queue: queueValidator, frontier: v.string() },
  returns: v.array(v.object({ _id: v.id("queuePushAlerts"), filingMonth: v.string(), subscription: v.string() })),
  handler: async (ctx, a) => {
    const rows = await ctx.db
      .query("queuePushAlerts")
      .withIndex("by_due", (q) => q.eq("closedAt", undefined).eq("queue", a.queue).lte("filingMonth", a.frontier))
      .take(PUSH_SEND_CAP + 1);
    return rows.map((r) => ({ _id: r._id, filingMonth: r.filingMonth, subscription: r.subscription }));
  },
});

/** Claim a row's one notification before it goes: the row closes now, so a second run finds nothing due. */
export const claim = internalMutation({
  args: { id: v.id("queuePushAlerts") },
  returns: v.boolean(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined) return false;
    const now = Date.now();
    await ctx.db.patch(a.id, { notifiedAt: now, closedAt: now });
    return true;
  },
});

/** A claimed notification that didn't go: open the row again for the next run, counting the failure. */
export const unclaim = internalMutation({
  args: { id: v.id("queuePushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.notifiedAt === undefined) return null;
    const failures = row.failures + 1;
    // Patching undefined deletes the field: the row is due again, unless it has failed too often.
    await ctx.db.patch(a.id, { failures, notifiedAt: undefined, ...(failures >= CLOSE_AFTER_FAILURES ? {} : { closedAt: undefined }) });
    return null;
  },
});

/** The browser's push service ended the subscription: the row stays closed, never told. */
export const gone = internalMutation({
  args: { id: v.id("queuePushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    if (await ctx.db.get(a.id)) await ctx.db.patch(a.id, { notifiedAt: undefined, closedAt: Date.now() });
    return null;
  },
});
