/**
 * Visa-bulletin movement alerts.
 *
 * The question after "has DOL reached my month" is "has my priority date
 * moved". The State Department publishes a new bulletin roughly monthly and
 * keeps no notification channel; we hold every bulletin since June 2005 (the
 * public-data database's `visa_bulletins`, written by scripts/ingest_visa_bulletin.py), so we can
 * answer it the day a new bulletin lands in the archive.
 *
 * Third sibling of queueAlerts / caseAlerts, and it inherits their whole
 * consent grammar deliberately: double opt-in, staged changes, tombstoned
 * opt-outs, purpose-scoped tokens, per-IP limits in the HTTP layer, and a
 * global daily budget on the shared Resend cap (the full arithmetic lives in
 * convex/caseAlerts.ts).
 *
 * RECURRING, like case alerts: a cutoff can move every month, so the change
 * detector is `lastSeenCutoff` per subscription, baselined silently on the
 * first sweep after confirmation so the first email is a real movement and
 * not a restatement of what the subscriber could already see.
 *
 * Every send goes through `sendEmailWithRetry` (blocklist + returned-error
 * handling; the Resend SDK does not throw) and a failed send does NOT
 * advance `lastSeenCutoff` - stamping on failure would eat the movement.
 *
 * @module convex/bulletinAlerts
 */

import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { recordConsentAtConfirm } from "./lib/policyConsentStore";
import { ownProvedAccount, startTicked, startedReply, type SignUpReply } from "./lib/ownAddress";
import { turnOnLine } from "./lib/bulletinTurnOn";
import { claimHolds, deliverAlert, deliveredSince } from "./lib/alertDelivery";
import { bulletinNextSteps, nextStepsText } from "./lib/alertNextSteps";
import { dropQueued } from "./lib/alertOutboxStore";
import { BUDGETS, noteRefusal, windowFor, CONFIRMATION_COOLDOWN_MS, SUBSCRIBE_IP_LIMIT, SWEEP_RESUME_DELAY_MS } from "./lib/alertBudgets";
import { scaled } from "./lib/emailAllowance";
import { monthLabel } from "./lib/newsletterCompose";
import { SITE_URL, actionUrl } from "./lib/links";
import { prefsLink } from "./lib/prefsLink";
import { seriesLabel } from "./lib/mailKinds";
import { longDate } from "./lib/months";
import { ALERT_CATEGORIES, linePath } from "./lib/bulletinLineNames";
import { chartCells, latestFinalAction, type LatestBulletin } from "./lib/bulletinChart";
import { alertChartValidator, cutoffName, FILING_CHART, uscisChartSentence, type AlertChart, type UscisChartMonth } from "./lib/bulletinChartWords";
import { readUscisCharts } from "./lib/uscisChartNotice";
import type { CountryKey } from "./lib/perm/calculators/priorityDate";
import {
  makeUnsubscribeToken,
  verifyUnsubscribeToken,
  type TokenPurpose,
} from "./lib/unsubscribeToken";
import { stopsReach } from "./lib/movedFrom";
import { recordError } from "./lib/errorRecording";
import { renderOrTextOnly } from "./lib/emailRender";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { stageNewsFor, stageNewsletterFor } from "./lib/newsConsent";
import { createLogger } from "./lib/logging";
import { connectionThrottleReply } from "./lib/throttleReply";
import { admitConfirmation, queueConfirmation, replayArgs } from "./confirmationQueue";
import { isPlausibleEmail } from "./lib/emailShape";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import { bulletinChangeLines, cutoffInWords, cutoffWay } from "./lib/alertChangeWords";
import { BULLETIN_DATE_OPEN } from "./lib/bulletinDateOpen";
import { bulletinDateProblem, bulletinStopped, ownDateVerdict } from "./lib/bulletinDate";
import { easternDay } from "./lib/time";
import { TELEGRAM_ON } from "../src/lib/alertChannels";

const log = createLogger("BulletinAlerts");

/** Categories as the archive prints them, employment and family. Country keys as the JSON stores them. */
export const CATEGORIES = ALERT_CATEGORIES;
export const COUNTRIES = [
  "worldwide",
  "china",
  "india",
  "mexico",
  "philippines",
] as const;

const categoryValidator = v.union(...CATEGORIES.map((c) => v.literal(c)));
const countryValidator = v.union(...COUNTRIES.map((c) => v.literal(c)));

/** Alerts one sweep may send; the remainder reschedules. Budget arithmetic in caseAlerts.ts. */
const alertBatchLimit = () => scaled(12);
const alertGlobalBudget = () => windowFor("bulletinAlert");
const NEUTRAL_REPLY = "Check your inbox to confirm.";

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

/** A cutoff cell in plain words, shared with the Telegram messages (convex/lib/alertChangeWords.ts). */
export { cutoffInWords };

// ============================================================================
// Subscribe
// ============================================================================

export const subscribe = internalMutation({
  args: {
    email: v.string(),
    category: categoryValidator,
    country: countryValidator,
    chart: alertChartValidator,
    source: v.optional(v.string()),
    /** The reader's own priority date, "YYYY-MM-DD" (lib/bulletinDate.ts). Refused while that's closed. */
    priorityDate: v.optional(v.string()),
    /**
     * The product-news checkbox on the form. Staged here rather than by a
     * follow-up mutation from the HTTP layer, and passed on to the
     * confirmation so the email can say so. See convex/emailPrefs.ts.
     */
    news: v.optional(v.boolean()),
    /** The weekly digest, staged the same way as news. */
    newsletter: v.optional(v.boolean()),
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
    throttled: v.optional(v.boolean()),
    /** True when a full pool queued it (convex/confirmationQueue.ts). */
    queued: v.optional(v.boolean()),
  }),
  handler: async (ctx, args): Promise<SignUpReply> => {
    const email = args.email.trim().toLowerCase();
    if (!isPlausibleEmail(email)) {
      return { ok: false, message: "That email address doesn't look right." };
    }
    const priorityDate = BULLETIN_DATE_OPEN ? args.priorityDate : undefined;
    if (priorityDate !== undefined) {
      const problem = bulletinDateProblem(priorityDate, easternDay());
      if (problem) return { ok: false, message: problem };
    }

    // The owner of the inbox, signed in: the line is on now.
    if (await ownProvedAccount(ctx, email, args.accountUserId)) {
      await turnOnLine(ctx, email, { category: args.category, country: args.country, chart: args.chart }, args.source ?? "bulletin-form", Date.now(), priorityDate);
      await startTicked(ctx, email, args, args.source);
      return startedReply(`We'll email ${email} when the ${cutoffName(args.chart)} for ${seriesLabel(args.category, args.country)} moves.`);
    }

    const ip = args.ip?.trim();
    if (ip && ip !== "unknown" && !args.fromQueue) {
      const perIp = await checkAndRecordRateLimit(
        ctx,
        ip,
        "bulletin_subscribe_ip",
        SUBSCRIBE_IP_LIMIT,
      );
      if (!perIp.allowed) {
        return { ok: false, message: connectionThrottleReply(perIp.resetInMs), throttled: true };
      }
    }

    const existing = await ctx.db
      .query("bulletinAlerts")
      .withIndex("by_email_series", (q) =>
        q.eq("email", email).eq("category", args.category).eq("country", args.country).eq("chart", args.chart),
      )
      .first();

    const now = Date.now();
    const series = `${args.category}|${args.country}`;

    // HOISTED OUT OF THE WRITE BRANCH so the budget check can sit between the
    // two. With the budget checked after the write, an exhausted budget still
    // stamped `lastConfirmationSentAt` while sending nothing, and the caller's
    // retry was then swallowed by this cooldown and told "check your inbox"
    // for an email that never went out.
    if (existing) {
      const withinCooldown =
        existing.lastConfirmationSentAt !== undefined &&
        now - existing.lastConfirmationSentAt < CONFIRMATION_COOLDOWN_MS;
      if (withinCooldown) {
        return { ok: true, message: NEUTRAL_REPLY };
      }
    }

    // Charged after the cooldown, which returns above and sends nothing, and
    // BEFORE the write, so a refusal here leaves no row and no stamp behind.
    // A full pool queues the request (convex/confirmationQueue.ts).
    if (!args.fromQueue) {
      const budget = await admitConfirmation(ctx, "bulletinConfirm");
      if (!budget.allowed) {
        log.warn("confirmation can't send now (its pool or the day's count); queueing");
        return queueConfirmation(ctx, {
          kind: "bulletin",
          pool: "bulletinConfirm",
          email,
          args: replayArgs(args),
          resetInMs: budget.resetInMs,
        });
      }
    }

    if (existing) {
      // Staged, never applied live: an unauthenticated POST proves nothing.
      // For an existing (email, series) row the "change" is a re-request of
      // the same series, which is what lets a fresh confirm click resurrect
      // a tombstoned row - and nothing else can.
      await ctx.db.patch(existing._id, {
        pendingSeries: series,
        // This request's date or none: one staged by an earlier, unconfirmed request isn't carried into this one.
        pendingPriorityDate: priorityDate,
        lastConfirmationSentAt: now,
      });
    } else {
      await ctx.db.insert("bulletinAlerts", {
        email,
        category: args.category,
        country: args.country,
        chart: args.chart,
        pendingSeries: series,
        pendingPriorityDate: priorityDate,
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
    const includesNewsletter = args.newsletter === true;
    if (includesNewsletter) {
      await stageNewsletterFor(ctx, email, args.source);
    }

    await ctx.scheduler.runAfter(0, internal.bulletinAlerts.sendConfirmation, {
      email,
      category: args.category,
      country: args.country,
      chart: args.chart,
      includesNews,
      includesNewsletter,
      priorityDate,
    });

    return { ok: true, message: NEUTRAL_REPLY };
  },
});

export const clearConfirmationCooldown = internalMutation({
  args: { email: v.string(), category: v.string(), country: v.string(), chart: alertChartValidator },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("bulletinAlerts")
      .withIndex("by_email_series", (q) =>
        q.eq("email", args.email).eq("category", args.category).eq("country", args.country).eq("chart", args.chart),
      )
      .first();
    if (row) {
      await ctx.db.patch(row._id, { lastConfirmationSentAt: undefined });
    }
    return null;
  },
});

export const sendConfirmation = internalAction({
  args: {
    email: v.string(),
    category: categoryValidator,
    country: countryValidator,
    chart: alertChartValidator,
    /**
     * Whether `subscribe` also staged a product-news opt-in for this address.
     *
     * Passed in rather than queried: `subscribe` schedules this action from
     * inside its own transaction, so a lookup here could run before the
     * staging commits and send an email that names nothing while the row
     * exists. Optional so anything already in flight when this shipped still
     * renders, and absent means "say nothing", which is the safe direction.
     */
    includesNews: v.optional(v.boolean()),
    includesNewsletter: v.optional(v.boolean()),
    /** The priority date the click will save: named in the email, so the inbox's owner sees what they confirm. */
    priorityDate: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const includesNews = args.includesNews === true;
      const includesNewsletter = args.includesNewsletter === true;
      const token = await makeUnsubscribeToken(
        args.email,
        unsubscribeSecret(),
        "bulletin-confirm",
      );
      const confirmUrl = actionUrl("/bulletin-alert/confirm", token);
      const label = seriesLabel(args.category, args.country, args.chart);
      const ownDate = longDate(args.priorityDate);

      const html = await renderOrTextOnly(
        ctx,
        "bulletinAlerts.sendConfirmation.render",
        async () => {
          const { BulletinAlertConfirm } = await import(
            "../src/emails/BulletinAlertConfirm"
          );
          return BulletinAlertConfirm({
            seriesLabel: seriesLabel(args.category, args.country),
            chart: args.chart,
            confirmUrl,
            includesNews,
            includesNewsletter,
            ownDate,
          });
        },
      );

      const result = await sendOrQueue(ctx, "bulletin-confirmation", getResend(), {
        from: FROM_EMAIL,
        to: args.email,
        subject: `Confirm your visa bulletin alert for ${label}`,
        html,
        text: [
          `You asked to be told when the State Department's ${cutoffName(args.chart)} for ${seriesLabel(args.category, args.country)} moves.`,
          "",
          "Confirm here and we'll email you when a new bulletin changes it:",
          confirmUrl,
          "",
          ...(ownDate ? [`We'll compare each new cutoff with the priority date entered: ${ownDate}.`, ""] : []),
          // The text part must not disagree with the HTML: both name the news
          // opt-in or neither does. One click confirming two things is only
          // consent for the second if the email said so.
          ...(includesNews
            ? [
                "You also asked for occasional product news. The same click confirms that.",
                "",
              ]
            : []),
          ...(includesNewsletter
            ? [
                "You also asked for the weekly digest. The same click confirms that.",
                "",
              ]
            : []),
          "If you didn't ask for this, ignore this message. We'll send one reminder tomorrow, and nothing after that.",
          "",
          "PERM Tracker",
          `${SITE_URL}/tools/i485-queue-position`,
          TEXT_LEGAL_LINE,
        ].join("\n"),
      });

      if (result.error) {
        log.error("bulletin confirmation send failed", {
          error: result.error.message,
        });
        await recordError(
          ctx,
          "action",
          "bulletinAlerts.sendConfirmation",
          new Error(`Resend: ${result.error.name}: ${result.error.message}`),
        );
        await ctx.runMutation(internal.bulletinAlerts.clearConfirmationCooldown, {
          email: args.email,
          category: args.category,
          country: args.country,
          chart: args.chart,
        });
      }
    } catch (error) {
      await recordError(ctx, "action", "bulletinAlerts.sendConfirmation", error);
      await ctx.runMutation(internal.bulletinAlerts.clearConfirmationCooldown, {
        email: args.email,
        category: args.category,
        country: args.country,
        chart: args.chart,
      });
    }
    return null;
  },
});

// ============================================================================
// Confirm / unsubscribe
// ============================================================================

async function rowsForToken(
  ctx: MutationCtx,
  token: string,
  purpose: TokenPurpose,
): Promise<Doc<"bulletinAlerts">[]> {
  const email = await verifyUnsubscribeToken(token, unsubscribeSecret(), purpose);
  if (!email) return [];
  const rows: Doc<"bulletinAlerts">[] = [];
  // A stop reaches where the account's mail went, for the week after its email changed. A confirm never does.
  for (const at of purpose.endsWith("-unsubscribe") ? await stopsReach(ctx, email) : [email]) {
    rows.push(...(await ctx.db.query("bulletinAlerts").withIndex("by_email", (q) => q.eq("email", at)).collect()));
  }
  return rows;
}

export const confirmByToken = internalMutation({
  args: { token: v.string() },
  returns: v.union(
    v.object({ email: v.string(), series: v.array(v.string()) }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const rows = await rowsForToken(ctx, args.token, "bulletin-confirm");
    if (rows.length === 0) return null;

    const confirmed: string[] = [];
    let email: string | null = null;

    for (const row of rows) {
      // Replayed confirm links must not resurrect an opt-out; only a fresh
      // subscribe (which stages pendingSeries) re-arms the row.
      if (row.unsubscribedAt !== undefined && row.pendingSeries === undefined) {
        continue;
      }
      await ctx.db.patch(row._id, {
        confirmedAt: row.confirmedAt ?? Date.now(),
        pendingSeries: undefined,
        priorityDate: row.pendingPriorityDate ?? row.priorityDate,
        pendingPriorityDate: undefined,
        unsubscribedAt: undefined,
      });
      await recordConsentAtConfirm(ctx, row.email);
      confirmed.push(`the ${cutoffName(row.chart)} for ${seriesLabel(row.category, row.country)}`);
      email = row.email;
    }

    if (email === null) return null;
    await ctx.runMutation(internal.emailPrefs.confirmNewsForEmail, { email });
    await ctx.runMutation(internal.emailPrefs.confirmNewsletterForEmail, { email });
    return { email, series: confirmed };
  },
});

export const unsubscribeByToken = internalMutation({
  args: { token: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const rows = await rowsForToken(ctx, args.token, "bulletin-unsubscribe");
    if (rows.length === 0) return false;
    const now = Date.now();
    for (const row of rows) {
      if (row.unsubscribedAt !== undefined && row.pendingSeries === undefined) continue;
      await ctx.db.patch(row._id, bulletinStopped(now));
    }
    for (const email of new Set(rows.map((r) => r.email))) await dropQueued(ctx, email, "bulletin");
    return true;
  },
});

// ============================================================================
// The sweep
// ============================================================================

/** Live, confirmed subscriptions, oldest first. The table is small. */
export const liveSubscriptions = internalQuery({
  args: {},
  returns: v.array(
    v.object({
      _id: v.id("bulletinAlerts"),
      email: v.string(),
      category: v.string(),
      country: v.string(),
      chart: alertChartValidator,
      lastSeenCutoff: v.optional(v.string()),
      lastSeenBulletin: v.optional(v.string()),
      priorityDate: v.optional(v.string()),
    }),
  ),
  handler: async (ctx) => {
    const out: {
      _id: Id<"bulletinAlerts">;
      email: string;
      category: string;
      country: string;
      chart?: AlertChart;
      lastSeenCutoff?: string;
      lastSeenBulletin?: string;
      priorityDate?: string;
    }[] = [];
    for await (const row of ctx.db
      .query("bulletinAlerts")
      .withIndex("by_alert_sweep", (q) => q.eq("unsubscribedAt", undefined))) {
      if (!row.confirmedAt) continue;
      out.push({
        _id: row._id,
        email: row.email,
        category: row.category,
        country: row.country,
        chart: row.chart,
        lastSeenCutoff: row.lastSeenCutoff,
        lastSeenBulletin: row.lastSeenBulletin,
        priorityDate: row.priorityDate,
      });
    }
    return out;
  },
});

export const recordSeen = internalMutation({
  args: {
    id: v.id("bulletinAlerts"),
    cutoff: v.string(),
    bulletinMonth: v.string(),
    sent: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const patch: Partial<Doc<"bulletinAlerts">> = {
      lastSeenCutoff: args.cutoff,
      lastSeenBulletin: args.bulletinMonth,
    };
    if (args.sent) {
      const row = await ctx.db.get(args.id);
      patch.lastAlertSentAt = Date.now();
      patch.alertCount = (row?.alertCount ?? 0) + 1;
      // The send's claim is spent (patching undefined deletes the fields).
      patch.sendingMonth = undefined;
      patch.sendingCutoff = undefined;
      patch.sendingAt = undefined;
    }
    await ctx.db.patch(args.id, patch);
    return null;
  },
});

/**
 * Claim one row's alert for a new bulletin month before anything is rendered. The hourly run, the daily run and a
 * run's own reschedule can be in flight at once and read the same rows; without a claim each emails the same move.
 * Mutations are serialised per document, so exactly one claim wins. False when the row isn't live, already holds this
 * month (or a newer one), or another sweep holds a fresh claim on it.
 *
 * A claim older than SEND_CLAIM_MS is a run that died. If its alert reached the outbox (`deliveredSince`), the email
 * went and only the record was lost: the row is recorded as told about the cutoff that claim was sending, and nothing
 * is sent. Otherwise the run died before its send, and this claim takes the row over.
 */
export const claimBulletinSend = internalMutation({
  args: { id: v.id("bulletinAlerts"), month: v.string(), cutoff: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.confirmedAt === undefined || row.unsubscribedAt !== undefined) return false;
    if (row.lastSeenBulletin === undefined || row.lastSeenBulletin >= args.month) return false;
    const now = Date.now();
    if (row.sendingMonth === args.month && row.sendingAt !== undefined) {
      if (claimHolds(row.sendingAt, now)) return false;
      if (await deliveredSince(ctx, `bulletin:${row._id}`, row.sendingAt)) {
        await ctx.db.patch(row._id, {
          lastSeenBulletin: args.month,
          lastSeenCutoff: row.sendingCutoff === undefined ? args.cutoff : row.sendingCutoff,
          lastAlertSentAt: now,
          alertCount: (row.alertCount || 0) + 1,
          sendingMonth: undefined,
          sendingCutoff: undefined,
          sendingAt: undefined,
        });
        return false;
      }
    }
    await ctx.db.patch(row._id, { sendingMonth: args.month, sendingCutoff: args.cutoff, sendingAt: now });
    return true;
  },
});

/** A claimed alert that didn't go out: free the row for the next sweep. */
export const releaseBulletinSend = internalMutation({
  args: { id: v.id("bulletinAlerts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.sendingAt === undefined) return null;
    // Patching undefined deletes the fields.
    await ctx.db.patch(row._id, { sendingMonth: undefined, sendingCutoff: undefined, sendingAt: undefined });
    return null;
  },
});

/**
 * Compare every live subscription against the newest bulletin in the archive
 * and mail the ones whose cutoff moved. Runs daily, and hourly through the
 * working day on weekdays (convex/crons.ts); cheap when nothing changed (one
 * row read, zero sends).
 */
export const sweep = internalAction({
  args: {},
  returns: v.object({ sent: v.number(), failed: v.number(), baselined: v.number() }),
  handler: async (ctx): Promise<{ sent: number; failed: number; baselined: number }> => {
    let latest: LatestBulletin;
    try {
      const read = await latestFinalAction();
      if (!read) return { sent: 0, failed: 0, baselined: 0 };
      latest = read;
    } catch (error) {
      await recordError(ctx, "action", "bulletinAlerts.sweep.read", error);
      throw error;
    }

    // Webhook subscribers hear of a new month from this same read
    // (bulletin.published). Scheduled, so it can't hold up the emails.
    await ctx.scheduler.runAfter(0, internal.webhookSweeps.bulletinSeen, { month: latest.month });
    // Browsers following a line hear when a new bulletin moves it (bulletinPushAlerts.ts); claimed per row, so
    // the hourly runs send once.
    await ctx.scheduler.runAfter(0, internal.bulletinPushAlertsSweep.sweep, {});
    // And Telegram chats following a line (convex/telegramAlerts.ts), told when it moves, as this email is.
    if (TELEGRAM_ON) await ctx.scheduler.runAfter(0, internal.telegramSend.sweepBulletin, {});

    const subs = await ctx.runQuery(internal.bulletinAlerts.liveSubscriptions, {});
    let sent = 0;
    let failed = 0;
    let baselined = 0;
    // USCIS's chart choice, asked once and only when a line has moved: null (not read) leaves the sentence out.
    let charts: UscisChartMonth[] | null | undefined;

    for (const sub of subs) {
      const cutoff = chartCells(latest, sub.chart)[sub.category]?.[sub.country];
      if (cutoff === undefined) continue; // series absent from this bulletin

      // First sighting after confirmation: baseline silently. The subscriber
      // saw the current value on the page they subscribed from; the alert
      // they asked for is the NEXT movement.
      if (sub.lastSeenCutoff === undefined || sub.lastSeenBulletin === undefined) {
        await ctx.runMutation(internal.bulletinAlerts.recordSeen, {
          id: sub._id,
          cutoff,
          bulletinMonth: latest.month,
          sent: false,
        });
        baselined += 1;
        continue;
      }

      if (latest.month <= sub.lastSeenBulletin || cutoff === sub.lastSeenCutoff) {
        // Same bulletin, or a new bulletin that left this series where it
        // was. Advance the month stamp so the next comparison is against the
        // newest bulletin, without burning a send.
        if (latest.month > sub.lastSeenBulletin) {
          await ctx.runMutation(internal.bulletinAlerts.recordSeen, {
            id: sub._id,
            cutoff,
            bulletinMonth: latest.month,
            sent: false,
          });
        }
        continue;
      }

      if (sent >= alertBatchLimit()) {
        // Remainder picked up by the rescheduled run below.
        continue;
      }
      // Another sweep is sending this one, or already has.
      if (!(await ctx.runMutation(internal.bulletinAlerts.claimBulletinSend, { id: sub._id, month: latest.month, cutoff }))) {
        continue;
      }
      const budget = await ctx.runMutation(internal.bulletinAlerts.claimAlertBudget, {});
      if (!budget) {
        await ctx.runMutation(internal.bulletinAlerts.releaseBulletinSend, { id: sub._id });
        log.error("bulletin alert budget exhausted mid-sweep; remainder waits");
        break;
      }

      let delivered = false;
      try {
        const token = await makeUnsubscribeToken(
          sub.email,
          unsubscribeSecret(),
          "bulletin-unsubscribe",
        );
        const unsubUrl = actionUrl("/bulletin-alert/unsubscribe", token);
        const prefsUrl = await prefsLink(sub.email, unsubscribeSecret(), `bulletin:${sub._id}`);
        const label = seriesLabel(sub.category, sub.country, sub.chart);
        if (charts === undefined) charts = await readUscisCharts();
        const accepted = uscisChartSentence(charts, latest.month, sub.category);
        const fromWords = cutoffInWords(sub.lastSeenCutoff);
        const toWords = cutoffInWords(cutoff);
        const lineUrl = `${SITE_URL}${linePath(sub.category, sub.country as CountryKey)}`;
        const own = BULLETIN_DATE_OPEN && sub.priorityDate ? ownDateVerdict(sub.priorityDate, cutoff, sub.chart) : null;

        const html = await renderOrTextOnly(
          ctx,
          "bulletinAlerts.sweep.render",
          async () => {
            const { BulletinMoved } = await import("../src/emails/BulletinMoved");
            return BulletinMoved({
              seriesLabel: seriesLabel(sub.category, sub.country),
              category: sub.category,
              chart: sub.chart,
              bulletinMonth: monthLabel(latest.month),
              fromCutoff: fromWords,
              toCutoff: toWords,
              way: cutoffWay(sub.lastSeenCutoff!, cutoff),
              lineUrl,
              ownCurrent: own?.current,
              ownDate: own?.line,
              acceptedChart: accepted ?? undefined,
              unsubscribeUrl: unsubUrl,
              prefsUrl,
            });
          },
        );

        // Through the daily delivery path; see convex/lib/alertDelivery.ts.
        const result = await deliverAlert(ctx, {
          email: sub.email,
          kind: "bulletin",
          ref: `bulletin:${sub._id}`,
          subject: own?.current
            ? `Your date is ${sub.chart === FILING_CHART ? "open for filing" : "current"}: ${seriesLabel(sub.category, sub.country)}, ${monthLabel(latest.month)} visa bulletin`
            : `${label} moved in the ${monthLabel(latest.month)} visa bulletin`,
          html,
          listUnsubscribe: unsubUrl,
          summary: {
            title: label,
            line: `${fromWords} to ${toWords} in the ${monthLabel(latest.month)} bulletin`,
            url: lineUrl,
            tone: "neutral",
          },
          text: [
            ...bulletinChangeLines({ month: latest.month, category: sub.category, country: sub.country, chart: sub.chart, from: sub.lastSeenCutoff, to: cutoff }),
            ...(own ? ["", own.line] : []),
            ...(accepted ? ["", accepted] : []),
            "",
            "This is the State Department's own published figure. It isn't advice",
            "and it isn't a prediction of your case.",
            "",
            `${seriesLabel(sub.category, sub.country)} month by month: ${lineUrl}`,
            "",
            ...nextStepsText(bulletinNextSteps(sub.category, own?.current)),
            `Stop these alerts: ${unsubUrl}`,
            `All your email settings: ${prefsUrl}`,
            "",
            "PERM Tracker",
            TEXT_LEGAL_LINE,
          ].join("\n"),
        });

        if (result.status === "failed") {
          failed += 1;
          log.error("bulletin alert send failed", { error: result.error });
          await recordError(
            ctx,
            "action",
            "bulletinAlerts.sweep",
            new Error(`Resend: ${result.error}`),
          );
          continue; // lastSeen NOT advanced, the claim freed below; retried next run
        }

        // Set before the record: if recordSeen throws, the claim stays, and once it lapses claimBulletinSend finds
        // this alert in the outbox and records it, instead of a later sweep sending it again.
        delivered = true;
        await ctx.runMutation(internal.bulletinAlerts.recordSeen, {
          id: sub._id,
          cutoff,
          bulletinMonth: latest.month,
          sent: true,
        });
        sent += 1;
      } catch (error) {
        failed += 1;
        await recordError(ctx, "action", "bulletinAlerts.sweep", error);
      } finally {
        if (!delivered) {
          await ctx.runMutation(internal.bulletinAlerts.releaseBulletinSend, { id: sub._id }).catch((e: unknown) => {
            log.error("releasing a bulletin send claim failed; it lapses on its own", { error: e });
          });
        }
      }
    }

    // More movements than one batch could send: resume shortly, but only if
    // this run made progress (same stall logic as the queue sweep).
    const moved = subs.length - baselined;
    if (sent === alertBatchLimit() && moved > sent && sent > 0) {
      await ctx.scheduler.runAfter(SWEEP_RESUME_DELAY_MS, internal.bulletinAlerts.sweep, {});
    }

    return { sent, failed, baselined };
  },
});

/** Claim one send from the daily bulletin-alert budget. */
export const claimAlertBudget = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const r = await checkAndRecordRateLimit(
      ctx,
      "all",
      BUDGETS.bulletinAlert.key,
      alertGlobalBudget(),
    );
    if (!r.allowed) await noteRefusal(ctx, "bulletinAlert");
    return r.allowed;
  },
});
