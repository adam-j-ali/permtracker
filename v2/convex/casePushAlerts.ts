import { v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { dolNumberKey } from "./lib/dolCaseNumber";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { normaliseFlagCaseNumber } from "../src/lib/flagCaseNumber";
import { onceActed, stepAfter } from "../src/lib/stepAfter";
import { MS_PER_DAY, MS_PER_HOUR } from "./lib/time";
import { isPushServiceUrl } from "./lib/pushHosts";
import { CASE_LIFETIME, decisionEnds, keepsLookingForNext, matchSweepTakes } from "./lib/caseWatchRules";
import { MATCH_CAP } from "./lib/pipelineMatch";

/**
 * Browser push alerts for a case, for people with no account and no wish to
 * hand over an email address.
 *
 * The browser's PushSubscription is the delivery address: it names a browser,
 * carries no identity, and the person can revoke it in the browser or here.
 * The sweep runs twice a day as a floor, and 30 seconds after the 5-minute
 * watched-case check finds a move (convex/http.ts); it reads the same status
 * tables, and sends one notification per change. A subscription taken out
 * the day after a change is seeded silently, exactly as the email alerts are,
 * so nobody is told about a transition that happened before they asked.
 *
 * Public endpoint checklist: the mutations are internal; the HTTP layer caps
 * lengths and hashes the address and the endpoint; shape checks run before
 * any limit is charged; a per-address limit raises the cost of abuse and the
 * global daily budget bounds the table however many addresses rotate; one
 * browser watches at most CASES_PER_BROWSER (25) cases; GET is never a mutation.
 *
 * A notification stops at DOL's decision (CASE_LIFETIME.push), except a PERM
 * job's wage request: once DOL issues the wage, its row tells no more statuses
 * and stays open for the match sweep (`sweepMatches` in
 * convex/casePushAlertsSweep.ts), which tells it about a PERM case that may
 * follow the wage and ends the row when the wage determination expires.
 */

// Browser push costs nothing to send, so these only bound the table and a
// flood.
const PER_IP = { limit: 20, windowMs: MS_PER_HOUR };
export const GLOBAL_BUDGET = { limit: 1000, windowMs: MS_PER_DAY };
export const CASES_PER_BROWSER = 25;
/** Rows the sweep reads per run; more than this is a scale the sweep should be re-designed for, not a loop. */
const SWEEP_READ = 2000;
const CLOSE_AFTER_FAILURES = 5;
/** Rows read for one browser endpoint when it stops: twice the cases it may watch. */
const ENDPOINT_READ = 2 * CASES_PER_BROWSER;

const result = v.object({ ok: v.boolean(), message: v.string(), throttled: v.optional(v.boolean()) });

/** What a browser hears once it's on: a wage request's or job order's follow also brings the filing that may follow it. */
export function subscribedReply(caseNumber: string): string {
  const step = stepAfter(caseNumber);
  return step
    ? `This browser will be notified when DOL's status for that ${step.first} changes, and ${onceActed(step)}about ${step.next} that may follow it.`
    : "This browser will be notified when DOL's status for that case changes.";
}

/** The subscription JSON the browser hands back, narrowed to what web-push needs. */
export function parseSubscription(json: string): { endpoint: string; keys: { p256dh: string; auth: string } } | null {
  if (json.length > 2000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const o = parsed as Record<string, unknown>;
  const keys = o.keys as Record<string, unknown> | undefined;
  if (typeof o.endpoint !== "string" || o.endpoint.length > 1000 || !isPushServiceUrl(o.endpoint)) return null;
  if (!keys || typeof keys.p256dh !== "string" || typeof keys.auth !== "string" || keys.p256dh.length > 200 || keys.auth.length > 200) return null;
  return { endpoint: o.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

/** This browser's open alert for one case, or null. */
export async function openCaseRow(ctx: QueryCtx, endpointHash: string, caseNumber: string): Promise<Doc<"caseStatusPushAlerts"> | null> {
  const row = await ctx.db
    .query("caseStatusPushAlerts")
    .withIndex("by_endpoint_case", (q) => q.eq("endpointHash", endpointHash).eq("caseNumber", dolNumberKey(caseNumber)))
    .first();
  return row && row.closedAt === undefined ? row : null;
}

export const subscribe = internalMutation({
  args: {
    caseNumber: v.string(),
    subscription: v.string(),
    /** SHA-256 of the subscription endpoint, computed by the HTTP layer. */
    endpointHash: v.string(),
    /** SHA-256 of the forwarded address, computed by the HTTP layer. */
    ipHash: v.string(),
  },
  returns: result,
  handler: async (ctx, a) => {
    const ref = normaliseFlagCaseNumber(a.caseNumber);
    if (!ref) return { ok: false, message: "That doesn't look like a DOL case number." };
    const sub = parseSubscription(a.subscription);
    if (!sub) return { ok: false, message: "The browser didn't hand back a usable subscription." };
    if (a.endpointHash.length !== 64 || a.ipHash.length !== 64) return { ok: false, message: "Malformed request." };

    const perIp = await checkAndRecordRateLimit(ctx, a.ipHash, "push-subscribe", PER_IP);
    if (!perIp.allowed) return { ok: false, throttled: true, message: "That's enough for one hour. Try again later." };

    const existing = await ctx.db
      .query("caseStatusPushAlerts")
      .withIndex("by_endpoint_case", (q) => q.eq("endpointHash", a.endpointHash).eq("caseNumber", ref.caseNumber))
      .first();
    if (existing && existing.closedAt === undefined) {
      return { ok: true, message: "This browser is already watching that case." };
    }

    const open = (await ctx.db.query("caseStatusPushAlerts").withIndex("by_endpoint", (q) => q.eq("endpointHash", a.endpointHash)).take(CASES_PER_BROWSER + 5)).filter(
      (r) => r.closedAt === undefined,
    );
    if (open.length >= CASES_PER_BROWSER) {
      return { ok: false, message: `One browser can watch ${CASES_PER_BROWSER} cases. Stop one to add another.` };
    }

    // The global budget is charged last of the checks and before the write:
    // a refusal here leaves nothing behind.
    const budget = await checkAndRecordRateLimit(ctx, "all", "push-subscribe-global", GLOBAL_BUDGET);
    if (!budget.allowed) return { ok: false, throttled: true, message: "New browser alerts are paused for today. Try again tomorrow." };

    if (existing) {
      // A browser that stopped and came back: reopen its own row with a fresh
      // baseline, so it is seeded again rather than told about the interval.
      // The PERMs it was told may follow a wage request stay told: nothing is told twice.
      await ctx.db.patch(existing._id, { closedAt: undefined, lastSeenStatus: undefined, decidedAt: undefined, lastToldAt: undefined, subscription: a.subscription, failures: 0, createdAt: Date.now() });
      return { ok: true, message: subscribedReply(ref.caseNumber) };
    }
    await ctx.db.insert("caseStatusPushAlerts", {
      caseNumber: ref.caseNumber,
      subscription: a.subscription,
      endpointHash: a.endpointHash,
      createdAt: Date.now(),
      failures: 0,
    });
    return { ok: true, message: subscribedReply(ref.caseNumber) };
  },
});

/** Stop every case this browser watches, or the one named. */
export const stop = internalMutation({
  args: { endpointHash: v.string(), caseNumber: v.optional(v.string()) },
  returns: v.object({ ok: v.boolean(), message: v.string(), closed: v.number() }),
  handler: async (ctx, a) => {
    if (a.endpointHash.length !== 64) return { ok: false, message: "Malformed request.", closed: 0 };
    if (a.caseNumber !== undefined) {
      const row = await openCaseRow(ctx, a.endpointHash, a.caseNumber);
      if (row) await ctx.db.patch(row._id, { closedAt: Date.now() });
      return { ok: true, message: "This browser won't be notified about that case any more.", closed: row ? 1 : 0 };
    }
    const rows = await ctx.db.query("caseStatusPushAlerts").withIndex("by_endpoint", (q) => q.eq("endpointHash", a.endpointHash)).take(ENDPOINT_READ);
    let closed = 0;
    const now = Date.now();
    for (const r of rows) {
      if (r.closedAt === undefined) {
        await ctx.db.patch(r._id, { closedAt: now });
        closed++;
      }
    }
    return { ok: true, message: closed > 0 ? "This browser won't be notified any more." : "This browser wasn't watching anything.", closed };
  },
});

const activeRow = v.object({
  _id: v.id("caseStatusPushAlerts"),
  caseNumber: v.string(),
  subscription: v.string(),
  lastSeenStatus: v.optional(v.string()),
  decidedAt: v.optional(v.number()),
  lastToldAt: v.optional(v.number()),
  failures: v.number(),
});

/**
 * One page of the open subscriptions. The sweep walks every page: a single
 * read of the oldest SWEEP_READ rows would leave every newer browser unread
 * for good once the table passes that size.
 */
export const activeRows = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ rows: v.array(activeRow), cursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("caseStatusPushAlerts")
      .withIndex("by_closed", (q) => q.eq("closedAt", undefined))
      .paginate({ numItems: SWEEP_READ, cursor: args.cursor });
    return {
      rows: page.page.map((r) => ({
        _id: r._id,
        caseNumber: r.caseNumber,
        subscription: r.subscription,
        lastSeenStatus: r.lastSeenStatus,
        decidedAt: r.decidedAt,
        lastToldAt: r.lastToldAt,
        failures: r.failures,
      })),
      cursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

/**
 * DOL's status taken without a notification: a first sighting, or a certification lapsing on its own clock. A final
 * status starts the year of watching (convex/lib/caseWatchRules.ts) when none has started.
 */
export const seed = internalMutation({
  args: { id: v.id("caseStatusPushAlerts"), status: v.string(), isFinal: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    const now = Date.now();
    await ctx.db.patch(a.id, {
      lastSeenStatus: a.status,
      lastCheckedAt: now,
      ...(a.isFinal === true && row.decidedAt === undefined ? { decidedAt: now } : {}),
    });
    return null;
  },
});

/** A decided case first seen decided, or decided before the year began to count: its year starts now, quietly. */
export const startYear = internalMutation({
  args: { id: v.id("caseStatusPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (row && row.decidedAt === undefined) await ctx.db.patch(a.id, { decidedAt: Date.now() });
    return null;
  },
});

/**
 * Claim a notification before it's sent: the row takes the new status now,
 * so a second sweep running at the same moment finds nothing new and stays
 * quiet. False when the row already holds this status or was closed.
 */
export const claimPush = internalMutation({
  args: { id: v.id("caseStatusPushAlerts"), status: v.string() },
  returns: v.boolean(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined || row.lastSeenStatus === a.status) return false;
    await ctx.db.patch(a.id, { lastSeenStatus: a.status, lastCheckedAt: Date.now() });
    return true;
  },
});

/** A claimed notification that couldn't be delivered: put the old status back so the next sweep retries it. */
export const unclaimPush = internalMutation({
  args: { id: v.id("caseStatusPushAlerts"), claimed: v.string(), previous: v.string() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.lastSeenStatus !== a.claimed) return null;
    await ctx.db.patch(a.id, { lastSeenStatus: a.previous });
    return null;
  },
});

/**
 * A notification went. On a channel watching until the decision (CASE_LIFETIME.push, as Section 10 of the Privacy
 * Policy says), a decision ends the row, except an issued wage request's, which the match sweep keeps; on a year-long
 * one it starts the year, and a move back out of a final status ends that (patching undefined deletes the field).
 */
export const markSeen = internalMutation({
  args: { id: v.id("caseStatusPushAlerts"), status: v.string(), isFinal: v.boolean() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    const now = Date.now();
    const ends = decisionEnds(CASE_LIFETIME.push, row.caseNumber, a.status, a.isFinal);
    await ctx.db.patch(a.id, {
      lastSeenStatus: a.status,
      lastCheckedAt: now,
      lastToldAt: now,
      failures: 0,
      ...(ends ? { closedAt: now, decidedAt: undefined } : { decidedAt: a.isFinal ? now : undefined }),
    });
    return null;
  },
});

export const close = internalMutation({
  args: { id: v.id("caseStatusPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    await ctx.db.patch(a.id, { closedAt: Date.now() });
    return null;
  },
});

export const bumpFailure = internalMutation({
  args: { id: v.id("caseStatusPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    const failures = row.failures + 1;
    await ctx.db.patch(a.id, { failures, ...(failures >= CLOSE_AFTER_FAILURES ? { closedAt: Date.now() } : {}) });
    return null;
  },
});

// ============================================================================
// A wage request DOL issued: the PERM case that may follow it
// ============================================================================

const matchRow = v.object({
  _id: v.id("caseStatusPushAlerts"),
  caseNumber: v.string(),
  subscription: v.string(),
  toldPerms: v.array(v.string()),
  statusOver: v.boolean(),
});

/**
 * One page of the open rows the match sweep looks for (convex/lib/caseWatchRules.ts): a wage request whose issued wage
 * this browser was told or first saw, and a job order from its filing. `statusOver` says no status is left to tell, so
 * the sweep may end the row. Every page is walked, as the case sweep walks its own.
 */
export const matchRows = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ rows: v.array(matchRow), cursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, args) => {
    const page = await ctx.db
      .query("caseStatusPushAlerts")
      .withIndex("by_closed", (q) => q.eq("closedAt", undefined))
      .paginate({ numItems: SWEEP_READ, cursor: args.cursor });
    return {
      rows: page.page
        .filter((r) => matchSweepTakes(r.caseNumber, r.lastSeenStatus))
        .map((r) => ({
          _id: r._id,
          caseNumber: r.caseNumber,
          subscription: r.subscription,
          toldPerms: r.toldPerms ?? [],
          statusOver: keepsLookingForNext(r.caseNumber, r.lastSeenStatus),
        })),
      cursor: page.continueCursor,
      isDone: page.isDone,
    };
  },
});

/**
 * What this browser was already told may follow any wage request it watches, and the cases it already watches (it has
 * evidently found those): the email's "told" and "watched", for a browser instead of an address.
 */
export const matchState = internalQuery({
  args: { id: v.id("caseStatusPushAlerts") },
  returns: v.object({ told: v.array(v.string()), watched: v.array(v.string()) }),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return { told: [], watched: [] };
    const mine = await ctx.db.query("caseStatusPushAlerts").withIndex("by_endpoint", (q) => q.eq("endpointHash", row.endpointHash)).take(ENDPOINT_READ);
    return {
      told: [...new Set(mine.flatMap((r) => r.toldPerms ?? []))],
      watched: mine.filter((r) => r.closedAt === undefined).map((r) => r.caseNumber),
    };
  },
});

/**
 * Claim the PERMs a notification is about to tell, before it goes: they join the row's told list now, so a second
 * run finds them told. Returns those claimed: none already told, none past MATCH_CAP, none for a closed row.
 */
export const claimMatch = internalMutation({
  args: { id: v.id("caseStatusPushAlerts"), perms: v.array(v.string()) },
  returns: v.array(v.string()),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row || row.closedAt !== undefined) return [];
    const told = row.toldPerms ?? [];
    const claimed = a.perms.filter((p, i) => !told.includes(p) && a.perms.indexOf(p) === i).slice(0, Math.max(0, MATCH_CAP - told.length));
    if (claimed.length > 0) await ctx.db.patch(a.id, { toldPerms: [...told, ...claimed], lastCheckedAt: Date.now() });
    return claimed;
  },
});

/** A claimed PERM whose notification didn't go: free it for the next run. */
export const unclaimMatch = internalMutation({
  args: { id: v.id("caseStatusPushAlerts"), perms: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.get(a.id);
    if (!row) return null;
    await ctx.db.patch(a.id, { toldPerms: (row.toldPerms ?? []).filter((p) => !a.perms.includes(p)) });
    return null;
  },
});

/** A match notification went: the failure count starts again. */
export const matchDelivered = internalMutation({
  args: { id: v.id("caseStatusPushAlerts") },
  returns: v.null(),
  handler: async (ctx, a) => {
    if (await ctx.db.get(a.id)) await ctx.db.patch(a.id, { failures: 0 });
    return null;
  },
});
