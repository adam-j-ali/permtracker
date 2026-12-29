/**
 * One place to see and stop everything we send to an address.
 *
 * The subscription systems grew up separately - queue-month alerts, per-case
 * status alerts, visa-bulletin alerts, the weekly digest, product news - each
 * with its own rows and its own unsubscribe. They stay separate underneath
 * (their sweep state is per-subscription and merging it would be wrong; see
 * the schema docstrings), and this module puts ONE surface over them: a
 * magic-link preference page that lists everything for an address and can
 * turn any of it off.
 *
 * ## The consent asymmetry, on purpose
 *
 * The prefs token proves the bearer can read mail at the address. That is
 * enough to STOP mail (idempotent, self-harming at worst - same reasoning as
 * every unsubscribe token in this codebase) and it is NOT treated as consent
 * to START mail. Turning anything on goes through the flow that owns it: the
 * alert forms (double opt-in) or the signed-in settings page (login). A page
 * that could re-enable sending off a replayable, never-expiring link would be
 * exactly the resurrection path the staged-pending discipline exists to
 * block.
 *
 * One thing the page does offer is a Confirm for a sign-up already asked for
 * and still waiting (lib/waitingSignups.ts). That's the second half of the
 * same double opt-in: the request came through the form, and the emailed link
 * proves the inbox as the confirmation email would have. An address with
 * nothing waiting gets nothing to press, a stop still takes a new request to
 * undo, and a signed-in list never carries these links.
 *
 * ## Product news for anonymous subscribers
 *
 * `newsSubscribers` rows are created UNCONFIRMED by a checkbox on an alert
 * form and confirmed by the same double-opt-in click that confirms the alert.
 * The confirmation email names both, which is the only thing that makes one
 * click legitimate consent for two things: a reader who is told they are
 * confirming an alert and silently signed up for a mailing list has not
 * consented to the mailing list.
 *
 * ## The flag is THREADED, never queried
 *
 * Each alert `subscribe` mutation takes a `news` boolean, stages the row
 * itself through `stageNewsFor`, and passes `includesNews` on to its
 * `sendConfirmation` action. That looks roundabout next to "let the send
 * action look up whether a row is staged", and the roundabout version is the
 * correct one: `subscribe` schedules the confirmation from inside its own
 * transaction, so a query at send time can run before the staging commits and
 * would then send an email that says nothing about news for a row that IS
 * staged. Threading the flag makes the email and the row one write.
 *
 * The staging sits on the accepted path only - past the shape checks, past the
 * per-address cooldown, past the global budget - so it happens exactly when a
 * confirmation email goes out. That is stricter than the HTTP-layer version it
 * replaced, which staged on any `ok` response: a request the cooldown absorbed
 * sent no email, staged news anyway, and left the reader's earlier
 * confirmation link able to opt them into something it never mentioned.
 *
 * Signed-in users' marketing consent stays in Resend, untouched by any of this
 * except "unsubscribe from everything", which marks the Resend contact
 * unsubscribed. The contact is kept: it's the record of the choice.
 *
 * @module convex/emailPrefs
 */

import { followScope } from "../src/lib/employerCaseMoves";
import { groupWords } from "./lib/policyAlerts";
import { followWords } from "./lib/postedAlerts";
import { isWaitTarget } from "./lib/visaWaitFollows";
import type { ReactElement } from "react";

import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { SITE_URL, actionUrl } from "./lib/links";
import { getCurrentUserIdOrNull, getUserByEmail, isEmailVerified } from "./lib/auth";
import {
  makeUnsubscribeToken,
  verifyUnsubscribeToken,
} from "./lib/unsubscribeToken";
import { recordError } from "./lib/errorRecording";
import { dropQueued, dropRetries } from "./lib/alertOutboxStore";
import { turnOffAlerts, turnOffNewsAndDigest } from "./lib/listMailOff";
import { alertChartValidator } from "./lib/bulletinChartWords";
import { bulletinStopped } from "./lib/bulletinDate";
import { followStopped } from "./lib/followRow";
import { deleteWatch, watchStateFor } from "./lib/uscisWatchStore";
import { openMoveFrom, stopsReach } from "./lib/movedFrom";

/**
 * Render the React template, or fall back to text only.
 *
 * Same shape as the alert modules: a template that fails to render must not
 * cost the reader their email. `sendEmailWithRetry` sends the `text` body
 * regardless, so an undefined `html` degrades to exactly the plain-text
 * message this email used to be.
 */
async function renderOrTextOnly(
  ctx: Parameters<typeof recordError>[0],
  where: string,
  build: () => Promise<ReactElement>,
): Promise<string | undefined> {
  try {
    const { render } = await import("react-email");
    return await render(await build());
  } catch (error) {
    log.error("email render failed, sending text only", { where });
    await recordError(ctx, "action", where, error);
    return undefined;
  }
}
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { recordConsentAtConfirm } from "./lib/policyConsentStore";
import { stageNewsFor } from "./lib/newsConsent";
import { removeWaiting, waitingSignups } from "./lib/waitingSignups";
import { createLogger } from "./lib/logging";
import { connectionThrottleReply } from "./lib/throttleReply";
import {
  QUEUED_LINK_REPLY,
  admitConfirmation,
  confirmationWouldWait,
  queueConfirmation,
  replayArgs,
} from "./confirmationQueue";
import { MS_PER_HOUR, MS_PER_MINUTE } from "./lib/time";
import { isPlausibleEmail } from "./lib/emailShape";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";

const log = createLogger("EmailPrefs");

/**
 * Preference-link requests per connection per hour. The daily pool is
 * BUDGETS.prefsLink (convex/lib/alertBudgets.ts, held to the ledger in
 * convex/caseAlerts.ts).
 */
const PREFS_IP_LIMIT = { limit: 30, windowMs: MS_PER_HOUR };
const PREFS_COOLDOWN_MS = 10 * MS_PER_MINUTE;

const NEUTRAL_REPLY =
  "If we send anything to that address, a preferences link is on its way.";

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

// ============================================================================
// Product-news consent (rides the alert double-opt-in)
// ============================================================================

/**
 * Stage a news opt-in for an address. Inert until an alert confirm lands.
 *
 * A thin wrapper over `stageNewsFor` so the same write is reachable as a
 * standalone mutation. The three alert `subscribe` mutations call the helper
 * directly instead, because a mutation cannot `runMutation` and the staging
 * has to land in the transaction that schedules the confirmation email. See
 * the module docstring.
 */
export const stageNews = internalMutation({
  args: { email: v.string(), source: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    await stageNewsFor(ctx, args.email, args.source);
    return null;
  },
});

/**
 * Confirm a staged news opt-in, called from the alert confirm handlers.
 *
 * A confirm click proves the inbox, and the confirmation email that carried
 * the link names the news opt-in whenever one was staged. An address with no
 * staged row is a no-op. An address that opted out earlier is re-confirmed
 * ONLY if a fresh stage happened after the opt-out (createdAt > unsubscribedAt),
 * which is the same only-a-new-request-can-resurrect rule the alert rows use.
 */
export const confirmNewsForEmail = internalMutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    const row = await ctx.db
      .query("newsSubscribers")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (!row) return null;
    if (row.unsubscribedAt !== undefined && row.createdAt <= row.unsubscribedAt) {
      return null;
    }
    if (row.confirmedAt === undefined || row.unsubscribedAt !== undefined) {
      await ctx.db.patch(row._id, {
        confirmedAt: row.confirmedAt ?? Date.now(),
        unsubscribedAt: undefined,
      });
      await recordConsentAtConfirm(ctx, email);
    }
    return null;
  },
});

/** The digest list, confirmed by the same click and under the same rules. */
export const confirmNewsletterForEmail = internalMutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    const row = await ctx.db
      .query("newsletterSubscribers")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (!row) return null;
    if (row.unsubscribedAt !== undefined && row.createdAt <= row.unsubscribedAt) {
      return null;
    }
    if (row.confirmedAt === undefined || row.unsubscribedAt !== undefined) {
      await ctx.db.patch(row._id, {
        confirmedAt: row.confirmedAt ?? Date.now(),
        unsubscribedAt: undefined,
      });
      await recordConsentAtConfirm(ctx, email);
    }
    return null;
  },
});

// ============================================================================
// The magic link
// ============================================================================

/**
 * Request a preferences link. Neutral reply regardless of whether the address
 * is known - answering differently would make this endpoint an oracle for
 * "does this address subscribe to anything here".
 */
export const requestLink = internalMutation({
  args: {
    email: v.string(),
    ip: v.optional(v.string()),
    /**
     * Set only by the confirmation queue's drain (convex/confirmationQueue.ts)
     * when it replays a request a full pool held back: the per-IP limit was
     * passed on the first call and the drain measured the account's room, so
     * both are skipped. Every per-address check still runs.
     */
    fromQueue: v.optional(v.boolean()),
  },
  returns: v.object({
    ok: v.boolean(),
    message: v.string(),
    throttled: v.optional(v.boolean()),
    /** True when a full pool queued it (convex/confirmationQueue.ts). */
    queued: v.optional(v.boolean()),
  }),
  handler: async (ctx, args) => {
    const email = args.email.trim().toLowerCase();
    if (!isPlausibleEmail(email)) {
      return { ok: false, message: "That email address doesn't look right." };
    }

    const ip = args.ip?.trim();
    if (ip && ip !== "unknown" && !args.fromQueue) {
      const perIp = await checkAndRecordRateLimit(ctx, ip, "prefs_link_ip", PREFS_IP_LIMIT);
      if (!perIp.allowed) {
        return { ok: false, message: connectionThrottleReply(perIp.resetInMs), throttled: true };
      }
    }

    // Per-address cooldown, tracked on the rateLimits table keyed by the
    // address (no subscriber row is guaranteed to exist to stamp). A replay
    // from the queue skips it: this same request recorded it when it was
    // queued, so the check would swallow the very email being released.
    if (!args.fromQueue) {
      const cooldown = await checkAndRecordRateLimit(ctx, email, "prefs_link_addr", {
        limit: 1,
        windowMs: PREFS_COOLDOWN_MS,
      });
      if (!cooldown.allowed) {
        return { ok: true, message: NEUTRAL_REPLY };
      }

      // An address we hold nothing for gets no email and charges no pool: a
      // link would only show an empty page, and sending it let a script mail
      // any address under our name. The reply is the one a held address gets
      // at this moment, so it still says nothing about the address. (The one
      // gap: a queue holding all 1,000 waiting requests refuses a held
      // address and not this one.)
      if (!(await holdsAnything(ctx, email))) {
        return (await confirmationWouldWait(ctx, "prefsLink"))
          ? { ok: true, message: QUEUED_LINK_REPLY, queued: true }
          : { ok: true, message: NEUTRAL_REPLY };
      }

      // A full pool queues the request (convex/confirmationQueue.ts).
      const budget = await admitConfirmation(ctx, "prefsLink");
      if (!budget.allowed) {
        log.warn("confirmation can't send now (its pool or the day's count); queueing");
        return queueConfirmation(ctx, {
          kind: "prefs",
          pool: "prefsLink",
          email,
          args: replayArgs(args),
          resetInMs: budget.resetInMs,
          what: "preference links",
        });
      }
    }

    await ctx.scheduler.runAfter(0, internal.emailPrefs.sendLink, { email });
    return { ok: true, message: NEUTRAL_REPLY };
  },
});

/** Send the magic link. */
export const sendLink = internalAction({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const token = await makeUnsubscribeToken(args.email, unsubscribeSecret(), "prefs");
      const url = actionUrl("/prefs", token);

      const html = await renderOrTextOnly(ctx, "emailPrefs.sendLink.render", async () => {
        const { EmailPreferencesLink } = await import("../src/emails/EmailPreferencesLink");
        return EmailPreferencesLink({ prefsUrl: url });
      });

      const result = await sendOrQueue(ctx, "prefs-link", getResend(), {
        from: FROM_EMAIL,
        to: args.email,
        subject: "Your PERM Tracker email preferences",
        html,
        text: [
          "Here's the link to see and change everything PERM Tracker sends to this address:",
          "",
          url,
          "",
          "The page lists your alerts and lets you turn any of them off, or stop everything at once.",
          "Turning something new on always happens from the site itself, never from this link.",
          "",
          "If you didn't ask for this, ignore it. Nothing changes unless the link is used.",
          "",
          "PERM Tracker",
          SITE_URL,
          TEXT_LEGAL_LINE,
        ].join("\n"),
      });
      if (result.error) {
        log.error("prefs link send failed", { error: result.error.message });
        await recordError(
          ctx,
          "action",
          "emailPrefs.sendLink",
          new Error(`Resend: ${result.error.name}: ${result.error.message}`),
        );
      }
    } catch (error) {
      await recordError(ctx, "action", "emailPrefs.sendLink", error);
    }
    return null;
  },
});

// ============================================================================
// State for the page, and the switches (off only)
// ============================================================================

/** The kinds a sign-up can wait in (WaitingKind). */
export const waitingKind = v.union(
  v.literal("case"),
  v.literal("uscis"),
  v.literal("queue"),
  v.literal("bulletin"),
  v.literal("employer"),
  v.literal("block"),
  v.literal("month"),
  v.literal("posted"),
  v.literal("policy"),
  v.literal("newsletter"),
  v.literal("news"),
);

export const stateValidator = v.object({
  email: v.string(),
  queueAlerts: v.array(
    v.object({
      id: v.id("dolQueueAlerts"),
      filingMonth: v.string(),
      queue: v.string(),
      confirmed: v.boolean(),
      notified: v.boolean(),
      active: v.boolean(),
    }),
  ),
  caseAlerts: v.array(
    v.object({
      id: v.id("caseStatusAlerts"),
      caseNumber: v.string(),
      confirmed: v.boolean(),
      closed: v.boolean(),
      active: v.boolean(),
    }),
  ),
  uscisAlerts: v.array(
    v.object({
      id: v.id("uscisWatches"),
      receipt: v.string(),
      confirmed: v.boolean(),
      active: v.boolean(),
      status: v.union(v.string(), v.null()),
      checkedAt: v.union(v.number(), v.null()),
      notFound: v.boolean(),
    }),
  ),
  bulletinAlerts: v.array(
    v.object({
      id: v.id("bulletinAlerts"),
      category: v.string(),
      country: v.string(),
      chart: alertChartValidator,
      confirmed: v.boolean(),
      active: v.boolean(),
    }),
  ),
  employerAlerts: v.array(
    v.object({
      id: v.id("employerAlerts"),
      slug: v.string(),
      employerName: v.string(),
      /** The size of the follow: every case, or group moves only. */
      scope: v.union(v.literal("group"), v.literal("each")),
      /** What a follow of open jobs keeps to. */
      jobTitle: v.optional(v.string()),
      jobState: v.optional(v.string()),
      jobSays: v.optional(v.union(v.literal("yes"), v.literal("unsaid"))),
      confirmed: v.boolean(),
      active: v.boolean(),
    }),
  ),
  blockAlerts: v.array(
    v.object({
      id: v.id("blockAlerts"),
      block: v.string(),
      form: v.optional(v.string()),
      confirmed: v.boolean(),
      active: v.boolean(),
    }),
  ),
  /** USCIS filing months followed (convex/monthAlerts.ts); an answered one is no longer active. */
  monthAlerts: v.array(
    v.object({
      id: v.id("monthAlerts"),
      form: v.string(),
      month: v.string(),
      confirmed: v.boolean(),
      answered: v.boolean(),
      active: v.boolean(),
    }),
  ),
  /** USCIS posted times followed (convex/postedAlerts.ts): a form's, or a field office's I-485 or N-400 time. */
  postedAlerts: v.array(
    v.object({
      id: v.id("postedAlerts"),
      form: v.string(),
      office: v.optional(v.string()),
      /** What it's about, in words: "the I-485". */
      what: v.string(),
      label: v.string(),
      confirmed: v.boolean(),
      active: v.boolean(),
    }),
  ),
  /** Policy changes followed (convex/policyAlerts.ts), the kinds in words. */
  policyAlerts: v.array(v.object({ id: v.id("policyAlerts"), what: v.string(), confirmed: v.boolean(), active: v.boolean() })),
  news: v.boolean(),
  newsletter: v.boolean(),
  /** Null when no account exists for the address. */
  weeklyDigest: v.union(v.boolean(), v.null()),
  /** Sign-ups waiting for a confirmation (lib/waitingSignups.ts): only behind the emailed link, never for a signed-in list. */
  waiting: v.optional(
    v.array(
      v.object({
        kind: waitingKind,
        confirm: v.union(v.string(), v.null()),
        items: v.array(v.object({ id: v.optional(v.string()), detail: v.string() })),
      }),
    ),
  ),
  /** The account that used this address moved to another one in the last week. The emailed link's page only. */
  moved: v.optional(v.boolean()),
});

/** Does any alert, digest, news or account row exist for this address? */
async function holdsAnything(ctx: QueryCtx, email: string): Promise<boolean> {
  for (const table of ["dolQueueAlerts", "caseStatusAlerts", "bulletinAlerts", "employerAlerts", "blockAlerts", "monthAlerts", "postedAlerts", "policyAlerts", "uscisWatches"] as const) {
    if (await ctx.db.query(table).withIndex("by_email", (q) => q.eq("email", email)).first()) return true;
  }
  for (const table of ["newsSubscribers", "newsletterSubscribers"] as const) {
    if (await ctx.db.query(table).withIndex("by_email", (q) => q.eq("email", email)).first()) return true;
  }
  const user = await getUserByEmail(ctx, email);
  return user !== null && !user.deletedAt;
}

export async function stateForEmail(ctx: QueryCtx, email: string) {
  const queueRows = await ctx.db
    .query("dolQueueAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  const caseRows = await ctx.db
    .query("caseStatusAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  const bulletinRows = await ctx.db
    .query("bulletinAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  const employerRows = await ctx.db
    .query("employerAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  const blockRows = await ctx.db
    .query("blockAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  const monthRows = await ctx.db
    .query("monthAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  const postedRows = await ctx.db
    .query("postedAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  const policyRows = await ctx.db
    .query("policyAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .collect();
  const news = await ctx.db
    .query("newsSubscribers")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();
  const newsletter = await ctx.db
    .query("newsletterSubscribers")
    .withIndex("by_email", (q) => q.eq("email", email))
    .first();

  let weeklyDigest: boolean | null = null;
  const user = await getUserByEmail(ctx, email);
  if (user && !user.deletedAt) {
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", user._id))
      .unique();
    if (profile) weeklyDigest = profile.emailWeeklyDigest !== false;
  }

  return {
    email,
    queueAlerts: queueRows.map((r) => ({
      id: r._id,
      filingMonth: r.filingMonth,
      queue: r.queue ?? "perm",
      confirmed: r.confirmedAt !== undefined,
      notified: r.notifiedAt !== undefined,
      active: r.unsubscribedAt === undefined && r.confirmedAt !== undefined,
    })),
    caseAlerts: caseRows.map((r) => ({
      id: r._id,
      caseNumber: r.caseNumber,
      confirmed: r.confirmedAt !== undefined,
      closed: r.caseClosedAt !== undefined,
      active:
        r.unsubscribedAt === undefined &&
        r.confirmedAt !== undefined &&
        r.caseClosedAt === undefined,
    })),
    uscisAlerts: await watchStateFor(ctx, email),
    bulletinAlerts: bulletinRows.map((r) => ({
      id: r._id,
      category: r.category,
      country: r.country,
      chart: r.chart,
      confirmed: r.confirmedAt !== undefined,
      active: r.unsubscribedAt === undefined && r.confirmedAt !== undefined,
    })),
    employerAlerts: employerRows.map((r) => ({
      id: r._id,
      slug: r.slug,
      employerName: r.employerName,
      scope: followScope(r.scope),
      jobTitle: r.jobTitle,
      jobState: r.jobState,
      jobSays: r.jobSays,
      confirmed: r.confirmedAt !== undefined,
      active: r.unsubscribedAt === undefined && r.confirmedAt !== undefined,
    })),
    blockAlerts: blockRows.map((r) => ({
      id: r._id,
      block: r.block,
      form: r.form,
      confirmed: r.confirmedAt !== undefined,
      active: r.unsubscribedAt === undefined && r.confirmedAt !== undefined,
    })),
    monthAlerts: monthRows.map((r) => ({
      id: r._id,
      form: r.form,
      month: r.month,
      confirmed: r.confirmedAt !== undefined,
      answered: r.answeredAt !== undefined,
      active: r.unsubscribedAt === undefined && r.confirmedAt !== undefined && r.answeredAt === undefined,
    })),
    postedAlerts: postedRows.map((r) => ({
      id: r._id,
      form: r.form,
      ...(r.office !== undefined ? { office: r.office } : {}),
      what: followWords(r),
      label: isWaitTarget(r) ? `Visa wait: ${followWords(r)}` : `Posted time for ${followWords(r)}`,
      confirmed: r.confirmedAt !== undefined,
      active: r.unsubscribedAt === undefined && r.confirmedAt !== undefined,
    })),
    policyAlerts: policyRows.map((r) => ({
      id: r._id,
      what: groupWords(r.groups),
      confirmed: r.confirmedAt !== undefined,
      active: r.unsubscribedAt === undefined && r.confirmedAt !== undefined,
    })),
    news: news !== null && news.confirmedAt !== undefined && news.unsubscribedAt === undefined,
    newsletter:
      newsletter !== null && newsletter.confirmedAt !== undefined && newsletter.unsubscribedAt === undefined,
    weeklyDigest,
  };
}

/** What the emailed link's page shows: everything on, and every sign-up still waiting, with its confirm link. */
async function linkStateFor(ctx: QueryCtx, email: string) {
  // For the week after an account moved off the address, its page says so and offers the stop. The new address and what
  // it gets are never shown: this inbox may be someone else's now.
  const moved = (await openMoveFrom(ctx, email)) !== null;
  return { ...(await stateForEmail(ctx, email)), waiting: await waitingSignups(ctx, email, unsubscribeSecret()), ...(moved ? { moved } : {}) };
}

/**
 * Everything we hold for the address behind a prefs token.
 *
 * A mutation rather than a query ONLY because it shares `linkStateFor` with
 * the switches below; it writes nothing.
 */
export const stateByToken = internalMutation({
  args: { token: v.string() },
  returns: v.union(stateValidator, v.null()),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "prefs");
    if (!email) return null;
    return await linkStateFor(ctx, email);
  },
});

export const disableKind = v.union(
  v.literal("queue"),
  v.literal("case"),
  v.literal("uscis"),
  v.literal("bulletin"),
  v.literal("employer"),
  v.literal("block"),
  v.literal("month"),
  v.literal("posted"),
  v.literal("policy"),
  v.literal("news"),
  v.literal("newsletter"),
  v.literal("digest"),
  /** Every alert kind at once (the daily bundle's one-click); not news or digests. */
  v.literal("alerts"),
);

export type DisableKind = typeof disableKind.type;

/**
 * Turn ONE thing off for an address. Off only - see the module docstring for
 * why no surface here ever turns anything on.
 *
 * The id names the row and the ADDRESS wins: a row that doesn't belong to
 * `email` is never touched, so a guessed or leaked id can't cancel someone
 * else's alert. Shared by the emailed link (address from the token),
 * Settings and the extension (address from the signed-in account), and the
 * API's watches (address from the key's account, convex/webhooks.ts).
 */
export async function disableForEmail(
  ctx: MutationCtx,
  email: string,
  kind: DisableKind,
  id: string | undefined,
): Promise<void> {
  const now = Date.now();

  if (kind === "news" || kind === "newsletter") {
    const row = await ctx.db
      .query(kind === "news" ? "newsSubscribers" : "newsletterSubscribers")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (row && row.unsubscribedAt === undefined) {
      await ctx.db.patch(row._id, { unsubscribedAt: now });
    }
    if (kind === "newsletter") await dropRetries(ctx, email, (r) => r.kind === "digest");
    // Product news goes out through the mail provider's own list, so the stop is put on its
    // contact at once. Until Nov 11 2026 it waited for the next sync to remove the contact.
    if (kind === "news") {
      // An account with no contact yet gets one, already stopped: the next product update would have added it.
      const account = await getUserByEmail(ctx, email);
      await ctx.scheduler.runAfter(0, internal.marketingEmail.setContactUnsubscribed, {
        email,
        createIfMissing: account !== null && !account.deletedAt,
      });
    }
    return;
  }
  if (kind === "digest") {
    await ctx.runMutation(internal.notifications.unsubscribeWeeklyByEmail, { email });
    await dropRetries(ctx, email, (r) => r.kind === "notification:sendWeeklyDigestEmail");
    return;
  }
  if (kind === "alerts") {
    await turnOffAlerts(ctx, email, now);
    return;
  }
  if (!id) return;

  // Each alert table clears its own staged change, so a replayed confirm
  // link can't bring the row back.
  if (kind === "queue") {
    const wanted = ctx.db.normalizeId("dolQueueAlerts", id);
    const row = wanted ? await ctx.db.get(wanted) : null;
    if (row && row.email === email && row.unsubscribedAt === undefined) {
      await ctx.db.patch(row._id, { unsubscribedAt: now, pendingFilingMonth: undefined });
      await dropQueued(ctx, email, `queue:${row._id}`);
    }
  } else if (kind === "case") {
    const wanted = ctx.db.normalizeId("caseStatusAlerts", id);
    const row = wanted ? await ctx.db.get(wanted) : null;
    if (row && row.email === email && row.unsubscribedAt === undefined) {
      await ctx.db.patch(row._id, { unsubscribedAt: now, pendingCaseNumber: undefined });
      await dropQueued(ctx, email, `case:${row._id}`);
      // The PERMs this wage request may have led to go with its alerts.
      await dropQueued(ctx, email, `match:${row._id}`);
    }
  } else if (kind === "uscis") {
    // Deleted, not tombstoned: the beta holds a receipt only while it's watched (convex/lib/uscisWatchStore.ts).
    const wanted = ctx.db.normalizeId("uscisWatches", id);
    const row = wanted ? await ctx.db.get(wanted) : null;
    if (row && row.email === email) {
      await deleteWatch(ctx, row);
      await dropQueued(ctx, email, `uscis:${row._id}`);
    }
  } else if (kind === "bulletin") {
    const wanted = ctx.db.normalizeId("bulletinAlerts", id);
    const row = wanted ? await ctx.db.get(wanted) : null;
    if (row && row.email === email && row.unsubscribedAt === undefined) {
      await ctx.db.patch(row._id, bulletinStopped(now));
      await dropQueued(ctx, email, `bulletin:${row._id}`);
    }
  } else if (kind === "block") {
    const wanted = ctx.db.normalizeId("blockAlerts", id);
    const row = wanted ? await ctx.db.get(wanted) : null;
    if (row && row.email === email && row.unsubscribedAt === undefined) {
      await ctx.db.patch(row._id, { unsubscribedAt: now, pendingBlock: undefined, pendingForm: undefined });
      await dropQueued(ctx, email, `block:${row._id}`);
    }
  } else if (kind === "month") {
    const wanted = ctx.db.normalizeId("monthAlerts", id);
    const row = wanted ? await ctx.db.get(wanted) : null;
    if (row && row.email === email && row.unsubscribedAt === undefined) {
      await ctx.db.patch(row._id, { unsubscribedAt: now, pendingMonth: undefined, confirmationOwed: undefined });
      await dropQueued(ctx, email, `month:${row._id}`);
    }
  } else if (kind === "posted") {
    const wanted = ctx.db.normalizeId("postedAlerts", id);
    const row = wanted ? await ctx.db.get(wanted) : null;
    if (row && row.email === email && row.unsubscribedAt === undefined) {
      await ctx.db.patch(row._id, { unsubscribedAt: now, pending: undefined, confirmationOwed: undefined, sendingAt: undefined });
      await dropQueued(ctx, email, `posted:${row._id}`);
    }
  } else if (kind === "policy") {
    const wanted = ctx.db.normalizeId("policyAlerts", id);
    const row = wanted ? await ctx.db.get(wanted) : null;
    if (row && row.email === email && row.unsubscribedAt === undefined) {
      await ctx.db.patch(row._id, { unsubscribedAt: now, pendingGroups: undefined, sendingAt: undefined });
      await dropQueued(ctx, email, `policy:${row._id}`);
    }
  } else {
    const wanted = ctx.db.normalizeId("employerAlerts", id);
    const row = wanted ? await ctx.db.get(wanted) : null;
    if (row && row.email === email && row.unsubscribedAt === undefined) {
      await ctx.db.patch(row._id, followStopped(now));
      await dropQueued(ctx, email, `employer:${row._id}`);
    }
  }
}

/** Turn ONE thing off, for the address a prefs token proves. */
export const disableByToken = internalMutation({
  args: {
    token: v.string(),
    kind: disableKind,
    /** Row id for the row-backed kinds; ignored for news/newsletter/digest. */
    id: v.optional(v.string()),
  },
  returns: v.union(stateValidator, v.null()),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "prefs");
    if (!email) return null;
    for (const at of await stopsReach(ctx, email)) await disableForEmail(ctx, at, args.kind, args.id);
    return await linkStateFor(ctx, email);
  },
});

/** Take back ONE waiting sign-up, for the address a prefs token proves. An alert already on stays on. */
export const removeWaitingByToken = internalMutation({
  args: { token: v.string(), kind: waitingKind, id: v.optional(v.string()) },
  returns: v.union(stateValidator, v.null()),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "prefs");
    if (!email) return null;
    await removeWaiting(ctx, email, args.kind, args.id);
    return await linkStateFor(ctx, email);
  },
});

// ============================================================================
// The same list for a signed-in account
//
// Settings shows everything sent to the account's own address, alerts and the
// weekly digest included, so a signed-in person never needs the emailed link.
// The address comes from the account, never from the caller.
// ============================================================================

async function accountEmail(ctx: QueryCtx): Promise<string | null> {
  const userId = await getCurrentUserIdOrNull(ctx);
  if (!userId) return null;
  const user = await ctx.db.get(userId);
  if (!user || user.deletedAt || !user.email) return null;
  // Only a proved address: an account whose code was never entered may hold someone else's, and what's sent there
  // (watched case numbers, queue months, follows) is theirs. Same rule as API keys and case alerts.
  if (!(await isEmailVerified(ctx, userId))) return null;
  return user.email.toLowerCase().trim();
}

/** Everything sent to the signed-in account's address. Null when signed out. */
export const mine = query({
  args: {},
  returns: v.union(stateValidator, v.null()),
  handler: async (ctx) => {
    const email = await accountEmail(ctx);
    return email ? await stateForEmail(ctx, email) : null;
  },
});

/** Turn one thing off for the signed-in account's address. */
export const turnOffMine = mutation({
  args: { kind: disableKind, id: v.optional(v.string()) },
  returns: v.union(stateValidator, v.null()),
  handler: async (ctx, args) => {
    const email = await accountEmail(ctx);
    if (!email) return null;
    await disableForEmail(ctx, email, args.kind, args.id);
    return await stateForEmail(ctx, email);
  },
});

/**
 * Stop everything at once: every alert row tombstoned, news off, weekly
 * digest off, and the Resend marketing contact marked unsubscribed (kept, so
 * the stop is on record: see `marketingEmail.setContactUnsubscribed`).
 */
export const unsubscribeAllByToken = internalMutation({
  args: { token: v.string() },
  returns: v.union(stateValidator, v.null()),
  handler: async (ctx, args) => {
    const email = await verifyUnsubscribeToken(args.token, unsubscribeSecret(), "prefs");
    if (!email) return null;
    const now = Date.now();

    const reach = await stopsReach(ctx, email);
    for (const at of reach) {
      await turnOffAlerts(ctx, at, now);
      await turnOffNewsAndDigest(ctx, at, now);
    }
    await ctx.runMutation(internal.notifications.unsubscribeWeeklyByEmail, { email });
    // The stop goes on the address's contact at the mail provider (an action: external API). The contact is
    // kept, marked unsubscribed, and created that way for an account that has none: the list is filled
    // from the accounts before each product update, so a stop that left no contact was undone by it.
    for (const at of reach) {
      const account = await getUserByEmail(ctx, at);
      await ctx.scheduler.runAfter(0, internal.marketingEmail.setContactUnsubscribed, {
        email: at,
        createIfMissing: account !== null && !account.deletedAt,
      });
    }

    return await linkStateFor(ctx, email);
  },
});
