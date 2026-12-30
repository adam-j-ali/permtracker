/**
 * Queue-reached alerts.
 *
 * One question dominates every PERM search term we rank for: "has DOL got to
 * my month yet?". DOL's own page cannot answer it, because it publishes only
 * today's frontier and keeps no history. We keep the history (see
 * convex/dolProcessingTimes.ts), so we can answer it exactly once, when it
 * becomes true, and then stop.
 *
 * Design constraints that shaped this:
 *
 * - Double opt-in. Nothing is ever sent to an address that has not confirmed.
 *   A typo'd or someone-else's address therefore costs one confirmation mail
 *   and nothing more.
 * - One alert per subscriber, ever. This is not a newsletter. When the queue
 *   reaches their month we send once, stamp `notifiedAt`, and never mail them
 *   again unless they subscribe for a genuinely DIFFERENT month.
 * - Resend's account cap is 100/day and has already caused one outage here, so
 *   the notify sweep is batched and reschedules its own remainder.
 *
 * ## Sending discipline
 *
 * Every send in this module goes through `sendEmailWithRetry`, never
 * `resend.emails.send()` directly. Two reasons, both learned the hard way:
 *
 * 1. The Resend SDK does NOT throw on an HTTP error. `fetchRequest` returns
 *    `{ data: null, error }` for a 429, a 422 and a network failure alike. An
 *    earlier version of this file wrapped a bare send in try/catch and marked
 *    the subscriber notified on the line after, so a rate-limited send stamped
 *    `notifiedAt`, reported success, and destroyed the one email they signed
 *    up for. The catch block was dead code for every realistic failure.
 * 2. The recipient blocklist is enforced inside `sendEmailWithRetry`. Calling
 *    the SDK directly walks around it, which would make the invariant stated
 *    in convex/lib/emailBlocklist.ts false.
 *
 * ## Multipart, not HTML-only and not text-only
 *
 * Both sends carry `html` AND `text`. That is a deliberate deliverability
 * choice as much as a design one: a multipart message scores better than a
 * text-only one and much better than an HTML-only one, and a text part is the
 * fallback for clients that refuse HTML.
 *
 * Links are absolute `https://permtracker.app/...` on purpose. permtracker.app
 * is the verified Resend sending domain with SPF, DKIM and DMARC aligned, so
 * link domain and sending domain match. The things that actually trip filters
 * here would be shorteners, tracking redirects through a third-party host,
 * an image-only body, and a missing opt-out. None are present: there is no
 * shortener, no redirect, no image at all, and the alert carries both a
 * `List-Unsubscribe` header and a visible opt-out link.
 *
 * If HTML rendering ever fails, the send degrades to the text part rather than
 * not going out. For an alert someone waited a year for, a plain-text delivery
 * beats a missed one.
 *
 * @module convex/queueAlerts
 */

import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { recordConsentAtConfirm } from "./lib/policyConsentStore";
import { claimHolds, deliverAlert, deliveredSince } from "./lib/alertDelivery";
import { dropQueued } from "./lib/alertOutboxStore";
import { SITE_URL, actionUrl } from "./lib/links";
import { prefsLink } from "./lib/prefsLink";
import { frontierFor } from "./lib/dolQueueMonth";
import { dolQueueValidator } from "./lib/dolQueueValidator";
import { type DolQueue, queueLabel, wageQueue } from "./lib/mailKinds";
import { formatAsOf, formatMonth, monthsMoved } from "../src/lib/dolFormat";
import { measureQueuePace, paceSentence } from "../src/lib/queuePace";
import {
  makeUnsubscribeToken,
  verifyUnsubscribeToken,
  type TokenPurpose,
} from "./lib/unsubscribeToken";
import { stopsReach } from "./lib/movedFrom";
import { recordError } from "./lib/errorRecording";
import { renderOrTextOnly } from "./lib/emailRender";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { stageNewsFor } from "./lib/newsConsent";
import { ownProvedAccount, startTicked, startedReply, type SignUpReply } from "./lib/ownAddress";
import { queueConfirmedWords } from "./lib/queueAlertPages";
import { createLogger } from "./lib/logging";
import { connectionThrottleReply } from "./lib/throttleReply";
import { admitConfirmation, queueConfirmation, replayArgs } from "./confirmationQueue";
import { CONFIRMATION_COOLDOWN_MS, SUBSCRIBE_IP_LIMIT, SWEEP_RESUME_DELAY_MS } from "./lib/alertBudgets";
import { scaled } from "./lib/emailAllowance";
import { isPlausibleEmail } from "./lib/emailShape";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import { one } from "./lib/publicMirror";
import { checkedPermLine } from "./lib/dolCheck";
import { queueReachedLines, queueReachedSubject } from "./lib/queueReachedWords";
import type { Scheduler } from "convex/server";
import { QUEUE_CHANNELS_ON, TELEGRAM_ON } from "../src/lib/alertChannels";
import { easternDay } from "./lib/time";

const log = createLogger("QueueAlerts");

/**
 * How many alerts one sweep may send.
 *
 * Well under Resend's 100/day account cap. When more than this are due the
 * sweep reschedules itself for the remainder rather than dropping them.
 */
const notifyBatchLimit = () => scaled(40);

/**
 * One reply for every outcome on an existing address.
 *
 * Saying "you are already subscribed" would turn this into an oracle for
 * checking whether a given person uses the service.
 *
 * It deliberately does not claim the link expires. These tokens are stateless
 * HMACs with no expiry and no nonce, so an earlier version of this string was
 * simply false.
 */
const NEUTRAL_REPLY = "Check your inbox to confirm.";

const roleValidator = v.union(
  v.literal("attorney"),
  v.literal("applicant"),
  v.literal("employer"),
);

/**
 * Which DOL queue a subscription measures its month against.
 *
 * "perm" is the analyst-review frontier this module was built for. The wage
 * variants compare the same "YYYY-MM" month against the prevailing-wage
 * receipt-date frontiers (OEWS / non-OEWS) published in the same DOL
 * snapshot, PERM's row or H-1B's. Absent on a row means "perm": every subscription that predates
 * the field has no value and rewriting them would churn rows for nothing.
 */
const queueValidator = dolQueueValidator;

/** Accepts "YYYY-MM" within a sane window around the PERM programme's life. */
export function isPlausibleFilingMonth(month: string): boolean {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return false;
  const year = Number(m[1]);
  const mo = Number(m[2]);
  return year >= 2020 && year <= 2035 && mo >= 1 && mo <= 12;
}

/**
 * The Convex HTTP domain, which is where confirm and unsubscribe actually run.
 * These are different hosts and conflating them produces links that 404.
 */

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

// ============================================================================
// Subscribe
// ============================================================================

/**
 * Register interest in one filing month.
 *
 * Internal, not public. Its only caller is the HTTP action at
 * convex/http.ts, which is where the per-IP rate limit, the CORS allowlist and
 * the field narrowing live. As a public mutation this was a second entry point
 * that skipped all three and made the allowlist decorative.
 */
export const subscribe = internalMutation({
  args: {
    email: v.string(),
    filingMonth: v.string(),
    /** Defaults to "perm". One row per (address, queue). */
    queue: v.optional(queueValidator),
    role: v.optional(roleValidator),
    source: v.optional(v.string()),
    /**
     * The product-news checkbox on the form. Staged here rather than by a
     * follow-up mutation from the HTTP layer, and passed on to the
     * confirmation so the email can say so. See convex/emailPrefs.ts.
     */
    news: v.optional(v.boolean()),
    /** Caller IP from the HTTP layer, or "unknown" when none is resolvable. */
    ip: v.optional(v.string()),
    /**
     * Set only by the confirmation queue's drain (convex/confirmationQueue.ts)
     * when it replays a request a full pool held back: the per-IP limit was
     * passed on the first call and the drain measured the account's room, so
     * both are skipped. Every per-address check still runs.
     */
    fromQueue: v.optional(v.boolean()),
    /** The signed-in account asking, when it asked by a door that carries no identity (lib/ownAddress.ts). */
    accountUserId: v.optional(v.id("users")),
  },
  returns: v.object({
    ok: v.boolean(),
    message: v.string(),
    /** True when it started at once: the account's own proved address, no email. */
    started: v.optional(v.boolean()),
    /** True only when a rate limit refused the request, so the HTTP layer can
     *  answer 429 for throttling and 400 for a malformed field. */
    throttled: v.optional(v.boolean()),
    /** True when a full pool queued it (convex/confirmationQueue.ts). */
    queued: v.optional(v.boolean()),
  }),
  handler: async (ctx, args): Promise<SignUpReply> => {
    const email = args.email.trim().toLowerCase();

    // Shape checks first: they are free, and rejecting here costs an attacker
    // a request without costing us a rate-limit row.
    if (!isPlausibleEmail(email)) {
      return { ok: false, message: "That email address doesn't look right." };
    }
    if (!isPlausibleFilingMonth(args.filingMonth)) {
      return { ok: false, message: "Pick the month your case was filed." };
    }

    // Per-caller limit. Skipped for "unknown" rather than bucketing every
    // unresolvable caller together, which would let one script lock out all of
    // them at once — the same reasoning as authRateLimit's fail-open.
    const own = await ownProvedAccount(ctx, email, args.accountUserId);
    const ip = args.ip?.trim();
    if (!own && ip && ip !== "unknown" && !args.fromQueue) {
      const perIp = await checkAndRecordRateLimit(
        ctx,
        ip,
        "queue_subscribe_ip",
        SUBSCRIBE_IP_LIMIT,
      );
      if (!perIp.allowed) {
        return { ok: false, message: connectionThrottleReply(perIp.resetInMs), throttled: true };
      }
    }

    // One row per (address, queue). The by_email index cuts to this address's
    // rows (a handful at most); the queue match happens in JS because the
    // index predates the field and existing rows carry no value.
    const queue: DolQueue = args.queue ?? "perm";
    const forAddress = await ctx.db
      .query("dolQueueAlerts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .collect();
    const existing =
      forAddress.find((r) => (r.queue ?? "perm") === queue) ?? null;

    const now = Date.now();

    // HOISTED OUT OF THE WRITE BRANCH so the budget check can sit between the
    // two. Immediately above the patch it would force the budget check below
    // the write, where an exhausted budget stamps `lastConfirmationSentAt`
    // while sending nothing, and the caller's retry is then swallowed by this
    // very cooldown and answered "check your inbox" for an email that never
    // went out.
    if (own) {
      // The owner of the inbox, signed in: the row is written and confirmed here, this queue's alone.
      const id =
        existing?._id ??
        (await ctx.db.insert("dolQueueAlerts", { email, filingMonth: args.filingMonth, queue, role: args.role, createdAt: now, source: args.source }));
      await ctx.db.patch(id, { pendingFilingMonth: args.filingMonth });
      const row = await ctx.db.get(id);
      const done = await confirmRows(ctx, [row as Doc<"dolQueueAlerts">]);
      await startTicked(ctx, email, args, args.source);
      return startedReply(queueConfirmedWords(queue, args.filingMonth, done?.alreadyReached ?? false));
    }

    if (existing) {
      const withinCooldown =
        existing.lastConfirmationSentAt !== undefined &&
        now - existing.lastConfirmationSentAt < CONFIRMATION_COOLDOWN_MS;

      if (withinCooldown) {
        // Silently skip the send. Same reply either way, so the response can
        // never be used to probe whether an address is on the list.
        return { ok: true, message: NEUTRAL_REPLY };
      }
    }

    // Charged after the cooldown, which returns above and sends nothing, and
    // BEFORE the write, so a refusal here leaves no row and no stamp behind.
    // A full pool queues the request (convex/confirmationQueue.ts).
    if (!args.fromQueue) {
      const budget = await admitConfirmation(ctx, "queueConfirm");
      if (!budget.allowed) {
        log.warn("confirmation can't send now (its pool or the day's count); queueing");
        return queueConfirmation(ctx, {
          kind: "queue",
          pool: "queueConfirm",
          email,
          args: replayArgs(args),
          resetInMs: budget.resetInMs,
        });
      }
    }

    if (existing) {
      // This endpoint is unauthenticated, so the caller has proved nothing
      // except that they can type an address. Writing straight to
      // `filingMonth`, clearing `unsubscribedAt` or resetting `notifiedAt`
      // here would let anyone who knows an address rewrite that person's
      // subscription, resurrect an opt-out they are legally entitled to keep,
      // and trigger another send. So the request is STAGED and applied only
      // when someone with access to the inbox clicks confirm.
      await ctx.db.patch(existing._id, {
        pendingFilingMonth: args.filingMonth,
        lastConfirmationSentAt: now,
      });
    } else {
      await ctx.db.insert("dolQueueAlerts", {
        email,
        filingMonth: args.filingMonth,
        queue,
        role: args.role,
        createdAt: now,
        source: args.source,
        lastConfirmationSentAt: now,
      });
    }

    // Stage the product-news opt-in in THIS transaction, next to the schedule
    // call, so the row and the email that names it are one write. Doing it
    // from the HTTP layer after this mutation returned raced the send action,
    // which is why the flag is threaded rather than looked up. Reached only on
    // the accepted path, so a request the cooldown absorbed (which sends no
    // email) can no longer stage news nobody was told about.
    const includesNews = args.news === true;
    if (includesNews) {
      await stageNewsFor(ctx, email, args.source);
    }

    await ctx.scheduler.runAfter(0, internal.queueAlerts.sendConfirmation, {
      email,
      filingMonth: args.filingMonth,
      queue,
      includesNews,
    });

    return { ok: true, message: NEUTRAL_REPLY };
  },
});

/**
 * Clear the cooldown stamp after a send that did not actually go out.
 *
 * `lastConfirmationSentAt` is written before the send, because it has to be:
 * it is the thing that stops a repeat request mailing the same address again.
 * But that means it records INTENT, not delivery. Without this, a Resend
 * outage leaves a real person looking at "check your inbox", holding no email,
 * and silently no-op'd for ten minutes if they try again.
 */
export const clearConfirmationCooldown = internalMutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("dolQueueAlerts")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .first();
    if (row) await ctx.db.patch(row._id, { lastConfirmationSentAt: undefined });
    return null;
  },
});

/** Send the double opt-in confirmation. */
export const sendConfirmation = internalAction({
  args: {
    email: v.string(),
    filingMonth: v.string(),
    queue: v.optional(queueValidator),
    /**
     * Whether `subscribe` also staged a product-news opt-in for this address.
     *
     * Passed in rather than queried: `subscribe` schedules this action from
     * inside its own transaction, so a lookup here could run before the
     * staging commits and send an email that names nothing while the row
     * exists. Optional so links already in flight when this shipped still
     * render, and absent means "say nothing", which is the safe direction.
     */
    includesNews: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const queue: DolQueue = args.queue ?? "perm";
      const includesNews = args.includesNews === true;
      const token = await makeUnsubscribeToken(
        args.email,
        unsubscribeSecret(),
        "queue-confirm",
      );
      const confirmUrl = actionUrl("/queue-alert/confirm", token);

      // Presentation only. `formatMonth` returns null rather than a plausible
      // wrong month, and the raw "YYYY-MM" is still the true value, so an
      // unparseable input degrades the label instead of inventing a date.
      // Formatted ONCE here, then used by the HTML, the text part and the
      // subject alike, so no reader can be shown "2025-09" by one of them.
      const filingLabel = formatMonth(args.filingMonth) ?? args.filingMonth;
      const label = queueLabel(queue);
      const monthNoun = queue === "perm" ? "filing month" : "submission month";

      const html = await renderOrTextOnly(
        ctx,
        "queueAlerts.sendConfirmation.render",
        async () => {
          const { QueueAlertConfirm } = await import(
            "../src/emails/QueueAlertConfirm"
          );
          return QueueAlertConfirm({
            filingMonth: filingLabel,
            confirmUrl,
            queueName: label,
            monthNoun,
            includesNews,
          });
        },
      );

      const result = await sendOrQueue(ctx, "queue-confirmation", getResend(), {
        from: FROM_EMAIL,
        to: args.email,
        subject:
          queue === "perm"
            ? "Confirm your PERM queue alert"
            : "Confirm your prevailing-wage queue alert",
        html,
        text: [
          `You asked to be told when the Department of Labor's ${label} reaches your ${monthNoun}.`,
          "",
          `Your ${monthNoun}: ${filingLabel}`,
          "",
          "Confirm here and we'll email you once, on the day it happens:",
          confirmUrl,
          "",
          // The text part must not disagree with the HTML: both name the news
          // opt-in or neither does. One click confirming two things is only
          // consent for the second if the email said so.
          ...(includesNews
            ? [
                "You also asked for occasional product news. The same click confirms that.",
                "",
              ]
            : []),
          "If you didn't ask for this, ignore this message. We'll send one reminder tomorrow, and nothing after that.",
          "",
          "PERM Tracker",
          `${SITE_URL}/perm-queue#wait`,
          TEXT_LEGAL_LINE,
        ].join("\n"),
      });

      // The SDK reports failure by RETURNING an error, not by throwing, so
      // this check is the only thing standing between a failed send and a
      // silent one. See the module docstring.
      if (result.error) {
        log.error("confirmation send failed", {
          error: result.error.message,
        });
        await recordError(
          ctx,
          "action",
          "queueAlerts.sendConfirmation",
          new Error(`Resend: ${result.error.name}: ${result.error.message}`),
        );
        await ctx.runMutation(internal.queueAlerts.clearConfirmationCooldown, {
          email: args.email,
        });
      }
    } catch (error) {
      await recordError(ctx, "action", "queueAlerts.sendConfirmation", error);
      await ctx.runMutation(internal.queueAlerts.clearConfirmationCooldown, {
        email: args.email,
      });
    }
    return null;
  },
});

// ============================================================================
// Confirm / unsubscribe (driven by the HTTP routes)
// ============================================================================

/**
 * The one place a subscriber row is looked up from a token.
 *
 * Scoped by purpose: a token minted for unsubscribing does not verify here and
 * vice versa. Before that scoping existed both routes accepted the same string,
 * so replaying an unsubscribe link against the confirm route undid the opt-out.
 */
async function rowsForToken(
  ctx: MutationCtx,
  token: string,
  purpose: TokenPurpose,
): Promise<Doc<"dolQueueAlerts">[]> {
  const email = await verifyUnsubscribeToken(token, unsubscribeSecret(), purpose);
  if (!email) return [];
  const rows: Doc<"dolQueueAlerts">[] = [];
  // A stop reaches where the account's mail went, for the week after its email changed. A confirm never does.
  for (const at of purpose.endsWith("-unsubscribe") ? await stopsReach(ctx, email) : [email]) {
    rows.push(...(await ctx.db.query("dolQueueAlerts").withIndex("by_email", (q) => q.eq("email", at)).collect()));
  }
  return rows;
}

/** Confirm the given rows: what a click does, and what an account's own proved request does at once. */
async function confirmRows(ctx: MutationCtx, rows: Doc<"dolQueueAlerts">[]) {
  const latest = await ctx.db
    .query("dolProcessingTimes")
    .withIndex("by_fetched")
    .order("desc")
    .first();

  // One address can now hold one row per queue (PERM, PWD OEWS, PWD
  // non-OEWS). A confirm click proves inbox access for the address, so it
  // confirms every row that is confirmable - exactly as the case-alert
  // confirm covers every staged case for the address.
  let primary: { email: string; filingMonth: string; alreadyReached: boolean; queue: DolQueue } | null =
    null;
  const queuesToNotify = new Set<DolQueue>();

  for (const row of rows) {
    // A confirm token never expires and is replayable by anyone who can
    // read the original email, including a corporate link scanner. So it
    // cannot be treated as a fresh act of consent: once someone has opted
    // out, replaying an older confirm link must NOT put them back on the
    // list. Only a new subscribe request (which stages a pending month) can.
    if (row.unsubscribedAt !== undefined && row.pendingFilingMonth === undefined) {
      continue;
    }

    // Reset the send ONLY when the month genuinely moved. `subscribe`
    // stages `pendingFilingMonth` on every request including a re-submit of
    // the month already on file, so a truthiness check here cleared
    // `notifiedAt` for an unchanged month, put the row back in the sweep,
    // and mailed a second "one alert per subscriber, ever".
    const monthChanged =
      row.pendingFilingMonth !== undefined &&
      row.pendingFilingMonth !== row.filingMonth;
    const filingMonth = row.pendingFilingMonth ?? row.filingMonth;
    const queue: DolQueue = row.queue ?? "perm";

    await ctx.db.patch(row._id, {
      confirmedAt: row.confirmedAt ?? Date.now(),
      filingMonth,
      pendingFilingMonth: undefined,
      unsubscribedAt: undefined,
      ...(monthChanged ? { notifiedAt: undefined } : {}),
    });
    await recordConsentAtConfirm(ctx, row.email);

    // Most signups name a month the queue has ALREADY passed: the form
    // offers every month back to 2020 and the frontier sits inside that
    // range. Without this they would wait for the next DOL publication
    // (realistically a month) to be told about something that was already
    // true when they signed up.
    const frontier = latest ? frontierFor(queue, latest) : null;
    const alreadyReached =
      frontier !== null &&
      filingMonth <= frontier &&
      (monthChanged || !row.notifiedAt);
    if (alreadyReached) queuesToNotify.add(queue);

    // The page renders one month; rows are rare enough that the row this
    // click most plausibly came from (a staged change, else the first
    // confirmable) is the honest one to show.
    if (primary === null || monthChanged) {
      primary = { email: row.email, filingMonth, alreadyReached, queue };
    }
  }

  if (latest) {
    for (const queue of queuesToNotify) {
      const frontier = frontierFor(queue, latest);
      if (frontier !== null) {
        await ctx.scheduler.runAfter(0, internal.queueAlerts.notifyQueueReached, {
          frontier,
          asOf: latest.permAsOf,
          queue,
        });
      }
    }
  }
  return primary;
}

export const confirmByToken = internalMutation({
  args: { token: v.string() },
  returns: v.union(
    v.object({
      email: v.string(),
      filingMonth: v.string(),
      alreadyReached: v.boolean(),
      queue: queueValidator,
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const rows = await rowsForToken(ctx, args.token, "queue-confirm");
    if (rows.length === 0) return null;

    const primary = await confirmRows(ctx, rows);
    // Confirming any alert also confirms a pending product-news opt-in for the address: the confirmation email
    // named both, and the click proves the same inbox for both.
    if (primary) {
      await ctx.runMutation(internal.emailPrefs.confirmNewsForEmail, {
        email: primary.email,
      });
    }

    return primary;
  },
});

export const unsubscribeByToken = internalMutation({
  args: { token: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const rows = await rowsForToken(ctx, args.token, "queue-unsubscribe");
    if (rows.length === 0) return false;

    // Tombstone EVERY queue row for the address, and drop any staged month
    // change - leaving one would mean a replayed confirm link could still
    // resurrect them via the pending-month path. Address-wide on purpose,
    // matching the case-alert unsubscribe: an opt-out from "queue alerts"
    // should not leave a sibling queue still mailing them.
    const now = Date.now();
    for (const row of rows) {
      if (row.unsubscribedAt !== undefined && row.pendingFilingMonth === undefined) {
        continue;
      }
      await ctx.db.patch(row._id, {
        unsubscribedAt: now,
        pendingFilingMonth: undefined,
      });
    }
    for (const email of new Set(rows.map((r) => r.email))) await dropQueued(ctx, email, "queue");
    return true;
  },
});

// ============================================================================
// Notify sweep
// ============================================================================

/**
 * Everyone whose month the queue has now reached and who has not been told.
 *
 * `frontier` is DOL's published analyst-review month. A subscriber qualifies
 * when their filing month is at or before it, which is exactly the moment the
 * answer to their question changed from "no" to "yes".
 *
 * Reads through `by_alert_sweep`, which leads with `notifiedAt` and
 * `unsubscribedAt`, and stops as soon as `limit` rows are collected. The
 * earlier version ran `.collect()` over every row with `filingMonth <=
 * frontier` and then filtered in JS, so as the frontier advanced it re-read
 * essentially the whole table on every sweep, including every row it had
 * already notified, and the `limit` argument bounded nothing. That is the
 * unbounded-`.collect()` pattern the Convex guidelines call out, and it fails
 * hard at the read limit rather than degrading.
 */
export const dueForAlert = internalQuery({
  args: {
    frontier: v.string(),
    limit: v.number(),
    queue: v.optional(queueValidator),
  },
  returns: v.array(
    v.object({
      _id: v.id("dolQueueAlerts"),
      email: v.string(),
      filingMonth: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const queue: DolQueue = args.queue ?? "perm";
    const out: {
      _id: Id<"dolQueueAlerts">;
      email: string;
      filingMonth: string;
    }[] = [];

    for await (const row of ctx.db
      .query("dolQueueAlerts")
      .withIndex("by_alert_sweep", (q) =>
        q
          .eq("notifiedAt", undefined)
          .eq("unsubscribedAt", undefined)
          .lte("filingMonth", args.frontier),
      )) {
      // Double opt-in: an unconfirmed row is inert. Filtered here rather than
      // indexed because it is the only remaining predicate and the index has
      // already cut the read down to un-notified, un-unsubscribed rows.
      if (!row.confirmedAt) continue;
      // Queue match in JS: the index predates the field, and each queue's
      // sweep runs against its own frontier so a PWD row must never qualify
      // off the PERM month or vice versa.
      if ((row.queue ?? "perm") !== queue) continue;
      out.push({ _id: row._id, email: row.email, filingMonth: row.filingMonth });
      if (out.length >= args.limit) break;
    }

    return out;
  },
});

export const markNotified = internalMutation({
  args: { id: v.id("dolQueueAlerts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    // Patching undefined deletes the claim with the send recorded.
    await ctx.db.patch(args.id, { notifiedAt: Date.now(), sendingAt: undefined });
    return null;
  },
});

/** The middle of DOL's case numbers by queue: G- a PERM case, then each program's wage requests. */
const QUEUE_NUMBERS: Record<"perm" | "PERM" | "H-1B" | "H-2B" | "CW-1", RegExp> = {
  perm: /^G-\d{3}-(\d{2})(\d{3})-/,
  PERM: /^P-100-(\d{2})(\d{3})-/,
  "H-1B": /^P-20[0-3]-(\d{2})(\d{3})-/,
  "H-2B": /^P-400-(\d{2})(\d{3})-/,
  "CW-1": /^P-500-(\d{2})(\d{3})-/,
};

/** The month a case waits from in one queue, by the day its number carries; null when it isn't in that queue. */
export function queueMonthOf(caseNumber: string, queue: DolQueue): string | null {
  const m = QUEUE_NUMBERS[wageQueue(queue)?.program ?? "perm"].exec(caseNumber);
  return m ? new Date(Date.UTC(2000 + Number(m[1]), 0, Number(m[2]))).toISOString().slice(0, 7) : null;
}

/**
 * Whether this address was already told DOL decided its case from this very month and queue: "DOL has reached your month"
 * is no longer news to it.
 */
async function alreadyDecidedForThem(ctx: Pick<MutationCtx, "db">, row: Doc<"dolQueueAlerts">): Promise<boolean> {
  const followed = await ctx.db
    .query("caseStatusAlerts")
    .withIndex("by_email", (q) => q.eq("email", row.email))
    .take(100);
  return followed.some(
    (c) =>
      c.confirmedAt !== undefined &&
      c.decidedAt !== undefined &&
      c.lastAlertSentAt !== undefined &&
      c.lastAlertSentAt >= c.decidedAt - 24 * 60 * 60 * 1000 &&
      queueMonthOf(c.caseNumber, row.queue ?? "perm") === row.filingMonth,
  );
}

/**
 * Claim a row's one alert before it is sent. A row whose reader already heard DOL decided their case from that month is
 * marked told, and nothing is sent. False when the row is no longer due (told, opted out, unconfirmed)
 * or another run's claim still holds (SEND_CLAIM_MS): that run may already have sent it. Written in its own
 * mutation BEFORE deliverAlert, so a run that dies between the send and `markNotified` leaves the claim behind
 * and a run inside SEND_CLAIM_MS (a resume, a retry) skips the row. An older claim is a run that died: if its
 * alert reached the outbox (`deliveredSince`), the row is marked told here and nothing is sent; if not, the run
 * died before its send and this claim takes the row over.
 */
export const claimQueueSend = internalMutation({
  args: { id: v.id("dolQueueAlerts") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.confirmedAt === undefined || row.notifiedAt !== undefined || row.unsubscribedAt !== undefined) {
      return false;
    }
    const now = Date.now();
    if (claimHolds(row.sendingAt, now)) return false;
    if (row.sendingAt !== undefined && (await deliveredSince(ctx, `queue:${row._id}`, row.sendingAt))) {
      // markNotified's own write: the one alert went.
      await ctx.db.patch(args.id, { notifiedAt: now, sendingAt: undefined });
      return false;
    }
    if (await alreadyDecidedForThem(ctx, row)) {
      await ctx.db.patch(args.id, { notifiedAt: now, sendingAt: undefined });
      return false;
    }
    await ctx.db.patch(args.id, { sendingAt: now });
    return true;
  },
});

/** A claimed alert that didn't go out: free the row for the next sweep. */
export const releaseQueueSend = internalMutation({
  args: { id: v.id("dolQueueAlerts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.notifiedAt !== undefined) return null;
    await ctx.db.patch(args.id, { sendingAt: undefined });
    return null;
  },
});

/**
 * Send the one alert to everyone the queue has reached.
 *
 * Called after a new DOL snapshot lands, and again on confirm when the
 * subscriber's month was already passed. Sends at most NOTIFY_BATCH_LIMIT per
 * run and RESCHEDULES ITSELF for the remainder, because blowing the Resend cap
 * does not just delay these emails, it takes down password resets and deadline
 * reminders with them.
 *
 * The self-reschedule is the whole mechanism. An earlier version returned
 * `{ sent, remaining }` to `ctx.scheduler.runAfter`, which discards return
 * values, so nothing ever resumed: with 100 due, 40 were told and 60 waited for
 * the next DOL publication, roughly a month later.
 */
export const notifyQueueReached = internalAction({
  args: {
    frontier: v.string(),
    asOf: v.string(),
    queue: v.optional(queueValidator),
    // Whose month `frontier` is: DOL's processing-times page (the default) or, for PERM since DOL's page
    // stopped printing a month on Oct 31 2026, our daily check of DOL's case status (sweepPermFromCheck).
    source: v.optional(v.union(v.literal("dol"), v.literal("check"))),
  },
  returns: v.object({ sent: v.number(), failed: v.number(), remaining: v.boolean() }),
  handler: async (
    ctx,
    args,
  ): Promise<{ sent: number; failed: number; remaining: boolean }> => {
    const queue: DolQueue = args.queue ?? "perm";
    const fromCheck = args.source === "check";
    const due = await ctx.runQuery(internal.queueAlerts.dueForAlert, {
      frontier: args.frontier,
      limit: notifyBatchLimit() + 1,
      queue,
    });

    const batch = due.slice(0, notifyBatchLimit());
    let remaining = due.length > notifyBatchLimit();
    let sent = 0;
    let failed = 0;

    // Formatted ONCE for the whole sweep, then used by the subject, the text
    // part and the HTML props alike. The subject line is the one string every
    // recipient sees in their inbox, so never DOL's raw "2024-09": it names
    // the same figure the stamp does, so the inbox and the email agree.
    const frontierLabel = formatMonth(args.frontier) ?? args.frontier;
    const asOfLabel = formatAsOf(args.asOf) ?? args.asOf;
    const label = queueLabel(queue);
    const monthNoun = queue === "perm" ? "filing month" : "submission month";

    // Arithmetic on two figures DOL published, or null. Never a projection:
    // see src/lib/queuePace.ts. Measured on the PERM analyst frontier only -
    // the PWD history is too shallow to measure yet (store began 2026-08-25),
    // and a pace from the wrong queue would be a confident wrong number.
    const paceLine =
      queue === "perm"
        ? paceSentence(
            measureQueuePace(
              (
                await ctx.runQuery(api.dolProcessingTimes.getHistory, { limit: 60 })
              ).map((s) => ({
                frontier: frontierFor("perm", s),
                asOf: s.permAsOf,
              })),
            ),
          )
        : null;

    for (const row of batch) {
      // Claimed before anything is built or sent, recorded after: a run that dies in between leaves the claim,
      // and the next run skips this row rather than send its one alert twice. A row another run holds is that
      // run's to finish.
      if (!(await ctx.runMutation(internal.queueAlerts.claimQueueSend, { id: row._id }))) continue;
      let delivered = false;
      try {
        const token = await makeUnsubscribeToken(
          row.email,
          unsubscribeSecret(),
          "queue-unsubscribe",
        );
        const unsubUrl = actionUrl("/queue-alert/unsubscribe", token);
        const prefsUrl = await prefsLink(row.email, unsubscribeSecret(), `queue:${row._id}`);

        const filingLabel = formatMonth(row.filingMonth) ?? row.filingMonth;
        // How far DOL has run PAST this subscriber's month. 0 means it landed
        // exactly on it. The template says different things for the two, and
        // only one of them is true in each case.
        const monthsPast = Math.max(0, monthsMoved(row.filingMonth, args.frontier) ?? 0);

        const html = await renderOrTextOnly(
          ctx,
          "queueAlerts.notifyQueueReached.render",
          async () => {
            const { QueueReached } = await import("../src/emails/QueueReached");
            return QueueReached({
              frontierMonth: frontierLabel,
              filingMonth: filingLabel,
              asOf: asOfLabel,
              monthsPast,
              paceLine,
              unsubscribeUrl: unsubUrl,
              prefsUrl,
              queueName: label,
              monthNoun,
              source: fromCheck ? "check" : "dol",
            });
          },
        );

        // Through the daily delivery path; see convex/lib/alertDelivery.ts.
        const result = await deliverAlert(ctx, {
          email: row.email,
          kind: "queue",
          ref: `queue:${row._id}`,
          subject: queueReachedSubject(queue, frontierLabel),
          html,
          listUnsubscribe: unsubUrl,
          summary: {
            title: label.charAt(0).toUpperCase() + label.slice(1),
            line: `DOL has reached ${frontierLabel}. You asked about ${filingLabel}`,
            url: `${SITE_URL}/perm-queue#wait`,
            tone: "good",
          },
          text: [
            // The same opening the browser notification and the Telegram message carry, and the same branch the HTML
            // makes ("adjudicating cases filed then" is false once the frontier has run past their month).
            ...queueReachedLines({ queue, frontier: args.frontier, filingMonth: row.filingMonth, asOf: args.asOf, source: fromCheck ? "check" : "dol" }),
            ...(paceLine ? ["", paceLine] : []),
            "",
            queue === "perm"
              ? "Look up your case number for DOL's status today, and get an email when it changes:"
              : "Look up your wage request's number for DOL's status today, and get an email when it changes:",
            `${SITE_URL}/perm-case-status`,
            `No case number? Find your case by employer: ${SITE_URL}/case-search`,
            "",
            `Current figures: ${SITE_URL}/perm-queue#wait`,
            queue === "perm"
              ? `Timeline calculator, the likely decision day and its range: ${SITE_URL}/tools/perm-timeline-calculator`
              : `PERM deadlines, recruitment and the filing window, from your wage: ${SITE_URL}/tools/perm-deadline-calculator`,
            `Every PERM decision DOL has published: ${SITE_URL}/perm-cases`,
            "",
            "This was the only email you signed up for, and it won't repeat.",
            `Opt out entirely: ${unsubUrl}`,
            `All your email settings: ${prefsUrl}`,
            "",
            "PERM Tracker",
            TEXT_LEGAL_LINE,
          ].join("\n"),
        });

        if (result.status === "failed") {
          // Do NOT mark notified. This subscriber stays due so a later sweep
          // retries them; stamping here would consume their one alert on a
          // send that never left the building. A QUEUED alert is marked: the
          // outbox owns its retries from here.
          failed += 1;
          log.error("alert send failed", {
            resourceId: row._id,
            error: result.error,
          });
          await recordError(
            ctx,
            "action",
            "queueAlerts.notifyQueueReached",
            new Error(`Resend: ${result.error}`),
          );
          await ctx.runMutation(internal.queueAlerts.releaseQueueSend, { id: row._id });
          continue;
        }

        delivered = true;
        await ctx.runMutation(internal.queueAlerts.markNotified, { id: row._id });
        sent += 1;
      } catch (error) {
        // One bad address must not stop the sweep for everyone behind it.
        failed += 1;
        log.error("alert send threw", { resourceId: row._id, error });
        await recordError(ctx, "action", "queueAlerts.notifyQueueReached", error);
        // Free the row only if nothing went out. After a delivery the claim stays, so a run inside
        // SEND_CLAIM_MS skips the row, and a later one finds this alert in the outbox and marks the row told.
        if (!delivered) {
          await ctx.runMutation(internal.queueAlerts.releaseQueueSend, { id: row._id }).catch(() => undefined);
        }
      }
    }

    // A failure leaves that row due, so it would be picked up again next run.
    // Resume when there is more to do, but only when this run actually made
    // progress: rescheduling after a run where every send failed would spin a
    // timer against a service that is already down.
    if (failed > 0 && sent > 0) remaining = true;

    if (remaining && sent > 0) {
      await ctx.scheduler.runAfter(
        SWEEP_RESUME_DELAY_MS,
        internal.queueAlerts.notifyQueueReached,
        args,
      );
    } else if (remaining) {
      log.error("notify sweep stalled: work remains but nothing sent this run", {
        frontier: args.frontier,
        failed,
      });
    }

    return { sent, failed, remaining };
  },
});

/**
 * DOL's queue reached `frontier`: the browser notifications and Telegram messages beside the email alerts, each one
 * message like the email (convex/queuePushAlerts.ts, convex/telegramSend.ts `sendForQueue`). Scheduled wherever the
 * email's run is; each send claims its rows, so a second schedule sends nothing twice.
 */
export async function scheduleQueueChannels(
  ctx: { scheduler: Scheduler },
  args: { frontier: string; asOf: string; queue: DolQueue; source?: "dol" | "check" },
): Promise<void> {
  if (!QUEUE_CHANNELS_ON) return;
  await ctx.scheduler.runAfter(0, internal.alertPushSend.sendForQueue, args);
  if (TELEGRAM_ON) await ctx.scheduler.runAfter(0, internal.telegramSend.sendForQueue, args);
}

/**
 * The PERM month alerts, from our own daily check of DOL's case status.
 *
 * DOL's processing-times page stopped printing a filing month on Oct 31 2026, so the DOL path in
 * dolProcessingTimes.refresh has no month to sweep against. This reads the census the sweep writes
 * (perm_docs['live_census']) and alerts everyone whose month the line has reached, with the email naming our
 * check as the source. It stands down while DOL's stored reading still carries a month (that path alerts), and
 * when the census is missing, unreadable or older than CHECK_MAX_AGE_DAYS (lib/dolCheck.ts). dueForAlert only returns rows not
 * yet told, so running it twice a day never sends one twice.
 */
export const sweepPermFromCheck = internalAction({
  args: {},
  returns: v.object({ swept: v.boolean(), reason: v.string() }),
  handler: async (ctx): Promise<{ swept: boolean; reason: string }> => {
    const latest = await ctx.runQuery(api.dolProcessingTimes.getLatest, {});
    if (latest && latest.permQueues.length > 0) return { swept: false, reason: "DOL prints a month" };
    const row = await one("SELECT json FROM perm_docs WHERE key = 'live_census'");
    if (!row || typeof row.json !== "string") {
      log.warn("no live census; PERM month alerts not swept from our check");
      return { swept: false, reason: "no census" };
    }
    const { line, reason } = checkedPermLine(row.json, easternDay());
    if (!line) {
      log.warn("PERM month alerts not swept from our check", { reason });
      return { swept: false, reason };
    }
    const reached = { frontier: line.month, asOf: line.asOf, queue: "perm" as const, source: "check" as const };
    await scheduleQueueChannels(ctx, reached);
    await ctx.runAction(internal.queueAlerts.notifyQueueReached, reached);
    return { swept: true, reason: `line at ${line.month}` };
  },
});
