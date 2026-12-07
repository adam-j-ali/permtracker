import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalMutation, internalQuery } from "./_generated/server";
import { parseSubscription } from "./casePushAlerts";
import { SLUG_RE } from "./employerAlerts";
import { EMPLOYERS_PER_BROWSER, PUSH_BUDGETS, PUSH_SUBSCRIBE_IP_LIMIT, pushWindowFor } from "./lib/alertBudgets";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { easternDay } from "./lib/time";
import { EMPLOYER_CHANNELS_ON } from "../src/lib/alertChannels";

/**
 * A browser notification when DOL moves one employer's PERM cases as a group, beside the email follow
 * (convex/employerAlerts.ts): the same employer-wide moves from the census (a day five or more of its cases went on hold
 * or came off it, or a batch was decided), each told once through `toldMoves`, with no email. The browser's
 * PushSubscription is the delivery address, as for a DOL case (convex/casePushAlerts.ts, whose public-endpoint
 * checklist this follows). The employer's name comes from our records, looked up by the route from the slug.
 *
 * What the employer's page showed when the browser subscribed is never news: moves dated before that day are left out
 * (`followingFrom`), and the moves already in the census are marked told (`employerAlerts.seedChannelFollow`). The
 * send (convex/alertPushSend.ts `sendForEmployers`) runs a few minutes after the email's twice-daily sweep.
 *
 * Off until the Privacy Policy describes it (EMPLOYER_CHANNELS_ON in src/lib/alertChannels.ts). Stop always works.
 */

const CLOSE_AFTER_FAILURES = 5;
const ENDPOINT_READ = 2 * EMPLOYERS_PER_BROWSER;
/** Open rows read per page by the send. */
const SEND_READ = 2000;
/** Moves remembered per row, newest kept: the census holds a week of them. */
const TOLD_CAP = 200;

export const OFF_REPLY = "Browser notifications for employers aren't available yet. Email follows work today.";

const result = v.object({ ok: v.boolean(), message: v.string(), throttled: v.optional(v.boolean()) });

export function employerOnReply(employerName: string): string {
  return `This browser will be notified on a day DOL moves the PERM cases at ${employerName} as a group.`;
}

export const subscribe = internalMutation({
  args: {
    slug: v.string(),
    /** From our records: the route looked it up from the slug. */
    employerName: v.string(),
    subscription: v.string(),
    endpointHash: v.string(),
    ipHash: v.string(),
  },
  returns: result,
  handler: async (ctx, a) => {
    if (!EMPLOYER_CHANNELS_ON) return { ok: false, message: OFF_REPLY };
    if (!SLUG_RE.test(a.slug) || !a.employerName) return { ok: false, message: "We don't know that employer." };
    if (!parseSubscription(a.subscription)) return { ok: false, message: "The browser didn't hand back a usable subscription." };
    if (a.endpointHash.length !== 64 || a.ipHash.length !== 64) return { ok: false, message: "Malformed request." };

    const perIp = await checkAndRecordRateLimit(ctx, a.ipHash, "employer-push-subscribe", PUSH_SUBSCRIBE_IP_LIMIT);
    if (!perIp.allowed) return { ok: false, throttled: true, message: "That's enough for one hour. Try again later." };

    const existing = await ctx.db
      .query("employerPushAlerts")
      .withIndex("by_endpoint_slug", (q) => q.eq("endpointHash", a.endpointHash).eq("slug", a.slug))
      .first();
    if (existing && existing.closedAt === undefined) return { ok: true, message: "This browser already follows that employer." };

    const open = (await ctx.db.query("employerPushAlerts").withIndex("by_endpoint", (q) => q.eq("endpointHash", a.endpointHash)).take(ENDPOINT_READ)).filter(
      (r) => r.closedAt === undefined,
    );
    if (open.length >= EMPLOYERS_PER_BROWSER) {
      return { ok: false, message: `One browser can follow ${EMPLOYERS_PER_BROWSER} employers. Stop one to add another.` };
    }

    // Charged last of the checks and before the write: a refusal leaves nothing behind.
    const budget = await checkAndRecordRateLimit(ctx, "all", PUSH_BUDGETS.employerSubscribe.key, pushWindowFor("employerSubscribe"));
    if (!budget.allowed) return { ok: false, throttled: true, message: "New browser alerts are paused for today. Try again tomorrow." };

    const now = Date.now();
    // Back after stopping: what it was told stays told, and what happened while it was stopped isn't news.
    const fresh = { employerName: a.employerName, subscription: a.subscription, followingFrom: easternDay(now), createdAt: now, failures: 0, closedAt: undefined };
    const id = existing ? existing._id : await ctx.db.insert("employerPushAlerts", { slug: a.slug, endpointHash: a.endpointHash, toldMoves: [], ...fresh });
    if (existing) await ctx.db.patch(existing._id, fresh);
    await ctx.scheduler.runAfter(0, internal.employerAlerts.seedChannelFollow, { pushId: id, slug: a.slug });
    return { ok: true, message: employerOnReply(a.employerName) };
  },
});

/** Stop every employer this browser follows. */
export const stop = internalMutation({
  args: { endpointHash: v.string() },
  returns: v.object({ ok: v.boolean(), message: v.string(), closed: v.number() }),
  handler: async (ctx, a) => {
    if (a.endpointHash.length !== 64) return { ok: false, message: "Malformed request.", closed: 0 };
    const rows = await ctx.db.query("employerPushAlerts").withIndex("by_endpoint", (q) => q.eq("endpointHash", a.endpointHash)).take(ENDPOINT_READ);
    let closed = 0;
    const now = Date.now();
    for (const r of rows) {
      if (r.closedAt === undefined) {
        await ctx.db.patch(r._id, { closedAt: now });
        closed++;
      }
    }
    return { ok: true, message: closed > 0 ? "This browser won't be told about employers any more." : "This browser wasn't following an employer.", closed };
  },
});

const openRow = v.object({
  _id: v.id("employerPushAlerts"),
  slug: v.string(),
  employerName: v.string(),
  subscription: v.string(),
  toldMoves: v.array(v.string()),
  followingFrom: v.string(),
});

/** One page of the open rows; the send walks every page. */
export const openRows = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ rows: v.array(openRow), cursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, a) => {
    const page = await ctx.db
      .query("employerPushAlerts")
      .withIndex("by_closed", (q) => q.eq("closedAt", undefined))
      .paginate({ numItems: SEND_READ, cursor: a.cursor });
    return {
      rows: page.page.map((r) => ({
        _id: r._id,
        slug: r.slug,
        employerName: r.employerName,
        subscription: r.subscription,
        toldMoves: r.toldMoves,
        followingFrom: r.followingFrom,
      })),
      cursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

/** The moves already in the census when the browser subscribed: told, silently. */
export const seedTold = internalMutation({
  args: { id: v.id("employerPushAlerts"), keys: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (row) await ctx.db.patch(a.id, { toldMoves: [...new Set([...row.toldMoves, ...a.keys])].slice(-TOLD_CAP) });
    return null;
  },
});

/** Claim the moves a notification is about to tell: told now, so a second run finds nothing new. Returns those claimed. */
export const claim = internalMutation({
  args: { id: v.id("employerPushAlerts"), keys: v.array(v.string()) },
  returns: v.array(v.string()),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined) return [];
    const fresh = a.keys.filter((k, i) => !row.toldMoves.includes(k) && a.keys.indexOf(k) === i);
    if (fresh.length > 0) await ctx.db.patch(a.id, { toldMoves: [...row.toldMoves, ...fresh].slice(-TOLD_CAP), lastCheckedAt: Date.now() });
    return fresh;
  },
});

/** A claimed notification that didn't go: the moves are news again, and the failure counts; five in a row close it. */
export const unclaim = internalMutation({
  args: { id: v.id("employerPushAlerts"), keys: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    const failures = row.failures + 1;
    await ctx.db.patch(a.id, {
      toldMoves: row.toldMoves.filter((k) => !a.keys.includes(k)),
      failures,
      ...(failures >= CLOSE_AFTER_FAILURES ? { closedAt: Date.now() } : {}),
    });
    return null;
  },
});

export const delivered = internalMutation({
  args: { id: v.id("employerPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    if (await ctx.db.get(a.id)) await ctx.db.patch(a.id, { failures: 0, lastCheckedAt: Date.now() });
    return null;
  },
});

export const close = internalMutation({
  args: { id: v.id("employerPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    await ctx.db.patch(a.id, { closedAt: Date.now() });
    return null;
  },
});
