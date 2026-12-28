/**
 * The admin panel's view of alert email: how much of each daily budget is
 * spent, who each one turned away this week, what is waiting in the outbox
 * and what went out, and which employers people follow.
 *
 * Every figure answers one of two questions: are the alerts working, and is
 * it time to move off Resend's free plan. A pool that refused
 * anyone is the second answer.
 *
 * SECURITY: requireAdmin(); the rows carry subscriber addresses.
 *
 * @module convex/adminDelivery
 */

import { v } from "convex/values";
import { followKind } from "./lib/followKinds";
import { alertKindValidator, type AlertKind } from "./lib/alertKinds";
import { query, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./lib/admin";
import { BUDGETS, windowFor, type BudgetName } from "./lib/alertBudgets";
import { QUEUE_MAX } from "./confirmationQueue";
import { RETRY_MAX_ROWS, dailyCeilings, utcDay } from "./lib/emailLimits";
import { easternDay, MS_PER_DAY } from "./lib/time";

/** At most this many of a day's forwarded messages are read (each row carries the whole message). */
const WORKER_FORWARDS_READ = 200;

/** Budget refusal rows read: one per pool per day, so a week of pools fits many times over. */
const REFUSALS_READ = 200;
/** Alerts waiting in the outbox read for the count and the oldest wait. */
const OUTBOX_QUEUED_READ = 1000;
/** A week of outbox rows read for the sent, failed and dropped counts. */
const OUTBOX_WEEK_READ = 3000;
/** Employer follows read for the follower list. */
const FOLLOWS_READ = 2000;
/** The week's alerts the list holds, newest first; each one also reads its subscription. */
const ALERTS_SHOWN = 200;

const kindValidator = alertKindValidator;

/**
 * When the address behind an outbox row signed up for that alert, and when it
 * confirmed, read from `ref` (`<kind>:<row id>`). Beside the send time it
 * says how long the person had waited for the news (Oct 7 2026: the panel
 * showed when an alert went out and never when its reader had asked).
 */
async function signedUp(
  ctx: QueryCtx,
  ref: string,
): Promise<{ signedUpAt: number | null; confirmedAt: number | null }> {
  const [kind, raw] = ref.split(":");
  let row: { _creationTime: number; createdAt?: number; confirmedAt?: number } | null = null;
  if (raw) {
    // A match is about a wage request someone watches: its row is the case alert.
    if (kind === "case" || kind === "match") {
      const id = ctx.db.normalizeId("caseStatusAlerts", raw);
      row = id ? await ctx.db.get(id) : null;
    } else if (kind === "queue") {
      const id = ctx.db.normalizeId("dolQueueAlerts", raw);
      row = id ? await ctx.db.get(id) : null;
    } else if (kind === "bulletin") {
      const id = ctx.db.normalizeId("bulletinAlerts", raw);
      row = id ? await ctx.db.get(id) : null;
    } else if (kind === "employer") {
      const id = ctx.db.normalizeId("employerAlerts", raw);
      row = id ? await ctx.db.get(id) : null;
    } else if (kind === "block") {
      // A block's ref is `block:<follow id>:<the news keys>`: the follow is the row.
      const id = ctx.db.normalizeId("blockAlerts", raw);
      row = id ? await ctx.db.get(id) : null;
    } else if (kind === "month") {
      const id = ctx.db.normalizeId("monthAlerts", raw);
      row = id ? await ctx.db.get(id) : null;
    } else if (kind === "posted") {
      // One email per address names every follow that changed; its ref is the first follow's.
      const id = ctx.db.normalizeId("postedAlerts", raw);
      row = id ? await ctx.db.get(id) : null;
    } else if (kind === "policy") {
      const id = ctx.db.normalizeId("policyAlerts", raw);
      row = id ? await ctx.db.get(id) : null;
    } else if (kind === "uscis") {
      // One email per address names every receipt that moved; its ref is the first watch's.
      const id = ctx.db.normalizeId("uscisWatches", raw);
      row = id ? await ctx.db.get(id) : null;
    }
  }
  return row
    ? { signedUpAt: row.createdAt ?? row._creationTime, confirmedAt: row.confirmedAt ?? null }
    : { signedUpAt: null, confirmedAt: null };
}

export const getDelivery = query({
  args: {},
  returns: v.object({
    pools: v.array(
      v.object({
        name: v.string(),
        label: v.string(),
        limit: v.number(),
        usedLast24h: v.number(),
        refusedLast7d: v.number(),
        /** Requests the full pool queued instead of refusing (sent as room freed). */
        queuedLast7d: v.number(),
        /**
         * The same kind of mail sent by a route that spends none of this pool: inbound mail the Cloudflare mail Worker
         * forwards (supportForward). Without it the pool reads 0 while mail is forwarded all day (Nov 25 2026).
         */
        otherRouteLast24h: v.optional(v.number()),
      }),
    ),
    refusalDays: v.array(v.object({ day: v.string(), pool: v.string(), count: v.number(), queued: v.number() })),
    /** Confirmations waiting in convex/confirmationQueue.ts right now. */
    confirmationQueue: v.object({ waiting: v.number(), oldestQueuedAt: v.union(v.number(), v.null()) }),
    /** Today's count against Resend's quota, and the failed sends waiting to retry (convex/emailLedger.ts). */
    emailDay: v.object({
      used: v.number(),
      listCeiling: v.number(),
      /** Where mail anyone can set off stops; the room above it is kept for alerts. */
      publicCeiling: v.number(),
      cap: v.number(),
      retrying: v.number(),
      oldestRetryAt: v.union(v.number(), v.null()),
      retriedToday: v.number(),
      lostToday: v.number(),
    }),
    outbox: v.object({
      queued: v.number(),
      oldestQueuedAt: v.union(v.number(), v.null()),
      last7d: v.object({
        emails: v.number(),
        items: v.number(),
        bundles: v.number(),
        direct: v.number(),
        failed: v.number(),
        dropped: v.number(),
        byKind: v.object({
          case: v.number(),
          queue: v.number(),
          bulletin: v.number(),
          employer: v.number(),
          match: v.number(),
          uscis: v.number(),
          block: v.number(),
          month: v.number(),
          posted: v.number(),
          policy: v.number(),
        }),
      }),
    }),
    recent: v.array(
      v.object({
        email: v.string(),
        kind: kindValidator,
        status: v.string(),
        title: v.string(),
        line: v.string(),
        createdAt: v.number(),
        sentAt: v.union(v.number(), v.null()),
        bundleSize: v.union(v.number(), v.null()),
        direct: v.boolean(),
        lastError: v.union(v.string(), v.null()),
        /** The subscription behind the alert; null once its row is gone. */
        signedUpAt: v.union(v.number(), v.null()),
        confirmedAt: v.union(v.number(), v.null()),
      }),
    ),
    /** Every outbox row in the last 7 days; `recent` carries the newest of them. */
    recentTotal: v.optional(v.number()),
    follows: v.object({
      confirmed: v.number(),
      pending: v.number(),
      unsubscribed: v.number(),
      top: v.array(v.object({ slug: v.string(), name: v.string(), followers: v.number() })),
    }),
  }),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const now = Date.now();

    const d7day = easternDay(now - 6 * MS_PER_DAY);
    const refusalRows = await ctx.db
      .query("budgetRefusals")
      .withIndex("by_day_pool", (q) => q.gte("day", d7day))
      .take(REFUSALS_READ);
    const refusedBy = new Map<string, number>();
    const queuedBy = new Map<string, number>();
    for (const r of refusalRows) {
      refusedBy.set(r.pool, (refusedBy.get(r.pool) ?? 0) + r.count);
      queuedBy.set(r.pool, (queuedBy.get(r.pool) ?? 0) + (r.queued ?? 0));
    }

    // Mail the Worker forwarded in the last day (its rows carry a "cloudflare:" id), read through the status index
    // and capped: a row holds the whole message, so an unbounded read could pass the query's limit on a busy day.
    const forwardedRows = await ctx.db
      .query("supportEmails")
      .withIndex("by_status", (q) => q.eq("status", "forwarded").gte("_creationTime", now - MS_PER_DAY))
      .take(WORKER_FORWARDS_READ);
    const workerForwards = forwardedRows.filter((row) => String(row.resendEmailId ?? "").startsWith("cloudflare:")).length;

    const pools = [];
    for (const [name, b] of Object.entries(BUDGETS) as [BudgetName, (typeof BUDGETS)[BudgetName]][]) {
      // The limit the senders enforce: the free plan's number grown with the paid allowance (windowFor). The bare
      // number read "0 of 40" on Resend's paid plan, where the bound is 16 times that, and stopped counting at it.
      const { limit } = windowFor(name);
      const used = await ctx.db
        .query("rateLimits")
        .withIndex("by_key_and_timestamp", (q) => q.eq("key", `${b.key}:all`).gte("timestamp", now - MS_PER_DAY))
        .take(limit + 50);
      pools.push({
        name,
        label: b.label,
        limit,
        usedLast24h: used.length,
        refusedLast7d: refusedBy.get(name) ?? 0,
        queuedLast7d: queuedBy.get(name) ?? 0,
        ...(name === "supportForward" ? { otherRouteLast24h: workerForwards } : {}),
      });
    }

    const confirmationWaiting = await ctx.db
      .query("confirmationQueue")
      .withIndex("by_queuedAt")
      .take(QUEUE_MAX);
    const retryRows = await ctx.db.query("emailRetries").withIndex("by_queuedAt").take(RETRY_MAX_ROWS);
    const today = await ctx.db
      .query("emailDays")
      .withIndex("by_day", (q) => q.eq("day", utcDay(now)))
      .unique();

    const queuedRows = await ctx.db
      .query("alertOutbox")
      .withIndex("by_status_created", (q) => q.eq("status", "queued"))
      .take(OUTBOX_QUEUED_READ);

    const week = await ctx.db
      .query("alertOutbox")
      .withIndex("by_created", (q) => q.gte("createdAt", now - 7 * MS_PER_DAY))
      .order("desc")
      .take(OUTBOX_WEEK_READ);
    const byKind: Record<AlertKind, number> = { case: 0, queue: 0, bulletin: 0, employer: 0, match: 0, uscis: 0, block: 0, month: 0, posted: 0, policy: 0 };
    let items = 0;
    let direct = 0;
    let failed = 0;
    let dropped = 0;
    // One email is one (address, send time): every item of a bundle is
    // stamped with the same `sentAt`, a direct send is its own.
    const sentEmails = new Set<string>();
    const bundleEmails = new Set<string>();
    for (const r of week) {
      if (r.status === "sent") {
        items += 1;
        byKind[r.kind] += 1;
        const key = `${r.email}|${r.sentAt ?? r.createdAt}`;
        sentEmails.add(key);
        if (r.direct) direct += 1;
        else if ((r.bundleSize ?? 1) > 1) bundleEmails.add(key);
      } else if (r.status === "failed") failed += 1;
      else if (r.status === "dropped") dropped += 1;
    }

    const followRows = await ctx.db.query("employerAlerts").order("desc").take(FOLLOWS_READ);
    const counts = new Map<string, { name: string; followers: number }>();
    let confirmed = 0;
    let pending = 0;
    let unsubscribed = 0;
    for (const r of followRows) {
      if (r.unsubscribedAt !== undefined) unsubscribed += 1;
      else if (r.confirmedAt !== undefined) {
        confirmed += 1;
        // A search is nobody's employer, so it's counted and left out of the most-followed list.
        if (followKind(r.slug) === "search") continue;
        const c = counts.get(r.slug) ?? { name: r.employerName, followers: 0 };
        c.followers += 1;
        counts.set(r.slug, c);
      } else pending += 1;
    }

    return {
      pools,
      refusalDays: refusalRows.map((r) => ({ day: r.day, pool: r.pool, count: r.count, queued: r.queued ?? 0 })),
      confirmationQueue: {
        waiting: confirmationWaiting.length,
        oldestQueuedAt: confirmationWaiting[0]?.queuedAt ?? null,
      },
      emailDay: {
        used: today ? Math.max(today.sent, today.reported ?? 0) : 0,
        listCeiling: dailyCeilings().list,
        publicCeiling: dailyCeilings().publicMail,
        cap: dailyCeilings().cap,
        retrying: retryRows.length,
        oldestRetryAt: retryRows[0]?.queuedAt ?? null,
        retriedToday: today?.retried ?? 0,
        lostToday: today?.lost ?? 0,
      },
      outbox: {
        queued: queuedRows.length,
        oldestQueuedAt: queuedRows[0]?.createdAt ?? null,
        last7d: {
          emails: sentEmails.size,
          items,
          bundles: bundleEmails.size,
          direct,
          failed,
          dropped,
          byKind,
        },
      },
      recent: await Promise.all(
        week.slice(0, ALERTS_SHOWN).map(async (r) => ({
          email: r.email,
          kind: r.kind,
          status: r.status,
          title: r.summary.title,
          line: r.summary.line,
          createdAt: r.createdAt,
          sentAt: r.sentAt ?? null,
          bundleSize: r.bundleSize ?? null,
          direct: r.direct === true,
          lastError: r.lastError ?? null,
          ...(await signedUp(ctx, r.ref)),
        })),
      ),
      recentTotal: week.length,
      follows: {
        confirmed,
        pending,
        unsubscribed,
        top: [...counts.entries()]
          .map(([slug, c]) => ({ slug, name: c.name, followers: c.followers }))
          .sort((a, b) => b.followers - a.followers || a.name.localeCompare(b.name)),
      },
    };
  },
});
