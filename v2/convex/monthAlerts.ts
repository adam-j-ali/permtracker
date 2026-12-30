/**
 * Following a USCIS form and filing month by email (Dec 14 2026): someone with no receipt number (a lost notice, or
 * one that hasn't come) picks the form and the month they filed it online, and gets ONE email when our receipt sample
 * shows USCIS has reached that month, by the rule the pages print (convex/lib/sampleMonths.ts formReached: the newest
 * month whose cases the sample checked are at least half decided). Then the follow is answered and ends.
 *
 * Copied from the receipt block follow (convex/blockAlerts.ts), never a system of its own: the sign-up is double
 * opt-in (the unauthenticated POST writes an unconfirmed row and sends one email; only the confirm page's POST makes
 * it live), with the per-connection limit, the per-address cooldown and a global pool (monthConfirm in
 * convex/lib/alertBudgets.ts, a line in the ledger in convex/caseAlerts.ts). The figures come from the server: after
 * each USCIS sample load it posts the months to POST /month-update (convex/http.ts), and `recordReached` keeps each
 * form's place and schedules the sends. Each send is claimed first, charged to monthAlert before it goes, and leaves
 * through `deliverAlert`; a refusal leaves the follow owed for the next load, with no trace of a send.
 *
 * A CONSULATE'S MONTH is followed the same way, in the same table (monthTarget, convex/lib/monthAlerts.ts): its key sits
 * in the form's place, State's scheduling table is its figure (POST /consulate-update) and its alerts have their own
 * pool (consulateAlert), behind CONSULATE_MONTH_ALERTS_OPEN.
 *
 * Behind FILING_MONTH_ALERTS_OPEN (convex/lib/monthAlerts.ts) until the Privacy Policy names it: while off, the
 * pages hide the form, the sign-up and the confirm link refuse in a plain sentence, and nothing is sent. The
 * server's figures are kept either way, so the form opens on the newest months.
 */
import { v } from "convex/values";

import { internalAction, internalMutation, internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { SEND_SPACING_MS } from "./lib/emailLimits";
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
import { MS_PER_HOUR, easternDay } from "./lib/time";
import { ISO_MONTH_RE, monthYear } from "./lib/months";
import { postNameFromSlug } from "./lib/consularReport";
import { isPlausibleEmail } from "./lib/emailShape";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import {
  CONSULATE_KINDS,
  MONTH_FORMS,
  consulateMonthAlertsOpen,
  consulateOfKey,
  filingMonthAlertsOpen,
  formMonthWords,
  isMonthForm,
  isReached,
  monthFollowRefusal,
  MONTH_ENDS, monthMail, monthTarget,
  telegramMonthOpen,
} from "./lib/monthAlerts";
import { FOLLOW_PUSH_ON } from "../src/lib/alertChannels";

const log = createLogger("MonthAlerts");

/** One follow per form for an address, and as many consulate months as there are kinds of case. */
export const MAX_FOLLOWS_PER_ADDRESS = MONTH_FORMS.length + Object.keys(CONSULATE_KINDS).length;
/** Follows one send reads; a fuller list sends the rest in the next run, scheduled once this one made progress. */
const FOLLOWS_PER_RUN = 500;
const FOLLOW_UP_TRIES = 6;
const NEUTRAL_REPLY = "Check your inbox to confirm.";

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

/** The follow's own page, absolute: the form's at the month followed, or the consulate's. */
export function monthUrl(form: string, month: string): string {
  return `${SITE_URL}${monthTarget(form)?.page(month) ?? "/uscis-receipt-blocks"}`;
}

/** For the pages: whether filing month follows are open yet (FILING_MONTH_ALERTS_OPEN). False until it's on. */
export const isOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => filingMonthAlertsOpen(),
});

/** For the consulate pages: whether a consulate's month can be followed yet (CONSULATE_MONTH_ALERTS_OPEN). */
export const consulateOpen = query({
  args: {},
  returns: v.boolean(),
  handler: async () => consulateMonthAlertsOpen(),
});

async function stateOf(ctx: Pick<QueryCtx, "db">, form: string): Promise<Doc<"monthReached"> | null> {
  return await ctx.db.query("monthReached").withIndex("by_form", (q) => q.eq("form", form)).first();
}

const placeOf = (s: Doc<"monthReached"> | null) => (s ? { reached: s.reached ?? null, newest: s.newest ?? null } : null);

/** Why a chat can't follow a form's month (convex/telegramAlerts.ts), by the sign-up's own rule; null when it can. */
export async function monthRefusalNow(ctx: Pick<QueryCtx, "db">, form: string, month: string): Promise<string | null> {
  return monthFollowRefusal(form, month, placeOf(await stateOf(ctx, form)), easternDay().slice(0, 7));
}

/**
 * A follow that is owed its one email: confirmed, not stopped, not answered. A new month staged on the row
 * (pendingMonth, which anyone who types the address can make) waits for its own confirmation and never pauses the
 * confirmed month, which keeps its place until that confirmation replaces it.
 */
export const isLive = (r: Doc<"monthAlerts">) =>
  r.confirmedAt !== undefined && r.unsubscribedAt === undefined && r.answeredAt === undefined;

/** Rows read to find a run's follows: unconfirmed and re-staged rows share the index range and are passed over. */
const READ_CAP = 4 * FOLLOWS_PER_RUN;

/**
 * The live follows of a form at or before a month, at most `n`: those the month answers. Read from the index of
 * unanswered, unstopped rows, so answered ones are never read again; `full` when there may be more.
 */
async function owedFollows(ctx: Pick<QueryCtx, "db">, form: string, through: string, n: number): Promise<{ rows: Doc<"monthAlerts">[]; full: boolean }> {
  const rows: Doc<"monthAlerts">[] = [];
  let read = 0;
  for await (const r of ctx.db
    .query("monthAlerts")
    .withIndex("by_form_open_month", (q) => q.eq("form", form).eq("answeredAt", undefined).eq("unsubscribedAt", undefined).lte("month", through))) {
    if (isLive(r)) rows.push(r);
    if (rows.length >= n || ++read >= READ_CAP) return { rows, full: true };
  }
  return { rows, full: false };
}

// ============================================================================
// Sign up
// ============================================================================

export const subscribe = internalMutation({
  args: {
    email: v.string(),
    form: v.string(),
    month: v.string(),
    source: v.optional(v.string()),
    ip: v.optional(v.string()),
    /** Set only by the confirmation queue's drain, which already passed the per-IP limit and the pool's room. */
    fromQueue: v.optional(v.boolean()),
    /** The signed-in account asking, when it asked by a door that carries no identity (lib/ownAddress.ts). */
    accountUserId: v.optional(v.id("users")),
  },
  returns: v.object({ ok: v.boolean(), message: v.string(), started: v.optional(v.boolean()), throttled: v.optional(v.boolean()), queued: v.optional(v.boolean()) }),
  handler: async (ctx, args): Promise<SignUpReply> => {
    const target = monthTarget(args.form);
    if (target && !target.open) return { ok: false, message: target.closed };
    const email = args.email.trim().toLowerCase();
    if (!isPlausibleEmail(email)) return { ok: false, message: "That email address doesn't look right." };
    if (!target || !ISO_MONTH_RE.test(args.month)) return { ok: false, message: "Pick a form and the month you filed it." };
    const refusal = monthFollowRefusal(args.form, args.month, placeOf(await stateOf(ctx, args.form)), easternDay().slice(0, 7));
    if (refusal) return { ok: false, message: refusal };

    const ip = args.ip?.trim();
    if (ip && ip !== "unknown" && !args.fromQueue) {
      const perIp = await checkAndRecordRateLimit(ctx, ip, "month_subscribe_ip", SUBSCRIBE_IP_LIMIT);
      if (!perIp.allowed) return { ok: false, message: connectionThrottleReply(perIp.resetInMs), throttled: true };
    }
    const existing = await ctx.db
      .query("monthAlerts")
      .withIndex("by_email_form", (q) => q.eq("email", email).eq("form", args.form))
      .first();
    const forThisAddress = await ctx.db
      .query("monthAlerts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .take(MAX_FOLLOWS_PER_ADDRESS + 1);
    const now = Date.now();
    // The owner of the inbox, signed in: staged and confirmed here, this follow alone.
    if (await ownProvedAccount(ctx, email, args.accountUserId)) {
      if (!existing && forThisAddress.length >= MAX_FOLLOWS_PER_ADDRESS) {
        return { ok: false, message: `One address can follow ${MAX_FOLLOWS_PER_ADDRESS} months, and yours already does. Stop one to follow this.` };
      }
      const id = existing?._id ?? (await ctx.db.insert("monthAlerts", { email, form: args.form, month: args.month, createdAt: now, source: args.source }));
      await ctx.db.patch(id, { pendingMonth: args.month });
      await confirmRows(ctx, [(await ctx.db.get(id)) as Doc<"monthAlerts">]);
      return startedReply(`We'll email ${email} when your month is reached.`);
    }
    const lastSent = forThisAddress.reduce((a, r) => Math.max(a, r.lastConfirmationSentAt ?? 0), 0);
    if (lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS) {
      const followed = existing !== null && existing.pendingMonth === undefined && existing.confirmedAt !== undefined
        && existing.unsubscribedAt === undefined && existing.answeredAt === undefined;
      const sameAsk = existing !== null && (existing.pendingMonth ?? existing.month) === args.month;
      const nothingNew = existing !== null && sameAsk && (followed || existing.pendingMonth !== undefined);
      const room = existing !== null || forThisAddress.length < MAX_FOLLOWS_PER_ADDRESS;
      if (!nothingNew && room) {
        const scheduled = forThisAddress.some((r) => r.confirmationOwed === true);
        const staged = { pendingMonth: args.month, confirmationOwed: true };
        if (existing) await ctx.db.patch(existing._id, staged);
        else await ctx.db.insert("monthAlerts", { email, form: args.form, month: args.month, createdAt: now, source: args.source, ...staged });
        if (!scheduled) await ctx.scheduler.runAt(lastSent + CONFIRMATION_COOLDOWN_MS, internal.monthAlerts.followUpConfirmation, { email });
      }
      return { ok: true, message: NEUTRAL_REPLY };
    }
    if (!existing && forThisAddress.length >= MAX_FOLLOWS_PER_ADDRESS) return { ok: true, message: NEUTRAL_REPLY };

    // Charged BEFORE the write, so a full pool leaves no stamp for a retry to trip over (convex/caseAlerts.ts).
    if (!args.fromQueue) {
      const budget = await admitConfirmation(ctx, "monthConfirm");
      if (!budget.allowed) {
        log.warn("confirmation can't send now (its pool or the day's count); queueing");
        return queueConfirmation(ctx, { kind: "month", pool: "monthConfirm", email, args: replayArgs(args), resetInMs: budget.resetInMs });
      }
    }
    if (existing) {
      await ctx.db.patch(existing._id, { pendingMonth: args.month, lastConfirmationSentAt: now });
    } else {
      await ctx.db.insert("monthAlerts", {
        email,
        form: args.form,
        month: args.month,
        pendingMonth: args.month,
        createdAt: now,
        source: args.source,
        lastConfirmationSentAt: now,
      });
    }
    await ctx.scheduler.runAfter(0, internal.monthAlerts.sendConfirmation, { email, form: args.form, month: args.month });
    return { ok: true, message: NEUTRAL_REPLY };
  },
});

/** One confirmation for every month an address asked to follow inside another confirmation's ten minutes. */
export const followUpConfirmation = internalMutation({
  args: { email: v.string(), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("monthAlerts").withIndex("by_email", (q) => q.eq("email", args.email)).take(MAX_FOLLOWS_PER_ADDRESS);
    const owed = rows.filter((r) => r.confirmationOwed === true);
    const waiting = owed.filter((r) => r.pendingMonth !== undefined);
    for (const r of owed) if (r.pendingMonth === undefined) await ctx.db.patch(r._id, { confirmationOwed: undefined });
    if (waiting.length === 0) return null;
    const now = Date.now();
    const attempt = args.attempt ?? 0;
    const lastSent = rows.reduce((a, r) => Math.max(a, r.lastConfirmationSentAt ?? 0), 0);
    const inCooldown = lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS;
    const budget = inCooldown ? null : await admitConfirmation(ctx, "monthConfirm");
    if (inCooldown || !budget?.allowed) {
      if (attempt + 1 >= FOLLOW_UP_TRIES) {
        for (const r of waiting) await ctx.db.patch(r._id, { confirmationOwed: undefined });
        log.error("a follow-up confirmation gave up; the follows stay staged for a later sign-up", { follows: waiting.length });
        return null;
      }
      const at = inCooldown ? lastSent + CONFIRMATION_COOLDOWN_MS : now + Math.min(budget?.resetInMs ?? MS_PER_HOUR, MS_PER_HOUR);
      await ctx.scheduler.runAt(at, internal.monthAlerts.followUpConfirmation, { email: args.email, attempt: attempt + 1 });
      return null;
    }
    for (const r of waiting) await ctx.db.patch(r._id, { confirmationOwed: undefined, lastConfirmationSentAt: now });
    const [first, ...rest] = [...waiting].sort((a, b) => a.form.localeCompare(b.form));
    await ctx.scheduler.runAfter(0, internal.monthAlerts.sendConfirmation, {
      email: args.email,
      form: first!.form,
      month: first!.pendingMonth as string,
      also: rest.map((r) => formMonthWords(r.form, r.pendingMonth as string)),
    });
    return null;
  },
});

export const clearConfirmationCooldown = internalMutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("monthAlerts").withIndex("by_email", (q) => q.eq("email", args.email)).take(MAX_FOLLOWS_PER_ADDRESS);
    for (const r of rows) if (r.pendingMonth !== undefined) await ctx.db.patch(r._id, { lastConfirmationSentAt: undefined });
    return null;
  },
});

/** The confirmation's subject: a form's month in few words, or the consulate's. */
function confirmSubject(form: string, month: string): string {
  const consulate = consulateOfKey(form);
  return consulate
    ? `Confirm: an email when NVC reaches your month for ${postNameFromSlug(consulate.slug)}`
    : `Confirm: an email when USCIS reaches ${form}s filed in ${monthYear(month) ?? month}`;
}

export const sendConfirmation = internalAction({
  args: { email: v.string(), form: v.string(), month: v.string(), also: v.optional(v.array(v.string())) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const also = args.also ?? [];
    const target = monthTarget(args.form);
    if (!target) return null;
    try {
      const confirmUrl = actionUrl("/month-alert/confirm", await makeUnsubscribeToken(args.email, unsubscribeSecret(), "month-confirm"));
      const asked = `You asked PERM Tracker to email you when ${target.reaches(args.month)}.`;
      const html = await renderOrTextOnly(ctx, "monthAlerts.sendConfirmation.render", async () => {
        const { FollowConfirm } = await import("../src/emails/FollowConfirm");
        return FollowConfirm({ kind: "month", asked, picks: target.picks(args.month), promise: target.promise, also, confirmUrl });
      });
      const result = await sendOrQueue(ctx, "month-confirmation", getResend(), {
        from: FROM_EMAIL,
        to: args.email,
        subject: confirmSubject(args.form, args.month),
        html,
        text: [
          asked,
          "",
          target.promise,
          "",
          ...(also.length > 0 ? [`The same click also confirms: ${also.join(", ")}`, ""] : []),
          "Confirm here:",
          confirmUrl,
          "",
          "If you didn't ask for this, ignore this message. We'll send one reminder tomorrow, and nothing after that.",
          "",
          "PERM Tracker",
          monthUrl(args.form, args.month),
          TEXT_LEGAL_LINE,
        ].join("\n"),
      });
      if (result.error) {
        await recordError(ctx, "action", "monthAlerts.sendConfirmation", new Error(`Resend: ${result.error.name}: ${result.error.message}`));
        await ctx.runMutation(internal.monthAlerts.clearConfirmationCooldown, { email: args.email });
      }
    } catch (error) {
      await recordError(ctx, "action", "monthAlerts.sendConfirmation", error);
      await ctx.runMutation(internal.monthAlerts.clearConfirmationCooldown, { email: args.email });
    }
    return null;
  },
});

// ============================================================================
// Confirm
// ============================================================================

const followValidator = v.object({ form: v.string(), month: v.string(), reached: v.union(v.string(), v.null()) });

/** Confirm what's staged on these rows: what a click does, and what an account's own proved request does at once. */
async function confirmRows(ctx: MutationCtx, all: Doc<"monthAlerts">[]) {
  const confirmed: { form: string; month: string; reached: string | null }[] = [];
  const active: { form: string; month: string; reached: string | null }[] = [];
  const now = Date.now();
  for (const row of all) {
    if (row.pendingMonth === undefined) {
      if (isLive(row)) active.push({ form: row.form, month: row.month, reached: null });
      continue;
    }
    // One link confirms every month an address asked for; a kind whose switch is off waits, whatever the link says.
    if (!monthTarget(row.form)?.open) continue;
    const reached = (await stateOf(ctx, row.form))?.reached ?? null;
    const answered = isReached(row.pendingMonth, reached);
    await ctx.db.patch(row._id, {
      confirmedAt: row.confirmedAt ?? now,
      month: row.pendingMonth,
      pendingMonth: undefined,
      confirmationOwed: undefined,
      unsubscribedAt: undefined,
      sendingAt: undefined,
      answeredAt: answered ? now : undefined,
      answeredMonth: answered ? (reached ?? undefined) : undefined,
    });
    await recordConsentAtConfirm(ctx, row.email);
    confirmed.push({ form: row.form, month: row.pendingMonth, reached: answered ? reached : null });
  }
  return { confirmed, active };
}

/**
 * The confirm page's POST: every staged month of the address made live. A month USCIS has already reached is the
 * page's own answer, never news: that follow is answered at once, and the page says so instead of an email.
 */
export const confirmByToken = internalMutation({
  args: { token: v.string() },
  returns: v.union(v.object({ email: v.string(), follows: v.array(followValidator), already: v.optional(v.boolean()) }), v.null()),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "month-confirm");
    if (!email) return null;
    const all = await ctx.db.query("monthAlerts").withIndex("by_email", (q) => q.eq("email", email)).take(MAX_FOLLOWS_PER_ADDRESS);
    const { confirmed, active } = await confirmRows(ctx, all);
    if (confirmed.length === 0) return active.length > 0 ? { email, follows: active, already: true } : null;
    return { email, follows: confirmed };
  },
});

/** What a confirm link would make live, for the page that asks before it acts. Reads only. */
export const pendingForToken = internalQuery({
  args: { token: v.string() },
  returns: v.array(v.object({ form: v.string(), month: v.string() })),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "month-confirm");
    if (!email) return [];
    const rows = await ctx.db.query("monthAlerts").withIndex("by_email", (q) => q.eq("email", email)).take(MAX_FOLLOWS_PER_ADDRESS);
    return rows.flatMap((r) => (r.pendingMonth !== undefined && monthTarget(r.form)?.open ? [{ form: r.form, month: r.pendingMonth }] : []));
  },
});

// ============================================================================
// The server's months, and the sends they set off
// ============================================================================

/**
 * Each followable form's place after a USCIS sample load (POST /month-update): kept, and a send scheduled for each
 * form whose reached month answers a follow. Kept whether the switch is on or not, so the form opens on the newest
 * months; the sends wait for the switch. The chats following a form's month hear from the same place, behind their
 * own switch (convex/telegramSend.ts `sendForMonth`).
 */
export const recordReached = internalMutation({
  args: {
    asOf: v.string(),
    forms: v.array(v.object({ form: v.string(), reached: v.union(v.string(), v.null()), newest: v.union(v.string(), v.null()) })),
  },
  returns: v.object({ stored: v.number(), scheduled: v.number() }),
  handler: async (ctx, args) => {
    let stored = 0;
    let scheduled = 0;
    for (const f of args.forms) {
      const target = monthTarget(f.form);
      if (!target) continue;
      const had = await stateOf(ctx, f.form);
      const row = { form: f.form, reached: f.reached ?? undefined, newest: f.newest ?? undefined, asOf: args.asOf, updatedAt: Date.now() };
      if (had) await ctx.db.patch(had._id, row);
      else await ctx.db.insert("monthReached", row);
      stored++;
      if (f.reached !== null && isMonthForm(f.form) && telegramMonthOpen()) {
        await ctx.scheduler.runAfter(0, internal.telegramSend.sendForMonth, { form: f.form });
      }
      if (!target.open || f.reached === null) continue;
      if (FOLLOW_PUSH_ON) await ctx.scheduler.runAfter(0, internal.alertPushSend.sendForFollows, { topic: "month", target: f.form });
      if ((await owedFollows(ctx, f.form, f.reached, 1)).rows.length > 0) {
        await ctx.scheduler.runAfter(scheduled * SEND_SPACING_MS, internal.monthAlerts.sendForForm, { form: f.form });
        scheduled++;
      }
    }
    return { stored, scheduled };
  },
});

export const followsForForm = internalQuery({
  args: { form: v.string() },
  returns: v.object({
    reached: v.union(v.string(), v.null()),
    asOf: v.union(v.string(), v.null()),
    follows: v.array(v.object({ id: v.id("monthAlerts"), email: v.string(), month: v.string() })),
    full: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const s = await stateOf(ctx, args.form);
    const reached = s?.reached ?? null;
    if (!s || reached === null) return { reached: null, asOf: s?.asOf ?? null, follows: [], full: false };
    const { rows, full } = await owedFollows(ctx, args.form, reached, FOLLOWS_PER_RUN);
    return { reached, asOf: s.asOf, follows: rows.map((r) => ({ id: r._id, email: r.email, month: r.month })), full };
  },
});

/** One unit of the day's pool for the kind of month, or none: charged before the send it pays for. */
export const claimAlertBudget = internalMutation({
  args: { pool: v.union(v.literal("monthAlert"), v.literal("consulateAlert")) },
  returns: v.boolean(),
  handler: async (ctx, { pool }) => {
    const state = await checkRateLimit(ctx, "all", BUDGETS[pool].key, windowFor(pool));
    if (!state.allowed) {
      await noteRefusal(ctx, pool, 1);
      return false;
    }
    await recordRateLimitAttempt(ctx, "all", BUDGETS[pool].key);
    return true;
  },
});

/** The ref the one email goes out under: the outbox row a lapsed claim is looked up by, and an opt-out drops. */
function sendRef(id: string): `month:${string}` {
  return `month:${id}`;
}

/**
 * Claim a follow's one email before anything is rendered: two runs for one form (two loads close together) read the
 * same follows, and without a claim each would email it. Mutations are serialised per document, so one claim wins.
 * False when the follow isn't owed, or another run holds a fresh claim. A claim older than SEND_CLAIM_MS is a run that
 * died: if its email reached the outbox, the follow is recorded answered here and never sent again.
 */
export const claimMonthSend = internalMutation({
  args: { id: v.id("monthAlerts"), reached: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || !isLive(row)) return false;
    const now = Date.now();
    if (row.sendingAt !== undefined) {
      if (claimHolds(row.sendingAt, now)) return false;
      if (await deliveredSince(ctx, sendRef(row._id), row.sendingAt)) {
        await ctx.db.patch(row._id, { answeredAt: now, answeredMonth: args.reached, sendingAt: undefined });
        return false;
      }
    }
    await ctx.db.patch(row._id, { sendingAt: now });
    return true;
  },
});

/** A claimed send that didn't go out: the follow is owed again, free for the next run. */
export const releaseMonthSend = internalMutation({
  args: { id: v.id("monthAlerts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (row && row.sendingAt !== undefined) await ctx.db.patch(row._id, { sendingAt: undefined });
    return null;
  },
});

/** The one email went (or waits in the day's bundle): the follow is answered and ends. */
export const recordAnswered = internalMutation({
  args: { id: v.id("monthAlerts"), reached: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) return null;
    await ctx.db.patch(row._id, { answeredAt: Date.now(), answeredMonth: args.reached, sendingAt: undefined });
    return null;
  },
});

/** Each follow a form's reached month answers: its one email, claimed and charged first, then the follow ends. */
export const sendForForm = internalAction({
  args: { form: v.string() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const target = monthTarget(args.form);
    if (!target?.open) return 0;
    const { reached, asOf, follows, full } = await ctx.runQuery(internal.monthAlerts.followsForForm, { form: args.form });
    if (reached === null) return 0;
    let sent = 0;
    let spent = false;
    for (const f of follows) {
      if (!(await ctx.runMutation(internal.monthAlerts.claimMonthSend, { id: f.id, reached }))) continue;
      // Charged before the send: a refusal leaves the follow owed, with no trace of a send.
      if (!(await ctx.runMutation(internal.monthAlerts.claimAlertBudget, { pool: target.pool }))) {
        await ctx.runMutation(internal.monthAlerts.releaseMonthSend, { id: f.id });
        spent = true;
        break;
      }
      let delivered = false;
      try {
        const subject = target.subject(f.month);
        const stop = oneClickUnsubscribeUrl(await makeUnsubscribeToken(f.email, unsubscribeSecret(), "prefs"), "month", f.id);
        const prefsUrl = await prefsLink(f.email, unsubscribeSecret(), `month:${f.id}`);
        const html = await renderOrTextOnly(ctx, "monthAlerts.sendForForm.render", async () => {
          const { FollowNews } = await import("../src/emails/FollowNews");
          return FollowNews(monthMail(target, f.month, reached, asOf, prefsUrl));
        });
        const result = await deliverAlert(ctx, {
          email: f.email,
          kind: "month",
          ref: sendRef(f.id),
          subject,
          html,
          text: [
            ...target.news(f.month, reached, asOf),
            "",
            ...target.links(f.month).map(([label, path]) => `${label}: ${SITE_URL}${path}`),
            "",
            MONTH_ENDS,
            `All your email settings: ${prefsUrl}`,
            TEXT_LEGAL_LINE,
          ].join("\n"),
          listUnsubscribe: stop,
          summary: { title: target.what(f.month), line: subject, url: monthUrl(args.form, f.month), tone: "good" },
        });
        if (result.status === "failed") {
          log.error("filing month alert send failed", { error: result.error });
          await recordError(ctx, "action", "monthAlerts.sendForForm", new Error(`Resend: ${result.error}`));
          continue;
        }
        // Set before the record: if it throws, the claim stays, and once it lapses claimMonthSend finds this email in
        // the outbox and records it, instead of a later run sending it again.
        delivered = true;
        await ctx.runMutation(internal.monthAlerts.recordAnswered, { id: f.id, reached });
        sent++;
      } catch (error) {
        await recordError(ctx, "action", "monthAlerts.sendForForm", error);
      } finally {
        if (!delivered) {
          await ctx.runMutation(internal.monthAlerts.releaseMonthSend, { id: f.id }).catch((e: unknown) => {
            log.error("releasing a filing month send claim failed; it lapses on its own", { error: e });
          });
        }
      }
    }
    // A full page with progress made and the pool not spent: the rest go now, never waiting a day for the next load.
    if (full && sent > 0 && !spent) await ctx.scheduler.runAfter(0, internal.monthAlerts.sendForForm, { form: args.form });
    return sent;
  },
});
