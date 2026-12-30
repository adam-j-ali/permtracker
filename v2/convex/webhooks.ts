/**
 * Webhook endpoints and watches: made, listed, changed and removed, from
 * Settings (signed in) and from the API (a key with the webhooks scope).
 *
 * AN ACCOUNT'S WEBHOOKS. Endpoints are where events go; each subscribes to
 * event types (convex/lib/webhookSign.ts WEBHOOK_EVENTS). Watches say which
 * case numbers and employers the account's case.status_changed and
 * employer.moved events are about; the feed events (a new bulletin, the
 * queue's month, DOL's processing times) need no watch. The plan sets how
 * many endpoints and watches (convex/lib/apiPlans.ts), through the one
 * paywall decision, `entitlement`.
 *
 * A SECRET IS SHOWN ONCE. An endpoint is made in an ACTION, because queries
 * and mutations can't use cryptographic randomness; the action builds the
 * signing secret, encrypts it (convex/lib/crypto.ts) and returns it once.
 * Nothing reads it back except the delivery action that signs with it. A
 * rotation (rotateSecret) makes a new one the same way; the old one signs
 * beside it for the 24 hours a rotated API key keeps working, then it's deleted.
 *
 * THE API'S DOOR. The site's /v1/webhooks and /v1/watches routes check the
 * key and its scope, then call the `api*` functions here with the key's
 * SHA-256, the same proof of possession `apiKeys.verify` takes. Each one
 * checks the hash again (revoked, expired, rotated past its day, sandbox,
 * scope), so a direct caller gets no further than the site would let it.
 *
 * RECEIPT ALERTS AND BLOCK FOLLOWS. /v1/watches also lists, adds and stops
 * the account's USCIS receipt alerts and receipt block follows. Those are the
 * email alerts the site's own forms sign up (convex/uscisAlerts.ts,
 * convex/blockAlerts.ts), sent to the account's own proved address and to no
 * other: the API calls the same `subscribe` (so the same confirmation email,
 * cooldown, pools and per-address ceilings) and the same stop the preference
 * page makes (emailPrefs.disableForEmail). Nothing goes out until the click
 * in the confirmation email, unless OWN_ADDRESS_STARTS_AT_ONCE is on
 * (lib/ownAddressSwitch.ts): the address is the key account's own proved one. They aren't webhook watches and don't count in
 * the plan's watches. Once confirmed, they're also told to the account's
 * endpoints that ask for receipt.status_changed or receipt_block.updated
 * (convex/lib/alertWebhooks.ts).
 */
import { ConvexError, v } from "convex/values";
import { lockedByAdmin, openIdentity, signedInNow } from "./lib/accountLock";

import {
  action,
  internalMutation,
  mutation,
  query,
  type ActionCtx,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { extractUserIdFromAction, getCurrentUserIdOrNull, isEmailVerified } from "./lib/auth";
import { serverDoorOpen } from "./lib/serverDoor";
import { API_KEY_HASH_RE, randomBase62 } from "./lib/apiKeyFormat";
import { NO_WEBHOOKS_MESSAGE, entitlementFor, hasScope } from "./lib/apiPlans";
import { encryptToken } from "./lib/crypto";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { easternDay, MS_PER_DAY, MS_PER_HOUR } from "./lib/time";
import { enqueueEvent } from "./lib/webhookQueue";
import { DELIVERIES_PER_PAGE, WEBHOOK_PING_MESSAGE, WEBHOOK_PING_TYPE, buildWebhookSecret, checkWebhookUrl, normaliseEvents, secretHint } from "./lib/webhookSign";
import { SLUG_RE as EMPLOYER_SLUG_RE, employerNameFor } from "./employerAlerts";
import { MAX_BLOCKS_PER_ADDRESS } from "./blockAlerts";
import { disableForEmail } from "./emailPrefs";
import { DAILY_MOVES, FORM_RE } from "./lib/blockUpdate";
import { provedEmail } from "./lib/alertWebhooks";
import { blockOfInput } from "./lib/receiptBlocks";
import { MAX_RECEIPTS_PER_ADDRESS, watchableReceipt } from "./lib/uscisWatch";
import { watchesFor, watchStateFor } from "./lib/uscisWatchStore";
import { ROTATION_GRACE_MS } from "./apiKeys";
import { KEEP_DAYS } from "./webhookDelivery";
import { normaliseFlagCaseNumber } from "../src/lib/flagCaseNumber";

const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
/** Test events, resends and new secrets a person may ask for in an hour, together. */
export const MANUAL_SENDS_PER_HOUR = 20;
/** Resumes an owner may make in an hour: each releases up to 2,000 held deliveries at once. */
export const RESUMES_PER_HOUR = 10;

/**
 * What kind of refusal, for the API to choose its status code by: chosen from
 * the message's wording, our own misconfiguration (the door) answered 400 and
 * a missing endpoint 400 instead of 404. A refusal with no code is a bad input.
 */
export type FailureCode = "plan_feature" | "plan_room" | "refused" | "not_found" | "misconfigured" | "busy" | "send_limit";
type Failure = { ok: false; message: string; code?: FailureCode; retryAfterSeconds?: number };
const failure = v.object({
  ok: v.literal(false),
  message: v.string(),
  code: v.optional(
    v.union(
      v.literal("plan_feature"),
      v.literal("plan_room"),
      v.literal("refused"),
      v.literal("not_found"),
      v.literal("misconfigured"),
      /** The receipt alert beta is watching all it can: try again later. */
      v.literal("busy"),
      /** The hour's test events, resends and new secrets are used: retryAfterSeconds says how long to wait. */
      v.literal("send_limit"),
    ),
  ),
  retryAfterSeconds: v.optional(v.number()),
});

async function accountOf(ctx: QueryCtx | MutationCtx, userId: Id<"users">): Promise<Doc<"apiAccounts"> | null> {
  return await ctx.db
    .query("apiAccounts")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

/**
 * The account behind a key's hash, when the key may manage webhooks right
 * now. Mutations only: it reads the clock, for the key's expiry and the end
 * of a rotation's day.
 */
async function keyAccount(ctx: MutationCtx, keyHash: string): Promise<{ userId: Id<"users">; account: Doc<"apiAccounts"> } | Failure> {
  const denied: Failure = { ok: false, message: "This key can't manage webhooks.", code: "refused" };
  if (!API_KEY_HASH_RE.test(keyHash)) return denied;
  const key = await ctx.db
    .query("apiKeys")
    .withIndex("by_hash", (q) => q.eq("keyHash", keyHash))
    .unique();
  const now = Date.now();
  if (!key || key.revokedAt !== undefined) return denied;
  if (key.expiresAt !== undefined && key.expiresAt <= now) return denied;
  if (key.graceUntil !== undefined && key.graceUntil <= now) return denied;
  if (key.sandbox) return { ok: false, message: "Sandbox keys can't change webhooks. Use a live key, or send a test event from Settings.", code: "refused" };
  if (!hasScope(key.scopes, "webhooks")) return { ok: false, message: 'This key needs the "webhooks" scope.', code: "refused" };
  const user = await ctx.db.get(key.userId);
  if (!user || user.deletedAt || (await lockedByAdmin(ctx, key.userId))) return denied;
  const account = await accountOf(ctx, key.userId);
  if (!account) return denied;
  return { userId: key.userId, account };
}

/**
 * The API's door is open only to the site's own server (serverDoorOpen). A
 * key's hash alone is not enough: the key's holder could compute it and call
 * these functions directly, skipping /v1's per-minute limit and its call
 * counting.
 */
const DOOR_SHUT: Failure = {
  ok: false,
  message: "These functions answer the PERM Tracker API only. Call https://permtracker.app/v1.",
  code: "misconfigured",
};

/* ------------------------------------------------------------------ */
/* Shapes returned to Settings and the API                             */
/* ------------------------------------------------------------------ */

const endpointRow = v.object({
  id: v.string(),
  url: v.string(),
  events: v.array(v.string()),
  secretHint: v.string(),
  /** When the secret a rotation replaced stops signing, or null when none is. */
  previousSecretUntil: v.union(v.number(), v.null()),
  createdAt: v.number(),
  pausedAt: v.union(v.number(), v.null()),
  pauseReason: v.union(v.string(), v.null()),
  lastDeliveryAt: v.union(v.number(), v.null()),
  lastStatusCode: v.union(v.number(), v.null()),
});
const watchRow = v.object({
  id: v.string(),
  kind: v.union(v.literal("case"), v.literal("employer")),
  target: v.string(),
  createdAt: v.number(),
  lastSeenStatus: v.union(v.string(), v.null()),
});

function toEndpointRow(e: Doc<"webhookEndpoints">) {
  return {
    id: e._id as string,
    url: e.url,
    events: e.events,
    secretHint: e.secretHint,
    previousSecretUntil: e.oldSecretUntil ?? null,
    createdAt: e.createdAt,
    pausedAt: e.pausedAt ?? null,
    pauseReason: e.pauseReason ?? null,
    lastDeliveryAt: e.lastDeliveryAt ?? null,
    lastStatusCode: e.lastStatusCode ?? null,
  };
}
function toWatchRow(w: Doc<"webhookWatches">) {
  return { id: w._id as string, kind: w.kind, target: w.target, createdAt: w.createdAt, lastSeenStatus: w.lastSeenStatus ?? null };
}

async function endpointsOf(ctx: QueryCtx | MutationCtx, account: string) {
  return await ctx.db
    .query("webhookEndpoints")
    .withIndex("by_account", (q) => q.eq("account", account))
    .take(50);
}
async function watchesOf(ctx: QueryCtx | MutationCtx, account: string) {
  return await ctx.db
    .query("webhookWatches")
    .withIndex("by_account", (q) => q.eq("account", account))
    .take(5000);
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

/** The signed-in person's endpoints, watches and recent deliveries, with the plan's room. Null when signed out. */
export const mine = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      endpointsAllowed: v.number(),
      watchesAllowed: v.number(),
      planLabel: v.string(),
      endpoints: v.array(endpointRow),
      watches: v.array(watchRow),
      deliveries: v.array(
        v.object({
          id: v.string(),
          endpointId: v.string(),
          type: v.string(),
          status: v.string(),
          attempts: v.number(),
          lastStatusCode: v.union(v.number(), v.null()),
          lastError: v.union(v.string(), v.null()),
          createdAt: v.number(),
          deliveredAt: v.union(v.number(), v.null()),
          nextAttemptAt: v.number(),
        }),
      ),
    }),
  ),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    const acct = await accountOf(ctx, userId);
    const { plan } = entitlementFor(acct);
    const base = { endpointsAllowed: plan.webhookEndpoints, watchesAllowed: plan.webhookWatches, planLabel: plan.label };
    if (!acct) return { ...base, endpoints: [], watches: [], deliveries: [] };
    const [endpoints, watches, deliveries] = await Promise.all([
      endpointsOf(ctx, acct.account),
      watchesOf(ctx, acct.account),
      ctx.db
        .query("webhookDeliveries")
        .withIndex("by_account", (q) => q.eq("account", acct.account))
        .order("desc")
        .take(30),
    ]);
    return {
      ...base,
      endpoints: endpoints.map(toEndpointRow),
      watches: watches.sort((a, b) => b.createdAt - a.createdAt).map(toWatchRow),
      deliveries: deliveries.map((d) => ({
        id: d._id as string,
        endpointId: d.endpointId as string,
        type: d.type,
        status: d.status,
        attempts: d.attempts,
        lastStatusCode: d.lastStatusCode ?? null,
        lastError: d.lastError ?? null,
        createdAt: d.createdAt,
        deliveredAt: d.deliveredAt ?? null,
        nextAttemptAt: d.nextAttemptAt,
      })),
    };
  },
});

const SIGN_IN_TO_ADD = "Sign in to add a webhook.";
const SIGN_IN_TO_CHANGE = "Sign in to change a webhook.";
const SIGN_IN_TO_WATCH = "Sign in to add a watch.";
const ALREADY_AN_ENDPOINT = "That address is already an endpoint. Change its events in Settings instead.";
const created = v.object({ ok: v.literal(true), id: v.string(), secret: v.string() });
type Created = { ok: true; id: string; secret: string } | Failure;
/** The same address and events asked for again by the API: the endpoint that's there, without its secret. */
const existingEndpoint = v.object({ ok: v.literal(true), id: v.string(), existing: v.literal(true) });
type Existing = { ok: true; id: string; existing: true };

async function buildEndpoint(
  ctx: ActionCtx,
  owner: { userId: Id<"users"> } | { keyHash: string },
  url: string,
  events: string[],
): Promise<Created | Existing> {
  const checked = checkWebhookUrl(url);
  if (!checked.ok) return checked;
  const wanted = normaliseEvents(events);
  if (wanted.length === 0) return { ok: false, message: "Choose at least one event for the endpoint." };
  const secret = buildWebhookSecret(randomBytes);
  const result: { ok: true; id: string } | Existing | Failure = await ctx.runMutation(internal.webhooks.insertEndpoint, {
    ...owner,
    url: checked.url,
    events: wanted,
    secretEnc: await encryptToken(secret),
    secretHint: secretHint(secret),
    newAccount: `acct_${randomBase62(20, randomBytes)}`,
  });
  // The secret made above belongs to no endpoint when one is there already, so it goes nowhere.
  if (!result.ok || "existing" in result) return result;
  return { ok: true, id: result.id, secret };
}

/** Make an endpoint. The returned `secret` is the only time it's shown. */
export const createEndpoint = action({
  args: { url: v.string(), events: v.array(v.string()) },
  returns: v.union(created, failure),
  handler: async (ctx, args): Promise<Created> => {
    const identity = await openIdentity(ctx);
    if (!identity) return { ok: false, message: SIGN_IN_TO_ADD };
    if (args.events.length > 20) return { ok: false, message: "That's more events than exist." };
    const r = await buildEndpoint(ctx, { userId: extractUserIdFromAction(identity.subject) }, args.url.slice(0, 4096), args.events);
    // Only the API's door is answered with the endpoint that's there.
    return "existing" in r ? { ok: false, message: ALREADY_AN_ENDPOINT } : r;
  },
});

export const insertEndpoint = internalMutation({
  args: {
    userId: v.optional(v.id("users")),
    keyHash: v.optional(v.string()),
    url: v.string(),
    events: v.array(v.string()),
    secretEnc: v.string(),
    secretHint: v.string(),
    newAccount: v.string(),
  },
  returns: v.union(existingEndpoint, v.object({ ok: v.literal(true), id: v.string() }), failure),
  handler: async (ctx, args): Promise<{ ok: true; id: string } | Existing | Failure> => {
    let userId: Id<"users">;
    let acct: Doc<"apiAccounts"> | null;
    if (args.keyHash !== undefined) {
      const k = await keyAccount(ctx, args.keyHash);
      if ("ok" in k) return k;
      userId = k.userId;
      acct = k.account;
    } else if (args.userId !== undefined) {
      userId = args.userId;
      if ((await signedInNow(ctx)) !== userId) return { ok: false, message: SIGN_IN_TO_ADD };
      const user = await ctx.db.get(userId);
      if (!user || user.deletedAt) return { ok: false, message: "This account is being deleted." };
      if (!(await isEmailVerified(ctx, userId))) {
        return { ok: false, message: "Confirm your email address first: sign out and back in with the code we send." };
      }
      acct = await accountOf(ctx, userId);
    } else {
      throw new Error("insertEndpoint needs a user or a key");
    }
    const { plan } = entitlementFor(acct);
    if (plan.webhookEndpoints === 0) return { ok: false, message: NO_WEBHOOKS_MESSAGE, code: "plan_feature" };
    if (acct) {
      const have = await endpointsOf(ctx, acct.account);
      const same = have.find((e) => e.url === args.url);
      // Before the plan's room, so a repeat is harmless on a full account too. Settings is told it's there already.
      if (same && args.keyHash !== undefined && normaliseEvents(same.events).join() === normaliseEvents(args.events).join()) {
        return { ok: true, id: same._id, existing: true };
      }
      if (have.length >= plan.webhookEndpoints) {
        return { ok: false, message: `The ${plan.label} plan has ${plan.webhookEndpoints} webhook endpoints. Delete one to add another.`, code: "plan_room" };
      }
      if (same) return { ok: false, message: ALREADY_AN_ENDPOINT };
    } else {
      const id = await ctx.db.insert("apiAccounts", { userId, account: args.newAccount, plan: "free", createdAt: Date.now() });
      acct = await ctx.db.get(id);
    }
    const id = await ctx.db.insert("webhookEndpoints", {
      userId,
      account: acct!.account,
      url: args.url,
      events: normaliseEvents(args.events),
      secretEnc: args.secretEnc,
      secretHint: args.secretHint,
      createdAt: Date.now(),
    });
    return { ok: true, id };
  },
});

async function ownEndpoint(ctx: MutationCtx, endpointId: string): Promise<Doc<"webhookEndpoints">> {
  const userId = await getCurrentUserIdOrNull(ctx);
  if (!userId) throw new ConvexError(SIGN_IN_TO_CHANGE);
  const id = ctx.db.normalizeId("webhookEndpoints", endpointId);
  const e = id ? await ctx.db.get(id) : null;
  if (!e || e.userId !== userId) throw new ConvexError("That webhook isn't one of yours.");
  return e;
}

/** Sending, resending and resuming need a plan that carries webhooks; deleting never does. */
async function planRefusal(ctx: MutationCtx, account: string): Promise<Failure | null> {
  const acct = await ctx.db
    .query("apiAccounts")
    .withIndex("by_account", (q) => q.eq("account", account))
    .unique();
  return entitlementFor(acct).plan.webhookEndpoints === 0 ? { ok: false, message: NO_WEBHOOKS_MESSAGE, code: "plan_feature" } : null;
}

async function removeEndpoint(ctx: MutationCtx, e: Doc<"webhookEndpoints">): Promise<void> {
  const deliveries = await ctx.db
    .query("webhookDeliveries")
    .withIndex("by_endpoint", (q) => q.eq("endpointId", e._id))
    .take(1000);
  for (const d of deliveries) await ctx.db.delete(d._id);
  // More than 1,000 left: the delivery run fails each as it meets it (its
  // endpoint is gone), and the 30-day prune removes them.
  await ctx.db.delete(e._id);
}

const rotated = v.object({
  ok: v.literal(true),
  id: v.string(),
  secret: v.string(),
  /** When the old secret stops signing. */
  previousSecretUntil: v.number(),
});
type Rotated = typeof rotated.type;

/** Make a new secret for an endpoint, for its owner or a key: the answer is the only time it's shown. */
async function newSecret(ctx: ActionCtx, owner: { userId: Id<"users"> } | { keyHash: string }, endpointId: string): Promise<Rotated | Failure> {
  const secret = buildWebhookSecret(randomBytes);
  const r: { ok: true; id: string; previousSecretUntil: number } | Failure = await ctx.runMutation(internal.webhooks.replaceSecret, {
    ...owner,
    endpointId: endpointId.slice(0, 64),
    secretEnc: await encryptToken(secret),
    secretHint: secretHint(secret),
  });
  return r.ok ? { ...r, secret } : r;
}

/**
 * Put a new secret on an endpoint, keeping the old one signing beside it for 24 hours. One rotation at a time, as with
 * an API key: a second inside the day would end the first one's secret early, or leave three that work.
 */
export const replaceSecret = internalMutation({
  args: {
    userId: v.optional(v.id("users")),
    keyHash: v.optional(v.string()),
    endpointId: v.string(),
    secretEnc: v.string(),
    secretHint: v.string(),
  },
  returns: v.union(v.object({ ok: v.literal(true), id: v.string(), previousSecretUntil: v.number() }), failure),
  handler: async (ctx, args): Promise<{ ok: true; id: string; previousSecretUntil: number } | Failure> => {
    let account: string | undefined;
    if (args.keyHash !== undefined) {
      const k = await keyAccount(ctx, args.keyHash);
      if ("ok" in k) return k;
      account = k.account.account;
    } else if (args.userId !== undefined) {
      if ((await signedInNow(ctx)) !== args.userId) return { ok: false, message: SIGN_IN_TO_CHANGE };
      account = (await accountOf(ctx, args.userId))?.account;
    }
    const e = await accountEndpoint(ctx, account, args.endpointId);
    if ("ok" in e) return e;
    const now = Date.now();
    if (e.oldSecretUntil !== undefined && e.oldSecretUntil > now) {
      const hours = Math.ceil((e.oldSecretUntil - now) / MS_PER_HOUR);
      return {
        ok: false,
        message: `This endpoint's last secret is still in its 24 hours. Try again in ${hours} ${hours === 1 ? "hour" : "hours"}, once it stops.`,
      };
    }
    const refusal = (await planRefusal(ctx, e.account)) ?? (await manualSendRefusal(ctx, e.userId));
    if (refusal) return refusal;
    const until = now + ROTATION_GRACE_MS;
    await ctx.db.patch(e._id, {
      secretEnc: args.secretEnc,
      secretHint: args.secretHint,
      oldSecretEnc: e.secretEnc,
      oldSecretUntil: until,
    });
    await ctx.scheduler.runAt(until, internal.webhooks.dropOldSecret, { endpointId: e._id, until });
    return { ok: true, id: e._id as string, previousSecretUntil: until };
  },
});

/** Delete the secret a rotation replaced, once its 24 hours are up. `until` names that rotation, so a later one's stays. */
export const dropOldSecret = internalMutation({
  args: { endpointId: v.id("webhookEndpoints"), until: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const e = await ctx.db.get(args.endpointId);
    if (e?.oldSecretUntil === args.until) await ctx.db.patch(e._id, { oldSecretEnc: undefined, oldSecretUntil: undefined });
    return null;
  },
});

/** Replace an endpoint's secret, from Settings. */
export const rotateSecret = action({
  args: { endpointId: v.string() },
  returns: v.union(rotated, failure),
  handler: async (ctx, args): Promise<Rotated | Failure> => {
    const identity = await openIdentity(ctx);
    if (!identity) return { ok: false, message: SIGN_IN_TO_CHANGE };
    return await newSecret(ctx, { userId: extractUserIdFromAction(identity.subject) }, args.endpointId);
  },
});

export const deleteEndpoint = mutation({
  args: { endpointId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await removeEndpoint(ctx, await ownEndpoint(ctx, args.endpointId));
    return null;
  },
});

export const setEvents = mutation({
  args: { endpointId: v.string(), events: v.array(v.string()) },
  returns: v.union(v.object({ ok: v.literal(true) }), failure),
  handler: async (ctx, args) => {
    const e = await ownEndpoint(ctx, args.endpointId);
    const events = normaliseEvents(args.events.slice(0, 20));
    if (events.length === 0) return { ok: false as const, message: "Choose at least one event, or delete the endpoint." };
    await ctx.db.patch(e._id, { events });
    return { ok: true as const };
  },
});

/** Resume a paused endpoint and send what waited for it. */
export const resumeEndpoint = mutation({
  args: { endpointId: v.string() },
  returns: v.object({ released: v.number() }),
  handler: async (ctx, args) => {
    const e = await ownEndpoint(ctx, args.endpointId);
    const noPlan = await planRefusal(ctx, e.account);
    if (noPlan) throw new ConvexError(noPlan.message);
    const r = await checkAndRecordRateLimit(ctx, e.userId, "webhook-resume", { limit: RESUMES_PER_HOUR, windowMs: MS_PER_HOUR });
    if (!r.allowed) {
      const minutes = Math.max(1, Math.ceil(r.resetInMs / 60_000));
      throw new ConvexError(`That's ${RESUMES_PER_HOUR} resumes this hour. Try again in ${minutes} minutes.`);
    }
    await ctx.db.patch(e._id, { pausedAt: undefined, pauseReason: undefined, pauseNotifiedAt: undefined });
    const now = Date.now();
    let released = 0;
    const held = await ctx.db
      .query("webhookDeliveries")
      .withIndex("by_endpoint", (q) => q.eq("endpointId", e._id))
      .take(2000);
    for (const d of held) {
      if (d.status !== "held") continue;
      await ctx.db.patch(d._id, { status: "pending", attempts: 0, firstAttemptAt: undefined, nextAttemptAt: now, leaseUntil: undefined });
      released++;
    }
    await ctx.scheduler.runAfter(0, internal.webhookDelivery.deliverDue, {});
    return { released };
  },
});

/** Charge one test event, resend or new secret to the account holder's hour, Settings and the API together. */
async function manualSendRefusal(ctx: MutationCtx, userId: Id<"users">): Promise<Failure | null> {
  const r = await checkAndRecordRateLimit(ctx, userId, "webhook-manual-send", { limit: MANUAL_SENDS_PER_HOUR, windowMs: MS_PER_HOUR });
  if (r.allowed) return null;
  const minutes = Math.max(1, Math.ceil(r.resetInMs / 60_000));
  return {
    ok: false,
    message: `That's ${MANUAL_SENDS_PER_HOUR} test events, resends and new secrets this hour. Try again in ${minutes} minutes.`,
    code: "send_limit",
    retryAfterSeconds: Math.max(1, Math.ceil(r.resetInMs / 1000)),
  };
}

const queued = v.object({
  ok: v.literal(true),
  /** The new delivery's id in the log. */
  id: v.string(),
  /** held: its endpoint is paused, so it waits for the endpoint to be resumed. */
  status: v.union(v.literal("pending"), v.literal("held")),
});
type Queued = typeof queued.type;

/** Queue one test event ("ping") to an endpoint, for its owner: from Settings and from the API. */
async function queueTest(ctx: MutationCtx, e: Doc<"webhookEndpoints">): Promise<Queued | Failure> {
  const refusal = (await planRefusal(ctx, e.account)) ?? (await manualSendRefusal(ctx, e.userId));
  if (refusal) return refusal;
  const { eventId } = await enqueueEvent(ctx, {
    type: WEBHOOK_PING_TYPE,
    key: `ping:${e._id}:${Date.now()}`,
    data: { message: WEBHOOK_PING_MESSAGE },
    onlyEndpoint: e._id,
  });
  const d = await ctx.db
    .query("webhookDeliveries")
    .withIndex("by_endpoint", (q) => q.eq("endpointId", e._id))
    .order("desc")
    .first();
  if (!d || d.eventId !== eventId) return { ok: false, message: "That test wasn't sent. Try again in a moment." };
  return { ok: true, id: d._id as string, status: d.status === "held" ? "held" : "pending" };
}

/** Queue one settled delivery's event to its endpoint again, as a fresh delivery: from Settings and from the API. */
async function queueResend(ctx: MutationCtx, d: Doc<"webhookDeliveries">, e: Doc<"webhookEndpoints">): Promise<Queued | Failure> {
  if (d.status === "pending" || d.status === "held") {
    return { ok: false, message: "That delivery is still waiting to be sent, so there's nothing to send again yet." };
  }
  if (!(await ctx.db.get(d.eventId))) return { ok: false, message: `That event is past the ${KEEP_DAYS} days the log keeps.`, code: "not_found" };
  const refusal = (await planRefusal(ctx, e.account)) ?? (await manualSendRefusal(ctx, e.userId));
  if (refusal) return refusal;
  const now = Date.now();
  const status = e.pausedAt !== undefined ? ("held" as const) : ("pending" as const);
  const id = await ctx.db.insert("webhookDeliveries", {
    endpointId: e._id,
    eventId: d.eventId,
    account: d.account,
    type: d.type,
    status,
    attempts: 0,
    nextAttemptAt: now,
    createdAt: now,
  });
  await ctx.scheduler.runAfter(0, internal.webhookDelivery.deliverDue, {});
  return { ok: true, id: id as string, status };
}

/** Send one test event ("ping") to an endpoint now. */
export const sendTest = mutation({
  args: { endpointId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const r = await queueTest(ctx, await ownEndpoint(ctx, args.endpointId));
    if (!r.ok) throw new ConvexError(r.message);
    return null;
  },
});

/** Send one delivery's event to its endpoint again, as a fresh delivery. */
export const resend = mutation({
  args: { deliveryId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) throw new ConvexError("Sign in to resend a webhook.");
    const id = ctx.db.normalizeId("webhookDeliveries", args.deliveryId);
    const d = id ? await ctx.db.get(id) : null;
    const e = d ? await ctx.db.get(d.endpointId) : null;
    if (!d || !e || e.userId !== userId) throw new ConvexError("That delivery isn't one of yours.");
    const r = await queueResend(ctx, d, e);
    if (!r.ok) throw new ConvexError(r.message);
    return null;
  },
});

/* ------------------------------------------------------------------ */
/* Watches                                                             */
/* ------------------------------------------------------------------ */

type WatchTarget = { kind: "case"; target: string } | { kind: "employer"; target: string; name: string };

/** Check a watch's target: a case number DOL's shape allows, or an employer page we hold. */
async function resolveTarget(kind: string, raw: string): Promise<WatchTarget | Failure> {
  const text = raw.trim().slice(0, 130);
  if (kind === "case") {
    const ref = normaliseFlagCaseNumber(text.slice(0, 40));
    if (!ref) return { ok: false, message: "That isn't a case number. PERM numbers look like G-100-26045-123456." };
    return { kind: "case", target: ref.caseNumber };
  }
  if (kind === "employer") {
    const slug = text.toLowerCase();
    if (!EMPLOYER_SLUG_RE.test(slug)) return { ok: false, message: "That isn't an employer page's name. It's the end of its address, like google-llc." };
    const name = await employerNameFor(slug);
    if (!name) return { ok: false, message: "We have no employer page by that name. Search /v1/employers to find the right one." };
    return { kind: "employer", target: slug, name };
  }
  return { ok: false, message: 'A watch is on a "case" or an "employer".' };
}

export const insertWatch = internalMutation({
  args: {
    userId: v.optional(v.id("users")),
    keyHash: v.optional(v.string()),
    kind: v.union(v.literal("case"), v.literal("employer")),
    target: v.string(),
    newAccount: v.string(),
  },
  returns: v.union(v.object({ ok: v.literal(true), id: v.string(), already: v.boolean() }), failure),
  handler: async (ctx, args) => {
    let userId: Id<"users">;
    let acct: Doc<"apiAccounts"> | null;
    if (args.keyHash !== undefined) {
      const k = await keyAccount(ctx, args.keyHash);
      if ("ok" in k) return k;
      userId = k.userId;
      acct = k.account;
    } else if (args.userId !== undefined) {
      userId = args.userId;
      if ((await signedInNow(ctx)) !== userId) return { ok: false as const, message: SIGN_IN_TO_WATCH };
      const user = await ctx.db.get(userId);
      if (!user || user.deletedAt) return { ok: false as const, message: "This account is being deleted." };
      if (!(await isEmailVerified(ctx, userId))) {
        return { ok: false as const, message: "Confirm your email address first: sign out and back in with the code we send." };
      }
      acct = await accountOf(ctx, userId);
    } else {
      throw new Error("insertWatch needs a user or a key");
    }
    if (entitlementFor(acct).plan.webhookWatches === 0) return { ok: false as const, message: NO_WEBHOOKS_MESSAGE, code: "plan_feature" as const };
    if (!acct) {
      const id = await ctx.db.insert("apiAccounts", { userId, account: args.newAccount, plan: "free", createdAt: Date.now() });
      acct = await ctx.db.get(id);
    }
    const account = acct!.account;
    const existing = await ctx.db
      .query("webhookWatches")
      .withIndex("by_account_kind_target", (q) => q.eq("account", account).eq("kind", args.kind).eq("target", args.target))
      .first();
    if (existing) return { ok: true as const, id: existing._id as string, already: true };
    const { plan } = entitlementFor(acct);
    const count = (await watchesOf(ctx, account)).length;
    if (count >= plan.webhookWatches) {
      return { ok: false as const, message: `Your account can watch ${plan.webhookWatches} cases and employers. Remove a watch to add another.`, code: "plan_room" as const };
    }
    const id = await ctx.db.insert("webhookWatches", {
      userId,
      account,
      kind: args.kind,
      target: args.target,
      createdAt: Date.now(),
      // An employer's moves before today aren't news to a new watch.
      ...(args.kind === "employer" ? { followingFrom: easternDay(Date.now()) } : {}),
    });
    return { ok: true as const, id: id as string, already: false };
  },
});

const watched = v.object({ ok: v.literal(true), id: v.string(), already: v.boolean() });
type Watched = { ok: true; id: string; already: boolean } | Failure;

export const addWatch = action({
  args: { kind: v.string(), target: v.string() },
  returns: v.union(watched, failure),
  handler: async (ctx, args): Promise<Watched> => {
    const identity = await openIdentity(ctx);
    if (!identity) return { ok: false, message: SIGN_IN_TO_WATCH };
    const t = await resolveTarget(args.kind, args.target);
    if ("ok" in t) return t;
    const r: Watched = await ctx.runMutation(internal.webhooks.insertWatch, {
      userId: extractUserIdFromAction(identity.subject),
      kind: t.kind,
      target: t.target,
      newAccount: `acct_${randomBase62(20, randomBytes)}`,
    });
    return r;
  },
});

export const removeWatch = mutation({
  args: { watchId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) throw new ConvexError("Sign in to remove a watch.");
    const id = ctx.db.normalizeId("webhookWatches", args.watchId);
    const w = id ? await ctx.db.get(id) : null;
    if (!w || w.userId !== userId) throw new ConvexError("That watch isn't one of yours.");
    await ctx.db.delete(w._id);
    return null;
  },
});

/* ------------------------------------------------------------------ */
/* The API's door                                                      */
/* ------------------------------------------------------------------ */

/* Receipt alerts and block follows: the email alerts, by the account's own address. */

const alertState = v.union(v.literal("on"), v.literal("pending"));
const receiptAlertRow = v.object({
  id: v.string(),
  receipt: v.string(),
  /** on: confirmed and watched. pending: waiting for the click in the confirmation email. */
  state: alertState,
  /** USCIS's newest status as the checker last read it; null before its first check or while pending. */
  status: v.union(v.string(), v.null()),
  checkedAt: v.union(v.number(), v.null()),
  notFound: v.boolean(),
});
const blockFollowRow = v.object({
  id: v.string(),
  block: v.string(),
  /** One form's cases, or null for every form's. */
  form: v.union(v.string(), v.null()),
  state: alertState,
});
type ReceiptAlertRow = typeof receiptAlertRow.type;
type BlockFollowRow = typeof blockFollowRow.type;

const NO_ADDRESS: Failure = {
  ok: false,
  message:
    "Receipt alerts and block follows go by email to your account's address, and it isn't confirmed. Sign out and back in with the code we send, then try again.",
  code: "refused",
};

const RECEIPT_SHAPE_MESSAGE = "That isn't a USCIS receipt number: three letters and ten digits, from the top of an I-797 notice.";
const BLOCK_SHAPE_MESSAGE =
  "That isn't a receipt block. A block is the start of a receipt number: IOE and five digits, like IOE09366, or a center's letters and six digits, like EAC359021.";

async function blockRowsOf(ctx: MutationCtx, email: string): Promise<Doc<"blockAlerts">[]> {
  // An address holds MAX_BLOCKS_PER_ADDRESS rows at most, its stopped follows included (blockAlerts.subscribe).
  return await ctx.db
    .query("blockAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .take(MAX_BLOCKS_PER_ADDRESS * 2);
}

/**
 * A follow as the API lists it: what a click would make live while one is staged, else the live follow. A stopped one:
 * null. The daily email of the blocks that moved shares the table under a reserved name but follows no block, so the
 * block list leaves it out (it's on /prefs and in Settings with its own name).
 */
function toBlockFollow(r: Doc<"blockAlerts">): BlockFollowRow | null {
  if (r.block === DAILY_MOVES || r.pendingBlock === DAILY_MOVES) return null;
  if (r.pendingBlock !== undefined) return { id: r._id as string, block: r.pendingBlock, form: r.pendingForm ?? null, state: "pending" };
  if (r.confirmedAt !== undefined && r.unsubscribedAt === undefined) return { id: r._id as string, block: r.block, form: r.form ?? null, state: "on" };
  return null;
}

async function alertsOf(ctx: MutationCtx, email: string): Promise<{ receipts: ReceiptAlertRow[]; blocks: BlockFollowRow[] }> {
  const receipts = (await watchStateFor(ctx, email)).map((r) => ({
    id: r.id as string,
    receipt: r.receipt,
    state: r.confirmed ? ("on" as const) : ("pending" as const),
    status: r.status,
    checkedAt: r.checkedAt,
    notFound: r.notFound,
  }));
  const blocks = (await blockRowsOf(ctx, email)).flatMap((r) => toBlockFollow(r) ?? []);
  return { receipts, blocks };
}

const listed = v.object({
  ok: v.literal(true),
  endpoints: v.array(endpointRow),
  watches: v.array(watchRow),
  /** Null when the account has no proved address, so no alert can go to it. */
  receipts: v.union(v.array(receiptAlertRow), v.null()),
  blocks: v.union(v.array(blockFollowRow), v.null()),
});

export const apiList = mutation({
  args: { keyHash: v.string(), serverSecret: v.string() },
  returns: v.union(listed, failure),
  handler: async (ctx, args) => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    const k = await keyAccount(ctx, args.keyHash);
    if ("ok" in k) return k;
    const [endpoints, watches] = await Promise.all([endpointsOf(ctx, k.account.account), watchesOf(ctx, k.account.account)]);
    const email = await provedEmail(ctx, k.userId);
    const alerts = email ? await alertsOf(ctx, email) : null;
    return {
      ok: true as const,
      endpoints: endpoints.map(toEndpointRow),
      watches: watches.map(toWatchRow),
      receipts: alerts ? alerts.receipts : null,
      blocks: alerts ? alerts.blocks : null,
    };
  },
});

const alertAdded = v.object({
  ok: v.literal(true),
  kind: v.union(v.literal("receipt"), v.literal("block")),
  /** The receipt or block as stored. */
  target: v.string(),
  form: v.union(v.string(), v.null()),
  /** The row's id, for a stop that keeps the receipt number out of the address; null while a full email pool holds the ask. */
  id: v.union(v.string(), v.null()),
  state: alertState,
  /** True when it was already on, so nothing was sent. */
  already: v.boolean(),
  message: v.string(),
});
type AlertAdded = typeof alertAdded.type;

const CONFIRM_MESSAGE = "We've sent a confirmation email to your account's address. Nothing is sent until you click the link in it.";

/**
 * Ask for a receipt alert or a block follow by email to the key's account's own address, through the site's own
 * sign-up (`subscribe`): the confirmation email, its ten-minute cooldown, the email pools and the per-address
 * ceilings all hold. An ask for one already on sends nothing.
 */
export const apiAddAlert = mutation({
  args: { keyHash: v.string(), serverSecret: v.string(), kind: v.string(), target: v.string(), form: v.optional(v.string()) },
  returns: v.union(alertAdded, failure),
  handler: async (ctx, args): Promise<AlertAdded | Failure> => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    const k = await keyAccount(ctx, args.keyHash);
    if ("ok" in k) return k;
    if (args.kind !== "receipt" && args.kind !== "block") return { ok: false, message: 'An alert is on a "receipt" or a "block".' };
    const email = await provedEmail(ctx, k.userId);
    if (!email) return NO_ADDRESS;

    if (args.kind === "receipt") {
      const receipt = watchableReceipt(args.target);
      if (!receipt) return { ok: false, message: RECEIPT_SHAPE_MESSAGE };
      const rowOf = () =>
        ctx.db
          .query("uscisWatches")
          .withIndex("by_email_receipt", (q) => q.eq("email", email).eq("receipt", receipt))
          .first();
      const before = await rowOf();
      if (before?.confirmedAt !== undefined) {
        const message = `We already email your account's address when ${receipt} changes.`;
        return { ok: true, kind: "receipt", target: receipt, form: null, id: before._id as string, state: "on", already: true, message };
      }
      // subscribe answers the address's ceiling with the reply every request gets; the account's own key is told.
      if (!before && (await watchesFor(ctx, email)).length >= MAX_RECEIPTS_PER_ADDRESS) {
        const message = `Your account's address already watches ${MAX_RECEIPTS_PER_ADDRESS} receipts, the most one address can. Stop one to watch this.`;
        return { ok: false, message, code: "plan_room" };
      }
      const r: { ok: boolean; message: string; full?: boolean; started?: boolean } = await ctx.runMutation(internal.uscisAlerts.subscribe, {
        email,
        receipt,
        source: "api",
        accountUserId: k.userId,
      });
      if (!r.ok) return r.full ? { ok: false, message: r.message, code: "busy" } : { ok: false, message: r.message };
      const after = await rowOf();
      const id = after ? (after._id as string) : null;
      return { ok: true, kind: "receipt", target: receipt, form: null, id, state: r.started ? "on" : "pending", already: false, message: r.started ? r.message : CONFIRM_MESSAGE };
    }

    const block = blockOfInput(args.target.slice(0, 40));
    if (!block) return { ok: false, message: BLOCK_SHAPE_MESSAGE };
    const typedForm = (args.form ?? "").trim().toUpperCase().slice(0, 12);
    if (typedForm && !FORM_RE.test(typedForm)) return { ok: false, message: "form must be a USCIS form, like I-485 or I-765, or left out for every form." };
    const form = typedForm || undefined;
    const rowOf = () =>
      ctx.db
        .query("blockAlerts")
        .withIndex("by_email_block", (q) => q.eq("email", email).eq("block", block))
        .first();
    const before = await rowOf();
    const live = before !== null && before.pendingBlock === undefined && before.confirmedAt !== undefined && before.unsubscribedAt === undefined;
    // Asked again for the follow already on: nothing to confirm. A new ask would stage it, and pause it until the click.
    if (before && live && before.form === form) {
      const message = `We already email your account's address when ${block} moves.`;
      return { ok: true, kind: "block", target: block, form: form ?? null, id: before._id as string, state: "on", already: true, message };
    }
    if (!before && (await blockRowsOf(ctx, email)).length >= MAX_BLOCKS_PER_ADDRESS) {
      const message = `Your account's address already follows ${MAX_BLOCKS_PER_ADDRESS} blocks, the most one address can. Stop one to follow this.`;
      return { ok: false, message, code: "plan_room" };
    }
    const r: { ok: boolean; message: string; started?: boolean } = await ctx.runMutation(internal.blockAlerts.subscribe, { email, block, form, source: "api", accountUserId: k.userId });
    if (!r.ok) return { ok: false, message: r.message };
    const after = await rowOf();
    const id = after ? (after._id as string) : null;
    return { ok: true, kind: "block", target: block, form: form ?? null, id, state: r.started ? "on" : "pending", already: false, message: r.started ? r.message : CONFIRM_MESSAGE };
  },
});

/**
 * Stop a receipt alert or a block follow of the key's account's address, confirmed or still waiting for its click:
 * the preference page's own stop (a receipt's watch deleted, a follow tombstoned, what was queued for it dropped).
 * The target is the receipt or the block, or the id the list gave.
 */
export const apiRemoveAlert = mutation({
  args: { keyHash: v.string(), serverSecret: v.string(), kind: v.string(), target: v.string() },
  returns: v.union(v.object({ ok: v.literal(true), removed: v.boolean() }), failure),
  handler: async (ctx, args) => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    const k = await keyAccount(ctx, args.keyHash);
    if ("ok" in k) return k;
    if (args.kind !== "receipt" && args.kind !== "block") return { ok: false as const, message: 'An alert is on a "receipt" or a "block".' };
    const email = await provedEmail(ctx, k.userId);
    if (!email) return NO_ADDRESS;
    const text = args.target.trim().slice(0, 64);

    if (args.kind === "receipt") {
      const receipt = watchableReceipt(text);
      const byId = receipt ? null : ctx.db.normalizeId("uscisWatches", text);
      const row = receipt
        ? await ctx.db
            .query("uscisWatches")
            .withIndex("by_email_receipt", (q) => q.eq("email", email).eq("receipt", receipt))
            .first()
        : byId
          ? await ctx.db.get(byId)
          : null;
      // The address wins: an id from another address's list is never touched.
      if (!row || row.email !== email) return { ok: true as const, removed: false };
      await disableForEmail(ctx, email, "uscis", row._id);
      return { ok: true as const, removed: true };
    }

    const block = blockOfInput(text);
    const byId = block ? null : ctx.db.normalizeId("blockAlerts", text);
    const row = block
      ? await ctx.db
          .query("blockAlerts")
          .withIndex("by_email_block", (q) => q.eq("email", email).eq("block", block))
          .first()
      : byId
        ? await ctx.db.get(byId)
        : null;
    if (!row || row.email !== email || toBlockFollow(row) === null) return { ok: true as const, removed: false };
    await disableForEmail(ctx, email, "block", row._id);
    // A stopped follow asked for again and not yet confirmed: the stop above leaves a tombstone alone, so clear the ask.
    if (row.unsubscribedAt !== undefined) {
      await ctx.db.patch(row._id, { pendingBlock: undefined, pendingForm: undefined, confirmationOwed: undefined });
    }
    return { ok: true as const, removed: true };
  },
});

export const apiCreateEndpoint = action({
  args: { keyHash: v.string(), serverSecret: v.string(), url: v.string(), events: v.array(v.string()) },
  returns: v.union(created, existingEndpoint, failure),
  handler: async (ctx, args): Promise<Created | Existing> => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    if (!API_KEY_HASH_RE.test(args.keyHash)) return { ok: false, message: "This key can't manage webhooks.", code: "refused" };
    if (args.events.length > 20) return { ok: false, message: "That's more events than exist." };
    return await buildEndpoint(ctx, { keyHash: args.keyHash }, args.url.slice(0, 4096), args.events);
  },
});

/** One of the account's own endpoints by its id, or the refusal another account's gets too. */
async function accountEndpoint(ctx: MutationCtx, account: string | undefined, endpointId: string): Promise<Doc<"webhookEndpoints"> | Failure> {
  const id = ctx.db.normalizeId("webhookEndpoints", endpointId.slice(0, 64));
  const e = id ? await ctx.db.get(id) : null;
  return e && e.account === account ? e : { ok: false, message: "No webhook endpoint of yours has that id.", code: "not_found" };
}

export const apiDeleteEndpoint = mutation({
  args: { keyHash: v.string(), serverSecret: v.string(), endpointId: v.string() },
  returns: v.union(v.object({ ok: v.literal(true) }), failure),
  handler: async (ctx, args) => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    const k = await keyAccount(ctx, args.keyHash);
    if ("ok" in k) return k;
    const e = await accountEndpoint(ctx, k.account.account, args.endpointId);
    if ("ok" in e) return e;
    await removeEndpoint(ctx, e);
    return { ok: true as const };
  },
});

const deliveryRow = v.object({
  id: v.string(),
  type: v.string(),
  status: v.union(v.literal("pending"), v.literal("delivered"), v.literal("failed"), v.literal("held")),
  attempts: v.number(),
  lastStatusCode: v.union(v.number(), v.null()),
  lastError: v.union(v.string(), v.null()),
  createdAt: v.number(),
  deliveredAt: v.union(v.number(), v.null()),
  /** Null once it's settled, and while it's held. */
  nextAttemptAt: v.union(v.number(), v.null()),
});

/**
 * One endpoint's delivery log for the API, newest first, a page at a time: what Settings shows of each delivery, and
 * never the event's body. `before` is the `next` of the page before: a delivery of the same endpoint.
 */
export const apiDeliveries = mutation({
  args: { keyHash: v.string(), serverSecret: v.string(), endpointId: v.string(), limit: v.number(), before: v.optional(v.string()) },
  returns: v.union(v.object({ ok: v.literal(true), deliveries: v.array(deliveryRow), next: v.union(v.string(), v.null()) }), failure),
  handler: async (ctx, args) => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    const k = await keyAccount(ctx, args.keyHash);
    if ("ok" in k) return k;
    const e = await accountEndpoint(ctx, k.account.account, args.endpointId);
    if ("ok" in e) return e;
    let until = Infinity;
    if (args.before !== undefined) {
      const id = ctx.db.normalizeId("webhookDeliveries", args.before.slice(0, 64));
      const last = id ? await ctx.db.get(id) : null;
      if (!last || last.endpointId !== e._id) {
        return { ok: false as const, message: "before must be the next of this endpoint's page before. Leave it out to start from the newest." };
      }
      until = last._creationTime;
    }
    const from = Date.now() - KEEP_DAYS * MS_PER_DAY;
    const limit = Math.min(DELIVERIES_PER_PAGE, Math.max(1, Math.floor(args.limit)));
    const got = await ctx.db
      .query("webhookDeliveries")
      .withIndex("by_endpoint", (q) => q.eq("endpointId", e._id).gte("_creationTime", from).lt("_creationTime", until))
      .order("desc")
      .take(limit + 1);
    const page = got.slice(0, limit);
    return {
      ok: true as const,
      deliveries: page.map((d) => ({
        id: d._id as string,
        type: d.type,
        status: d.status,
        attempts: d.attempts,
        lastStatusCode: d.lastStatusCode ?? null,
        lastError: d.lastError ?? null,
        createdAt: d.createdAt,
        deliveredAt: d.deliveredAt ?? null,
        nextAttemptAt: d.status === "pending" ? d.nextAttemptAt : null,
      })),
      next: got.length > limit ? (page[page.length - 1]!._id as string) : null,
    };
  },
});

/** Send a test event to one of the key's account's endpoints, on the budget Settings' button uses. */
export const apiSendTest = mutation({
  args: { keyHash: v.string(), serverSecret: v.string(), endpointId: v.string() },
  returns: v.union(queued, failure),
  handler: async (ctx, args): Promise<Queued | Failure> => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    const k = await keyAccount(ctx, args.keyHash);
    if ("ok" in k) return k;
    const e = await accountEndpoint(ctx, k.account.account, args.endpointId);
    return "ok" in e ? e : await queueTest(ctx, e);
  },
});

/** Replace the secret of one of the key's account's endpoints, on the same budget. */
export const apiRotateSecret = action({
  args: { keyHash: v.string(), serverSecret: v.string(), endpointId: v.string() },
  returns: v.union(rotated, failure),
  handler: async (ctx, args): Promise<Rotated | Failure> => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    return await newSecret(ctx, { keyHash: args.keyHash }, args.endpointId);
  },
});

/** Send one of an endpoint's deliveries again, on the same budget. */
export const apiResend = mutation({
  args: { keyHash: v.string(), serverSecret: v.string(), endpointId: v.string(), deliveryId: v.string() },
  returns: v.union(queued, failure),
  handler: async (ctx, args): Promise<Queued | Failure> => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    const k = await keyAccount(ctx, args.keyHash);
    if ("ok" in k) return k;
    const e = await accountEndpoint(ctx, k.account.account, args.endpointId);
    if ("ok" in e) return e;
    const id = ctx.db.normalizeId("webhookDeliveries", args.deliveryId.slice(0, 64));
    const d = id ? await ctx.db.get(id) : null;
    if (!d || d.endpointId !== e._id) return { ok: false, message: "This endpoint has no delivery by that id.", code: "not_found" };
    return await queueResend(ctx, d, e);
  },
});

/** Whether a key may manage webhooks now, before an action spends any read on its request. */
export const keyMayManage = internalMutation({
  args: { keyHash: v.string() },
  returns: v.union(v.object({ ok: v.literal(true) }), failure),
  handler: async (ctx, args) => {
    const k = await keyAccount(ctx, args.keyHash);
    return "ok" in k ? k : { ok: true as const };
  },
});

export const apiAddWatch = action({
  args: { keyHash: v.string(), serverSecret: v.string(), kind: v.string(), target: v.string() },
  returns: v.union(watched, failure),
  handler: async (ctx, args): Promise<Watched> => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    if (!API_KEY_HASH_RE.test(args.keyHash)) return { ok: false, message: "This key can't manage webhooks.", code: "refused" };
    // The key first: resolving an employer reads the public database, and a
    // hash nobody holds must cost nothing.
    const allowed: { ok: true } | Failure = await ctx.runMutation(internal.webhooks.keyMayManage, { keyHash: args.keyHash });
    if (!allowed.ok) return allowed;
    const t = await resolveTarget(args.kind, args.target);
    if ("ok" in t) return t;
    const r: Watched = await ctx.runMutation(internal.webhooks.insertWatch, {
      keyHash: args.keyHash,
      kind: t.kind,
      target: t.target,
      newAccount: `acct_${randomBase62(20, randomBytes)}`,
    });
    return r;
  },
});

export const apiRemoveWatch = mutation({
  args: { keyHash: v.string(), serverSecret: v.string(), kind: v.string(), target: v.string() },
  returns: v.union(v.object({ ok: v.literal(true), removed: v.boolean() }), failure),
  handler: async (ctx, args) => {
    if (!serverDoorOpen(args.serverSecret)) return DOOR_SHUT;
    const k = await keyAccount(ctx, args.keyHash);
    if ("ok" in k) return k;
    if (args.kind !== "case" && args.kind !== "employer") return { ok: false as const, message: 'A watch is on a "case" or an "employer".' };
    const kind: "case" | "employer" = args.kind;
    // The same rules that stored the watch (resolveTarget), so what was added
    // under one spelling can be removed under another.
    const text = args.target.trim().slice(0, 130);
    const target = kind === "case" ? normaliseFlagCaseNumber(text.slice(0, 40))?.caseNumber : text.toLowerCase();
    if (!target) return { ok: true as const, removed: false };
    const w = await ctx.db
      .query("webhookWatches")
      .withIndex("by_account_kind_target", (q) => q.eq("account", k.account.account).eq("kind", kind).eq("target", target))
      .first();
    if (w) await ctx.db.delete(w._id);
    return { ok: true as const, removed: w !== null };
  },
});
