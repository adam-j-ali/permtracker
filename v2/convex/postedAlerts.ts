/**
 * Following USCIS's posted processing time by email (Dec 21 2026), and one consulate's visa interview wait (Dec 29
 * 2026, the rules in convex/lib/visaWaitFollows.ts): a form's, from its page
 * (/uscis-processing-times/<form>), or a field office's own family-based I-485 or N-400 time, from the office's
 * page (/i485-by-field-office/<office>). An email when USCIS posts a figure for it that differs from the one it posted
 * before, until the follow is stopped. The rules both sides read are in convex/lib/postedAlerts.ts.
 *
 * Copied from the filing month follow (convex/monthAlerts.ts), never a system of its own: the sign-up is double
 * opt-in (the unauthenticated POST writes an unconfirmed row and sends one email; only the confirm page's POST makes
 * it live), with the per-connection limit, the per-address cooldown and a global pool (postedConfirm in
 * convex/lib/alertBudgets.ts, a line in the ledger in convex/caseAlerts.ts). The figures come from the server: after
 * each posted-times load it sends USCIS's newest posting to POST /posted-update (convex/http.ts), and `recordPosting`
 * keeps each figure, notes the ones that changed and starts the sends. An address gets one email naming every follow
 * of it whose figure changed, at most one a day: claimed first, charged to postedAlert before it goes, and sent
 * through `deliverAlert`. A refusal leaves the follows owed for the server's next run, with no trace of a send.
 *
 * A consulate wait follow is the same row (form `wait:<column>`, office the consulate's slug) read against State's
 * figures, which the server sends to POST /visa-wait-update (`recordVisaWaits`). Its `toldThrough` is when this
 * backend recorded the change, so a figure State corrects under the same date is told too.
 */
import { v, type Infer } from "convex/values";

import { internalAction, internalMutation, internalQuery, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { recordConsentAtConfirm } from "./lib/policyConsentStore";
import { ownProvedAccount, startedReply, type SignUpReply } from "./lib/ownAddress";
import { actionUrl } from "./lib/links";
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
import { MS_PER_HOUR, easternDay } from "./lib/time";
import { isPlausibleEmail } from "./lib/emailShape";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import {
  followTarget,
  followUrl,
  followPicks,
  followWords,
  formsCovered,
  isChange,
  officeRow,
  postedNews,
  targetsOf,
  type PostedChange,
  type PostedTarget,
} from "./lib/postedAlerts";
import {
  isWaitTarget,
  VISA_WAIT_FOLLOW_CLOSED,
  visaWaitFollowOpen,
  waitParts,
  waitPicks,
  waitTargetOf,
  waitVisas,
  type WaitChange,
} from "./lib/visaWaitFollows";
import { FOLLOW_PUSH_ON } from "../src/lib/alertChannels";

const log = createLogger("PostedAlerts");

/** Whether a wait follow can be taken now: the switch's answer for the page that draws the form. */
export const visaWaitOpen = query({ args: {}, returns: v.boolean(), handler: async () => visaWaitFollowOpen() });

/** A consulate wait follow's target checked against State's figures held, or null. */
async function waitFollowTarget(ctx: Pick<QueryCtx, "db">, form: string, office: string | undefined): Promise<PostedTarget | null> {
  if (!isWaitTarget({ form }) || office === undefined) return null;
  const target = waitTargetOf(waitParts({ form }).column, office);
  if (!target) return null;
  return (await waitReading(ctx, target)) ? target : null;
}

/** The figure a wait follow sees now, as its row keeps it. */
async function figureNow(ctx: Pick<QueryCtx, "db">, t: PostedTarget) {
  const r = await waitReading(ctx, t);
  return r ? seen(r) : undefined;
}

const seen = (r: { words: string; days?: number; reading: string }) => ({
  words: r.words,
  ...(r.days !== undefined ? { days: r.days } : {}),
  reading: r.reading,
});

const waitReading = (ctx: Pick<QueryCtx, "db">, t: PostedTarget) => {
  const { column, post } = waitParts(t);
  return ctx.db
    .query("visaWaitReadings")
    .withIndex("by_column_post", (q) => q.eq("column", column).eq("post", post))
    .first();
};

/** Follows one address may hold: a few forms, offices and consulates, with room. */
export const MAX_FOLLOWS_PER_ADDRESS = 25;
/** Addresses one send run reads; a longer list sends the rest in the next run, scheduled once this one made progress. */
const EMAILS_PER_RUN = 200;
const FOLLOW_UP_TRIES = 6;
const NEUTRAL_REPLY = "Check your inbox to confirm.";

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

/** A follow that hears about new figures: confirmed and not stopped. A new request on a stopped one waits for its click. */
export const isLive = (r: Doc<"postedAlerts">) => r.confirmedAt !== undefined && r.unsubscribedAt === undefined;

const targetOf = (r: { form: string; office?: string }): PostedTarget => (r.office !== undefined ? { form: r.form, office: r.office } : { form: r.form });

/** USCIS's newest posting the figures hold, or "" before the first. A follow confirmed now hears about later ones. */
export async function newestPosting(ctx: Pick<QueryCtx, "db">): Promise<string> {
  return (await ctx.db.query("postedReadings").withIndex("by_published").order("desc").first())?.published ?? "";
}

// ============================================================================
// Sign up
// ============================================================================

export const subscribe = internalMutation({
  args: {
    email: v.string(),
    form: v.string(),
    office: v.optional(v.string()),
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
    if (isWaitTarget({ form: args.form }) && !visaWaitFollowOpen()) return { ok: false, message: VISA_WAIT_FOLLOW_CLOSED };
    const target = followTarget(args.form, args.office) ?? (await waitFollowTarget(ctx, args.form, args.office));
    if (!target) return { ok: false, message: isWaitTarget({ form: args.form }) ? "Pick a consulate and a visa." : "Pick a form, or a field office." };

    const ip = args.ip?.trim();
    if (ip && ip !== "unknown" && !args.fromQueue) {
      const perIp = await checkAndRecordRateLimit(ctx, ip, "posted_subscribe_ip", SUBSCRIBE_IP_LIMIT);
      if (!perIp.allowed) return { ok: false, message: connectionThrottleReply(perIp.resetInMs), throttled: true };
    }
    const existing = await ctx.db
      .query("postedAlerts")
      .withIndex("by_email_target", (q) => q.eq("email", email).eq("form", target.form).eq("office", target.office))
      .first();
    // Already following: nothing to confirm, and the same words as any other sign-up.
    if (existing && isLive(existing)) return { ok: true, message: NEUTRAL_REPLY };
    const forThisAddress = await ctx.db
      .query("postedAlerts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .take(MAX_FOLLOWS_PER_ADDRESS + 1);
    // The owner of the inbox, signed in: staged and confirmed here, this follow alone.
    if (await ownProvedAccount(ctx, email, args.accountUserId)) {
      if (!existing && forThisAddress.length >= MAX_FOLLOWS_PER_ADDRESS) {
        return { ok: false, message: `One address can follow ${MAX_FOLLOWS_PER_ADDRESS}, and yours already does. Stop one to follow this.` };
      }
      const id = existing?._id ?? (await ctx.db.insert("postedAlerts", { email, ...target, createdAt: Date.now(), source: args.source }));
      await ctx.db.patch(id, { pending: true });
      await confirmRows(ctx, [(await ctx.db.get(id)) as Doc<"postedAlerts">]);
      return startedReply(`We'll email ${email} when USCIS posts a new figure for ${followWords(target)}.`);
    }
    if (!existing && forThisAddress.length >= MAX_FOLLOWS_PER_ADDRESS) return { ok: true, message: NEUTRAL_REPLY };

    const now = Date.now();
    const lastSent = forThisAddress.reduce((a, r) => Math.max(a, r.lastConfirmationSentAt ?? 0), 0);
    if (lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS) {
      // Inside another confirmation's ten minutes: staged, and one more confirmation names everything staged once they
      // pass. A row already staged is in a confirmation sent or scheduled, so there's nothing new.
      if (existing?.pending !== true) {
        const scheduled = forThisAddress.some((r) => r.confirmationOwed === true);
        const staged = { pending: true, confirmationOwed: true };
        if (existing) await ctx.db.patch(existing._id, staged);
        else await ctx.db.insert("postedAlerts", { email, ...target, createdAt: now, source: args.source, ...staged });
        if (!scheduled) await ctx.scheduler.runAt(lastSent + CONFIRMATION_COOLDOWN_MS, internal.postedAlerts.followUpConfirmation, { email });
      }
      return { ok: true, message: NEUTRAL_REPLY };
    }

    // Charged BEFORE the write, so a full pool leaves no stamp for a retry to trip over (convex/caseAlerts.ts).
    if (!args.fromQueue) {
      const budget = await admitConfirmation(ctx, "postedConfirm");
      if (!budget.allowed) {
        log.warn("confirmation can't send now (its pool or the day's count); queueing");
        return queueConfirmation(ctx, { kind: "posted", pool: "postedConfirm", email, args: replayArgs(args), resetInMs: budget.resetInMs });
      }
    }
    if (existing) await ctx.db.patch(existing._id, { pending: true, lastConfirmationSentAt: now });
    else await ctx.db.insert("postedAlerts", { email, ...target, pending: true, createdAt: now, source: args.source, lastConfirmationSentAt: now });
    await ctx.scheduler.runAfter(0, internal.postedAlerts.sendConfirmation, { email, ...target });
    return { ok: true, message: NEUTRAL_REPLY };
  },
});

/** One confirmation for every follow an address asked for inside another confirmation's ten minutes. */
export const followUpConfirmation = internalMutation({
  args: { email: v.string(), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("postedAlerts").withIndex("by_email", (q) => q.eq("email", args.email)).take(MAX_FOLLOWS_PER_ADDRESS);
    const owed = rows.filter((r) => r.confirmationOwed === true);
    const waiting = owed.filter((r) => r.pending === true);
    for (const r of owed) if (r.pending !== true) await ctx.db.patch(r._id, { confirmationOwed: undefined });
    if (waiting.length === 0) return null;
    const now = Date.now();
    const attempt = args.attempt ?? 0;
    const lastSent = rows.reduce((a, r) => Math.max(a, r.lastConfirmationSentAt ?? 0), 0);
    const inCooldown = lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS;
    const budget = inCooldown ? null : await admitConfirmation(ctx, "postedConfirm");
    if (inCooldown || !budget?.allowed) {
      if (attempt + 1 >= FOLLOW_UP_TRIES) {
        for (const r of waiting) await ctx.db.patch(r._id, { confirmationOwed: undefined });
        log.error("a follow-up confirmation gave up; the follows stay staged for a later sign-up", { follows: waiting.length });
        return null;
      }
      const at = inCooldown ? lastSent + CONFIRMATION_COOLDOWN_MS : now + Math.min(budget?.resetInMs ?? MS_PER_HOUR, MS_PER_HOUR);
      await ctx.scheduler.runAt(at, internal.postedAlerts.followUpConfirmation, { email: args.email, attempt: attempt + 1 });
      return null;
    }
    for (const r of waiting) await ctx.db.patch(r._id, { confirmationOwed: undefined, lastConfirmationSentAt: now });
    const [first, ...rest] = [...waiting].sort((a, b) => a.form.localeCompare(b.form) || (a.office ?? "").localeCompare(b.office ?? ""));
    await ctx.scheduler.runAfter(0, internal.postedAlerts.sendConfirmation, {
      email: args.email,
      ...targetOf(first!),
      also: rest.map((r) => followWords(r)),
    });
    return null;
  },
});

export const clearConfirmationCooldown = internalMutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("postedAlerts").withIndex("by_email", (q) => q.eq("email", args.email)).take(MAX_FOLLOWS_PER_ADDRESS);
    for (const r of rows) if (r.pending === true) await ctx.db.patch(r._id, { lastConfirmationSentAt: undefined });
    return null;
  },
});

export const sendConfirmation = internalAction({
  args: { email: v.string(), form: v.string(), office: v.optional(v.string()), also: v.optional(v.array(v.string())) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const also = args.also ?? [];
    const target = targetOf(args);
    const what = followWords(target);
    const wait = isWaitTarget(target);
    try {
      const confirmUrl = actionUrl("/posted-alert/confirm", await makeUnsubscribeToken(args.email, unsubscribeSecret(), "posted-confirm"));
      const asked = wait
        ? `You asked PERM Tracker to email you when the State Department prints a new figure for ${what}.`
        : `You asked PERM Tracker to email you when USCIS posts a new processing time for ${what}.`;
      const promise = wait
        ? "The State Department updates its Global Visa Wait Times about once a month. We'll write when it prints a figure that differs from the one before, at most once a day, until you stop following. Every email has a link to stop it."
        : "USCIS posts its processing times about once a month. We'll write when it posts a figure that differs from the one before, until you stop following. Every email has a link to stop it.";
      const html = await renderOrTextOnly(ctx, "postedAlerts.sendConfirmation.render", async () => {
        const { FollowConfirm } = await import("../src/emails/FollowConfirm");
        return FollowConfirm({
          kind: "posted",
          asked,
          picks: followPicks(target),
          promise,
          also,
          confirmUrl,
          ...(wait
            ? {
                title: "Confirm your visa wait alert",
                line: "An email when the State Department prints a new wait.",
                preview: "Confirm and we'll email you when the State Department prints a new visa interview wait.",
              }
            : {}),
        });
      });
      const result = await sendOrQueue(ctx, "posted-confirmation", getResend(), {
        from: FROM_EMAIL,
        to: args.email,
        subject: wait ? `Confirm: an email when the wait changes for ${waitVisas(target)} in ${waitPicks(target)[1]}` : `Confirm: an email when USCIS posts a new time for ${what}`,
        html,
        text: [
          asked,
          "",
          promise,
          "",
          ...(also.length > 0 ? [`The same click also confirms: ${also.join(", ")}`, ""] : []),
          "Confirm here:",
          confirmUrl,
          "",
          "If you didn't ask for this, ignore this message. We'll send one reminder tomorrow, and nothing after that.",
          "",
          "PERM Tracker",
          followUrl(target),
          TEXT_LEGAL_LINE,
        ].join("\n"),
      });
      if (result.error) {
        await recordError(ctx, "action", "postedAlerts.sendConfirmation", new Error(`Resend: ${result.error.name}: ${result.error.message}`));
        await ctx.runMutation(internal.postedAlerts.clearConfirmationCooldown, { email: args.email });
      }
    } catch (error) {
      await recordError(ctx, "action", "postedAlerts.sendConfirmation", error);
      await ctx.runMutation(internal.postedAlerts.clearConfirmationCooldown, { email: args.email });
    }
    return null;
  },
});

// ============================================================================
// Confirm
// ============================================================================

/** Confirm what's staged on these rows: what a click does, and what an account's own proved request does at once. */
async function confirmRows(ctx: MutationCtx, all: Doc<"postedAlerts">[]) {
  const newest = await newestPosting(ctx);
  const now = Date.now();
  const confirmed: string[] = [];
  const active: string[] = [];
  let wait = false;
  for (const row of all) {
    if (isLive(row) || row.pending === true) wait ||= isWaitTarget(row);
    if (row.pending !== true) {
      if (isLive(row)) active.push(followWords(row));
      continue;
    }
    await ctx.db.patch(row._id, {
      confirmedAt: row.confirmedAt ?? now,
      pending: undefined,
      confirmationOwed: undefined,
      unsubscribedAt: undefined,
      sendingAt: undefined,
      toldThrough: isWaitTarget(row) ? new Date(now).toISOString() : newest,
      told: isWaitTarget(row) ? await figureNow(ctx, targetOf(row)) : undefined,
    });
    await recordConsentAtConfirm(ctx, row.email);
    confirmed.push(followWords(row));
  }
  return { confirmed, active, wait };
}

/**
 * The confirm page's POST: every staged follow of the address made live. Each hears about postings after the newest
 * one held now: a figure that changed before the click is the page's news, never an email.
 */
export const confirmByToken = internalMutation({
  args: { token: v.string() },
  returns: v.union(v.object({ email: v.string(), follows: v.array(v.string()), wait: v.boolean(), already: v.optional(v.boolean()) }), v.null()),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "posted-confirm");
    if (!email) return null;
    const all = await ctx.db.query("postedAlerts").withIndex("by_email", (q) => q.eq("email", email)).take(MAX_FOLLOWS_PER_ADDRESS);
    const { confirmed, active, wait } = await confirmRows(ctx, all);
    if (confirmed.length === 0) return active.length > 0 ? { email, follows: active, wait, already: true } : null;
    return { email, follows: confirmed, wait };
  },
});

/** What a confirm link would make live, in words, for the page that asks before it acts. Reads only. */
export const pendingForToken = internalQuery({
  args: { token: v.string() },
  returns: v.object({ what: v.array(v.string()), wait: v.boolean() }),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "posted-confirm");
    if (!email) return { what: [], wait: false };
    const rows = await ctx.db.query("postedAlerts").withIndex("by_email", (q) => q.eq("email", email)).take(MAX_FOLLOWS_PER_ADDRESS);
    const staged = rows.filter((r) => r.pending === true);
    return { what: staged.map(followWords), wait: staged.some(isWaitTarget) };
  },
});

// ============================================================================
// The server's posting, and the sends it sets off
// ============================================================================

const readingValidator = v.object({
  form: v.string(),
  subtype: v.string(),
  office: v.optional(v.string()),
  label: v.optional(v.string()),
  officeLabel: v.optional(v.string()),
  low: v.number(),
  high: v.number(),
  offices: v.number(),
  text: v.optional(v.string()),
});

/**
 * USCIS's newest posting after a posted-times load (POST /posted-update): each figure kept, and one that differs from
 * the figure USCIS posted before it marked as news (`changedOn`). The server sends the newest posting after every run,
 * so a posting already held changes nothing. Then the sends run, for this posting's news and for anything a spent pool
 * or an address's one email a day held back.
 */
export const recordPosting = internalMutation({
  args: { published: v.string(), readings: v.array(readingValidator) },
  returns: v.object({ stored: v.number(), changed: v.number() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    let stored = 0;
    let changed = 0;
    for (const r of args.readings) {
      const held = await ctx.db
        .query("postedReadings")
        .withIndex("by_form_office", (q) => q.eq("form", r.form).eq("office", r.office).eq("subtype", r.subtype))
        .first();
      const figure = {
        label: r.label,
        officeLabel: r.officeLabel,
        low: r.low,
        high: r.high,
        offices: r.offices,
        text: r.text,
        published: args.published,
        updatedAt: now,
      };
      if (!held) {
        // The first sight of a figure is never news: nobody held the one before it.
        await ctx.db.insert("postedReadings", { form: r.form, subtype: r.subtype, office: r.office, ...figure });
        stored++;
        continue;
      }
      if (args.published <= held.published) continue;
      if (isChange(held, r)) {
        await ctx.db.patch(held._id, {
          ...figure,
          changedOn: args.published,
          wasLow: held.low,
          wasHigh: held.high,
          wasText: held.text,
          wasPublished: held.published,
        });
        changed++;
      } else {
        await ctx.db.patch(held._id, figure);
      }
      stored++;
    }
    await ctx.scheduler.runAfter(0, internal.postedAlerts.sendOwed, {});
    if (FOLLOW_PUSH_ON) await ctx.scheduler.runAfter(0, internal.alertPushSend.sendForFollows, { topic: "posted" });
    return { stored, changed };
  },
});

/**
 * State's newest table after a load (POST /visa-wait-update): each consulate's figure kept, and one that prints
 * something else than the one held marked as news. The first sight of a figure is never news, and an older table (a
 * stale server's) changes nothing. Then the sends run, for this table's news and for anything held back.
 */
export const recordVisaWaits = internalMutation({
  args: {
    reading: v.string(),
    cells: v.array(v.object({ post: v.string(), column: v.string(), days: v.optional(v.number()), words: v.string() })),
  },
  returns: v.object({ stored: v.number(), changed: v.number() }),
  handler: async (ctx, args) => {
    const at = new Date(Date.now()).toISOString();
    const held = new Map((await ctx.db.query("visaWaitReadings").collect()).map((r) => [`${r.column}|${r.post}`, r]));
    let stored = 0;
    let changed = 0;
    for (const c of args.cells) {
      const old = held.get(`${c.column}|${c.post}`);
      const figure = { days: c.days, words: c.words, reading: args.reading };
      if (!old) {
        await ctx.db.insert("visaWaitReadings", { column: c.column, post: c.post, ...figure });
        stored++;
        continue;
      }
      if (args.reading < old.reading) continue;
      if (c.words !== old.words) {
        await ctx.db.patch(old._id, { ...figure, changedAt: at });
        changed++;
      } else if (args.reading > old.reading) {
        await ctx.db.patch(old._id, figure);
      } else {
        continue;
      }
      stored++;
    }
    await ctx.scheduler.runAfter(0, internal.postedAlerts.sendOwed, {});
    return { stored, changed };
  },
});

/**
 * The addresses with a live follow owed an email: a follow told through an earlier posting than one that changed a
 * figure it covers. Read from the figures that ever changed, each through the follows index of its target, so a
 * follow already told is never read. `full` when there may be more.
 */
export const owedEmails = internalQuery({
  args: {},
  returns: v.object({ emails: v.array(v.string()), full: v.boolean() }),
  handler: async (ctx) => {
    const emails = new Set<string>();
    const owedOf = async (t: PostedTarget, changedOn: string, words?: string): Promise<boolean> => {
      for await (const f of ctx.db
        .query("postedAlerts")
        .withIndex("by_target_told", (q) =>
          q.eq("form", t.form).eq("office", t.office).eq("unsubscribedAt", undefined).gte("toldThrough", "").lt("toldThrough", changedOn),
        )) {
        // A figure back to what the person last saw is no news (a change and back before the send).
        if (isLive(f) && !(words !== undefined && f.told?.words === words)) emails.add(f.email);
        if (emails.size >= EMAILS_PER_RUN) return true;
      }
      return false;
    };
    if (visaWaitFollowOpen()) {
      for await (const r of ctx.db.query("visaWaitReadings").withIndex("by_changed", (q) => q.gte("changedAt", ""))) {
        const target = waitTargetOf(r.column as never, r.post);
        if (target && (await owedOf(target, r.changedAt as string, r.words))) return { emails: [...emails], full: true };
      }
    }
    for await (const r of ctx.db.query("postedReadings").withIndex("by_changed", (q) => q.gte("changedOn", ""))) {
      const changedOn = r.changedOn as string;
      for (const t of targetsOf(r)) {
        if (await owedOf(t, changedOn)) return { emails: [...emails], full: true };
      }
    }
    return { emails: [...emails], full: false };
  },
});

const changeValidator = v.object({
  form: v.string(),
  subtype: v.string(),
  label: v.optional(v.string()),
  low: v.number(),
  high: v.number(),
  offices: v.number(),
  text: v.optional(v.string()),
  wasLow: v.number(),
  wasHigh: v.number(),
  wasText: v.optional(v.string()),
  wasPublished: v.string(),
  changedOn: v.string(),
});

const owedFollowValidator = v.object({
  id: v.id("postedAlerts"),
  form: v.string(),
  office: v.optional(v.string()),
  /** The newest posting among its changes: what it has been told through once its email goes. */
  through: v.string(),
  changes: v.array(changeValidator),
  /** A consulate wait follow's change, in place of `changes`. */
  wait: v.optional(
    v.object({
      words: v.string(),
      days: v.optional(v.number()),
      wasWords: v.string(),
      wasDays: v.optional(v.number()),
      reading: v.string(),
      wasReading: v.string(),
    }),
  ),
});

/**
 * A consulate's figure against the one a wait follow last saw, or null when it's the same (never changed, or changed
 * and changed back) or the follow has seen none.
 */
async function waitChangeSince(
  ctx: Pick<QueryCtx, "db">,
  f: Doc<"postedAlerts">,
): Promise<{ through: string; wait: WaitChange } | null> {
  const r = await waitReading(ctx, targetOf(f));
  if (!r || r.changedAt === undefined || r.changedAt <= (f.toldThrough ?? "") || !f.told || f.told.words === r.words) return null;
  return {
    through: r.changedAt,
    wait: { ...seen(r), wasWords: f.told.words, ...(f.told.days !== undefined ? { wasDays: f.told.days } : {}), wasReading: f.told.reading },
  };
}

/** A figure's change since a follow last heard, or null when it hasn't changed since. */
function changeSince(r: Doc<"postedReadings">, toldThrough: string): PostedChange | null {
  if (r.changedOn === undefined || r.changedOn <= toldThrough) return null;
  if (r.wasLow === undefined || r.wasHigh === undefined || r.wasPublished === undefined) return null;
  return {
    form: r.form,
    subtype: r.subtype,
    ...(r.label !== undefined ? { label: r.label } : {}),
    low: r.low,
    high: r.high,
    offices: r.offices,
    ...(r.text !== undefined ? { text: r.text } : {}),
    wasLow: r.wasLow,
    wasHigh: r.wasHigh,
    ...(r.wasText !== undefined ? { wasText: r.wasText } : {}),
    wasPublished: r.wasPublished,
    changedOn: r.changedOn,
  };
}

/** The figures a follow covers that changed since it was last told through `told`, in an email's order. */
export async function changesSince(ctx: Pick<QueryCtx, "db">, f: PostedTarget, told: string): Promise<PostedChange[]> {
  const readings: Doc<"postedReadings">[] = [];
  if (f.office !== undefined) {
    const office = f.office;
    const subtype = officeRow(f.form)?.subtype;
    if (subtype === undefined) return [];
    const row = await ctx.db
      .query("postedReadings")
      .withIndex("by_form_office", (q) => q.eq("form", f.form).eq("office", office).eq("subtype", subtype))
      .first();
    if (row) readings.push(row);
  } else {
    for (const code of formsCovered(f.form)) {
      readings.push(
        ...(await ctx.db
          .query("postedReadings")
          .withIndex("by_form_office", (q) => q.eq("form", code).eq("office", undefined))
          .take(200)),
      );
    }
  }
  return readings
    .flatMap((r) => changeSince(r, told) ?? [])
    .sort((a, b) => a.form.localeCompare(b.form) || (a.label ?? a.subtype).localeCompare(b.label ?? b.subtype));
}

/**
 * One address's live follows owed an email, each with the figures that changed since it last heard, and whether the
 * address was already sent this kind's email on `day`.
 */
export const owedFor = internalQuery({
  args: { email: v.string(), day: v.string() },
  returns: v.object({ mailedToday: v.boolean(), follows: v.array(owedFollowValidator) }),
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("postedAlerts").withIndex("by_email", (q) => q.eq("email", args.email)).take(MAX_FOLLOWS_PER_ADDRESS);
    const mailedToday = rows.some((r) => r.lastSentDay === args.day);
    const follows: Infer<typeof owedFollowValidator>[] = [];
    for (const f of rows) {
      if (!isLive(f) || f.toldThrough === undefined) continue;
      const told = f.toldThrough;
      if (isWaitTarget(f)) {
        const got = visaWaitFollowOpen() ? await waitChangeSince(ctx, f) : null;
        if (got) follows.push({ id: f._id, form: f.form, office: f.office, through: got.through, changes: [], wait: got.wait });
        continue;
      }
      const changes = await changesSince(ctx, targetOf(f), told);
      if (changes.length === 0) continue;
      const through = changes.reduce((a, c) => (c.changedOn > a ? c.changedOn : a), told);
      follows.push({ id: f._id, form: f.form, ...(f.office !== undefined ? { office: f.office } : {}), through, changes });
    }
    return { mailedToday, follows };
  },
});

/** `seen`: a wait follow's figure as the email says it, kept as what the person last saw. */
const toldValidator = v.array(
  v.object({
    id: v.id("postedAlerts"),
    through: v.string(),
    seen: v.optional(v.object({ words: v.string(), days: v.optional(v.number()), reading: v.string() })),
  }),
);

/**
 * Claim an address's email before anything is rendered: two runs close together read the same follows, and without a
 * claim each would email them. Mutations are serialised per document, so one claim wins. Empty when another run holds
 * a fresh claim. A claim older than SEND_CLAIM_MS is a run that died: if its email reached the outbox, the follows are
 * recorded told here and never sent again.
 */
export const claimPostedSend = internalMutation({
  args: { follows: toldValidator, ref: v.string(), day: v.string() },
  returns: v.array(v.id("postedAlerts")),
  handler: async (ctx, args) => {
    const now = Date.now();
    const rows: { row: Doc<"postedAlerts">; through: string; seen?: Doc<"postedAlerts">["told"] }[] = [];
    for (const f of args.follows) {
      const row = await ctx.db.get(f.id);
      if (row && isLive(row)) rows.push({ row, through: f.through, seen: f.seen });
    }
    for (const { row } of rows) {
      if (row.sendingAt === undefined) continue;
      if (claimHolds(row.sendingAt, now)) return [];
      if (await deliveredSince(ctx, args.ref, row.sendingAt)) {
        for (const x of rows)
          await ctx.db.patch(x.row._id, { sendingAt: undefined, toldThrough: x.through, lastSentDay: args.day, ...(x.seen ? { told: x.seen } : {}) });
        return [];
      }
    }
    for (const { row } of rows) await ctx.db.patch(row._id, { sendingAt: now });
    return rows.map((x) => x.row._id);
  },
});

/** A claimed send that didn't go out: the follows are owed again, free for the next run. */
export const releasePostedSend = internalMutation({
  args: { ids: v.array(v.id("postedAlerts")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    for (const id of args.ids) {
      const row = await ctx.db.get(id);
      if (row && row.sendingAt !== undefined) await ctx.db.patch(row._id, { sendingAt: undefined });
    }
    return null;
  },
});

/** The email went (or waits in the day's bundle): each follow is told through its newest change, and the day is spent. */
export const recordTold = internalMutation({
  args: { follows: toldValidator, day: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    for (const f of args.follows) {
      const row = await ctx.db.get(f.id);
      if (!row) continue;
      const through = row.toldThrough !== undefined && row.toldThrough > f.through ? row.toldThrough : f.through;
      await ctx.db.patch(row._id, { toldThrough: through, sendingAt: undefined, lastSentDay: args.day, ...(f.seen ? { told: f.seen } : {}) });
    }
    return null;
  },
});

/** One unit of the day's posted time pool, or none: charged before the send it pays for. */
export const claimAlertBudget = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const state = await checkRateLimit(ctx, "all", BUDGETS.postedAlert.key, windowFor("postedAlert"));
    if (!state.allowed) {
      await noteRefusal(ctx, "postedAlert", 1);
      return false;
    }
    await recordRateLimitAttempt(ctx, "all", BUDGETS.postedAlert.key);
    return true;
  },
});

/** The ref an address's email goes out under (its first follow's): the outbox row a lapsed claim is looked up by. */
function sendRef(id: Id<"postedAlerts">): `posted:${string}` {
  return `posted:${id}`;
}

/** Forms first, then offices, then consulates, each in order: the order an email names them in. */
const rank = (t: { form: string; office?: string }) => (isWaitTarget(t) ? 2 : t.office === undefined ? 0 : 1);
const byTarget = (a: { form: string; office?: string }, b: { form: string; office?: string }) =>
  rank(a) - rank(b) || a.form.localeCompare(b.form) || (a.office ?? "").localeCompare(b.office ?? "");

type SendOutcome = "sent" | "skipped" | "spent" | "failed";

/** One address's email: every follow of it owed news, claimed and charged first, then told. */
async function sendTo(ctx: ActionCtx, email: string): Promise<SendOutcome> {
  const day = easternDay(Date.now());
  const { mailedToday, follows } = await ctx.runQuery(internal.postedAlerts.owedFor, { email, day });
  // One email a day for this kind: a second posting the same day waits for the server's next run.
  if (follows.length === 0 || mailedToday) return "skipped";
  const ordered = [...follows].sort(byTarget);
  const ref = sendRef(ordered[0]!.id);
  const record = (f: (typeof ordered)[number]) => ({
    id: f.id,
    through: f.through,
    ...(f.wait ? { seen: seen(f.wait) } : {}),
  });
  const claimed = await ctx.runMutation(internal.postedAlerts.claimPostedSend, {
    follows: ordered.map(record),
    ref,
    day,
  });
  if (claimed.length === 0) return "skipped";
  const mine = ordered.filter((f) => claimed.includes(f.id));
  // Charged before the send: a refusal leaves the follows owed, with no trace of a send.
  if (!(await ctx.runMutation(internal.postedAlerts.claimAlertBudget, {}))) {
    await ctx.runMutation(internal.postedAlerts.releasePostedSend, { ids: claimed });
    return "spent";
  }
  let delivered = false;
  try {
    const secret = unsubscribeSecret();
    const stopToken = await makeUnsubscribeToken(email, secret, "prefs");
    const parts = mine.map((f) => ({
      target: targetOf(f),
      changes: f.changes,
      ...(f.wait ? { wait: f.wait } : {}),
      stop: oneClickUnsubscribeUrl(stopToken, "posted", f.id),
    }));
    const news = postedNews(parts, await prefsLink(email, secret, `posted:${mine[0]!.id}`), TEXT_LEGAL_LINE);
    const first = parts[0]!;
    const html = await renderOrTextOnly(ctx, "postedAlerts.sendOwed.render", async () => {
      const { FollowNews } = await import("../src/emails/FollowNews");
      return FollowNews(news.mail);
    });
    const result = await deliverAlert(ctx, {
      email,
      kind: "posted",
      ref,
      subject: news.subject,
      html,
      text: news.text,
      listUnsubscribe: first.stop,
      summary: {
        title:
          parts.length === 1
            ? isWaitTarget(first.target)
              ? `Visa wait: ${followWords(first.target)}`
              : `Posted time for ${followWords(first.target)}`
            : parts.every((p) => !isWaitTarget(p.target))
              ? "Posted times you follow"
              : "Figures you follow",
        line: news.subject,
        url: followUrl(first.target),
        tone: "neutral",
      },
    });
    if (result.status === "failed") {
      log.error("posted time alert send failed", { error: result.error });
      await recordError(ctx, "action", "postedAlerts.sendOwed", new Error(`Resend: ${result.error}`));
      return "failed";
    }
    // Set before the record: if it throws, the claim stays, and once it lapses claimPostedSend finds this email in
    // the outbox and records it, instead of a later run sending it again.
    delivered = true;
    await ctx.runMutation(internal.postedAlerts.recordTold, { follows: mine.map(record), day });
    return "sent";
  } catch (error) {
    await recordError(ctx, "action", "postedAlerts.sendOwed", error);
    return "failed";
  } finally {
    if (!delivered) {
      await ctx.runMutation(internal.postedAlerts.releasePostedSend, { ids: claimed }).catch((e: unknown) => {
        log.error("releasing a posted time send claim failed; it lapses on its own", { error: e });
      });
    }
  }
}

/** Every address owed news: one email each, until the list or the day's pool runs out. */
export const sendOwed = internalAction({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const { emails, full } = await ctx.runQuery(internal.postedAlerts.owedEmails, {});
    let sent = 0;
    let spent = false;
    for (const email of emails) {
      const outcome = await sendTo(ctx, email);
      if (outcome === "sent") sent++;
      if (outcome === "spent") {
        spent = true;
        break;
      }
    }
    // A full list with progress made and the pool not spent: the rest go now, never waiting for the server's next run.
    if (full && sent > 0 && !spent) await ctx.scheduler.runAfter(0, internal.postedAlerts.sendOwed, {});
    return sent;
  },
});
