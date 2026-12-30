/**
 * Following a USCIS receipt block by email (Nov 26 2026): someone who asked about a block in a group, or who reads
 * its page, hears when there's news about it, once each:
 *
 *   - "every": the block's last number has been checked (its card then counts every case);
 *   - "m25", "m50", "m75": the approved share of the form they follow passed a quarter, a half, three quarters;
 *   - "week:<Monday>": the first update of a Monday sums up the week (approvals, denials, evidence requests).
 *
 * The sign-up is double opt-in, exactly as an employer follow is (convex/employerAlerts.ts, whose guards this copies):
 * the unauthenticated POST writes an unconfirmed row and sends one email, and only the confirm page's POST makes it
 * live. The figures come from the server: after each USCIS sample load it posts every block's counts to
 * POST /block-update (convex/http.ts), and `recordUpdate` keeps the newest snapshot and the Monday's, and schedules
 * the sends.
 *
 * Confirmations draw from the case pools ("caseConfirm"), the alerts from "caseAlert", like employer follows: this
 * claims no new line in the ledger (convex/caseAlerts.ts). What the page already showed at the confirming click is
 * never news: the keys it had already earned are marked told then.
 *
 * A browser can follow a block too, with no email (convex/blockPushAlerts.ts): `recordUpdate` schedules its send
 * beside the emails, and it reads the same news (`dueKeys`, `blockNews`). So can a Telegram chat
 * (convex/telegramAlerts.ts).
 *
 * A live follow made out to the address an API account proved is told to that account's endpoints too, as
 * receipt_block.updated (convex/lib/alertWebhooks.ts): `recordUpdate` queues the news in the same transaction as the
 * counts, before the email's send runs, and keeps what the webhooks were told in `hookToldKeys`. A piece the email or
 * the webhooks already told isn't news to the other, so a new endpoint never hears old news; a confirming click starts
 * both over.
 */
import { askPass, noteLoad, notePass } from "./newsPasses";
import type { NewsPass } from "./lib/newsPasses";
import { v } from "convex/values";

import { internalAction, internalMutation, internalQuery, type ActionCtx, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { SEND_SPACING_MS } from "./lib/emailLimits";
import { recordConsentAtConfirm } from "./lib/policyConsentStore";
import { ownProvedAccount, startedReply, type SignUpReply } from "./lib/ownAddress";
import { SITE_URL, actionUrl } from "./lib/links";
import { oneClickUnsubscribeUrl, prefsLink } from "./lib/prefsLink";
import { makeUnsubscribeToken, verifyUnsubscribeToken } from "./lib/unsubscribeToken";
import { stopsReach } from "./lib/movedFrom";
import { recordError } from "./lib/errorRecording";
import { renderOrTextOnly } from "./lib/emailRender";
import { checkAndRecordRateLimit, checkRateLimit, recordRateLimitAttempt } from "./lib/rateLimit";
import { createLogger } from "./lib/logging";
import { CASE_ALERT_KEY, CONFIRMATION_COOLDOWN_MS, SUBSCRIBE_IP_LIMIT, noteRefusal, windowFor } from "./lib/alertBudgets";
import { claimHolds, deliverAlert, deliveredSince, type AlertItem } from "./lib/alertDelivery";
import { dropQueued } from "./lib/alertOutboxStore";
import { connectionThrottleReply } from "./lib/throttleReply";
import { admitConfirmation, queueConfirmation, replayArgs } from "./confirmationQueue";
import { MS_PER_HOUR, daysBetween, easternDay, formatWeekdayDay } from "./lib/time";
import { longDate } from "./lib/months";
import { isPlausibleEmail } from "./lib/emailShape";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import { APPROVAL_DAYS, approvalDaysFor, approvedInDays, type ApprovalDay, type StoredApprovals } from "./lib/blockApprovals";
import { DAILY_MOVES, DAILY_MOVES_PROMISE, FORM_RE, blockFollowName, isFollowable, type BlockCounts } from "./lib/blockUpdate";
import { formatInt } from "./lib/format";
import { TELEGRAM_ON, USCIS_PUSH_ON } from "../src/lib/alertChannels";
import { blockHasTelegram } from "./lib/telegramStore";
import { blockSize, isBlock } from "./lib/receiptBlocks";
import { ALERT_NEWS_IN_APP } from "./lib/receiptNotifications";
import { blockNewsKinds, hookAccountsByEmail } from "./lib/alertWebhooks";
import type { FollowNewsProps } from "../src/emails/FollowNews";
import { allLinks, receiptNextSteps } from "./lib/alertNextSteps";
import { enqueueEvent } from "./lib/webhookQueue";

const log = createLogger("BlockAlerts");

export const MAX_BLOCKS_PER_ADDRESS = 50;
/** Follows read for one block's send, at most. */
const FOLLOWS_PER_BLOCK = 2000;
const TOLD_CAP = 100;
const FOLLOW_UP_TRIES = 6;
const NEUTRAL_REPLY = "Check your inbox to confirm.";
export const MILESTONES = [25, 50, 75] as const;

const countsValidator = v.object({
  total: v.number(),
  approved: v.number(),
  denied: v.number(),
  rfe: v.number(),
  waiting: v.number(),
});

/** The approvals by day a load may carry, as stored (convex/lib/blockApprovals.ts StoredApprovals). */
export const approvalFields = { days: v.optional(v.array(v.number())), formDays: v.optional(v.record(v.string(), v.array(v.number()))) };

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

export function blockUrl(block: string, form?: string): string {
  if (block === DAILY_MOVES) return `${SITE_URL}/uscis-receipt-blocks#moved-title`;
  return `${SITE_URL}/uscis-receipt-blocks/${block}${form ? `#form=${form}` : ""}`;
}

/** The counts a follow reads: its form's, or every form's added up. */
export function countsFor(byForm: Record<string, BlockCounts>, form: string | undefined): BlockCounts | null {
  if (form) return byForm[form] ?? null;
  const all = Object.values(byForm);
  if (!all.length) return null;
  return all.reduce((a, c) => ({
    total: a.total + c.total,
    approved: a.approved + c.approved,
    denied: a.denied + c.denied,
    rfe: a.rfe + c.rfe,
    waiting: a.waiting + c.waiting,
  }));
}

const share = (c: BlockCounts) => (c.total > 0 ? (100 * c.approved) / c.total : 0);

/**
 * The news one follow has earned from a block's snapshot and hasn't been told: its keys, newest state only. A week's
 * summary is due on the Monday it was made for, and only when an earlier Monday's counts are there to compare with.
 */
/**
 * How a block's counts now compare with the week's starting point. "same": every count matches, so no case in it was
 * checked again and there's nothing to tell. "grew": many more cases were read than at the starting point, so a rise
 * in approvals is mostly first readings of cases already decided (Nov 30 2026: IOE09362's I-485s went from 190 checked
 * to 13,344, and the email said "5,176 more approved"). "moved": the same cases at both points, so the differences are
 * what changed.
 */
export function weekChange(base: BlockCounts | null, now: BlockCounts | null): "none" | "same" | "grew" | "moved" {
  if (!base || !now) return "none";
  const keys = ["total", "approved", "denied", "rfe", "waiting"] as const;
  if (keys.every((k) => now[k] === base[k])) return "same";
  return Math.abs(now.total - base.total) > Math.max(5, Math.round(now.total * 0.005)) ? "grew" : "moved";
}

export function dueKeys(
  snap: { every: boolean; byForm: Record<string, BlockCounts>; summaryOf?: string; summaryFrom?: string; summaryByForm?: Record<string, BlockCounts> },
  form: string | undefined,
  told: readonly string[],
  monday: string | null,
): string[] {
  const has = new Set(told);
  const key = form ?? "all";
  const now = countsFor(snap.byForm, form);
  const out: string[] = [];
  if (snap.every && !has.has("every")) out.push("every");
  if (now && now.total > 0) {
    for (const m of MILESTONES) if (share(now) >= m && !has.has(`m${m}:${key}`)) out.push(`m${m}:${key}`);
  }
  const change = snap.summaryByForm ? weekChange(countsFor(snap.summaryByForm, form), now) : "none";
  if (monday && snap.summaryOf === monday && (change === "grew" || change === "moved") && !has.has(`week:${monday}`)) {
    out.push(`week:${monday}`);
  }
  return out;
}

/**
 * What a follow has been told, kept within TOLD_CAP: every lasting piece ("every", a milestone) whatever its age, and
 * the newest dated ones ("week:", "day:") in the room left. Cutting the oldest of everything dropped "every" and the
 * first milestones once two years of weekly summaries piled up, and the next load told them again.
 */
export function keepTold(keys: readonly string[]): string[] {
  const all = [...new Set(keys)];
  const dated = (k: string) => k.startsWith("week:") || k.startsWith("day:");
  const lasting = all.filter((k) => !dated(k));
  const room = Math.max(0, TOLD_CAP - lasting.length);
  const recent = room > 0 ? all.filter(dated).slice(-room) : [];
  return [...lasting, ...recent];
}

/** Everything a follow has already earned, marked told at its confirming click: what the page showed isn't news. */
export function earnedKeys(snap: { every: boolean; byForm: Record<string, BlockCounts> } | null, form: string | undefined): string[] {
  if (!snap) return [];
  return dueKeys(snap, form, [], null);
}

/** What a block's news reads from its snapshot. */
export type BlockNewsSnapshot = {
  byForm: Record<string, BlockCounts>;
  summaryOf?: string;
  summaryFrom?: string;
  summaryByForm?: Record<string, BlockCounts>;
} & Partial<StoredApprovals>;

/** The count beside the share in an email: none when there were none. */
function approvedCountLine(days: readonly ApprovalDay[], asOf: string): string | null {
  const n = approvedInDays(days, asOf);
  return n > 0 ? `${formatInt(n)} approved in the last ${APPROVAL_DAYS} days.` : null;
}

/**
 * The news's lines and its subject, in plain words. `approvalsLine` words the approvals by day beside the share, when the
 * snapshot holds them for the followed form.
 */
export function blockNews(
  block: string,
  form: string | undefined,
  keys: readonly string[],
  snap: BlockNewsSnapshot,
  approvalsLine: (days: readonly ApprovalDay[], asOf: string) => string | null = approvedCountLine,
): { subject: string; lines: string[] } {
  const now = countsFor(snap.byForm, form);
  const cases = form ? `${form} cases` : "cases";
  const lines: string[] = [];
  let subject = `${block}: news about the block you follow`;
  const n = (x: number) => x.toLocaleString("en-US");
  const pct = (c: BlockCounts) => `${Math.round(share(c))}%`;
  const days = snap.asOf ? approvalDaysFor({ asOf: snap.asOf, days: snap.days, formDays: snap.formDays }, form) : null;
  const approvals = days && snap.asOf ? approvalsLine(days, snap.asOf) : null;
  if (keys.includes("every") && now) {
    subject = `${block}: every number checked`;
    lines.push(`All ${n(blockSize(block))} receipt numbers in ${block} have now been checked: ${n(now.total)} ${cases}, ${pct(now)} approved.`);
  }
  const top = [...keys].filter((k) => /^m\d/.test(k)).sort((a, b) => Number(a.slice(1).split(":")[0]) - Number(b.slice(1).split(":")[0])).pop();
  if (top && now) {
    const m = top.slice(1).split(":")[0];
    if (!keys.includes("every")) subject = `${block} passed ${m}% approved`;
    lines.push(`${pct(now)} of the block's ${cases} are approved now (${n(now.approved)} of ${n(now.total)}), past ${m}%.`);
    if (approvals) lines.push(approvals);
  }
  const week = keys.find((k) => k.startsWith("week:"));
  const base = week && snap.summaryByForm ? countsFor(snap.summaryByForm, form) : null;
  if (week && now && base) {
    const more = Math.max(0, now.approved - base.approved);
    // "This week" only when the counts compared are a week apart; a missed Monday says the day it counts from.
    const span =
      snap.summaryFrom && snap.summaryOf && daysBetween(snap.summaryFrom, snap.summaryOf) === 7
        ? "this week"
        : `since ${longDate(snap.summaryFrom) ?? "the last summary"}`;
    const Span = `${span.charAt(0).toUpperCase()}${span.slice(1)}`;
    if (weekChange(base, now) === "grew") {
      if (!keys.includes("every") && !top) subject = `${block} ${span}: ${n(now.total)} ${cases} checked, ${pct(now)} approved`;
      lines.push(
        `${Span}, we've checked ${n(Math.max(0, now.total - base.total))} more of the block's ${cases}, ${n(now.total)} in all: ` +
          `${pct(now)} approved, ${n(now.denied)} denied, ${n(now.rfe)} evidence requests open, ${n(now.waiting)} still waiting. ` +
          "These are first readings of where the block stands, so they don't say how many cases moved.",
      );
      if (!top && approvals) lines.push(approvals);
      return { subject: subject.slice(0, 78), lines };
    }
    if (!keys.includes("every") && !top) subject = `${block} ${span}: ${n(more)} more approved`;
    lines.push(
      `${span.charAt(0).toUpperCase()}${span.slice(1)}: ${n(more)} more approved, ${n(Math.max(0, now.denied - base.denied))} more denied, ${n(now.rfe)} evidence requests open, ${n(now.waiting)} still waiting.`,
    );
    if (!top && approvals) lines.push(approvals);
  }
  return { subject: subject.slice(0, 78), lines };
}

/**
 * The next things to read for the form a reader follows: their own receipt, then what a receipt still waiting on that
 * form is told (`receiptNextSteps`, one list for both emails). Never back to PERM for someone past it.
 */
export function nextSteps(form: string | undefined): { label: string; href: string }[] {
  const own = { label: "Watch your own receipt number", href: `${SITE_URL}/uscis-case-status` };
  const waiting = allLinks(receiptNextSteps([{ form: form ?? null, tone: "neutral", isFinal: false }]));
  return [own, ...waiting.map((l) => ({ label: l.text, href: l.href }))];
}

/** A block's news as its email's HTML part: the lines of the text, with where the block stands drawn beside them. */
export function blockMail(block: string, form: string | undefined, news: { subject: string; lines: string[] }, byForm: Record<string, BlockCounts>, stop: string, prefsUrl: string): FollowNewsProps {
  const now = countsFor(byForm, form);
  const bar = (n: number, words: string, fill: "good" | "bad" | "hold" | "waiting") => ({ label: `${formatInt(n)} ${words}`, share: (100 * n) / now!.total, fill });
  return {
    preview: news.lines[0] ?? news.subject,
    title: news.subject,
    line: `A USCIS receipt block you follow${form ? `, its ${form} cases` : ""}`,
    lines: news.lines,
    ...(now && now.total > 0
      ? {
          bars: {
            title: `Its ${formatInt(now.total)} ${form ? `${form} cases` : "cases"} checked`,
            rows: [bar(now.approved, "approved", "good"), bar(now.denied, "denied", "bad"), bar(now.rfe, "with an evidence request open", "hold"), bar(now.waiting, "still waiting", "waiting")].filter((r) => r.share > 0),
          },
        }
      : {}),
    button: { href: blockUrl(block, form), label: "See every case in the block" },
    next: nextSteps(form),
    why: `You follow ${block} on PERM Tracker.`,
    stops: [{ href: stop, label: `Stop following ${block}` }],
    prefsUrl,
  };
}

/** The daily email's sentences, one for the text part and the HTML part. */
const dayMovesLines = (on: string, moves: { total: number; blocks: number }) => [
  `The USCIS receipt blocks where PERM Tracker's sample found the most new statuses on ${on}. USCIS may have made each change a few days before.`,
  `That day it found a new status on ${formatInt(moves.total)} cases, in ${formatInt(moves.blocks)} blocks.`,
];

/** The daily email's HTML part. */
export function dayMovesMail(on: string, moves: { total: number; blocks: number; top: { block: string; moves: number; approved: number; denied: number }[] }, stop: string, prefsUrl: string): FollowNewsProps {
  const lines = dayMovesLines(on, moves);
  const most = Math.max(1, ...moves.top.map((t) => t.moves));
  return {
    preview: lines[1]!,
    title: `${formatInt(moves.total)} USCIS cases got a new status`,
    line: `Found on ${on}`,
    lines,
    bars: { title: "The blocks with the most", rows: moves.top.map((t) => ({ label: dayMovesLine(t), share: (100 * t.moves) / most, fill: "count" as const })) },
    button: { href: blockUrl(DAILY_MOVES), label: "See every block" },
    next: nextSteps(undefined),
    why: "You asked for a daily email of the USCIS receipt blocks that moved.",
    stops: [{ href: stop, label: "Stop this daily email" }],
    prefsUrl,
  };
}

// ============================================================================
// Sign up
// ============================================================================

export const subscribe = internalMutation({
  args: {
    email: v.string(),
    block: v.string(),
    form: v.optional(v.string()),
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
    if (!isFollowable(args.block)) return { ok: false, message: "That isn't a receipt block." };
    const form = args.block !== DAILY_MOVES && args.form && FORM_RE.test(args.form) ? args.form : undefined;

    const ip = args.ip?.trim();
    if (ip && ip !== "unknown" && !args.fromQueue) {
      const perIp = await checkAndRecordRateLimit(ctx, ip, "block_subscribe_ip", SUBSCRIBE_IP_LIMIT);
      if (!perIp.allowed) return { ok: false, message: connectionThrottleReply(perIp.resetInMs), throttled: true };
    }
    const existing = await ctx.db
      .query("blockAlerts")
      .withIndex("by_email_block", (q) => q.eq("email", email).eq("block", args.block))
      .first();
    const forThisAddress = await ctx.db
      .query("blockAlerts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .take(MAX_BLOCKS_PER_ADDRESS + 1);
    const now = Date.now();
    // The owner of the inbox, signed in: staged and confirmed here, this follow alone.
    if (await ownProvedAccount(ctx, email, args.accountUserId)) {
      if (!existing && forThisAddress.length >= MAX_BLOCKS_PER_ADDRESS) {
        return { ok: false, message: `One address can follow ${MAX_BLOCKS_PER_ADDRESS} blocks, and yours already does. Stop one to follow this.` };
      }
      const id = existing?._id ?? (await ctx.db.insert("blockAlerts", { email, block: args.block, createdAt: now, source: args.source }));
      await ctx.db.patch(id, { pendingBlock: args.block, pendingForm: form });
      await confirmRows(ctx, [(await ctx.db.get(id)) as Doc<"blockAlerts">]);
      return startedReply(`We'll email ${email} about ${blockFollowName(args.block)}.`);
    }
    const lastSent = forThisAddress.reduce((a, r) => Math.max(a, r.lastConfirmationSentAt ?? 0), 0);
    if (lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS) {
      const followed = existing !== null && existing.pendingBlock === undefined && existing.confirmedAt !== undefined && existing.unsubscribedAt === undefined;
      const sameAsk = existing !== null && (existing.pendingBlock !== undefined ? existing.pendingForm : existing.form) === form;
      const nothingNew = existing !== null && sameAsk && (followed || existing.pendingBlock !== undefined);
      const room = existing !== null || forThisAddress.length < MAX_BLOCKS_PER_ADDRESS;
      if (!nothingNew && room) {
        const scheduled = forThisAddress.some((r) => r.confirmationOwed === true);
        const staged = { pendingBlock: args.block, pendingForm: form, confirmationOwed: true };
        if (existing) await ctx.db.patch(existing._id, staged);
        else await ctx.db.insert("blockAlerts", { email, block: args.block, createdAt: now, source: args.source, ...staged });
        if (!scheduled) await ctx.scheduler.runAt(lastSent + CONFIRMATION_COOLDOWN_MS, internal.blockAlerts.followUpConfirmation, { email });
      }
      return { ok: true, message: NEUTRAL_REPLY };
    }
    if (!existing && forThisAddress.length >= MAX_BLOCKS_PER_ADDRESS) return { ok: true, message: NEUTRAL_REPLY };

    // Charged BEFORE the write, so a full pool leaves no stamp for a retry to trip over (convex/caseAlerts.ts).
    if (!args.fromQueue) {
      const budget = await admitConfirmation(ctx, "caseConfirm");
      if (!budget.allowed) {
        log.warn("confirmation can't send now (its pool or the day's count); queueing");
        return queueConfirmation(ctx, { kind: "block", pool: "caseConfirm", email, args: replayArgs(args), resetInMs: budget.resetInMs });
      }
    }
    if (existing) {
      await ctx.db.patch(existing._id, { pendingBlock: args.block, pendingForm: form, lastConfirmationSentAt: now });
    } else {
      await ctx.db.insert("blockAlerts", {
        email,
        block: args.block,
        form,
        pendingBlock: args.block,
        pendingForm: form,
        createdAt: now,
        source: args.source,
        lastConfirmationSentAt: now,
      });
    }
    await ctx.scheduler.runAfter(0, internal.blockAlerts.sendConfirmation, { email, block: args.block, form });
    return { ok: true, message: NEUTRAL_REPLY };
  },
});

/** One confirmation for every block an address asked to follow inside another confirmation's ten minutes. */
export const followUpConfirmation = internalMutation({
  args: { email: v.string(), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("blockAlerts").withIndex("by_email", (q) => q.eq("email", args.email)).take(MAX_BLOCKS_PER_ADDRESS);
    const owed = rows.filter((r) => r.confirmationOwed === true);
    const waiting = owed.filter((r) => r.pendingBlock !== undefined);
    for (const r of owed) if (r.pendingBlock === undefined) await ctx.db.patch(r._id, { confirmationOwed: undefined });
    if (waiting.length === 0) return null;
    const now = Date.now();
    const attempt = args.attempt ?? 0;
    const lastSent = rows.reduce((a, r) => Math.max(a, r.lastConfirmationSentAt ?? 0), 0);
    const inCooldown = lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS;
    const budget = inCooldown ? null : await admitConfirmation(ctx, "caseConfirm");
    if (inCooldown || !budget?.allowed) {
      if (attempt + 1 >= FOLLOW_UP_TRIES) {
        for (const r of waiting) await ctx.db.patch(r._id, { confirmationOwed: undefined });
        log.error("a follow-up confirmation gave up; the follows stay staged for a later click or sign-up", { blocks: waiting.length });
        return null;
      }
      const at = inCooldown ? lastSent + CONFIRMATION_COOLDOWN_MS : now + Math.min(budget?.resetInMs ?? MS_PER_HOUR, MS_PER_HOUR);
      await ctx.scheduler.runAt(at, internal.blockAlerts.followUpConfirmation, { email: args.email, attempt: attempt + 1 });
      return null;
    }
    for (const r of waiting) await ctx.db.patch(r._id, { confirmationOwed: undefined, lastConfirmationSentAt: now });
    const [first, ...rest] = [...waiting].sort((a, b) => (a.pendingBlock as string).localeCompare(b.pendingBlock as string));
    await ctx.scheduler.runAfter(0, internal.blockAlerts.sendConfirmation, {
      email: args.email,
      block: first!.pendingBlock as string,
      form: first!.pendingForm,
      also: rest.map((r) => r.pendingBlock as string),
    });
    return null;
  },
});

export const clearConfirmationCooldown = internalMutation({
  args: { email: v.string(), block: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("blockAlerts")
      .withIndex("by_email_block", (q) => q.eq("email", args.email).eq("block", args.block))
      .first();
    if (row) await ctx.db.patch(row._id, { lastConfirmationSentAt: undefined });
    return null;
  },
});

export const sendConfirmation = internalAction({
  args: { email: v.string(), block: v.string(), form: v.optional(v.string()), also: v.optional(v.array(v.string())) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const also = args.also ?? [];
    const freeNamed = async () => {
      for (const block of [args.block, ...also]) await ctx.runMutation(internal.blockAlerts.clearConfirmationCooldown, { email: args.email, block });
    };
    try {
      const token = await makeUnsubscribeToken(args.email, unsubscribeSecret(), "block-confirm");
      const confirmUrl = actionUrl("/block-alert/confirm", token);
      const what = args.form ? `its ${args.form} cases` : "its cases";
      const daily = args.block === DAILY_MOVES;
      const html = await renderOrTextOnly(ctx, "blockAlerts.sendConfirmation.render", async () => {
        const { BlockFollowConfirm } = await import("../src/emails/BlockFollowConfirm");
        return BlockFollowConfirm({
          block: daily ? null : args.block,
          what,
          dailyPromise: DAILY_MOVES_PROMISE,
          also: also.map(blockFollowName),
          confirmUrl,
        });
      });
      const result = await sendOrQueue(ctx, "block-confirmation", getResend(), {
        from: FROM_EMAIL,
        to: args.email,
        subject: daily ? "Confirm: a daily email of the USCIS receipt blocks that moved" : `Confirm: follow block ${args.block} on PERM Tracker`,
        html,
        text: [
          ...(daily
            ? [`You asked PERM Tracker to email you ${DAILY_MOVES_PROMISE}.`]
            : [
                `You asked to follow USCIS receipt block ${args.block} on PERM Tracker (${what}).`,
                "",
                "We'll email you when every number in the block has been checked, when the share approved passes a quarter, a half and three quarters, and once a week with what moved.",
              ]),
          "",
          ...(also.length > 0 ? [`The same click also confirms your follow of: ${also.map(blockFollowName).join(", ")}`, ""] : []),
          "Confirm here:",
          confirmUrl,
          "",
          "If you didn't ask for this, ignore this message. We'll send one reminder tomorrow, and nothing after that.",
          "",
          "PERM Tracker",
          blockUrl(args.block, args.form),
          TEXT_LEGAL_LINE,
        ].join("\n"),
      });
      if (result.error) {
        await recordError(ctx, "action", "blockAlerts.sendConfirmation", new Error(`Resend: ${result.error.name}: ${result.error.message}`));
        await freeNamed();
      }
    } catch (error) {
      await recordError(ctx, "action", "blockAlerts.sendConfirmation", error);
      await freeNamed();
    }
    return null;
  },
});

// ============================================================================
// Confirm / stop
// ============================================================================

async function rowsForToken(ctx: MutationCtx, token: string, purpose: "block-confirm" | "block-unsubscribe"): Promise<Doc<"blockAlerts">[]> {
  const email = await verifyUnsubscribeToken(token, unsubscribeSecret(), purpose);
  if (!email) return [];
  const rows: Doc<"blockAlerts">[] = [];
  // A stop reaches where the account's mail went, for the week after its email changed. A confirm never does.
  for (const at of purpose.endsWith("-unsubscribe") ? await stopsReach(ctx, email) : [email]) {
    rows.push(...(await ctx.db.query("blockAlerts").withIndex("by_email", (q) => q.eq("email", at)).take(MAX_BLOCKS_PER_ADDRESS)));
  }
  return rows;
}

/** Confirm what's staged on these rows: what a click does, and what an account's own proved request does at once. */
async function confirmRows(ctx: MutationCtx, all: Doc<"blockAlerts">[]) {
  const confirmed: string[] = [];
  const active: string[] = [];
  const now = Date.now();
  for (const row of all) {
    if (row.pendingBlock === undefined) {
      if (row.confirmedAt !== undefined && row.unsubscribedAt === undefined) active.push(row.block);
      continue;
    }
    const snap = await ctx.db.query("blockSnapshots").withIndex("by_block", (q) => q.eq("block", row.pendingBlock as string)).first();
    await ctx.db.patch(row._id, {
      confirmedAt: row.confirmedAt ?? now,
      block: row.pendingBlock,
      form: row.pendingForm,
      pendingBlock: undefined,
      pendingForm: undefined,
      confirmationOwed: undefined,
      unsubscribedAt: undefined,
      followingFrom: easternDay(now),
      toldKeys: earnedKeys(snap, row.pendingForm),
      hookToldKeys: undefined,
    });
    await recordConsentAtConfirm(ctx, row.email);
    confirmed.push(row.pendingBlock as string);
  }
  return { confirmed, active };
}

export const confirmByToken = internalMutation({
  args: { token: v.string() },
  returns: v.union(v.object({ email: v.string(), blocks: v.array(v.string()), already: v.optional(v.boolean()) }), v.null()),
  handler: async (ctx, args) => {
    const all = await rowsForToken(ctx, args.token, "block-confirm");
    const { confirmed, active } = await confirmRows(ctx, all);
    if (confirmed.length === 0) return active.length > 0 ? { email: all[0]!.email, blocks: active, already: true } : null;
    return { email: all[0]!.email, blocks: confirmed };
  },
});

/** What a confirm link would make live, for the page that asks before it acts. Reads only. */
export const pendingForToken = internalQuery({
  args: { token: v.string() },
  returns: v.array(v.string()),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "block-confirm");
    if (!email) return [];
    const rows = await ctx.db.query("blockAlerts").withIndex("by_email", (q) => q.eq("email", email)).take(MAX_BLOCKS_PER_ADDRESS);
    return rows.filter((r) => r.pendingBlock !== undefined).map((r) => r.pendingBlock as string);
  },
});

export const unsubscribeByToken = internalMutation({
  args: { token: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const all = await rowsForToken(ctx, args.token, "block-unsubscribe");
    if (all.length === 0) return false;
    const now = Date.now();
    for (const row of all) {
      if (row.unsubscribedAt !== undefined && row.pendingBlock === undefined) continue;
      await ctx.db.patch(row._id, { unsubscribedAt: now, pendingBlock: undefined, pendingForm: undefined, confirmationOwed: undefined });
    }
    for (const email of new Set(all.map((r) => r.email))) await dropQueued(ctx, email, "block");
    return true;
  },
});

// ============================================================================
// The server's counts, and the sends they set off
// ============================================================================

// Confirmed and not stopped. A new ask staged on the row (pendingBlock, which anyone who types the address can make)
// waits for its own confirmation beside the live follow and never pauses it: the follow keeps its confirmed block and form.
const isLive = (r: Doc<"blockAlerts">) => r.confirmedAt !== undefined && r.unsubscribedAt === undefined;

type Snapshot = BlockNewsSnapshot & { every: boolean };

/**
 * One block's news to the webhooks of each API account whose proved address follows it live (`hooks`, by address):
 * what neither the email nor the webhooks told yet, as one event per follow, recorded told for the webhooks at once.
 */
async function tellBlockHooks(
  ctx: MutationCtx,
  hooks: Map<string, string[]>,
  block: string,
  snap: Snapshot,
  rows: Doc<"blockAlerts">[],
  monday: string | null,
): Promise<void> {
  const now = Date.now();
  for (const f of rows) {
    const accounts = isLive(f) ? hooks.get(f.email) : undefined;
    if (!accounts) continue;
    const keys = dueKeys(snap, f.form, [...(f.toldKeys ?? []), ...(f.hookToldKeys ?? [])], monday);
    if (keys.length === 0) continue;
    await ctx.db.patch(f._id, { hookToldKeys: keepTold([...(f.hookToldKeys ?? []), ...keys]) });
    const news = blockNews(block, f.form, keys, snap);
    for (const account of accounts) {
      await enqueueEvent(ctx, {
        type: "receipt_block.updated",
        key: `block:${account}:${f._id}:${keys.join(",")}`,
        account,
        data: {
          block,
          form: f.form ?? null,
          news: blockNewsKinds(keys),
          headline: news.subject,
          lines: news.lines,
          counts: countsFor(snap.byForm, f.form),
          observedOn: easternDay(now),
          url: blockUrl(block, f.form),
        },
      });
    }
  }
}

/**
 * Every block's counts after a USCIS sample load (POST /block-update): the newest kept, and a send scheduled for each
 * block someone follows. The week's starting point (`weekOf`, `weekByForm`) is the first load of a Monday, or the first
 * load ever. On a Monday's first load the summary compares with the starting point saved BEFORE it (`summaryFrom`,
 * `summaryByForm`), and only then does that load become the next week's: overwriting first compared a Monday with the
 * load a few hours before it.
 */
export const recordUpdate = internalMutation({
  args: {
    asOf: v.string(),
    blocks: v.array(
      v.object({
        block: v.string(),
        every: v.boolean(),
        checked: v.number(),
        byForm: v.record(v.string(), countsValidator),
        ...approvalFields,
      }),
    ),
  },
  returns: v.object({ stored: v.number(), scheduled: v.number() }),
  handler: async (ctx, args) => {
    const today = easternDay(Date.now());
    const monday = new Date(`${today}T12:00:00Z`).getUTCDay() === 1 ? today : null;
    let stored = 0;
    let scheduled = 0;
    /** The API accounts whose endpoints hear of block news, by their proved address: read at the first followed block. */
    let hooks: Map<string, string[]> | null = null;
    const asked = new Set<NewsPass>();
    await noteLoad(ctx);
    for (const b of args.blocks) {
      if (!isBlock(b.block)) continue;
      const snap = await ctx.db.query("blockSnapshots").withIndex("by_block", (q) => q.eq("block", b.block)).first();
      const kept = {
        weekOf: snap?.weekOf,
        weekByForm: snap?.weekByForm,
        summaryOf: snap?.summaryOf,
        summaryFrom: snap?.summaryFrom,
        summaryByForm: snap?.summaryByForm,
      };
      const week = !snap?.weekOf || !snap.weekByForm
        ? { ...kept, weekOf: today, weekByForm: b.byForm }
        : monday && snap.weekOf !== monday
          ? { weekOf: monday, weekByForm: b.byForm, summaryOf: monday, summaryFrom: snap.weekOf, summaryByForm: snap.weekByForm }
          : kept;
      // A load that sends no days clears the last one's.
      const row = { block: b.block, asOf: args.asOf, every: b.every, checked: b.checked, byForm: b.byForm, days: b.days, formDays: b.formDays, ...week };
      if (snap) await ctx.db.patch(snap._id, row);
      else await ctx.db.insert("blockSnapshots", row);
      stored++;
      const rows = await ctx.db.query("blockAlerts").withIndex("by_block", (q) => q.eq("block", b.block)).take(FOLLOWS_PER_BLOCK);
      if (rows.some(isLive)) {
        await ctx.scheduler.runAfter(scheduled * SEND_SPACING_MS, internal.blockAlerts.sendForBlock, { block: b.block, monday: monday ?? undefined });
        asked.add("email");
        scheduled++;
        // The same news to API webhooks, here, before the email's send can mark it told (convex/lib/alertWebhooks.ts).
        hooks ??= await hookAccountsByEmail(ctx, "receipt_block.updated");
        if (hooks.size > 0) await tellBlockHooks(ctx, hooks, b.block, row, rows, monday);
      }
      // Browsers following the block hear the same news (convex/blockPushAlerts.ts).
      if (USCIS_PUSH_ON) {
        const browser = await ctx.db
          .query("blockPushAlerts")
          .withIndex("by_block_closed", (q) => q.eq("block", b.block).eq("closedAt", undefined))
          .first();
        if (browser) {
          await ctx.scheduler.runAfter(0, internal.alertPushSend.sendForBlock, { block: b.block, monday: monday ?? undefined });
          asked.add("push");
        }
      }
      // And Telegram chats following it (convex/telegramAlerts.ts).
      if (TELEGRAM_ON && (await blockHasTelegram(ctx, b.block))) {
        await ctx.scheduler.runAfter(0, internal.telegramSend.sendForBlock, { block: b.block, monday: monday ?? undefined });
        asked.add("telegram");
      }
    }
    for (const pass of asked) await askPass(ctx, pass);
    return { stored, scheduled };
  },
});

export const followsForBlock = internalQuery({
  args: { block: v.string() },
  returns: v.object({
    snap: v.union(
      v.null(),
      v.object({
        every: v.boolean(),
        byForm: v.record(v.string(), countsValidator),
        summaryOf: v.optional(v.string()),
        summaryFrom: v.optional(v.string()),
        summaryByForm: v.optional(v.record(v.string(), countsValidator)),
        asOf: v.string(),
        ...approvalFields,
      }),
    ),
    follows: v.array(v.object({ id: v.id("blockAlerts"), email: v.string(), form: v.optional(v.string()), told: v.array(v.string()) })),
  }),
  handler: async (ctx, args) => {
    const s = await ctx.db.query("blockSnapshots").withIndex("by_block", (q) => q.eq("block", args.block)).first();
    const rows = await ctx.db.query("blockAlerts").withIndex("by_block", (q) => q.eq("block", args.block)).take(FOLLOWS_PER_BLOCK);
    return {
      snap: s
        ? { every: s.every, byForm: s.byForm, summaryOf: s.summaryOf, summaryFrom: s.summaryFrom, summaryByForm: s.summaryByForm, asOf: s.asOf, days: s.days, formDays: s.formDays }
        : null,
      follows: rows.filter(isLive).map((r) => ({ id: r._id, email: r.email, form: r.form, told: r.toldKeys ?? [] })),
    };
  },
});

export const claimAlertBudget = internalMutation({
  args: { want: v.number() },
  returns: v.number(),
  handler: async (ctx, args) => {
    if (args.want <= 0) return 0;
    const state = await checkRateLimit(ctx, "all", CASE_ALERT_KEY, windowFor("caseAlert"));
    if (!state.allowed) {
      await noteRefusal(ctx, "caseAlert", args.want);
      return 0;
    }
    const granted = Math.min(args.want, state.remaining + 1);
    await noteRefusal(ctx, "caseAlert", args.want - granted);
    for (let i = 0; i < granted; i++) await recordRateLimitAttempt(ctx, "all", CASE_ALERT_KEY);
    return granted;
  },
});

export const recordTold = internalMutation({
  args: {
    id: v.id("blockAlerts"),
    keys: v.array(v.string()),
    /** The email's subject and first line: the same news in the signed-in app's notifications. */
    title: v.optional(v.string()),
    line: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) return null;
    const told = keepTold([...(row.toldKeys ?? []), ...args.keys]);
    // The send's claim is spent with the record (patching undefined deletes the fields).
    await ctx.db.patch(args.id, {
      toldKeys: told,
      lastAlertSentAt: Date.now(),
      alertCount: (row.alertCount ?? 0) + 1,
      sendingKeys: undefined,
      sendingAt: undefined,
    });
    // Scheduled, never inline: its case lookup runs in its own transaction, so it can't undo the told record.
    if (args.title && ALERT_NEWS_IN_APP) {
      await ctx.scheduler.runAfter(0, internal.caseReceipts.noticeBlockNews, {
        email: row.email,
        block: row.block,
        title: args.title,
        message: args.line ?? args.title,
      });
    }
    return null;
  },
});

/** The ref an alert about these keys goes out under: the outbox row a lapsed claim is looked up by. */
function sendRef(id: string, keys: readonly string[]): `block:${string}` {
  return `block:${id}:${keys.join(",")}`;
}

/**
 * Claim the news one follow is about to be emailed, before anything is rendered: the keys of `keys` it hasn't been
 * told. Two runs for one block (two loads close together, a day posted again) read the same follows; without a claim
 * each emails the same news. Mutations are serialised per document, so exactly one claim wins. Empty when the follow
 * isn't live, was told all of it, or another run holds a fresh claim.
 *
 * A claim older than SEND_CLAIM_MS is a run that died. If its email reached the outbox (`deliveredSince`), only the
 * record was lost: its keys are recorded as told here and never sent again. Otherwise this claim takes the row over.
 */
export const claimBlockSend = internalMutation({
  args: { id: v.id("blockAlerts"), keys: v.array(v.string()) },
  returns: v.array(v.string()),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || !isLive(row)) return [];
    const now = Date.now();
    let told = row.toldKeys ?? [];
    if (row.sendingAt !== undefined) {
      if (claimHolds(row.sendingAt, now)) return [];
      const was = row.sendingKeys ?? [];
      if (was.length > 0 && (await deliveredSince(ctx, sendRef(row._id, was), row.sendingAt))) {
        told = keepTold([...told, ...was]);
        await ctx.db.patch(row._id, { toldKeys: told, lastAlertSentAt: now, alertCount: (row.alertCount ?? 0) + 1 });
      }
    }
    const fresh = args.keys.filter((k) => !told.includes(k));
    if (fresh.length === 0) {
      if (row.sendingAt !== undefined) await ctx.db.patch(row._id, { sendingKeys: undefined, sendingAt: undefined });
      return [];
    }
    await ctx.db.patch(row._id, { sendingKeys: fresh, sendingAt: now });
    return fresh;
  },
});

/** A claimed send that didn't go out: the news is owed again, free for the next run. */
export const releaseBlockSend = internalMutation({
  args: { id: v.id("blockAlerts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.sendingAt === undefined) return null;
    await ctx.db.patch(row._id, { sendingKeys: undefined, sendingAt: undefined });
    return null;
  },
});

/**
 * One follow's claimed email, through `deliverAlert`, with what happens after it said once for both sends below: the
 * budget's unit charged first, a failure recorded where the owner reads it and the claim freed so the next run sends
 * it, a delivery recorded as told. Returns "sent", "failed", or "spent" when the day's pool is out (the claim freed).
 */
async function sendClaimed(
  ctx: ActionCtx,
  id: Id<"blockAlerts">,
  keys: string[],
  where: string,
  build: () => Promise<{ item: Omit<AlertItem, "ref" | "kind">; title?: string; line?: string }>,
): Promise<"sent" | "failed" | "spent"> {
  const granted = await ctx.runMutation(internal.blockAlerts.claimAlertBudget, { want: 1 });
  if (granted < 1) {
    await ctx.runMutation(internal.blockAlerts.releaseBlockSend, { id });
    return "spent";
  }
  let delivered = false;
  try {
    const { item, title, line } = await build();
    const result = await deliverAlert(ctx, { ...item, kind: "block", ref: sendRef(id, keys) });
    if (result.status === "failed") {
      log.error("block alert send failed", { error: result.error });
      await recordError(ctx, "action", where, new Error(`Resend: ${result.error}`));
      return "failed";
    }
    // Set before the record: if recordTold throws, the claim stays, and once it lapses claimBlockSend finds this email
    // in the outbox and records it, instead of a later run sending it again.
    delivered = true;
    await ctx.runMutation(internal.blockAlerts.recordTold, { id, keys, ...(title ? { title, line } : {}) });
    return "sent";
  } catch (error) {
    await recordError(ctx, "action", where, error);
    return "failed";
  } finally {
    if (!delivered) {
      await ctx.runMutation(internal.blockAlerts.releaseBlockSend, { id }).catch((e: unknown) => {
        log.error("releasing a block send claim failed; it lapses on its own", { error: e });
      });
    }
  }
}

/** Each follow of one block: the news it has earned and not been told, in one email, claimed and budgeted first. */
export const sendForBlock = internalAction({
  args: { block: v.string(), monday: v.optional(v.string()) },
  returns: v.number(),
  handler: async (ctx, args) => {
    const { snap, follows } = await ctx.runQuery(internal.blockAlerts.followsForBlock, { block: args.block });
    if (!snap) {
      await notePass(ctx, "email");
      return 0;
    }
    let sent = 0;
    for (const f of follows) {
      const due = dueKeys(snap, f.form, f.told, args.monday ?? null);
      if (due.length === 0) continue;
      // Another run is sending this follow's news, or already has.
      const keys = await ctx.runMutation(internal.blockAlerts.claimBlockSend, { id: f.id, keys: due });
      if (keys.length === 0) continue;
      const outcome = await sendClaimed(ctx, f.id, keys, "blockAlerts.sendForBlock", async () => {
        const news = blockNews(args.block, f.form, keys, snap);
        // This one follow's stop, as the line says (the block stop link turns off every block of the address).
        const stop = oneClickUnsubscribeUrl(await makeUnsubscribeToken(f.email, unsubscribeSecret(), "prefs"), "block", f.id);
        const prefsUrl = await prefsLink(f.email, unsubscribeSecret(), `block:${f.id}`);
        const mail = blockMail(args.block, f.form, news, snap.byForm, stop, prefsUrl);
        const html = await renderOrTextOnly(ctx, "blockAlerts.sendForBlock.render", async () => {
          const { FollowNews } = await import("../src/emails/FollowNews");
          return FollowNews(mail);
        });
        return {
          title: news.subject,
          line: news.lines[0],
          item: {
            email: f.email,
            subject: news.subject,
            html,
            text: [
              `${args.block}, a USCIS receipt block you follow on PERM Tracker:`,
              "",
              ...news.lines,
              ...(mail.bars ? [`${mail.bars.title}: ${mail.bars.rows.map((r) => r.label).join(", ")}.`] : []),
              "",
              `See every case in the block: ${blockUrl(args.block, f.form)}`,
              "",
              "Next:",
              ...nextSteps(f.form).map((s) => `${s.label}: ${s.href}`),
              "",
              `Stop following ${args.block}: ${stop}`,
              `All your email settings: ${prefsUrl}`,
              TEXT_LEGAL_LINE,
            ].join("\n"),
            listUnsubscribe: stop,
            summary: { title: args.block, line: news.lines[0] ?? news.subject, url: blockUrl(args.block, f.form), tone: "neutral" },
          },
        };
      });
      if (outcome === "spent") break;
      if (outcome === "sent") sent++;
    }
    await notePass(ctx, "email");
    return sent;
  },
});

// ============================================================================
// The daily email of the blocks that moved (B3, Dec 1 2026)
// ============================================================================

const dayTopValidator = v.object({ block: v.string(), moves: v.number(), approved: v.number(), denied: v.number() });

/**
 * The newest whole day's moves from the server (POST /block-day-moves). A new day is kept and its email scheduled; the
 * last few days are kept. A day already stored keeps its figures, and its send runs again: it reaches only the
 * followers still owed that day (a failed send, a spent pool), each claimed first, so a repeated post never sends
 * twice.
 */
export const recordDayMoves = internalMutation({
  args: { day: v.string(), total: v.number(), blocks: v.number(), top: v.array(dayTopValidator) },
  returns: v.object({ stored: v.boolean() }),
  handler: async (ctx, args) => {
    await askPass(ctx, "daily");
    const had = await ctx.db.query("blockDayMoves").withIndex("by_day", (q) => q.eq("day", args.day)).first();
    if (had) {
      await ctx.scheduler.runAfter(0, internal.blockAlerts.sendDayMoves, { day: args.day });
      return { stored: false };
    }
    await ctx.db.insert("blockDayMoves", { ...args, createdAt: Date.now() });
    const old = await ctx.db.query("blockDayMoves").withIndex("by_day").order("desc").collect();
    for (const r of old.slice(DAY_MOVES_KEPT)) await ctx.db.delete(r._id);
    await ctx.scheduler.runAfter(0, internal.blockAlerts.sendDayMoves, { day: args.day });
    return { stored: true };
  },
});

const DAY_MOVES_KEPT = 14;

/**
 * The day's moves and every live daily follow not yet told about that day. Only follows confirmed before the day was
 * first stored: a send run again for a repeated post never mails someone who joined later a day they didn't sign up for.
 */
export const dayMovesFollows = internalQuery({
  args: { day: v.string() },
  returns: v.object({
    moves: v.union(v.null(), v.object({ total: v.number(), blocks: v.number(), top: v.array(dayTopValidator) })),
    follows: v.array(v.object({ id: v.id("blockAlerts"), email: v.string() })),
  }),
  handler: async (ctx, args) => {
    const m = await ctx.db.query("blockDayMoves").withIndex("by_day", (q) => q.eq("day", args.day)).first();
    const key = `day:${args.day}`;
    const rows = await ctx.db.query("blockAlerts").withIndex("by_block", (q) => q.eq("block", DAILY_MOVES)).take(FOLLOWS_PER_BLOCK);
    return {
      moves: m ? { total: m.total, blocks: m.blocks, top: m.top } : null,
      follows: rows
        .filter((r) => isLive(r) && !(r.toldKeys ?? []).includes(key) && m !== null && (r.confirmedAt ?? Infinity) <= m.createdAt)
        .map((r) => ({ id: r._id, email: r.email })),
    };
  },
});

/** One block's line in the daily email: its changes, and the approvals and denials among them when there are any. */
export function dayMovesLine(t: { block: string; moves: number; approved: number; denied: number }): string {
  const parts = [`${formatInt(t.moves)} changed`];
  if (t.approved > 0) parts.push(`${formatInt(t.approved)} approved`);
  if (t.denied > 0) parts.push(`${formatInt(t.denied)} denied`);
  return `${t.block}: ${parts.join(", ")}`;
}

/** Each daily follow told the day once, budget claimed before each send. */
export const sendDayMoves = internalAction({
  args: { day: v.string() },
  returns: v.number(),
  handler: async (ctx, args) => {
    const { moves, follows } = await ctx.runQuery(internal.blockAlerts.dayMovesFollows, { day: args.day });
    if (!moves || moves.total === 0) {
      await notePass(ctx, "daily");
      return 0;
    }
    const on = formatWeekdayDay(args.day) ?? args.day;
    const subject = `USCIS receipt blocks: new statuses found on ${on}`;
    const key = `day:${args.day}`;
    let sent = 0;
    for (const f of follows) {
      // Another run is sending this follower the day, or already has.
      const keys = await ctx.runMutation(internal.blockAlerts.claimBlockSend, { id: f.id, keys: [key] });
      if (keys.length === 0) continue;
      const outcome = await sendClaimed(ctx, f.id, keys, "blockAlerts.sendDayMoves", async () => {
        // This daily follow's own stop: the address's block follows keep their emails.
        const stop = oneClickUnsubscribeUrl(await makeUnsubscribeToken(f.email, unsubscribeSecret(), "prefs"), "block", f.id);
        const prefsUrl = await prefsLink(f.email, unsubscribeSecret(), `block:${f.id}`);
        const [first, second] = dayMovesLines(on, moves);
        const html = await renderOrTextOnly(ctx, "blockAlerts.sendDayMoves.render", async () => {
          const { FollowNews } = await import("../src/emails/FollowNews");
          return FollowNews(dayMovesMail(on, moves, stop, prefsUrl));
        });
        return {
          item: {
            email: f.email,
            subject,
            html,
            text: [
              first,
              "",
              `${second} The blocks with the most:`,
              ...moves.top.map(dayMovesLine),
              "",
              `Every block, with what its cases changed to: ${blockUrl(DAILY_MOVES)}`,
              "",
              "Next:",
              ...nextSteps(undefined).map((s) => `${s.label}: ${s.href}`),
              "",
              `Stop this daily email: ${stop}`,
              `All your email settings: ${prefsUrl}`,
              TEXT_LEGAL_LINE,
            ].join("\n"),
            listUnsubscribe: stop,
            summary: { title: "Receipt blocks", line: subject, url: blockUrl(DAILY_MOVES), tone: "neutral" },
          },
        };
      });
      if (outcome === "spent") break;
      if (outcome === "sent") sent++;
    }
    await notePass(ctx, "daily");
    return sent;
  },
});
