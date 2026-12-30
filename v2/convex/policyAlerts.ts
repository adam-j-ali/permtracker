/**
 * Following policy changes by email (Dec 21 2026): the kinds a person picked on /policy-changes, and an email when one
 * is recorded, until they stop. The rules both sides read are in convex/lib/policyAlerts.ts.
 *
 * The other follows' shape (convex/postedAlerts.ts), with one row an address: signing up again changes the kinds. The
 * sign-up is double opt-in (the unauthenticated POST stages the kinds and sends one email; only the confirm page's POST
 * makes them live), with the per-connection limit, the per-address cooldown and a global pool (policyConfirm in
 * convex/lib/alertBudgets.ts, a line in the ledger in convex/caseAlerts.ts). The items come from the server: after each
 * read of the sources it sends the newest to POST /policy-update (convex/http.ts), and `recordNews` keeps the ones not
 * held and starts the sends. An address gets one email naming everything in its kinds, at most one a day: claimed
 * first, charged to policyAlert before it goes, and sent through `deliverAlert`. A refusal leaves it owed.
 */
import { v } from "convex/values";

import { internalAction, internalMutation, internalQuery, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { recordConsentAtConfirm } from "./lib/policyConsentStore";
import { ownProvedAccount, startedReply, type SignUpReply } from "./lib/ownAddress";
import { SITE_URL, actionUrl } from "./lib/links";
import { oneClickUnsubscribeUrl, prefsLink } from "./lib/prefsLink";
import { makeUnsubscribeToken, verifyUnsubscribeToken } from "./lib/unsubscribeToken";
import { renderOrTextOnly } from "./lib/emailRender";
import { recordError } from "./lib/errorRecording";
import { checkAndRecordRateLimit, checkRateLimit, recordRateLimitAttempt } from "./lib/rateLimit";
import { createLogger } from "./lib/logging";
import { BUDGETS, CONFIRMATION_COOLDOWN_MS, SUBSCRIBE_IP_LIMIT, noteRefusal, windowFor } from "./lib/alertBudgets";
import { claimHolds, deliverAlert, deliveredSince } from "./lib/alertDelivery";
import { connectionThrottleReply } from "./lib/throttleReply";
import { admitConfirmation, queueConfirmation, replayArgs } from "./confirmationQueue";
import { MS_PER_DAY, easternDay } from "./lib/time";
import { isPlausibleEmail } from "./lib/emailShape";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import { cleanGroups, confirmWords, followsItem, i485FollowOpen, policyNews, tpsFollowOpen, withFollowed } from "./lib/policyAlerts";
import { FOLLOW_PUSH_ON } from "../src/lib/alertChannels";

const log = createLogger("PolicyAlerts");

/** Addresses one send run reads; a longer list sends the rest in the next run, scheduled once this one made progress. */
const EMAILS_PER_RUN = 200;
/** An item is kept this long after it's recorded: past any wait a spent pool can cause, never an archive. */
const NEWS_KEEP_MS = 45 * MS_PER_DAY;
/** Items one address's email reads, at most: weeks of news. */
const NEWS_READ = 300;
const NEUTRAL_REPLY = "Check your inbox to confirm.";
const PAGE = `${SITE_URL}/policy-changes`;

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

/** For /tps: whether one country's TPS can be followed yet (TPS_FOLLOW_OPEN). False until it's on. */
export const tpsOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => tpsFollowOpen(),
});

/** For the place in line page and the inventory guide: whether USCIS's I-485 counts can be followed yet (I485_FOLLOW_OPEN). */
export const i485Open = query({
  args: {},
  returns: v.boolean(),
  handler: async () => i485FollowOpen(),
});

/** A follow that hears about new items: confirmed and not stopped. */
export const isLive = (r: Doc<"policyAlerts">) => r.confirmedAt !== undefined && r.unsubscribedAt === undefined;

const rowFor = (ctx: Pick<QueryCtx, "db">, email: string) =>
  ctx.db.query("policyAlerts").withIndex("by_email", (q) => q.eq("email", email)).first();

// ============================================================================
// Sign up
// ============================================================================

export const subscribe = internalMutation({
  args: {
    email: v.string(),
    groups: v.array(v.string()),
    source: v.optional(v.string()),
    ip: v.optional(v.string()),
    /** Set only by the confirmation queue's drain, which already passed the per-IP limit and the pool's room. */
    fromQueue: v.optional(v.boolean()),
    /** The signed-in account asking, when it asked by a door that carries no identity (lib/ownAddress.ts). */
    accountUserId: v.optional(v.id("users")),
  },
  returns: v.object({ ok: v.boolean(), message: v.string(), started: v.optional(v.boolean()), throttled: v.optional(v.boolean()), queued: v.optional(v.boolean()) }),
  handler: async (ctx, args): Promise<SignUpReply> => {
    const email = args.email.trim().toLowerCase();
    if (!isPlausibleEmail(email)) return { ok: false, message: "That email address doesn't look right." };
    const asked = cleanGroups(args.groups);
    if (!asked) return { ok: false, message: "Pick at least one kind of change." };

    const ip = args.ip?.trim();
    if (ip && ip !== "unknown" && !args.fromQueue) {
      const perIp = await checkAndRecordRateLimit(ctx, ip, "policy_subscribe_ip", SUBSCRIBE_IP_LIMIT);
      if (!perIp.allowed) return { ok: false, message: connectionThrottleReply(perIp.resetInMs), throttled: true };
    }
    const existing = await rowFor(ctx, email);
    const now = Date.now();
    const lastSent = existing?.lastConfirmationSentAt ?? 0;
    const cooling = !!existing && lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS;
    // What this joins: a choice still waiting on the confirmation just sent, else what's followed now.
    const held = (cooling ? existing.pendingGroups : undefined) ?? (existing && isLive(existing) ? existing.groups : []);
    const groups = withFollowed(asked, held);
    // Already following exactly these: nothing to confirm, and the same words as any other sign-up.
    if (existing && isLive(existing) && existing.groups.join() === groups.join()) return { ok: true, message: NEUTRAL_REPLY };

    // The owner of the inbox, signed in: followed now.
    if (await ownProvedAccount(ctx, email, args.accountUserId)) {
      const id = existing?._id ?? (await ctx.db.insert("policyAlerts", { email, groups, createdAt: now, source: args.source }));
      await ctx.db.patch(id, { pendingGroups: groups });
      const row = (await ctx.db.get(id)) as Doc<"policyAlerts">;
      await confirmStaged(ctx, { ...row, pendingGroups: groups });
      return startedReply(`We'll email ${email} when a change you picked is recorded.`);
    }

    if (cooling) {
      // Inside the last confirmation's ten minutes: that email's link confirms whatever is staged when it's clicked,
      // and its page names it, so the newer choice is staged and no second email goes.
      await ctx.db.patch(existing._id, { pendingGroups: groups });
      return { ok: true, message: NEUTRAL_REPLY };
    }

    // Charged BEFORE the write, so a full pool leaves no stamp for a retry to trip over (convex/caseAlerts.ts).
    if (!args.fromQueue) {
      const budget = await admitConfirmation(ctx, "policyConfirm");
      if (!budget.allowed) {
        log.warn("confirmation can't send now (its pool or the day's count); queueing");
        return queueConfirmation(ctx, { kind: "policy", pool: "policyConfirm", email, args: replayArgs(args), resetInMs: budget.resetInMs });
      }
    }
    if (existing) await ctx.db.patch(existing._id, { pendingGroups: groups, lastConfirmationSentAt: now });
    else {
      await ctx.db.insert("policyAlerts", { email, groups, pendingGroups: groups, createdAt: now, source: args.source, lastConfirmationSentAt: now });
    }
    await ctx.scheduler.runAfter(0, internal.policyAlerts.sendConfirmation, { email, groups });
    return { ok: true, message: NEUTRAL_REPLY };
  },
});

export const clearConfirmationCooldown = internalMutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await rowFor(ctx, args.email);
    if (row?.pendingGroups !== undefined) await ctx.db.patch(row._id, { lastConfirmationSentAt: undefined });
    return null;
  },
});

export const sendConfirmation = internalAction({
  args: { email: v.string(), groups: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const confirmUrl = actionUrl("/policy-alert/confirm", await makeUnsubscribeToken(args.email, unsubscribeSecret(), "policy-confirm"));
      const { subject, when, picks, promise, ...own } = confirmWords(args.groups);
      const asked = `You asked PERM Tracker to email you when ${when}.`;
      const html = await renderOrTextOnly(ctx, "policyAlerts.sendConfirmation.render", async () => {
        const { FollowConfirm } = await import("../src/emails/FollowConfirm");
        return FollowConfirm({ kind: "policy", asked, picks, promise, confirmUrl, ...own });
      });
      const result = await sendOrQueue(ctx, "policy-confirmation", getResend(), {
        from: FROM_EMAIL,
        to: args.email,
        subject,
        html,
        text: [
          asked,
          "",
          promise,
          "",
          "Confirm here:",
          confirmUrl,
          "",
          "If you didn't ask for this, ignore this message. We'll send one reminder tomorrow, and nothing after that.",
          "",
          "PERM Tracker",
          PAGE,
          TEXT_LEGAL_LINE,
        ].join("\n"),
      });
      if (result.error) {
        await recordError(ctx, "action", "policyAlerts.sendConfirmation", new Error(`Resend: ${result.error.name}: ${result.error.message}`));
        await ctx.runMutation(internal.policyAlerts.clearConfirmationCooldown, { email: args.email });
      }
    } catch (error) {
      await recordError(ctx, "action", "policyAlerts.sendConfirmation", error);
      await ctx.runMutation(internal.policyAlerts.clearConfirmationCooldown, { email: args.email });
    }
    return null;
  },
});

// ============================================================================
// Confirm
// ============================================================================

/** Make the staged kinds the followed ones: what a click does, and what an account's own proved request does at once. */
async function confirmStaged(ctx: MutationCtx, row: Doc<"policyAlerts"> & { pendingGroups: string[] }) {
  const now = Date.now();
  await ctx.db.patch(row._id, {
    groups: row.pendingGroups,
    pendingGroups: undefined,
    confirmedAt: row.confirmedAt ?? now,
    unsubscribedAt: undefined,
    sendingAt: undefined,
    toldThrough: isLive(row) && row.toldThrough !== undefined ? row.toldThrough : now,
  });
  await recordConsentAtConfirm(ctx, row.email);
}

/**
 * The confirm page's POST: the staged kinds made live. A new follow hears about what's recorded after the click; one
 * that only changes its kinds keeps its place, so nothing owed is lost.
 */
export const confirmByToken = internalMutation({
  args: { token: v.string() },
  returns: v.union(v.object({ email: v.string(), groups: v.array(v.string()), already: v.optional(v.boolean()) }), v.null()),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "policy-confirm");
    if (!email) return null;
    const row = await rowFor(ctx, email);
    if (!row) return null;
    if (row.pendingGroups === undefined) return isLive(row) ? { email, groups: row.groups, already: true } : null;
    await confirmStaged(ctx, { ...row, pendingGroups: row.pendingGroups });
    return { email, groups: row.pendingGroups };
  },
});

/** The kinds a confirm link would make live, for the page that asks before it acts. Reads only. */
export const pendingForToken = internalQuery({
  args: { token: v.string() },
  returns: v.array(v.string()),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "policy-confirm");
    return email ? ((await rowFor(ctx, email))?.pendingGroups ?? []) : [];
  },
});

// ============================================================================
// The server's items, and the sends they set off
// ============================================================================

const itemValidator = v.object({
  documentNumber: v.string(),
  type: v.string(),
  title: v.string(),
  url: v.string(),
  day: v.string(),
});

/**
 * The record's newest items, after each read of the sources (POST /policy-update). The server sends the last few days
 * every time, so one already held changes nothing. Then the sends run, for what's new and for anything a spent pool or
 * an address's one email a day held back.
 */
export const recordNews = internalMutation({
  args: { items: v.array(itemValidator) },
  returns: v.object({ stored: v.number() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    let stored = 0;
    for (const item of args.items) {
      const held = await ctx.db
        .query("policyNews")
        .withIndex("by_document", (q) => q.eq("documentNumber", item.documentNumber))
        .first();
      if (held) continue;
      await ctx.db.insert("policyNews", { ...item, recordedAt: now });
      stored++;
    }
    for (const old of await ctx.db
      .query("policyNews")
      .withIndex("by_recorded", (q) => q.lt("recordedAt", now - NEWS_KEEP_MS))
      .take(200)) {
      await ctx.db.delete(old._id);
    }
    await ctx.scheduler.runAfter(0, internal.policyAlerts.sendOwed, {});
    if (FOLLOW_PUSH_ON) await ctx.scheduler.runAfter(0, internal.alertPushSend.sendForFollows, { topic: "policy" });
    return { stored };
  },
});

/** Live addresses not yet told of the newest item, the longest waiting first. `full` when there may be more. */
export const owedEmails = internalQuery({
  args: { day: v.string() },
  returns: v.object({ emails: v.array(v.string()), full: v.boolean() }),
  handler: async (ctx, args) => {
    const newest = (await ctx.db.query("policyNews").withIndex("by_recorded").order("desc").first())?.recordedAt;
    if (newest === undefined) return { emails: [], full: false };
    const emails: string[] = [];
    for await (const f of ctx.db
      .query("policyAlerts")
      .withIndex("by_told", (q) => q.eq("unsubscribedAt", undefined).gte("toldThrough", 0).lt("toldThrough", newest))) {
      // One email a day: an address mailed today waits for tomorrow's first run.
      if (!isLive(f) || f.lastSentDay === args.day) continue;
      emails.push(f.email);
      if (emails.length >= EMAILS_PER_RUN) return { emails, full: true };
    }
    return { emails, full: false };
  },
});

/** What one address is owed: the items in its kinds recorded since it last heard, and the newest item it's been read against. */
export const owedFor = internalQuery({
  args: { email: v.string(), day: v.string() },
  returns: v.union(
    v.null(),
    v.object({ id: v.id("policyAlerts"), groups: v.array(v.string()), through: v.number(), items: v.array(itemValidator) }),
  ),
  handler: async (ctx, args) => {
    const f = await rowFor(ctx, args.email);
    if (!f || !isLive(f) || f.toldThrough === undefined || f.lastSentDay === args.day) return null;
    const told = f.toldThrough;
    const news = await ctx.db.query("policyNews").withIndex("by_recorded", (q) => q.gt("recordedAt", told)).take(NEWS_READ);
    if (news.length === 0) return null;
    const mine = news.filter((n) => followsItem(f.groups, n));
    return {
      id: f._id,
      groups: f.groups,
      through: news[news.length - 1]!.recordedAt,
      items: mine.map(({ documentNumber, type, title, url, day }) => ({ documentNumber, type, title, url, day })),
    };
  },
});

/**
 * Claim an address's email before anything is rendered, so two runs close together can't both send it. False when
 * another run holds a fresh claim. An older claim is a run that died: if its email reached the outbox, the follow is
 * recorded told here and never sent again.
 */
export const claimSend = internalMutation({
  args: { id: v.id("policyAlerts"), through: v.number(), ref: v.string(), day: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const now = Date.now();
    const row = await ctx.db.get(args.id);
    if (!row || !isLive(row) || row.lastSentDay === args.day) return false;
    if (row.sendingAt !== undefined) {
      if (claimHolds(row.sendingAt, now)) return false;
      if (await deliveredSince(ctx, args.ref, row.sendingAt)) {
        await ctx.db.patch(row._id, { sendingAt: undefined, toldThrough: args.through, lastSentDay: args.day });
        return false;
      }
    }
    await ctx.db.patch(row._id, { sendingAt: now });
    return true;
  },
});

/** A claimed send that didn't go out: owed again, free for the next run. */
export const releaseSend = internalMutation({
  args: { id: v.id("policyAlerts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (row?.sendingAt !== undefined) await ctx.db.patch(row._id, { sendingAt: undefined });
    return null;
  },
});

/** Told through an item: with `day` when an email went, without when nothing since was in the address's kinds. */
export const recordTold = internalMutation({
  args: { id: v.id("policyAlerts"), through: v.number(), day: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) return null;
    await ctx.db.patch(row._id, {
      toldThrough: Math.max(row.toldThrough ?? 0, args.through),
      ...(args.day !== undefined ? { sendingAt: undefined, lastSentDay: args.day } : {}),
    });
    return null;
  },
});

/** One unit of the day's policy alert pool, or none: charged before the send it pays for. */
export const claimAlertBudget = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const state = await checkRateLimit(ctx, "all", BUDGETS.policyAlert.key, windowFor("policyAlert"));
    if (!state.allowed) {
      await noteRefusal(ctx, "policyAlert", 1);
      return false;
    }
    await recordRateLimitAttempt(ctx, "all", BUDGETS.policyAlert.key);
    return true;
  },
});

const sendRef = (id: Id<"policyAlerts">): `policy:${string}` => `policy:${id}`;

type SendOutcome = "sent" | "skipped" | "spent" | "failed";

/** One address's email: everything in its kinds since it last heard, claimed and charged first, then told. */
async function sendTo(ctx: ActionCtx, email: string): Promise<SendOutcome> {
  const day = easternDay(Date.now());
  const owed = await ctx.runQuery(internal.policyAlerts.owedFor, { email, day });
  if (!owed) return "skipped";
  const { id, through, groups, items } = owed;
  if (items.length === 0) {
    // Nothing since is in this person's kinds: read past it, so the next run doesn't look again.
    await ctx.runMutation(internal.policyAlerts.recordTold, { id, through });
    return "skipped";
  }
  const ref = sendRef(id);
  if (!(await ctx.runMutation(internal.policyAlerts.claimSend, { id, through, ref, day }))) return "skipped";
  let delivered = false;
  try {
    // Charged before the send: a refusal leaves the follow owed, with no trace of a send.
    if (!(await ctx.runMutation(internal.policyAlerts.claimAlertBudget, {}))) return "spent";
    const secret = unsubscribeSecret();
    const stop = oneClickUnsubscribeUrl(await makeUnsubscribeToken(email, secret, "prefs"), "policy", id);
    const news = policyNews(items, groups, { stop, prefs: await prefsLink(email, secret, ref) }, TEXT_LEGAL_LINE);
    const html = await renderOrTextOnly(ctx, "policyAlerts.sendOwed.render", async () => {
      const { FollowNews } = await import("../src/emails/FollowNews");
      return FollowNews(news.mail);
    });
    const result = await deliverAlert(ctx, {
      email,
      kind: "policy",
      ref,
      subject: news.subject,
      html,
      text: news.text,
      listUnsubscribe: stop,
      summary: { title: "Policy changes you follow", line: news.subject, url: PAGE, tone: "neutral" },
    });
    if (result.status === "failed") {
      log.error("policy alert send failed", { error: result.error });
      await recordError(ctx, "action", "policyAlerts.sendOwed", new Error(`Resend: ${result.error}`));
      return "failed";
    }
    // Set before the record: if it throws, the claim stays, and once it lapses claimSend finds this email in the outbox
    // and records it, instead of a later run sending it again.
    delivered = true;
    await ctx.runMutation(internal.policyAlerts.recordTold, { id, through, day });
    return "sent";
  } catch (error) {
    await recordError(ctx, "action", "policyAlerts.sendOwed", error);
    return "failed";
  } finally {
    if (!delivered) {
      await ctx.runMutation(internal.policyAlerts.releaseSend, { id }).catch((e: unknown) => {
        log.error("releasing a policy alert's claim failed; it lapses on its own", { error: e });
      });
    }
  }
}

/** Every address owed news: one email each, until the list or the day's pool runs out. */
export const sendOwed = internalAction({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const { emails, full } = await ctx.runQuery(internal.policyAlerts.owedEmails, { day: easternDay(Date.now()) });
    let sent = 0;
    let read = 0;
    for (const email of emails) {
      const outcome = await sendTo(ctx, email);
      if (outcome === "spent") return sent;
      if (outcome === "sent") sent++;
      if (outcome !== "failed") read++;
    }
    // A full list with progress made and the pool not spent: the rest go now, never waiting for the server's next run.
    if (full && read > 0) await ctx.scheduler.runAfter(0, internal.policyAlerts.sendOwed, {});
    return sent;
  },
});
