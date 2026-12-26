/**
 * Delivering webhooks: the queue's runner, its retries, pausing an endpoint
 * that keeps failing, and the one email that says so.
 *
 * WHERE IT RUNS. A Convex action, scheduled the moment an event is queued
 * (convex/lib/webhookQueue.ts) and again at each retry's time, with a cron
 * every 10 minutes as the floor. Convex because the endpoints, keys and
 * accounts live here and an action may call `fetch`; the site's server would
 * need its own copy of every endpoint and secret. A producer only inserts
 * rows and schedules this, so a slow or dead endpoint never slows a sweep.
 *
 * ONE SEND PER CLAIM. `claimDue` takes due rows in a transaction and stamps a
 * ten-minute lease on each, longer than a whole batch can take (its sends run
 * at once, each cut off at 10 seconds), so two runs at once can't send the
 * same delivery. Each claim is numbered by the attempt it counts, and
 * `recordResult` keeps only the answer to the newest claim of a row still
 * pending: a run that dies mid-send leaves rows whose lease simply runs out,
 * and its late answer can't undo what a later run recorded.
 *
 * WHERE IT SENDS. Only to an https address with a public host name
 * (convex/lib/webhookSign.ts), and only when that name resolves to public
 * addresses. A batch is signed here and sent in one Node call
 * (convex/webhookResolve.ts), which resolves each host once and connects to
 * the very address it checked, so a name whose owner switches its answer
 * after the check reaches nothing else.
 *
 * RETRIES AND PAUSING. A failure (a non-2xx answer, a redirect, a timeout of
 * 10 seconds) is retried after 1 and 5 minutes, half an hour, then 2, 5 and
 * 10 hours, with the last attempt at the 24-hour mark (convex/lib/
 * webhookSign.ts). After that the delivery is `failed`, the endpoint pauses,
 * its waiting deliveries are held (kept, not sent) and its owner gets one
 * email through the shared send path (sendOrQueue, never Resend directly).
 * Resuming in Settings releases what was held. Like everything in the log, a
 * held delivery and its event are kept for 30 days, and the email says so.
 */
import { v } from "convex/values";

import { internalAction, internalMutation, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { lockedByAdmin } from "./lib/accountLock";
import { NO_WEBHOOKS_MESSAGE, entitlementFor } from "./lib/apiPlans";
import { BUDGETS, noteRefusal, windowFor } from "./lib/alertBudgets";
import { decryptToken } from "./lib/crypto";
import { recordError } from "./lib/errorRecording";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { renderOrTextOnly } from "./lib/emailRender";
import { SITE_URL } from "./lib/links";
import type { FollowNewsProps } from "../src/emails/FollowNews";
import { createLogger } from "./lib/logging";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { MS_PER_DAY, MS_PER_MINUTE } from "./lib/time";
import { RETRY_WINDOW_MS, nextAttemptAt, webhookHeaders } from "./lib/webhookSign";
import type { SendAnswer } from "./webhookResolve";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";

const log = createLogger("WebhookDelivery");

/** Deliveries one run sends; a full batch schedules the next run. */
const BATCH = 25;
/**
 * How long a claim holds a row: longer than a whole batch can take. The sends
 * run at once, so a batch takes about one timeout; even one at a time, 25
 * sends at 10 seconds is under 5 minutes.
 */
const LEASE_MS = 10 * MS_PER_MINUTE;
/** How long the log keeps a delivery, the queue an event, and a paused endpoint what it holds. */
export const KEEP_DAYS = 30;

const claimed = v.object({
  deliveryId: v.id("webhookDeliveries"),
  eventId: v.id("webhookEvents"),
  attempt: v.number(),
  url: v.string(),
  /** The secrets that sign it, encrypted: the endpoint's own, and the one a rotation replaced while it still works. */
  secretsEnc: v.array(v.string()),
  payload: v.string(),
});
type Claimed = { deliveryId: Id<"webhookDeliveries">; eventId: Id<"webhookEvents">; attempt: number; url: string; secretsEnc: string[]; payload: string };

/**
 * The delivery is failed for good, and its endpoint pauses: what else is
 * waiting for it is held, and its owner gets one email.
 */
async function failAndPause(
  ctx: MutationCtx,
  d: Doc<"webhookDeliveries">,
  endpoint: Doc<"webhookEndpoints"> | null,
  error: string,
  statusCode: number | undefined,
  now: number,
): Promise<void> {
  await ctx.db.patch(d._id, {
    status: "failed",
    leaseUntil: undefined,
    lastError: error,
    ...(statusCode !== undefined ? { lastStatusCode: statusCode } : {}),
  });
  if (!endpoint || endpoint.pausedAt !== undefined) return;
  await ctx.db.patch(endpoint._id, {
    pausedAt: now,
    pauseReason: `Deliveries failed for 24 hours (last: ${error}).`,
  });
  const waiting = await ctx.db
    .query("webhookDeliveries")
    .withIndex("by_endpoint", (q) => q.eq("endpointId", endpoint._id))
    .take(1000);
  for (const w of waiting) {
    if (w.status === "pending") await ctx.db.patch(w._id, { status: "held", leaseUntil: undefined });
  }
  await ctx.scheduler.runAfter(0, internal.webhookDelivery.notifyPaused, { endpointId: endpoint._id });
}

export const claimDue = internalMutation({
  args: { now: v.number(), limit: v.number() },
  returns: v.array(claimed),
  handler: async (ctx, args) => {
    const out: Claimed[] = [];
    /** Why an account's deliveries aren't sent, or null when they are. */
    const refusals = new Map<string, string | null>();
    const due = ctx.db
      .query("webhookDeliveries")
      .withIndex("by_status_and_next", (q) => q.eq("status", "pending").lte("nextAttemptAt", args.now));
    for await (const d of due) {
      if (out.length >= args.limit) break;
      if (d.leaseUntil !== undefined && d.leaseUntil > args.now) continue;
      const [endpoint, event] = await Promise.all([ctx.db.get(d.endpointId), ctx.db.get(d.eventId)]);
      if (!endpoint || !event) {
        // Its endpoint was deleted or its event pruned: nothing left to send.
        await ctx.db.patch(d._id, { status: "failed", lastError: "the endpoint or event no longer exists", leaseUntil: undefined });
        continue;
      }
      if (endpoint.pausedAt !== undefined) {
        await ctx.db.patch(d._id, { status: "held", leaseUntil: undefined });
        continue;
      }
      // The plan as it applies now: once the paywall is on, what was queued
      // for an account whose plan has no webhooks is never sent. Nor is what
      // comes due while the account is locked by hand.
      let refusal = refusals.get(endpoint.account);
      if (refusal === undefined) {
        const acct = await ctx.db
          .query("apiAccounts")
          .withIndex("by_account", (q) => q.eq("account", endpoint.account))
          .unique();
        refusal =
          entitlementFor(acct).plan.webhookEndpoints === 0
            ? NO_WEBHOOKS_MESSAGE
            : (await lockedByAdmin(ctx, endpoint.userId))
              ? "skipped: the account was locked"
              : null;
        refusals.set(endpoint.account, refusal);
      }
      if (refusal !== null) {
        await ctx.db.patch(d._id, { status: "failed", lastError: refusal, leaseUntil: undefined });
        continue;
      }
      // A row whose 24 hours ran out without an answer being recorded (a run
      // that died after claiming it, every time) fails here instead of
      // heading every batch forever.
      if (d.firstAttemptAt !== undefined && args.now - d.firstAttemptAt >= RETRY_WINDOW_MS) {
        await failAndPause(ctx, d, endpoint, d.lastError ?? "no answer was recorded within 24 hours", d.lastStatusCode, args.now);
        continue;
      }
      const attempt = d.attempts + 1;
      await ctx.db.patch(d._id, {
        leaseUntil: args.now + LEASE_MS,
        attempts: attempt,
        firstAttemptAt: d.firstAttemptAt ?? args.now,
      });
      const secretsEnc = [endpoint.secretEnc];
      if (endpoint.oldSecretEnc !== undefined && (endpoint.oldSecretUntil ?? 0) > args.now) secretsEnc.push(endpoint.oldSecretEnc);
      out.push({ deliveryId: d._id, eventId: d.eventId, attempt, url: endpoint.url, secretsEnc, payload: event.payload });
    }
    return out;
  },
});

/**
 * A delivery our side couldn't send: back to pending without the attempt the
 * claim counted, tried again in OUR_SIDE_RETRY_MS. A first attempt also gives
 * back its start, so the endpoint's 24 hours begin at its first real answer.
 */
export const releaseOurs = internalMutation({
  args: { deliveryId: v.id("webhookDeliveries"), attempt: v.number(), error: v.string(), now: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const d = await ctx.db.get(args.deliveryId);
    if (!d || d.status !== "pending" || d.attempts !== args.attempt) return null;
    const retryAt = args.now + OUR_SIDE_RETRY_MS;
    await ctx.db.patch(d._id, {
      attempts: Math.max(0, args.attempt - 1),
      leaseUntil: undefined,
      nextAttemptAt: retryAt,
      lastError: args.error,
      ...(args.attempt === 1 ? { firstAttemptAt: undefined } : {}),
    });
    await ctx.scheduler.runAt(retryAt, internal.webhookDelivery.deliverDue, {});
    return null;
  },
});

export const recordResult = internalMutation({
  args: {
    deliveryId: v.id("webhookDeliveries"),
    /** The attempt the claim counted; an answer to an older claim is ignored. */
    attempt: v.number(),
    ok: v.boolean(),
    statusCode: v.optional(v.number()),
    error: v.optional(v.string()),
    now: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const d = await ctx.db.get(args.deliveryId);
    // Gone, already settled (delivered, failed or held), or claimed again
    // since this answer's claim: a later run owns it now.
    if (!d || d.status !== "pending" || d.attempts !== args.attempt) return null;
    const endpoint = await ctx.db.get(d.endpointId);
    if (args.ok) {
      await ctx.db.patch(d._id, {
        status: "delivered",
        deliveredAt: args.now,
        leaseUntil: undefined,
        lastError: undefined,
        ...(args.statusCode !== undefined ? { lastStatusCode: args.statusCode } : {}),
      });
      if (endpoint) {
        await ctx.db.patch(endpoint._id, {
          lastDeliveryAt: args.now,
          ...(args.statusCode !== undefined ? { lastStatusCode: args.statusCode } : {}),
        });
      }
      return null;
    }

    const error = (args.error ?? (args.statusCode !== undefined ? `answered ${args.statusCode}` : "no answer")).slice(0, 300);
    const next = nextAttemptAt(d.firstAttemptAt ?? args.now, d.attempts, args.now);
    if (endpoint) {
      await ctx.db.patch(endpoint._id, args.statusCode !== undefined ? { lastStatusCode: args.statusCode } : {});
    }
    if (next !== null) {
      await ctx.db.patch(d._id, {
        status: "pending",
        nextAttemptAt: next,
        leaseUntil: undefined,
        lastError: error,
        ...(args.statusCode !== undefined ? { lastStatusCode: args.statusCode } : {}),
      });
      await ctx.scheduler.runAt(next, internal.webhookDelivery.deliverDue, {});
      return null;
    }

    // 24 hours of failures: this delivery is failed, and the endpoint pauses.
    await failAndPause(ctx, d, endpoint, error, args.statusCode, args.now);
    return null;
  },
});

/**
 * `ours`: the failure was on our side (the secret wouldn't decrypt, signing
 * threw, the sender couldn't run), so it isn't charged to the endpoint as
 * an attempt and is recorded as our error. Charged, a day of our own failure
 * paused a developer's endpoint as unreachable.
 */
type Outcome = { ok: boolean; statusCode?: number; error?: string; ours?: boolean };

/** How long a delivery our side couldn't send waits before it's tried again. */
const OUR_SIDE_RETRY_MS = 10 * MS_PER_MINUTE;

/** A delivery ready to go: its address, its signed headers and its body. */
type Signed = { url: string; headers: Record<string, string>; body: string };

async function sign(d: Claimed): Promise<Signed | Outcome> {
  try {
    const secrets = await Promise.all(d.secretsEnc.map((s) => decryptToken(s)));
    const headers = await webhookHeaders(secrets, `msg_${d.eventId}`, Math.floor(Date.now() / 1000), d.payload);
    return { url: d.url, headers, body: d.payload };
  } catch (e) {
    return { ok: false, ours: true, error: `signing failed on our side: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Only the status counts: 2xx is delivered, and a redirect is a failure (the signature names this address). */
function outcomeOf(a: SendAnswer): Outcome {
  if ("error" in a) return { ok: false, error: a.error };
  const { statusCode } = a;
  if (statusCode >= 200 && statusCode < 300) return { ok: true, statusCode };
  const error = statusCode >= 300 && statusCode < 400 ? `answered ${statusCode} (a redirect, which isn't followed)` : `answered ${statusCode}`;
  return { ok: false, statusCode, error };
}

/** Send what's due, a batch at a time. Safe to run any number of times at once. */
export const deliverDue = internalAction({
  args: {},
  returns: v.object({ sent: v.number(), failed: v.number() }),
  handler: async (ctx): Promise<{ sent: number; failed: number }> => {
    const batch: Claimed[] = await ctx.runMutation(internal.webhookDelivery.claimDue, { now: Date.now(), limit: BATCH });
    // Signed here, sent in one Node call whose sends run at once, so a batch takes about one timeout. Nothing may
    // throw past this point: every claimed row gets its result recorded, so a failure costs that row one attempt and
    // never strands the batch.
    const signed = await Promise.all(batch.map(sign));
    const ready = signed.filter((s): s is Signed => "url" in s);
    let answers: SendAnswer[] | null = [];
    if (ready.length > 0) {
      try {
        answers = await ctx.runAction(internal.webhookResolve.sendAll, { sends: ready });
      } catch (e) {
        log.error("webhook send failed on our side", { error: e instanceof Error ? e.message : String(e) });
        answers = null;
      }
    }
    let next = 0;
    const outcomes: Outcome[] = signed.map((s) => {
      if (!("url" in s)) return s;
      const answer = answers?.[next++];
      return answer ? outcomeOf(answer) : { ok: false, ours: true, error: "couldn't be sent from our side" };
    });
    let sent = 0;
    let failed = 0;
    const oursFailed: string[] = [];
    for (const [i, d] of batch.entries()) {
      const o = outcomes[i]!;
      if (o.ok) sent++;
      else failed++;
      if (!o.ok && o.ours) {
        oursFailed.push(o.error ?? "unknown");
        await ctx.runMutation(internal.webhookDelivery.releaseOurs, {
          deliveryId: d.deliveryId,
          attempt: d.attempt,
          error: (o.error ?? "failed on our side").slice(0, 300),
          now: Date.now(),
        });
        continue;
      }
      await ctx.runMutation(internal.webhookDelivery.recordResult, {
        deliveryId: d.deliveryId,
        attempt: d.attempt,
        ok: o.ok,
        ...(o.statusCode !== undefined ? { statusCode: o.statusCode } : {}),
        ...(o.error !== undefined ? { error: o.error } : {}),
        now: Date.now(),
      });
    }
    if (oursFailed.length > 0) {
      await recordError(
        ctx,
        "action",
        "webhookDelivery.deliverDue",
        new Error(`${oursFailed.length} webhook deliveries failed on our side and wait to be tried again: ${oursFailed[0]}`),
      );
    }
    // A full batch means more may be waiting; the next run takes them.
    if (batch.length === BATCH) await ctx.scheduler.runAfter(0, internal.webhookDelivery.deliverDue, {});
    return { sent, failed };
  },
});

/**
 * Claim the one email a pause gets, before it's sent: stamped once per pause,
 * and under a daily budget across every account, so a run of failing
 * endpoints can't spend the shared email allowance.
 */
export const claimPauseNotice = internalMutation({
  args: { endpointId: v.id("webhookEndpoints") },
  returns: v.union(v.null(), v.object({ email: v.string(), url: v.string(), reason: v.string() })),
  handler: async (ctx, args) => {
    const e = await ctx.db.get(args.endpointId);
    if (!e || e.pausedAt === undefined || e.pauseNotifiedAt !== undefined) return null;
    const user = await ctx.db.get(e.userId);
    if (!user?.email || user.deletedAt) return null;
    const budget = await checkAndRecordRateLimit(ctx, "all", BUDGETS.webhookPause.key, windowFor("webhookPause"));
    // Stamped either way: a pause the budget refused shows in Settings, and
    // no later run should keep trying to mail it.
    await ctx.db.patch(e._id, { pauseNotifiedAt: Date.now() });
    if (!budget.allowed) {
      await noteRefusal(ctx, "webhookPause");
      log.warn("webhook pause emails used up for today", { endpointId: e._id });
      return null;
    }
    return { email: user.email, url: e.url, reason: e.pauseReason ?? "Deliveries failed for 24 hours." };
  },
});

const PAUSE_WAITS = `Events from the last ${KEEP_DAYS} days wait for it; older ones are dropped.`;
const PAUSE_FIX = "Fix the endpoint, then resume it in Settings, under API keys, and we'll send what's waiting";

/** The pause email's HTML part, from the same words as its text. */
export function pauseMail(url: string, reason: string, settings: string): FollowNewsProps {
  return {
    preview: reason,
    title: "Your webhook is paused",
    line: url,
    tint: "aside",
    lines: [reason, PAUSE_WAITS, `${PAUSE_FIX}.`],
    button: { href: settings, label: "Open your API keys" },
    why: "You're receiving this because this webhook is on your PERM Tracker account.",
  };
}

/** The pause email's words. */
export function pauseEmailText(url: string, reason: string, settings: string): string {
  return [
    "We've paused deliveries to your webhook endpoint:",
    url,
    "",
    reason,
    "",
    `${PAUSE_WAITS} ${PAUSE_FIX}:`,
    settings,
    "",
    "PERM Tracker",
    TEXT_LEGAL_LINE,
  ].join("\n");
}

export const notifyPaused = internalAction({
  args: { endpointId: v.id("webhookEndpoints") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const notice: { email: string; url: string; reason: string } | null = await ctx.runMutation(
      internal.webhookDelivery.claimPauseNotice,
      args,
    );
    if (!notice) return null;
    const settings = `${SITE_URL}/settings?tab=api-keys`;
    const html = await renderOrTextOnly(ctx, "webhookDelivery.notifyPaused.render", async () => {
      const { FollowNews } = await import("../src/emails/FollowNews");
      return FollowNews(pauseMail(notice.url, notice.reason, settings));
    });
    const result = await sendOrQueue(ctx, "webhook-paused", getResend(), {
      from: FROM_EMAIL,
      to: notice.email,
      subject: "Your PERM Tracker webhook is paused",
      html,
      text: pauseEmailText(notice.url, notice.reason, settings),
    });
    if (result.error) log.error("webhook pause email failed", { error: result.error.message });
    return null;
  },
});

/**
 * The log and queue past 30 days, a batch at a time: deliveries of every
 * status (a paused endpoint's held ones included, as its owner's email says)
 * and events. Every row read is deleted, so the chain always ends.
 */
export const prune = internalMutation({
  args: {},
  returns: v.object({ deliveries: v.number(), events: v.number() }),
  handler: async (ctx) => {
    const cutoff = Date.now() - KEEP_DAYS * MS_PER_DAY;
    const oldD = await ctx.db
      .query("webhookDeliveries")
      .withIndex("by_created", (q) => q.lt("createdAt", cutoff))
      .take(500);
    for (const d of oldD) await ctx.db.delete(d._id);
    const oldE = await ctx.db
      .query("webhookEvents")
      .withIndex("by_created", (q) => q.lt("createdAt", cutoff))
      .take(500);
    for (const e of oldE) await ctx.db.delete(e._id);
    if (oldD.length === 500 || oldE.length === 500) await ctx.scheduler.runAfter(0, internal.webhookDelivery.prune, {});
    return { deliveries: oldD.length, events: oldE.length };
  },
});

/** What's waiting and what failed, for the admin page and the morning report. */
/** Endpoints, paused ones, deliveries waiting and held, and what was delivered or failed since `since`. */
export async function webhookHealth(ctx: QueryCtx, since: number) {
  const endpoints = await ctx.db.query("webhookEndpoints").take(2000);
  const pending = await ctx.db
    .query("webhookDeliveries")
    .withIndex("by_status_and_next", (q) => q.eq("status", "pending"))
    .take(5000);
  const held = await ctx.db
    .query("webhookDeliveries")
    .withIndex("by_status_and_next", (q) => q.eq("status", "held"))
    .take(5000);
  const recent = await ctx.db
    .query("webhookDeliveries")
    .withIndex("by_created", (q) => q.gte("createdAt", since))
    .take(5000);
  const watches = await ctx.db.query("webhookWatches").take(10_000);
  return {
    endpoints: endpoints.length,
    paused: endpoints.filter((e) => e.pausedAt !== undefined).length,
    pending: pending.length,
    held: held.length,
    deliveredSince: recent.filter((d) => d.status === "delivered").length,
    failedSince: recent.filter((d) => d.status === "failed").length,
    watches: watches.length,
  };
}

