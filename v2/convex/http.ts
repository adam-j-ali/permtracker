import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { TimelineWire } from "./communityTimelines";
import { PERM_LINES } from "./bulletinStart";
import { BULLETIN_DATE_OPEN } from "./lib/bulletinDateOpen";
import { FILING_CHART } from "./lib/bulletinChartWords";
import { ALERT_CATEGORIES, LINE_CATEGORY_SHORT, LINE_COUNTRY_SHORT, LINE_PAGE_COUNTRIES } from "./lib/bulletinLineNames";
import type { CountryKey } from "./lib/perm/calculators/priorityDate";
import { openForms } from "./lib/formTimeline";
import { ASYLUM_TIMELINES_OPEN } from "./lib/asylumTimeline";
import { BIOMETRICS_OUTCOME_OPEN, CONSULATE_OPEN, CONSULATE_STEPS_OPEN, DENIED_DATES_OPEN, figureDates, HELD_STATUS_OPEN, I130_INTERVIEW_OPEN, INTERVIEW_COVERED_OPEN, INTERVIEW_FOR_OPEN, INTERVIEW_SCHEDULED_OPEN, MAX_ACCOUNT_EVENTS, MAX_CONTACTS, MAX_MORE_RFES, MAX_PAPERS, NOID_OPEN, NVC_TIMELINE_OPEN, PAPERS_OPEN, PRIORITY_DATE_OPEN, timelineTextFields, WORK_DETAILS_OPEN } from "./lib/communityTimeline";
import type { BoardRow } from "./lib/communityTimeline";
import { LISTED_COLUMNS, listedSearchRows } from "./lib/listedRows";
import { LISTED_SEARCH_OPEN } from "./lib/listedSearchText";
import { consulateListed, type ReportWire } from "./consularReports";
import { POST_SLUG, REPORT_FIELD_KEYS } from "./lib/consularReport";
import { auth } from "./auth";
import { recordError } from "./lib/errorRecording";
import { isLiveContactEventType } from "./marketingWebhook";
import { refusedCodeFrom, undeliverableFrom } from "./lib/resendEvents";
import { Webhook } from "svix";
import { verifyUnsubscribeToken } from "./lib/unsubscribeToken";
import { ALERT_USE_PAGE, alertUsePurpose, isAlertUse } from "./lib/alertUses";
import { POLICY_CHANGE_SUMMARIES, POLICY_CONSENT_VERSION, isPolicyVersion, policyAcceptPurpose } from "./lib/policyConsent";
import {
  badLinkPage,
  bulletinStartPage,
  escapeHtml,
  htmlPage,
  messagePage,
  prefsPage,
  ratingPage,
  ratingThanksPage,
  roadOfferHtml,
  type PrefsState,
} from "./lib/mailPages";
import { RATING_PATH, parseScore, ratedThing } from "./alertRatings";
import { checkForm, FORM_CHECK_ACTIONS, FORM_CHECK_FAILED, formCheckOpen } from "./lib/formCheck";
import { checkNote, checkReview, isHoneypot, isQuick, REVIEW_BODY_MAX } from "./lib/siteReview";
import { openEmail } from "./lib/sealedEmail";
import { newNoteToken, noteKeyOf } from "./lib/reviewNoteKey";
import { REVIEW_EDIT_OPEN } from "./lib/reviewEdit";
import { reviewLinkFor, THANKS as SITE_REVIEW_THANKS } from "./siteReviews";
import { programOf } from "../src/lib/flagCaseNumber";
import { LIST_ENTRIES_MAX } from "../src/lib/caseList";
import { bulletinAlertUrl, confirmOffers } from "./lib/alertNextSteps";
import { matchPromises } from "./lib/matchWords";
import { DAILY_MOVES, DAILY_MOVES_PROMISE, FORM_RE, blockFollowName, isFollowable, isWalkBlock, parseBlockDayMoves, parseBlockUpdate } from "./lib/blockUpdate";
import { parseBlockQueue } from "./lib/blockQueue";
import { yearNotStarted } from "./lib/receiptBlocks";
import { FILING_MONTH_ALERTS_CLOSED, consulateMonthAlertsOpen, consulateOfKey, filingMonthAlertsOpen, monthTarget, parseConsulateUpdate, parseMonthUpdate } from "./lib/monthAlerts";
import { cleanGroups, confirmQuestion, followLine, offeredAfter, parsePolicyUpdate } from "./lib/policyAlerts";
import { followTarget, parsePostedUpdate } from "./lib/postedAlerts";
import { parseVisaWaitUpdate, waitTargetOf } from "./lib/visaWaitFollows";
import { ISO_MONTH_RE } from "./lib/months";
import { isDolQueue, MAIL_KINDS, PREFS_KINDS, seriesLabel, SUBSCRIBER_KINDS, type PrefsKind, type WaitingKind } from "./lib/mailKinds";
import { REMINDER_CONFIRM_PATH, REMINDER_DECLINE_PATH, REMINDER_STOP_PATH } from "./lib/reminderRecipients";

const isWaitingKind = (k: string): k is WaitingKind => (SUBSCRIBER_KINDS as readonly string[]).includes(k);
const isPrefsKind = (k: string): k is PrefsKind => (PREFS_KINDS as readonly string[]).includes(k);
import { SLUG_RE as EMPLOYER_SLUG_RE, courtFigures, employerNameFor, h1bEmployerNameFor } from "./employerAlerts";
import { firmFollowKey, firmFollowOpen } from "./lib/firmFollow";
import { courtFollowKey, courtFollowOpen } from "./lib/courtFollow";
import { promiseOf, stopWords, type FollowKind } from "./lib/followKinds";
import { h1bFollowKey, h1bFollowOpen } from "./lib/h1bFollow";
import { SEARCH_NAME, jobSearchKey, jobSearchOpen, jobStateOf, jobTitleOf, jobsFollowKey, jobsFollowOpen, searchPlaceOf, searchSaysOf } from "./lib/jobsFollow";
import { jobsCanBeFollowed } from "./jobFollows";
import { followPromise, followScope, type FollowScope } from "../src/lib/employerCaseMoves";
import { FIRM_SLUG_RE, firmNameFor, verdictFor } from "./firmClaims";
import { verifyExpiringToken } from "./lib/expiringToken";
import { firmBadLinkPage, firmEditPage, type EditNotice } from "./lib/firmClaimPages";
import { profileFromForm, type ProfileInput } from "../src/lib/firmProfile";
import { SITE_URL } from "./lib/links";
import { QUEUE_CANCEL_ASK, QUEUE_CONFIRM_ASK, queueConfirmedWords } from "./lib/queueAlertPages";
import { createLogger } from "./lib/logging";
import { watchedSecretOk, sharedSecretOk } from "./watchedCases";
import { bearerToken, HISTORY_BODY_MAX_CHARS, parseHistory, parseResults, RESULTS_BODY_MAX_CHARS, watchableReceipt } from "./lib/uscisWatch";
import { checkTurnstile, DATA_CLEARANCE_ACTION } from "./lib/turnstileVerify";
import { callerIp } from "./lib/callerIp";
import { ipHash as hashIp } from "./lib/ipHash";
import { EMPLOYER_CHANNELS_ON, FOLLOW_PUSH_ON, QUEUE_CHANNELS_ON, TELEGRAM_ON, USCIS_PUSH_ON } from "../src/lib/alertChannels";
import { OFF_REPLY as USCIS_PUSH_OFF_REPLY } from "./uscisPushAlerts";
import { OFF_REPLY as BLOCK_PUSH_OFF_REPLY } from "./blockPushAlerts";
import { OFF_REPLY as FOLLOW_PUSH_OFF_REPLY } from "./followPushAlerts";
import { OFF_REPLY as QUEUE_PUSH_OFF_REPLY } from "./queuePushAlerts";
import { OFF_REPLY as EMPLOYER_PUSH_OFF_REPLY } from "./employerPushAlerts";
import { serveFeed } from "./calendarFeeds";
import { serveCaseFile } from "./documents";
import { addTelegramRoutes } from "./lib/telegramRoutes";
import { reviewViaOf, type ReviewVia } from "./lib/reviewSources";
import { EMAIL_MAX } from "./lib/emailShape";

const http = httpRouter();

/** The review routes' log: what was refused and why, never the words or the address. */
const reviewLog = createLogger("SiteReviews");
auth.addHttpRoutes(http);

// ============================================================================
// Resend Inbound Email Webhook
// ============================================================================

http.route({
  path: "/resend-inbound",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    try {
      const rawBody = await request.text();

      // Verify webhook signature via svix
      const svixId = request.headers.get("svix-id");
      const svixTimestamp = request.headers.get("svix-timestamp");
      const svixSignature = request.headers.get("svix-signature");

      if (!svixId || !svixTimestamp || !svixSignature) {
        return new Response(JSON.stringify({ error: "Missing signature headers" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
      if (!webhookSecret) {
        console.error("RESEND_WEBHOOK_SECRET not configured");
        return new Response(JSON.stringify({ error: "Webhook not configured" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }

      const wh = new Webhook(webhookSecret);
      try {
        wh.verify(rawBody, {
          "svix-id": svixId,
          "svix-timestamp": svixTimestamp,
          "svix-signature": svixSignature,
        });
      } catch {
        return new Response(JSON.stringify({ error: "Invalid signature" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      // Signature is verified, but a malformed Resend payload could still fail
      // to parse. Return 400 (not 200) so the bad delivery is visible on
      // Resend's side rather than silently swallowed.
      let body: { type?: unknown; created_at?: unknown; data?: Record<string, unknown> };
      try {
        body = JSON.parse(rawBody);
      } catch (parseError) {
        await recordError(ctx, "webhook", "http.resendInbound.parse", parseError);
        return new Response(JSON.stringify({ error: "Malformed JSON payload" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      // An address that can't take mail (a hard bounce, a spam complaint, Resend's suppression list): every list
      // mail to it stops (convex/undeliverable.ts). A failed write answers 500, so Resend sends the event again; the
      // stop is idempotent.
      const undeliverable = undeliverableFrom(body);
      if (undeliverable) {
        try {
          // A sign-up's own code: the page waiting for it hears first (convex/refusedCodes.ts).
          const code = refusedCodeFrom(body);
          if (code) await ctx.runMutation(internal.refusedCodes.note, { tag: code });
          await ctx.runMutation(internal.undeliverable.stopMailTo, undeliverable);
        } catch (error) {
          await recordError(ctx, "webhook", "http.resendInbound.undeliverable", error);
          return new Response(JSON.stringify({ error: "Failed to persist event" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      // Resend contact lifecycle events (subscribe, unsubscribe, delete).
      // Recorded in the marketingEvents table for audit + analytics.
      // Resend remains the source of truth — this is a read-only mirror.
      // The event-type set + guard are single-sourced in marketingWebhook.ts;
      // `isLiveContactEventType` excludes the synthetic `contact.backfill` so it
      // can never arrive from a live delivery.
      if (isLiveContactEventType(body.type)) {
        const data = body.data ?? {};
        // marketingEvents.occurredAt is v.number() which rejects NaN, so an
        // unparseable created_at would otherwise throw inside the mutation.
        // Guard with Number.isFinite and fall back to now.
        const parsedOccurredAt = Date.parse(String(body.created_at ?? data.created_at ?? ""));
        const occurredAt = Number.isFinite(parsedOccurredAt) ? parsedOccurredAt : Date.now();
        try {
          // Size caps on user-supplied fields. Svix verified the signature, but
          // a malformed Resend payload (or Resend bug) could still supply
          // oversized strings. These caps bound storage growth + DB write cost.
          await ctx.runMutation(internal.marketingWebhook.recordContactEvent, {
            svixId,
            email: String(data.email ?? "").slice(0, EMAIL_MAX), // RFC 5321 max
            contactId: String(data.id ?? "").slice(0, 200),
            audienceId: data.audience_id
              ? String(data.audience_id).slice(0, 200)
              : undefined,
            eventType: body.type,
            unsubscribed: Boolean(data.unsubscribed),
            occurredAt,
            firstName: data.first_name
              ? String(data.first_name).slice(0, 200)
              : undefined,
            lastName: data.last_name
              ? String(data.last_name).slice(0, 200)
              : undefined,
            rawPayload: rawBody.slice(0, 10_000),
          });
        } catch (error) {
          // The internal write failed (transient DB / scheduler issue), not a
          // bad payload. Return 5xx so svix/Resend redelivers with the same
          // svix-id — the by_svix_id dedup in recordContactEvent makes retry
          // safe (no duplicate rows). Swallowing this as 200 would permanently
          // drop CAN-SPAM unsubscribe audit events when the DB is unhealthy.
          console.error("Failed to record contact event:", error);
          await recordError(
            ctx,
            "webhook",
            "http.resendInbound.recordContact",
            error,
          );
          return new Response(JSON.stringify({ error: "Failed to persist event" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
        // Note: a marketing (Broadcast) unsubscribe is intentionally NOT mirrored
        // into emailWeeklyDigest. The weekly digest is a transactional service
        // notification with its own one-click unsubscribe and stays independent of
        // promotional marketing consent.
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      // Resend inbound email events — delegated to supportEmail processor below
      if (body.type !== "email.received") {
        return new Response(JSON.stringify({ ignored: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      const data = (body.data ?? {}) as {
        email_id?: string;
        from?: string;
        to?: string | string[];
        subject?: string;
        message_id?: string;
      };
      if (!data.email_id) {
        return new Response(JSON.stringify({ error: "Missing email_id" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        });
      }

      // Parse sender — format: "Name <email>" or just "email"
      // Cut first: a stranger writes the header, and "<" with no ">" makes the match below backtrack.
      let fromEmail = (data.from || "").slice(0, 2_000);
      let fromName: string | undefined;
      const nameMatch = fromEmail.match(/^(.+?)\s*<(.+?)>$/);
      if (nameMatch) {
        fromName = nameMatch[1]!.trim();
        fromEmail = nameMatch[2]!.trim();
      }

      // Schedule async processing (fetch full content, store, notify)
      await ctx.runAction(internal.supportEmail.processInboundEmail, {
        resendEmailId: data.email_id,
        fromEmail,
        fromName,
        toEmails: Array.isArray(data.to) ? data.to : [data.to ?? ""],
        subject: data.subject || "(No subject)",
        messageId: data.message_id || data.email_id,
      });

      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch (error) {
      console.error("Resend inbound webhook error:", error);
      await recordError(ctx, "webhook", "http.resendInbound.process", error);
      // Catch-all for unexpected faults in the email.received path. Malformed
      // payloads (400) and contact-write failures (500) are handled inline
      // above; this returns 200 so Resend doesn't retry email.received
      // processing (handled async by supportEmail, which records its own errors).
      return new Response(
        JSON.stringify({
          error: "Processing error",
          message: error instanceof Error ? error.message : "Unknown",
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }
  }),
});

// ============================================================================
// WEEKLY DIGEST — one-click unsubscribe (RFC 8058)
// ============================================================================

async function resolveUnsubscribeEmail(req: Request): Promise<string | null> {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) return null;
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return null;
  return verifyUnsubscribeToken(token, secret);
}

// POST: one-click. Hit by Gmail/Apple's native Unsubscribe button (List-Unsubscribe-Post)
// and by the confirmation form. Acts immediately.
http.route({
  path: "/unsubscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const email = await resolveUnsubscribeEmail(req);
    if (!email) return badLinkPage("This link has expired or was changed.");
    await ctx.runMutation(internal.notifications.unsubscribeWeeklyByEmail, { email });
    return messagePage(
      "You're unsubscribed",
      `You won't get the ${MAIL_KINDS.digest.name.toLowerCase()} any more. Deadline reminders keep coming, and you can turn the summary back on in your notification settings.`
    );
  }),
});

// GET: a person clicked the link in the email. Show a confirmation page with a
// POST button, so a prefetch (Apple Mail Privacy Protection and friends) never
// unsubscribes anyone.
http.route({
  path: "/unsubscribe",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const email = await resolveUnsubscribeEmail(req);
    if (!email) return badLinkPage("This link has expired or was changed.");
    const token = new URL(req.url).searchParams.get("token") ?? "";
    return messagePage(
      `Stop the ${MAIL_KINDS.digest.name.toLowerCase()}?`,
      `This only stops the ${MAIL_KINDS.digest.name.toLowerCase()}. Deadline reminders keep coming, and you can turn the summary back on in your notification settings.`,
      { post: `/unsubscribe?token=${encodeURIComponent(token)}` }
    );
  }),
});

// ============================================================================
// Queue-reached alerts
//
// Double opt-in confirm, and a one-click opt-out. Both are keyed on the same
// HMAC token scheme as the weekly digest, so a link cannot be guessed and an
// address cannot be signed up by someone else without access to its inbox.
// ============================================================================

/**
 * Signup endpoint.
 *
 * An HTTP action rather than a Convex React mutation on purpose: the public
 * marketing layout deliberately mounts no ConvexProvider, so those pages never
 * ship the Convex client or open a websocket. A plain POST keeps that promise
 * and keeps the SEO pages light.
 */
const ALLOWED_ORIGINS = new Set([
  SITE_URL,
  "https://www.permtracker.app",
  "http://localhost:3000",
]);

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : SITE_URL;
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

http.route({
  path: "/queue-alert/subscribe",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/queue-alert/subscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, "Content-Type": "application/json" },
      });

    // Treat the body as unknown and narrow every field before use.
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) {
      return json({ ok: false, message: "Malformed request." }, 400);
    }

    const { email, filingMonth, role, source, queue, news } = body as Record<string, unknown>;
    if (typeof email !== "string" || typeof filingMonth !== "string") {
      return json({ ok: false, message: "Email and filing month are both required." }, 400);
    }

    const validRole =
      role === "attorney" || role === "applicant" || role === "employer" ? role : undefined;
    const validQueue = isDolQueue(queue) ? queue : undefined;

    // The caller's address for the per-IP limit. Convex sets `x-forwarded-for`
    // to the connecting address and drops whatever the client sent (measured on
    // the dev deployment, Oct 23 2026: a request carrying "6.6.6.6" arrived
    // with the real address), so it can't be faked by a header, only rotated
    // by changing networks; a form relayed through the site's own /c/ path
    // carries the visitor's address, believed only from the relay (callerIp).
    // The control that bounds damage to the shared Resend
    // quota is still the global confirmation budget inside `subscribe`, which
    // no amount of IP or address rotation can get around.
    const ip = callerIp(req);

    const result = await ctx.runMutation(internal.queueAlerts.subscribe, {
      email,
      filingMonth,
      queue: validQueue,
      role: validRole,
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      // Optional product-news opt-in, staged inert until the same confirm
      // click that activates the alert. Handed to `subscribe` rather than
      // staged here afterwards: `subscribe` schedules the confirmation email
      // from inside its own transaction, so a second mutation fired after it
      // returned raced that send, and it also staged on every `ok` reply
      // including the ones that mail nothing. See convex/emailPrefs.ts.
      news: news === true,
      ip,
    });

    // 200 on success, 429 when a limit refused it, 400 when the caller sent a
    // field we could not use. Collapsing the last two would report every typo
    // as rate-limiting in monitoring.
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

// GET shows a button and changes nothing. Outlook Safe Links, Mimecast,
// Proofpoint and Barracuda all fetch URLs in inbound mail, so a GET that
// mutated would let a recipient's own mail gateway complete the double opt-in
// on their behalf — which is exactly the thing double opt-in exists to prevent,
// and it would break this module's promise that a wrong address costs one email
// and nothing more. The sibling unsubscribe route has always worked this way;
// confirm now matches it.
http.route({
  path: "/queue-alert/confirm",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    return messagePage(
      "Confirm your queue alert",
      QUEUE_CONFIRM_ASK,
      {
        post: `/queue-alert/confirm?token=${encodeURIComponent(token)}`,
        label: "Confirm",
      },
    );
  }),
});

http.route({
  path: "/queue-alert/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();

    const result = await ctx.runMutation(internal.queueAlerts.confirmByToken, { token });
    if (!result) {
      // Also the answer for a valid token belonging to someone who has since
      // unsubscribed. Deliberately not distinguished: re-subscribing is a
      // fresh signup, not a link click.
      return badLinkPage("This confirmation link is no longer valid.");
    }

    return messagePage(
      "You're on the list",
      queueConfirmedWords(result.queue, result.filingMonth, result.alreadyReached),
      undefined,
      confirmOffers("queue"),
    );
  }),
});

// POST is what Gmail and Apple Mail hit for one-click List-Unsubscribe.
http.route({
  path: "/queue-alert/unsubscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const ok = await ctx.runMutation(internal.queueAlerts.unsubscribeByToken, { token });
    if (!ok) return badLinkPage("This link has expired or was changed.");
    return messagePage("You're unsubscribed", "You won't receive a queue alert from us.");
  }),
});

// GET shows a confirmation button rather than acting, so an inbox prefetch
// (Apple Mail Privacy Protection and friends) cannot silently unsubscribe.
http.route({
  path: "/queue-alert/unsubscribe",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    return messagePage(
      "Cancel your queue alert?",
      QUEUE_CANCEL_ASK,
      { post: `/queue-alert/unsubscribe?token=${encodeURIComponent(token)}` },
    );
  }),
});

// ============================================================================
// Per-case status alerts
// ============================================================================
//
// Same posture as the queue-alert routes above and for the same reasons: the
// internal mutation owns the budgets, the route owns the shape, GET never
// mutates, and 429 is distinguished from 400 so a typo does not read as
// rate-limiting in monitoring.
//
// Every string interpolated into a `messagePage` body below (its body is trusted HTML,
// convex/lib/mailPages.ts) is either a literal or
// a case number that has already been through `normaliseCaseNumber`, which
// admits only `^(?:[A-Z]|JO-A)-\d{3}-\d{5}-\d+$`. That helper does no escaping, so
// nothing that has not passed that filter may reach it.

http.route({
  path: "/case-alert/subscribe",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/case-alert/subscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, "Content-Type": "application/json" },
      });

    // Treat the body as unknown and narrow every field before use.
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) {
      return json({ ok: false, message: "Malformed request." }, 400);
    }

    const { email, caseNumber, source, news, newsletter } = body as Record<string, unknown>;
    if (typeof email !== "string" || typeof caseNumber !== "string") {
      return json({ ok: false, message: "Email and case number are both required." }, 400);
    }
    // A cheap length cap BEFORE anything that scans the string. `v.string()`
    // accepts about a megabyte and the address regex inside `subscribe`
    // backtracks quadratically on a long failing input; the cap there is the
    // real guard, and this one keeps a megabyte from crossing the boundary at
    // all. The slice, not a rejection, so a stray paste still gets a useful
    // "that does not look like a case number" rather than a shape error.
    const result = await ctx.runMutation(internal.caseAlerts.subscribe, {
      email: email.slice(0, 320),
      caseNumber: caseNumber.slice(0, 64),
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      // Same staged news opt-in as the queue-alert route; the case-alert
      // confirm click completes both, and the confirmation email says so.
      news: news === true,
      newsletter: newsletter === true,
      ip: callerIp(req),
    });

    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

// A pasted list of cases for one address: one request, one confirmation email
// naming them all (`subscribeList`). Its own route, so the single-case form's
// contract stays as it is.
http.route({
  path: "/case-alert/subscribe-list",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/case-alert/subscribe-list",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, "Content-Type": "application/json" },
      });

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) {
      return json({ ok: false, message: "Malformed request." }, 400);
    }

    const { email, caseNumbers, source, news, newsletter } = body as Record<string, unknown>;
    if (typeof email !== "string" || !Array.isArray(caseNumbers)) {
      return json({ ok: false, message: "An email address and a list of case numbers are both required." }, 400);
    }
    // Cheap bounds before anything reads a string: how many entries cross the
    // boundary, and how long each may be. The mutation reads every one again.
    const numbers = caseNumbers
      .slice(0, LIST_ENTRIES_MAX)
      .filter((n): n is string => typeof n === "string")
      .map((n) => n.slice(0, 64));
    const result = await ctx.runMutation(internal.caseAlerts.subscribeList, {
      email: email.slice(0, 320),
      caseNumbers: numbers,
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      news: news === true,
      newsletter: newsletter === true,
      ip: callerIp(req),
    });

    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

// GET renders a button and changes nothing. Outlook Safe Links, Mimecast,
// Proofpoint and Barracuda all fetch URLs in inbound mail, so a GET that
// mutated would let a recipient's own mail gateway complete the double opt-in
// on their behalf, which is exactly what double opt-in exists to prevent.
http.route({
  path: "/case-alert/confirm",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    return messagePage(
      "One more step",
      "Press Confirm to turn this alert on. We'll email you when the Department of Labor's status for your case changes, and for a year after it's decided, in case it's appealed or reopened.",
      {
        post: `/case-alert/confirm?token=${encodeURIComponent(token)}`,
        label: "Confirm",
      },
    );
  }),
});

http.route({
  path: "/case-alert/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();

    const result = await ctx.runMutation(internal.caseAlerts.confirmByToken, { token });
    if (!result) {
      // Also the answer for a valid token whose owner has since unsubscribed,
      // and for a replayed link with nothing staged behind it. Deliberately not
      // distinguished: re-subscribing is a fresh signup, not a link click.
      return badLinkPage("This confirmation link is no longer valid.");
    }

    const list = result.caseNumbers.join(", ");
    // The next alert in the chain for these cases' programs, and for a PERM
    // job's wage request the PERM it watches for (convex/lib/alertNextSteps.ts).
    const offers = confirmOffers("case", result.caseNumbers, programOf);
    const matchNote = matchPromises(result.caseNumbers);
    if (result.already) {
      return messagePage(
        "You're already on the list",
        `Nothing more to do: we'll email you when the Department of Labor's status changes for ${list}.${matchNote}`,
        undefined,
        offers,
        roadOfferHtml(result.caseNumbers),
      );
    }
    return messagePage(
      "You're on the list",
      `We'll email you each time the Department of Labor's status changes for ${list}, and for a year after it's decided. Current figures are always on permtracker.app/perm-case-status.${matchNote}`,
      undefined,
      offers,
      roadOfferHtml(result.caseNumbers),
    );
  }),
});

// POST is what Gmail and Apple Mail hit for one-click List-Unsubscribe.
http.route({
  path: "/case-alert/unsubscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const ok = await ctx.runMutation(internal.caseAlerts.unsubscribeByToken, { token });
    if (!ok) return badLinkPage("This link has expired or was changed.");
    return messagePage(
      "You're unsubscribed",
      "You won't receive case-status alerts from us. That covers every case this address was watching.",
    );
  }),
});

// GET shows a confirmation button rather than acting, so an inbox prefetch
// (Apple Mail Privacy Protection and friends) cannot silently unsubscribe.
http.route({
  path: "/case-alert/unsubscribe",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    return messagePage(
      "Stop your case alerts?",
      "You'll stop receiving status alerts for every PERM case this address is watching.",
      { post: `/case-alert/unsubscribe?token=${encodeURIComponent(token)}` },
    );
  }),
});

// ============================================================================
// USCIS receipt alerts: the tracking beta (convex/uscisAlerts.ts)
//
// The same posture as the case alerts above. The sign-up's mutation is internal; a GET never confirms or stops
// anything, so a mail gateway fetching the link changes nothing; the POST behind each page's button does. Every
// receipt a page prints has passed `watchableReceipt` (three letters, ten digits), and every other string is a
// literal, so nothing unescaped reaches `messagePage`.
// ============================================================================

http.route({
  path: "/uscis-alert/subscribe",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/uscis-alert/subscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) return json({ ok: false, message: "Malformed request." }, 400);
    const { email, receipt, dolCaseNumber, source, news, newsletter } = body as Record<string, unknown>;
    if (typeof email !== "string" || typeof receipt !== "string") {
      return json({ ok: false, message: "An email address and a receipt number are both required." }, 400);
    }
    // Length caps before anything scans a string; the mutation reads every field again.
    const result = await ctx.runMutation(internal.uscisAlerts.subscribe, {
      email: email.slice(0, 320),
      receipt: receipt.slice(0, 40),
      dolCaseNumber: typeof dolCaseNumber === "string" ? dolCaseNumber.slice(0, 64) : undefined,
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      news: news === true,
      newsletter: newsletter === true,
      ip: callerIp(req),
    });
    const status = result.ok ? 200 : result.throttled ? 429 : result.full ? 503 : 400;
    return json({ ok: result.ok, message: result.message, ...(result.queued ? { queued: true } : {}), ...(result.started ? { started: true } : {}) }, status);
  }),
});

http.route({
  path: "/uscis-alert/confirm",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = (new URL(req.url).searchParams.get("token") ?? "").slice(0, 512);
    if (!token) return badLinkPage();
    return messagePage(
      "Confirm your receipt alerts",
      "We&rsquo;ll email you when USCIS changes the status of a receipt, usually within the hour.",
      { post: `/uscis-alert/confirm?token=${encodeURIComponent(token)}`, label: "Confirm" },
    );
  }),
});

http.route({
  path: "/uscis-alert/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = (new URL(req.url).searchParams.get("token") ?? "").slice(0, 512);
    if (!token) return badLinkPage();
    const result = await ctx.runMutation(internal.uscisAlerts.confirmByToken, { token });
    // Also the answer for an address that has since stopped: a new sign-up is the way back, never an old link.
    if (!result) return badLinkPage("This confirmation link is no longer valid.", "Sign up again on the USCIS case status page.");
    const list = result.receipts.join(", ");
    const waiting = "full" in result && result.full ? result.full.join(", ") : "";
    const fullNote = waiting
      ? ` We&rsquo;re watching as many receipts as we can, so ${waiting} isn&rsquo;t watched yet. This link confirms it once there&rsquo;s room, for 30 days.`
      : "";
    if (result.already) {
      return messagePage(
        "You're already on the list",
        `Nothing more to do: we&rsquo;ll email you when USCIS changes the status of ${list}.`,
        undefined,
        confirmOffers("uscis"),
        roadOfferHtml(result.receipts),
      );
    }
    if (result.receipts.length === 0) {
      return messagePage("The watch list is full right now", `Nothing was confirmed yet.${fullNote}`);
    }
    return messagePage(
      "You're on the list",
      `We&rsquo;ll email you each time USCIS changes the status of ${list}, usually within the hour, and for a year after a final decision. Each email says when we checked. Today&rsquo;s status isn&rsquo;t emailed: you already know it.${fullNote}`,
      undefined,
      confirmOffers("uscis"),
      roadOfferHtml(result.receipts),
    );
  }),
});

// POST is what Gmail and Apple Mail hit for one-click List-Unsubscribe.
http.route({
  path: "/uscis-alert/unsubscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = (new URL(req.url).searchParams.get("token") ?? "").slice(0, 512);
    if (!token) return badLinkPage();
    const ok = await ctx.runMutation(internal.uscisAlerts.unsubscribeByToken, { token });
    if (!ok) return badLinkPage("This link has expired or was changed.");
    return messagePage(
      "You're unsubscribed",
      "You won&rsquo;t get USCIS receipt alerts from us. Every receipt this address watched is stopped, and we&rsquo;ve deleted them.",
    );
  }),
});

// GET shows a button and changes nothing, so a mail client's prefetch can't stop anyone's alerts.
http.route({
  path: "/uscis-alert/unsubscribe",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = (new URL(req.url).searchParams.get("token") ?? "").slice(0, 512);
    if (!token) return badLinkPage();
    return messagePage(
      "Stop your receipt alerts?",
      "This stops the alerts for every USCIS receipt this address watches, and deletes them.",
      { post: `/uscis-alert/unsubscribe?token=${encodeURIComponent(token)}`, label: "Stop" },
    );
  }),
});

// A case's deadline reminders, sent to a second person too (convex/reminderRecipients.ts). The invitation's Confirm
// and "Don't invite me again" links and every reminder's Stop link open a page with one button: a GET changes
// nothing, so a mail scanner opening the link confirms, declines or stops nothing. The mail app's own Unsubscribe
// button POSTs straight to the stop route (a reminder) or the decline route (the invitation). No route sends mail,
// and each mutation behind them is internal.

/** What a reminder link carries: its token, its recipient row and, on a Stop link only, the account it's signed for. */
interface ReminderLink {
  token: string;
  r: string;
  u: string;
}

/**
 * The token and recipient row from a reminder link, and the account (`u`) when `needsAccount` (the Stop link), each
 * length-capped first; null when one is missing.
 */
function reminderLink(req: Request, needsAccount = false): ReminderLink | null {
  const url = new URL(req.url);
  const token = url.searchParams.get("token") ?? "";
  const r = url.searchParams.get("r") ?? "";
  const u = needsAccount ? (url.searchParams.get("u") ?? "") : "";
  if (!token || !r || token.length > 512 || r.length > 64 || u.length > 64) return null;
  if (needsAccount && !u) return null;
  return { token, r, u };
}

/** The page's own form target, every part encoded and the whole escaped for the attribute. */
function reminderAction(path: string, l: ReminderLink): string {
  const account = l.u ? `&u=${encodeURIComponent(l.u)}` : "";
  return escapeHtml(`${path}?token=${encodeURIComponent(l.token)}&r=${encodeURIComponent(l.r)}${account}`);
}

/** A reminder link that can't be used. No button: the preferences page holds nothing for this address. */
function reminderBadLink(reason: string): Response {
  return htmlPage(
    "This link doesn't work",
    `<h1>This link doesn't work</h1><p class="muted">${escapeHtml(reason)}</p>`,
    400,
  );
}

http.route({
  path: REMINDER_CONFIRM_PATH,
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const l = reminderLink(req);
    if (!l) return reminderBadLink("This invitation link is incomplete. Open it again from the email.");
    return messagePage(
      "Confirm the deadline reminders",
      "We'll email you this PERM case's deadline reminders when they're due. Each one has a link that stops them with one click.",
      { post: reminderAction(REMINDER_CONFIRM_PATH, l), label: "Confirm the reminders" },
    );
  }),
});

http.route({
  path: REMINDER_CONFIRM_PATH,
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const l = reminderLink(req);
    if (!l) return reminderBadLink("This invitation link is incomplete. Open it again from the email.");
    const result = await ctx.runMutation(internal.reminderRecipients.confirmByToken, { token: l.token, recipientId: l.r });
    if (!result) {
      return reminderBadLink(
        "This invitation is no longer open. It may be past its 30 days, or it was removed or stopped. Ask the person who added you to send a new one.",
      );
    }
    const line = escapeHtml(result.caseLine);
    if (result.state === "already") {
      return messagePage("You're already set", `Nothing more to do. The deadline reminders for ${line} come to this address.`);
    }
    return messagePage(
      "You're set",
      `We'll email you the deadline reminders for ${line} when they're due. Each one has a link that stops them with one click.`,
    );
  }),
});

// The Stop pages' words hold in every case the button can meet: the reminders still coming, already stopped, removed
// by the owner (the link still refuses the address for the account it's signed for, and stops any row that account
// added for the address since, on any case), or the account gone. A Stop ends every reminder that account sends the
// address, so the words speak of the account and its cases.
http.route({
  path: REMINDER_STOP_PATH,
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const l = reminderLink(req, true);
    if (!l) return reminderBadLink("This link is incomplete. Use the Stop link in your latest reminder email.");
    return messagePage(
      "Stop these deadline reminders?",
      "You won't get deadline reminders from the account that added you again, for this case or any other, and your address won't be kept with its cases. That account can't invite this address again.",
      { post: reminderAction(REMINDER_STOP_PATH, l), label: "Stop the reminders" },
    );
  }),
});

// POST is also what Gmail and Apple Mail send for one-click List-Unsubscribe.
http.route({
  path: REMINDER_STOP_PATH,
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const l = reminderLink(req, true);
    if (!l) return reminderBadLink("This link is incomplete. Use the Stop link in your latest reminder email.");
    const result = await ctx.runMutation(internal.reminderRecipients.stopByToken, {
      token: l.token,
      recipientId: l.r,
      userId: l.u,
    });
    if (!result) return reminderBadLink("This link was changed or isn't one of ours. Use the Stop link in your latest reminder email.");
    if (result === "already") {
      return messagePage(
        "These reminders are already off",
        "We won't send you deadline reminders from the account that added you again, and your address isn't kept with its cases. That account can't invite this address again.",
      );
    }
    return messagePage(
      "The reminders are off",
      "We won't send you deadline reminders from the account that added you again, for this case or any other, and we've deleted your address from its cases. That account can't invite this address again.",
    );
  }),
});

http.route({
  path: REMINDER_DECLINE_PATH,
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const l = reminderLink(req);
    if (!l) return reminderBadLink("This link is incomplete. Open it again from the invitation email.");
    return messagePage(
      "Don't invite me again?",
      "No one on PERM Tracker can invite this address to a case's deadline reminders again, and this invitation ends.",
      { post: reminderAction(REMINDER_DECLINE_PATH, l), label: "Don't invite me again" },
    );
  }),
});

// POST is also what Gmail and Apple Mail send for the invitation's one-click List-Unsubscribe.
http.route({
  path: REMINDER_DECLINE_PATH,
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const l = reminderLink(req);
    if (!l) return reminderBadLink("This link is incomplete. Open it again from the invitation email.");
    const result = await ctx.runMutation(internal.reminderRecipients.declineByToken, { token: l.token, recipientId: l.r });
    if (!result) return reminderBadLink("This link was changed or isn't one of ours. Open it again from the invitation email.");
    return messagePage(
      "We won't invite you again",
      "No one on PERM Tracker can invite this address to a case's deadline reminders again, and this invitation has ended.",
    );
  }),
});

// Rating the alerts, from the boxes in a case's last alert (convex/alertRatings.ts).
// Opening a box saves the pick at once and goes straight on (owner, Oct 24 2026):
// a 3, 4 or 5 to the review form, a 1 or 2 to the page that asks what went wrong.
// Mail gateways open every link, so each open is kept with its browser and time,
// and opens that look like a scanner's are kept apart from the rating
// (`recordClick`). The POST is a tap on the page: another pick, or a note.

/** The token from a rating link and what it rates (a case number, or the receipt alerts), checked, or null. */
async function ratingTarget(url: URL): Promise<{ token: string; caseNumber: string } | null> {
  const token = (url.searchParams.get("token") ?? "").slice(0, 512);
  const thing = ratedThing(url.searchParams.get("c"));
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!token || !thing || !secret) return null;
  if (!(await verifyUnsubscribeToken(token, secret, thing.purpose))) return null;
  return { token, caseNumber: thing.about };
}

/** From this many stars, a rating tapped in the email goes on to the review form; below it, to the feedback page. */
const REVIEW_PAGE_FROM = 3;

/** The form's own path; every part is URL-encoded and the whole is escaped for the attribute. */
function ratingAction(t: { token: string; caseNumber: string }): string {
  return escapeHtml(`${RATING_PATH}?token=${encodeURIComponent(t.token)}&c=${encodeURIComponent(t.caseNumber)}`);
}

http.route({
  path: RATING_PATH,
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const url = new URL(req.url);
    const target = await ratingTarget(url);
    if (!target) return badLinkPage("This rating link is incomplete or out of date.", "Nothing was recorded. The rating boxes are in the last email about the case.");
    const score = parseScore(url.searchParams.get("r"));
    // A link without a score (typed or cut short): show the boxes to pick from.
    if (score === null) return ratingPage(ratingAction(target), null);
    const saved = await ctx.runMutation(internal.alertRatings.recordClick, {
      token: target.token,
      caseNumber: target.caseNumber,
      score,
      browser: (req.headers.get("user-agent") ?? "").slice(0, 600),
      ...(reviewViaOf(url.searchParams.get("from")) ? { from: reviewViaOf(url.searchParams.get("from")) } : {}),
    });
    if (!saved) return badLinkPage("This rating link doesn't match a case this address was watching.", "Nothing was recorded. The rating boxes are in the last email about the case.");
    return afterRating(target, saved, false, reviewViaOf(url.searchParams.get("from")));
  }),
});

/** Where a saved pick goes: a 3, 4 or 5 to the review form, its stars picked and the address sealed in; a 1 or 2, or a note, to the page that asks what went wrong. */
async function afterRating(
  target: { token: string; caseNumber: string },
  saved: { email: string; score: number; caseNumber: string | null; noted: boolean; anonymous: boolean; status: string | null },
  withNote: boolean,
  from?: ReviewVia,
): Promise<Response> {
  const reviewUrl = await reviewLinkFor(saved.email, saved.score, from ?? "alert-email");
  if (saved.score >= REVIEW_PAGE_FROM && !withNote) {
    return new Response(null, { status: 303, headers: { Location: reviewUrl, "Cache-Control": "no-store" } });
  }
  return ratingThanksPage({
    score: saved.score,
    caseNumber: saved.caseNumber,
    action: ratingAction(target),
    noted: saved.noted,
    anonymous: saved.anonymous,
    reviewUrl,
    status: saved.status,
  });
}

http.route({
  path: RATING_PATH,
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const url = new URL(req.url);
    const target = await ratingTarget(url);
    if (!target) return badLinkPage("This rating link is incomplete or out of date.", "Nothing was recorded. The rating boxes are in the last email about the case.");
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return ratingPage(ratingAction(target), null);
    }
    const r = form.get("r");
    const note = form.get("note");
    const score = parseScore(typeof r === "string" ? r : null);
    // No number pressed: show the numbers again.
    if (score === null) return ratingPage(ratingAction(target), null);
    const saved = await ctx.runMutation(internal.alertRatings.record, {
      token: target.token,
      caseNumber: target.caseNumber,
      score,
      note: typeof note === "string" ? note.slice(0, 4000) : undefined,
      anonymous: form.get("anon") === "1",
      browser: (req.headers.get("user-agent") ?? "").slice(0, 600),
    });
    if (!saved) return badLinkPage("This rating link doesn't match a case this address was watching.", "Nothing was recorded. The rating boxes are in the last email about the case.");
    // A note sent from the page is a second post with the same score, and lands back on this page.
    return afterRating(target, saved, note !== null);
  }),
});

/**
 * The contact form. Same posture as the queue-alert routes: the internal
 * mutation owns the budgets, the route owns the shape - cheap guards first,
 * the length caps BEFORE the email regex, and the honeypot answers success
 * without writing anything.
 */
http.route({
  path: "/contact",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/contact",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, "Content-Type": "application/json" },
      });

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    const { name, email, message, website, turnstile } = body as Record<string, unknown>;

    // Honeypot: a filled "website" field is a bot. Pretend success, write
    // nothing, send nothing.
    if (typeof website === "string" && website.trim() !== "") {
      return json({ ok: true, message: "Sent. We read everything and reply by email." });
    }

    if (typeof name !== "string" || typeof email !== "string" || typeof message !== "string") {
      return json({ ok: false, message: "Name, email and message are all required." }, 400);
    }
    // Length caps BEFORE the regex: an unbounded string into a backtracking
    // pattern is a compute-exhaustion primitive.
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanMessage = message.trim();
    if (cleanName.length === 0 || cleanName.length > 120) {
      return json({ ok: false, message: "Give us a name up to 120 characters." }, 400);
    }
    if (cleanEmail.length > EMAIL_MAX || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      return json({ ok: false, message: "That email address doesn't look right." }, 400);
    }
    if (cleanMessage.length < 10 || cleanMessage.length > 4000) {
      return json({ ok: false, message: "The message needs 10 to 4,000 characters." }, 400);
    }

    const ip = callerIp(req);

    // Turnstile last, after the cheap checks: a bad token is refused, a missing
    // one or an outage only adds weight to the spam check (convex/lib/spamCheck.ts),
    // which can hold the message but never loses it.
    const human = await checkTurnstile(turnstile, { action: "contact", remoteIp: ip });
    if (human === "fail") {
      return json({ ok: false, message: "The check that you're a person didn't pass. Reload the page and send again." }, 400);
    }
    const checkSignals =
      human === "missing"
        ? [{ weight: 2, why: "sent without the form's check that it's a person" }]
        : human === "unreachable"
          ? [{ weight: 1, why: "the check that it's a person couldn't run" }]
          : [];

    const result = await ctx.runMutation(internal.contactForm.submit, {
      name: cleanName,
      email: cleanEmail,
      message: cleanMessage,
      ip,
      checkSignals,
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

/**
 * Siteverify for the data routes' clearance. The site's pages run Turnstile with pre-clearance on before they read
 * the data routes Cloudflare's browser check guards (src/lib/net/clearance.ts); a pass sets Cloudflare's cookie, and
 * the browser then posts the token here, because Cloudflare requires every token to be verified on the server. The
 * cookie, not this answer, is what lets the browser through, so the page doesn't wait on it and a failure here
 * changes nothing for the reader. It writes nothing: the size cap comes before the body is read, the token check is
 * convex/lib/turnstileVerify.ts's (the contact form's), and nginx's /c/ relay holds each address to its rate.
 */
const CLEARANCE_BODY_MAX = 4096;

http.route({
  path: "/turnstile/clearance",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/turnstile/clearance",
  method: "POST",
  handler: httpAction(async (_ctx, req) => {
    const json = (body: unknown, status: number) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...corsHeaders(req.headers.get("Origin")), "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    if (Number(req.headers.get("content-length") ?? "0") > CLEARANCE_BODY_MAX) return json({ ok: false, result: "fail" }, 413);
    const raw = await req.text();
    if (raw.length > CLEARANCE_BODY_MAX) return json({ ok: false, result: "fail" }, 413);
    let token: unknown;
    try {
      const body: unknown = JSON.parse(raw);
      token = typeof body === "object" && body !== null ? (body as { token?: unknown }).token : undefined;
    } catch {
      return json({ ok: false, result: "missing" }, 400);
    }
    const result = await checkTurnstile(token, { action: DATA_CLEARANCE_ACTION, remoteIp: callerIp(req) });
    if (result === "fail") console.warn("[turnstile] a data clearance token failed Siteverify");
    return json({ ok: result === "pass", result }, result === "pass" ? 200 : result === "unreachable" ? 503 : 400);
  }),
});

/**
 * A review from the site's own form (convex/siteReviews.ts). The same posture
 * as the contact form: the route owns the shape (a size cap before the body is
 * read, then checkReview: cheap checks and length caps before any pattern) and
 * the honeypot; the internal mutation owns the budgets. Nothing shows until the
 * owner approves it. Every refusal names the field it's about, so the form can
 * put the message under that field.
 */
http.route({
  path: "/review/submit",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

/** Whether the review and consulate report forms should run Cloudflare's check (convex/lib/formCheck.ts). */
http.route({
  path: "/form-check",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    return new Response(JSON.stringify({ on: formCheckOpen() }), {
      status: 200,
      headers: { ...corsHeaders(req.headers.get("Origin")), "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }),
});

/** A request body of at most REVIEW_BODY_MAX characters as JSON, or why not. */
async function smallJson(req: Request): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; status: number; message: string }> {
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > REVIEW_BODY_MAX * 4) return { ok: false, status: 413, message: "That review is too long to send." };
  const raw = await req.text();
  if (raw.length > REVIEW_BODY_MAX) return { ok: false, status: 413, message: "That review is too long to send." };
  try {
    const body: unknown = JSON.parse(raw);
    if (typeof body !== "object" || body === null || Array.isArray(body)) return { ok: false, status: 400, message: "Malformed request." };
    return { ok: true, body: body as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, message: "Malformed request." };
  }
}

http.route({
  path: "/review/submit",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const parsed = await smallJson(req);
    if (!parsed.ok) {
      reviewLog.warn("review refused before reading", { status: parsed.status });
      return json({ ok: false, message: parsed.message }, parsed.status);
    }
    const fields = parsed.body;
    // The hidden field filled is a script: answer as if it worked, store nothing.
    if (isHoneypot(fields)) {
      reviewLog.info("review honeypot filled; answered as stored, nothing kept", {});
      return json({ ok: true, message: SITE_REVIEW_THANKS });
    }
    const checked = checkReview(fields);
    if (!checked.ok) {
      reviewLog.info("review refused", { field: checked.field });
      return json({ ok: false, field: checked.field, message: checked.message }, 400);
    }
    const ip = callerIp(req);
    const human = await checkForm(fields.turnstile, FORM_CHECK_ACTIONS.review, ip);
    if (human === "refused") {
      reviewLog.info("review refused: the check that it's a person failed", {});
      return json({ ok: false, field: "form", message: FORM_CHECK_FAILED }, 400);
    }
    const secret = process.env.UNSUBSCRIBE_SECRET;
    const linkEmail = secret && typeof fields.t === "string" ? await openEmail(fields.t, secret, Date.now()) : null;
    // The private note's token, for this browser alone; only its key is stored (convex/lib/reviewNoteKey.ts).
    const noteToken = newNoteToken();
    const editToken = REVIEW_EDIT_OPEN ? newNoteToken() : null;
    const result = await ctx.runMutation(internal.siteReviews.submit, {
      ...checked.review,
      ip,
      quick: isQuick(fields),
      ...(human === "unchecked" ? { unchecked: true } : {}),
      ...(linkEmail ? { linkEmail } : {}),
      ...(reviewViaOf(fields.via) ? { via: reviewViaOf(fields.via) } : {}),
      noteKey: await noteKeyOf(noteToken),
      ...(editToken ? { editKey: await noteKeyOf(editToken) } : {}),
    });
    const reply: Record<string, unknown> = { ...result };
    delete reply.noteAllowed;
    delete reply.editAllowed;
    if (editToken && "editAllowed" in result && result.editAllowed === true) reply.editToken = editToken;
    if ("noteAllowed" in result && result.noteAllowed === true) reply.noteToken = noteToken;
    return json(reply, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

/**
 * The thanks screen's private note after a rating of 3 or fewer: what could be better. Tied to the review the same
 * browser just posted (siteReviews.addNote holds the rules: one note, within two hours, low ratings only). Only the
 * owner reads it.
 */
http.route({
  path: "/review/note",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/review/note",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const parsed = await smallJson(req);
    if (!parsed.ok) {
      reviewLog.warn("review note refused before reading", { status: parsed.status });
      return json({ ok: false, message: parsed.message }, parsed.status);
    }
    const { reviewId, note, noteToken } = parsed.body;
    if (typeof reviewId !== "string" || reviewId.length === 0 || reviewId.length > 64) {
      reviewLog.warn("review note refused: no review named", {});
      return json({ ok: false, message: "That note couldn't be sent. Write to support@permtracker.app instead." }, 400);
    }
    // The token the review's own reply carried: the review's id alone authorises nothing (Nov 4 2026).
    if (typeof noteToken !== "string" || noteToken.length < 16 || noteToken.length > 128) {
      reviewLog.warn("review note refused: no note token", {});
      return json({ ok: false, message: "That note couldn't be sent. Write to support@permtracker.app instead." }, 400);
    }
    const checked = checkNote(note);
    if (!checked.ok) {
      reviewLog.info("review note refused", { reason: checked.message });
      return json({ ok: false, message: checked.message }, 400);
    }
    const result = await ctx.runMutation(internal.siteReviews.addNote, {
      reviewId,
      note: checked.note,
      noteKey: await noteKeyOf(noteToken),
    });
    return json(result, result.ok ? 200 : 409);
  }),
});

/**
 * The words of a review already sent, for the browser that sent it (siteReviews.readMine, editWords): with no `text`
 * it answers the review as it stands, with one it changes the words. The token the review's own reply carried is
 * what opens it. A POST both ways, so the token is never in an address.
 */
http.route({
  path: "/review/edit",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/review/edit",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const parsed = await smallJson(req);
    if (!parsed.ok) return json({ ok: false, message: parsed.message }, parsed.status);
    const { reviewId, editToken, text } = parsed.body;
    if (typeof reviewId !== "string" || reviewId.length === 0 || reviewId.length > 64 || typeof editToken !== "string" || editToken.length < 16 || editToken.length > 128) {
      return json({ ok: false, message: "That review couldn't be opened. Write to support@permtracker.app instead." }, 400);
    }
    const editKey = await noteKeyOf(editToken);
    if (text === undefined) {
      const review = await ctx.runQuery(internal.siteReviews.readMine, { reviewId, editKey });
      return review ? json({ ok: true, review }) : json({ ok: false, message: "That review can't be changed here any more." }, 404);
    }
    // Only the words are checked here: the stars stay what they were.
    const checked = checkReview({ rating: 5, text });
    if (!checked.ok) return json({ ok: false, message: checked.message }, 400);
    const result = await ctx.runMutation(internal.siteReviews.editWords, { reviewId, editKey, text: checked.review.text });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 409);
  }),
});

/**
 * The review form's prefill from a link we sent: the sealed token opens to the
 * address it was made for, and to a first name when that address has an
 * account. A token that won't open answers empty; the form then simply starts
 * blank. Nothing is written.
 */
/**
 * A rating box tapped in a sealed review link (the welcome email's): the form page sends the tap the moment it opens,
 * so a tap counts with nothing else pressed, and a mail scanner that only fetches the link records nothing. Stored the
 * way an alert email's tap is (siteReviews.recordTap): stars only, one per person, the newest pick kept, replaced by
 * the same person's written review.
 */
http.route({
  path: "/review/tap",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/review/tap",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const parsed = await smallJson(req);
    if (!parsed.ok) return json({ ok: false }, parsed.status);
    const score = parseScore(typeof parsed.body.r === "number" ? String(parsed.body.r) : (parsed.body.r as string | null));
    if (score === null) return json({ ok: false }, 400);
    const secret = process.env.UNSUBSCRIBE_SECRET;
    if (!secret) return json({ ok: false }, 503);
    const email = await openEmail(parsed.body.t, secret, Date.now());
    if (!email) return json({ ok: false }, 400);
    const via = reviewViaOf(parsed.body.via) ?? "welcome-email";
    await ctx.runMutation(internal.siteReviews.recordTap, { email, score, via, ip: callerIp(req) });
    return json({ ok: true });
  }),
});

http.route({
  path: "/review/prefill",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/review/prefill",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const parsed = await smallJson(req);
    if (!parsed.ok) return json({}, parsed.status);
    const secret = process.env.UNSUBSCRIBE_SECRET;
    if (!secret) {
      reviewLog.warn("UNSUBSCRIBE_SECRET isn't set; review links can't prefill", {});
      return json({});
    }
    const email = await openEmail(parsed.body.t, secret, Date.now());
    if (!email) {
      reviewLog.info("review link didn't open (expired, altered or not ours)", {});
      return json({});
    }
    const name = await ctx.runQuery(internal.siteReviews.nameForEmail, { email });
    return json({ email, ...(name ? { name } : {}) });
  }),
});

// ============================================================================
// Visa-bulletin movement alerts
//
// Same posture as the queue-alert and case-alert routes: the internal
// mutation owns the budgets, the route owns the shape, GET never mutates,
// and 429 is distinguished from 400.
// ============================================================================

const BULLETIN_CATEGORIES: ReadonlySet<string> = new Set(ALERT_CATEGORIES);
const BULLETIN_COUNTRIES = new Set([
  "worldwide",
  "china",
  "india",
  "mexico",
  "philippines",
]);

http.route({
  path: "/bulletin-alert/subscribe",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/bulletin-alert/subscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, "Content-Type": "application/json" },
      });

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) {
      return json({ ok: false, message: "Malformed request." }, 400);
    }

    const { email, category, country, chart, source, news, newsletter, priorityDate } = body as Record<string, unknown>;
    if (
      typeof email !== "string" ||
      typeof category !== "string" ||
      typeof country !== "string" ||
      !BULLETIN_CATEGORIES.has(category) ||
      !BULLETIN_COUNTRIES.has(country)
    ) {
      return json(
        { ok: false, message: "Email, category and country are all required." },
        400,
      );
    }

    const result = await ctx.runMutation(internal.bulletinAlerts.subscribe, {
      email: email.slice(0, 320),
      category: category as "EB1" | "EB2" | "EB3" | "EW3" | "EB4" | "EB5",
      country: country as "worldwide" | "china" | "india" | "mexico" | "philippines",
      // Anything but the filing chart is final action, which a form drawn before the choice sends as nothing.
      chart: chart === FILING_CHART ? FILING_CHART : undefined,
      priorityDate: typeof priorityDate === "string" && priorityDate ? priorityDate.slice(0, 10) : undefined,
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      // Same staged news opt-in as the sibling routes; the bulletin-alert
      // confirm click completes both, and the confirmation email says so.
      news: news === true,
      newsletter: newsletter === true,
      ip: callerIp(req),
    });

    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/bulletin-alert/confirm",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    return messagePage(
      "Confirm your visa bulletin alert",
      "We'll email you when a new visa bulletin moves the final-action cutoff you're watching. Nothing else will be sent.",
      {
        post: `/bulletin-alert/confirm?token=${encodeURIComponent(token)}`,
        label: "Confirm",
      },
    );
  }),
});

http.route({
  path: "/bulletin-alert/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const result = await ctx.runMutation(internal.bulletinAlerts.confirmByToken, { token });
    if (!result) {
      return badLinkPage("This confirmation link is no longer valid.");
    }
    return messagePage(
      "You're on the list",
      `We'll email you when the State Department moves ${result.series
        .map(escapeHtml)
        .join(" and ")}. The full board is always on permtracker.app/tools/i485-queue-position.`,
      undefined,
      confirmOffers("bulletin"),
    );
  }),
});

// The one-tap link in a certified PERM's email (convex/bulletinStart.ts). GET only draws the page, since a mail gateway
// opens the links it carries; the button's POST turns the alert on and spends the link.
const bulletinStartRefusal = (kind: "used" | "bad") =>
  messagePage(
    kind === "used" ? "This link has been used" : "This link no longer works",
    kind === "used"
      ? "It turns on one alert, once. For another line, use the form on the visa bulletin page."
      : "It works for 30 days, for the address we sent it to. The form on the visa bulletin page sets up the same alert.",
    { href: bulletinAlertUrl(), label: "Open the form" },
  );
const isPermLine = (v: string): v is (typeof PERM_LINES)[number] => (PERM_LINES as readonly string[]).includes(v);
const isLineCountry = (v: string): v is CountryKey => (LINE_PAGE_COUNTRIES as readonly string[]).includes(v);
const startPage = (token: string, email: string, more: { priorityDate: string | null; picked?: { category: string; country: string }; problem?: string }) =>
  bulletinStartPage({
    email,
    token,
    categories: PERM_LINES.map((c) => ({ value: c, label: LINE_CATEGORY_SHORT[c] ?? c })),
    countries: LINE_PAGE_COUNTRIES.map((c) => ({ value: c, label: c === "worldwide" ? "Any other country" : LINE_COUNTRY_SHORT[c] })),
    ...more,
  });

http.route({
  path: "/bulletin-alert/start",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const params = new URL(req.url).searchParams;
    const token = params.get("token");
    if (!token) return badLinkPage();
    const got = await ctx.runQuery(internal.bulletinStart.read, { token });
    if (got.kind !== "ok" || !got.email) return bulletinStartRefusal(got.kind === "used" ? "used" : "bad");
    const pd = params.get("pd") ?? "";
    return startPage(token, got.email, { priorityDate: BULLETIN_DATE_OPEN ? (/^\d{4}-\d{2}-\d{2}$/.test(pd) ? pd : "") : null });
  }),
});

http.route({
  path: "/bulletin-alert/start",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return badLinkPage("That request was incomplete.");
    }
    const text = (name: string) => {
      const x = form.get(name);
      return typeof x === "string" ? x.slice(0, 32) : "";
    };
    const category = text("category");
    const country = text("country");
    const pd = text("pd");
    if (!isPermLine(category) || !isLineCountry(country)) return badLinkPage("Choose a category and a country, then try again.");
    const got = await ctx.runMutation(internal.bulletinStart.start, { token, category, country, ...(pd ? { priorityDate: pd } : {}) });
    if (got.kind === "date") {
      const who = await ctx.runQuery(internal.bulletinStart.read, { token });
      if (who.kind === "ok" && who.email) return startPage(token, who.email, { priorityDate: pd, picked: { category, country }, problem: got.message });
      return bulletinStartRefusal("bad");
    }
    if (got.kind !== "ok") return bulletinStartRefusal(got.kind);
    return messagePage(
      "You're on the list",
      `We'll email you when the State Department moves the final-action cutoff for ${escapeHtml(seriesLabel(category, country))}. The full board is always on permtracker.app/tools/i485-queue-position.`,
      undefined,
      confirmOffers("bulletin"),
    );
  }),
});

// The weekly digest on its own (convex/digestSignup.ts): the same double opt-in as the alerts.
http.route({
  path: "/digest/subscribe",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/digest/subscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) return json({ ok: false, message: "Malformed request." }, 400);
    const { email, source } = body as Record<string, unknown>;
    if (typeof email !== "string") return json({ ok: false, message: "An email address is required." }, 400);
    const result = await ctx.runMutation(internal.digestSignup.subscribe, {
      email: email.slice(0, 320),
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      ip: callerIp(req),
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/digest/confirm",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    return messagePage(
      "Confirm the weekly digest",
      "Every Tuesday: where DOL's queue stands, what the visa bulletin moved, USCIS's processing times and the rules on their way.",
      { post: `/digest/confirm?token=${encodeURIComponent(token)}`, label: "Confirm" },
    );
  }),
});

http.route({
  path: "/digest/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const result = await ctx.runMutation(internal.digestSignup.confirmByToken, { token });
    if (!result) return badLinkPage("This confirmation link is no longer valid.");
    return messagePage(
      "You're on the list",
      "The weekly digest comes to this address on Tuesdays. Every issue has a one-click link to stop it.",
    );
  }),
});

http.route({
  path: "/bulletin-alert/unsubscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const ok = await ctx.runMutation(internal.bulletinAlerts.unsubscribeByToken, { token });
    if (!ok) return badLinkPage("This link has expired or was changed.");
    return messagePage(
      "You're unsubscribed",
      "You won't receive visa bulletin alerts from us.",
    );
  }),
});

http.route({
  path: "/bulletin-alert/unsubscribe",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    return messagePage(
      "Stop your visa bulletin alerts?",
      "You'll stop receiving emails when the cutoffs you watch move.",
      { post: `/bulletin-alert/unsubscribe?token=${encodeURIComponent(token)}` },
    );
  }),
});

// ============================================================================
// Employer follows
//
// Same posture as the three sibling alert families. One extra rule: the
// employer's NAME is looked up here from the slug, in our own records, and a
// slug we do not hold is refused. The form never supplies words that reach
// someone's inbox, so this endpoint cannot be used to mail a stranger text of
// the caller's choosing under our name.
// ============================================================================

http.route({
  path: "/employer-alert/subscribe",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/employer-alert/subscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, "Content-Type": "application/json" },
      });

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    const { email, slug, source, news, newsletter, scope, kind } = body as Record<string, unknown>;
    // A law firm (convex/lib/firmFollow.ts), an employer's H-1B filings (convex/lib/h1bFollow.ts) or open jobs
    // (convex/lib/jobsFollow.ts), a search of open jobs and a court (convex/lib/courtFollow.ts) are the same follow, each under its own key;
    // anything else is an employer's PERM cases.
    const firm = kind === "firm";
    if (firm && !firmFollowOpen()) return json({ ok: false, message: "Law firms can't be followed yet." }, 400);
    const h1b = kind === "h1b";
    if (h1b && !h1bFollowOpen()) return json({ ok: false, message: "H-1B filings can't be followed yet." }, 400);
    const court = kind === "court";
    if (court && !courtFollowOpen()) return json({ ok: false, message: "Courts can't be followed yet." }, 400);
    const jobs = kind === "jobs";
    if (jobs && !jobsFollowOpen()) return json({ ok: false, message: "Open jobs can't be followed yet." }, 400);
    const search = kind === "search";
    if (search && !jobSearchOpen()) return json({ ok: false, message: "A search of open jobs can't be followed yet." }, 400);
    const { title, state, says } = body as Record<string, unknown>;
    const typed = (jobs || search) && typeof title === "string" ? title.slice(0, 200).trim() : "";
    const jobTitle = typed ? jobTitleOf(typed) : null;
    if (typed && !jobTitle) return json({ ok: false, message: "Type the job title in letters or numbers, or leave it empty." }, 400);
    const picked = (jobs || search) && typeof state === "string" ? state.slice(0, 40).trim() : "";
    const jobState = picked ? (search ? searchPlaceOf(picked) : jobStateOf(picked)) : null;
    if (picked && !jobState) return json({ ok: false, message: "Pick a state from the list, or leave it on any state." }, 400);
    const sponsorship = search && typeof says === "string" ? says : "";
    const jobSays = sponsorship ? searchSaysOf(sponsorship) : null;
    if (sponsorship && !jobSays) return json({ ok: false, message: "Pick a sponsorship choice from the list." }, 400);
    if (search) {
      if (typeof email !== "string") return json({ ok: false, message: "An email address is required." }, 400);
      if (!jobTitle && !jobState) return json({ ok: false, message: "Type a job title or pick a state." }, 400);
      const result = await ctx.runMutation(internal.employerAlerts.subscribe, {
        email: email.slice(0, 320),
        slug: jobSearchKey({ title: jobTitle ?? undefined, state: jobState ?? undefined, says: jobSays ?? undefined }),
        employerName: SEARCH_NAME,
        source: typeof source === "string" ? source.slice(0, 64) : undefined,
        scope: followScope(scope),
        jobTitle: jobTitle ?? undefined,
        jobState: jobState ?? undefined,
        jobSays: jobSays ?? undefined,
        news: news === true,
        newsletter: newsletter === true,
        ip: callerIp(req),
      });
      return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
    }
    const thing = firm ? "law firm" : court ? "court" : "employer";
    if (typeof email !== "string" || typeof slug !== "string") {
      return json({ ok: false, message: `An email address and ${firm ? "a law firm" : court ? "a court" : "an employer"} are both required.` }, 400);
    }
    const cleanSlug = slug.slice(0, 120);
    if (!EMPLOYER_SLUG_RE.test(cleanSlug)) {
      return json({ ok: false, message: `We don't know that ${thing}.` }, 400);
    }
    let employerName: string | null;
    try {
      if (jobs && !(await jobsCanBeFollowed(cleanSlug))) {
        return json({ ok: false, message: "We can't read that employer's job list, so its jobs can't be followed." }, 400);
      }
      employerName = await (firm ? firmNameFor(cleanSlug) : h1b || jobs ? h1bEmployerNameFor(cleanSlug) : court ? courtFigures().then((all) => all.get(cleanSlug)?.name ?? null) : employerNameFor(cleanSlug));
    } catch (error) {
      await recordError(ctx, "webhook", "http.employerAlert.lookup", error);
      return json({ ok: false, message: `We can't check that ${thing} right now. Please try again shortly.`, throttled: true }, 503);
    }
    if (!employerName) {
      return json({ ok: false, message: `We don't know that ${thing}.` }, 400);
    }

    const result = await ctx.runMutation(internal.employerAlerts.subscribe, {
      email: email.slice(0, 320),
      slug: firm ? firmFollowKey(cleanSlug) : h1b ? h1bFollowKey(cleanSlug) : court ? courtFollowKey(cleanSlug) : jobs ? jobsFollowKey(cleanSlug) : cleanSlug,
      employerName: employerName.slice(0, 200),
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      // Two sizes and nothing else: any other value is the group follow.
      scope: firm || h1b || court ? "group" : followScope(scope),
      jobTitle: jobTitle ?? undefined,
      jobState: jobState ?? undefined,
      news: news === true,
      newsletter: newsletter === true,
      ip: callerIp(req),
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/employer-alert/confirm",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    // A read, never a write: the page says which size of follow the button confirms.
    const staged = await ctx.runQuery(internal.employerAlerts.pendingForToken, { token });
    const sizes: (FollowScope | Exclude<FollowKind, "employer">)[] = staged.length > 0 ? [...new Set(staged)] : ["group"];
    const only = (k: FollowKind) => sizes.every((s) => s === k);
    // The one place a title typed into the form is printed before the address confirms, so it's escaped here.
    const ofJobs = sizes.filter((s) => s === "jobs" || s === "search");
    const jobs = ofJobs.length > 0 ? await ctx.runQuery(internal.employerAlerts.pendingJobsForToken, { token }) : [];
    // One answer holds every open-jobs promise, so it's printed once however many of those kinds wait.
    const promises = sizes.flatMap((s) => (s === ofJobs[0] ? jobs.map(escapeHtml) : s === "jobs" || s === "search" ? [] : [s === "group" || s === "each" ? followPromise(s) : promiseOf(s, "group")]));
    return messagePage(
      only("firm") ? "Follow this law firm?"
      : only("court") ? "Follow this court?"
      : only("jobs") ? "Follow new jobs at this employer?"
      : only("search") ? "Follow this search?"
      : sizes.includes("firm") || sizes.includes("court") || sizes.includes("jobs") || sizes.includes("search") ? "Confirm these follows?"
      : "Follow this employer?",
      promises.join(" "),
      {
        post: `/employer-alert/confirm?token=${encodeURIComponent(token)}`,
        label: "Confirm",
      },
    );
  }),
});

http.route({
  path: "/employer-alert/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const result = await ctx.runMutation(internal.employerAlerts.confirmByToken, { token });
    if (!result) return badLinkPage("This confirmation link is no longer valid.");
    // A name never takes a possessive and never ends the sentence: DOL prints names in capitals and with their
    // own endings ("ADOBE INC."), so "ADOBE INC.'s" and "INC.." are both out.
    const at = (list: string[]) =>
      escapeHtml(list.length === 1 ? list[0]! : `${list.slice(0, -1).join(", ")} or ${list[list.length - 1]}`);
    // One sentence per size, each naming its employers, so the page says exactly what was confirmed.
    const promise = [
      result.everyCase.length > 0 ? `we'll write each time the status of a PERM case at ${at(result.everyCase)} changes` : "",
      result.groups.length > 0 ? `we'll write when DOL moves PERM cases at ${at(result.groups)} as a group` : "",
      result.firms.length > 0 ? `we'll write when DOL's quarterly file adds PERM cases filed by ${at(result.firms)}` : "",
      result.h1b.length > 0 ? `we'll write after a week with new H-1B applications from ${at(result.h1b)}` : "",
      result.jobs.length > 0 ? `we'll write when there are new jobs at ${escapeHtml(result.jobs.join("; and at "))}` : "",
      result.searches.length > 0 ? `we'll write when there are ${escapeHtml(result.searches.join("; and "))}` : "",
      result.courts.length > 0 ? `we'll write when the immigration courts' monthly file moves the figures at the ${at(result.courts)}` : "",
    ]
      .filter(Boolean)
      .join(", and ");
    // Someone following only a court, only jobs that are open or a search of them has no PERM case to be offered a watch on.
    const offers = result.courts.length + result.jobs.length + result.searches.length === result.employers.length ? undefined : confirmOffers("employer");
    // One follow's own page; with several, the emails link each.
    const page = result.pages.length === 1 ? result.pages[0] : undefined;
    if (result.already) {
      return messagePage(
        "You're already following",
        `Nothing more to do: ${promise}.`,
        page,
        offers,
      );
    }
    return messagePage(
      "You're following",
      `${promise.charAt(0).toUpperCase()}${promise.slice(1)}.${result.groups.length + result.everyCase.length > 0 ? " Every figure is on permtracker.app/perm-employers/under-review." : ""}`,
      page,
      offers,
    );
  }),
});

http.route({
  path: "/employer-alert/unsubscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const ok = await ctx.runMutation(internal.employerAlerts.unsubscribeByToken, { token });
    if (!ok) return badLinkPage("This link has expired or was changed.");
    return messagePage(
      "You're unsubscribed",
      `You won't receive ${stopWords("or")} alerts from us. That covers every ${stopWords("and")} this address was following.`,
    );
  }),
});

http.route({
  path: "/employer-alert/unsubscribe",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    return messagePage(
      "Stop your employer alerts?",
      `You'll stop receiving alerts for every ${stopWords("and")} this address follows.`,
      { post: `/employer-alert/unsubscribe?token=${encodeURIComponent(token)}` },
    );
  }),
});

// ============================================================================
// Following a USCIS receipt block (convex/blockAlerts.ts)
//
// The same posture as the employer follow: the form sends an address, a block and, if chosen, one form; the block
// must look like a block and the form like a form, so nothing the caller types reaches an inbox. GET pages only
// render; every change is a POST. /block-update is the server's, after each sample load, behind the checker's secret.
// ============================================================================

http.route({
  path: "/block-alert/subscribe",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/block-alert/subscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const raw = await req.text();
    if (raw.length > 2000) return json({ ok: false, message: "Malformed request." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) return json({ ok: false, message: "Malformed request." }, 400);
    const { email, block, form, source } = body as Record<string, unknown>;
    if (typeof email !== "string" || typeof block !== "string") {
      return json({ ok: false, message: "An email address and a receipt block are both required." }, 400);
    }
    const cleanBlock = block.slice(0, 12).toUpperCase();
    if (!isFollowable(cleanBlock) || yearNotStarted(cleanBlock)) return json({ ok: false, message: "That isn't a receipt block." }, 400);
    const cleanForm = typeof form === "string" && FORM_RE.test(form.slice(0, 10)) ? form.slice(0, 10) : undefined;
    const result = await ctx.runMutation(internal.blockAlerts.subscribe, {
      email: email.slice(0, 320),
      block: cleanBlock,
      form: cleanForm,
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      ip: callerIp(req),
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/block-alert/confirm",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const staged = await ctx.runQuery(internal.blockAlerts.pendingForToken, { token });
    const daily = staged.includes(DAILY_MOVES);
    const blocks = staged.filter((b) => b !== DAILY_MOVES);
    const which = blocks.length > 0 ? blocks.join(", ") : "this receipt block";
    const blockLine = `We'll email you when every number in ${escapeHtml(which)} has been checked, when its share approved passes a quarter, a half and three quarters, and each Monday with what moved.`;
    const dailyLine = `We'll email you ${DAILY_MOVES_PROMISE}.`;
    return messagePage(
      daily && blocks.length === 0 ? "Get the daily email of the blocks that moved?" : "Follow this receipt block?",
      daily && blocks.length === 0 ? dailyLine : daily ? `${blockLine} ${dailyLine}` : blockLine,
      { post: `/block-alert/confirm?token=${encodeURIComponent(token)}`, label: "Confirm" },
    );
  }),
});

http.route({
  path: "/block-alert/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const result = await ctx.runMutation(internal.blockAlerts.confirmByToken, { token });
    if (!result) return badLinkPage("This confirmation link is no longer valid.");
    const list = escapeHtml(result.blocks.map(blockFollowName).join(", "));
    return messagePage(
      result.already ? "You're already following" : "You're following",
      result.already
        ? `Nothing more to do: you follow ${list}.`
        : `You follow ${list}. Every figure is on permtracker.app/uscis-receipt-blocks.`,
      undefined,
      confirmOffers("block"),
    );
  }),
});

http.route({
  path: "/block-alert/unsubscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const ok = await ctx.runMutation(internal.blockAlerts.unsubscribeByToken, { token });
    if (!ok) return badLinkPage("This link has expired or was changed.");
    return messagePage("You're unsubscribed", "You won't receive receipt block alerts from us. That covers every block this address followed.");
  }),
});

http.route({
  path: "/block-alert/unsubscribe",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    return messagePage(
      "Stop your receipt block alerts?",
      "You'll stop receiving alerts for every receipt block this address follows.",
      { post: `/block-alert/unsubscribe?token=${encodeURIComponent(token)}` },
    );
  }),
});

/** The newest whole day's moves after a sample load, from the server (convex/blockAlerts.ts recordDayMoves). */
http.route({
  path: "/block-day-moves",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const gate = await uscisCheckerGate(req);
    if (gate) return gate;
    const raw = await req.text();
    if (raw.length > 20_000) return serverJson({ ok: false, message: "Too large." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return serverJson({ ok: false, message: "Malformed request." }, 400);
    }
    const parsed = parseBlockDayMoves(body);
    if (!parsed) return serverJson({ ok: false, message: "Malformed request." }, 400);
    const got = await ctx.runMutation(internal.blockAlerts.recordDayMoves, parsed);
    return serverJson({ ok: true, ...got }, 200);
  }),
});

/** Every block's counts after a sample load, from the server (convex/blockAlerts.ts recordUpdate). */
http.route({
  path: "/block-update",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const gate = await uscisCheckerGate(req);
    if (gate) return gate;
    const raw = await req.text();
    if (raw.length > 2_000_000) return serverJson({ ok: false, message: "Too large." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return serverJson({ ok: false, message: "Malformed request." }, 400);
    }
    const parsed = parseBlockUpdate(body);
    if (!parsed) return serverJson({ ok: false, message: "Malformed request." }, 400);
    const got = await ctx.runMutation(internal.blockAlerts.recordUpdate, parsed);
    return serverJson({ ok: true, ...got }, 200);
  }),
});

// ============================================================================
// Following a USCIS form's filing month (convex/monthAlerts.ts)
//
// The block follow's posture: the form sends an address, a form and a month; the form must be one the sample's
// months follow and the month a month, so nothing the caller types reaches an inbox. Behind FILING_MONTH_ALERTS_OPEN:
// while it's off the sign-up and the confirm link refuse in a plain sentence before anything is read. GET pages only
// render; every change is a POST. /month-update is the server's, after each sample load, behind the checker's secret.
// A consulate's month (CONSULATE_MONTH_ALERTS_OPEN) uses the same three routes; /consulate-update brings State's table.
// ============================================================================

/** Whether any kind of month can be followed; each kind's own switch is read once its key is. */
const monthFollowsOpen = () => filingMonthAlertsOpen() || consulateMonthAlertsOpen();

http.route({
  path: "/month-alert/subscribe",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/month-alert/subscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    if (!monthFollowsOpen()) return json({ ok: false, message: FILING_MONTH_ALERTS_CLOSED }, 403);
    const raw = await req.text();
    if (raw.length > 2000) return json({ ok: false, message: "Malformed request." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) return json({ ok: false, message: "Malformed request." }, 400);
    const { email, form, month, source } = body as Record<string, unknown>;
    if (typeof email !== "string" || typeof form !== "string" || typeof month !== "string") {
      return json({ ok: false, message: "An email address, a form and the month you filed are all required." }, 400);
    }
    // Lengths cut before any pattern reads them.
    const key = form.slice(0, 80).toLowerCase();
    const cleanForm = consulateOfKey(key) ? key : form.slice(0, 10).toUpperCase();
    const cleanMonth = month.slice(0, 7);
    const target = monthTarget(cleanForm);
    if (!target || !ISO_MONTH_RE.test(cleanMonth)) {
      return json({ ok: false, message: "Pick a form and the month you filed it." }, 400);
    }
    if (!target.open) return json({ ok: false, message: target.closed }, 403);
    const result = await ctx.runMutation(internal.monthAlerts.subscribe, {
      email: email.slice(0, 320),
      form: cleanForm,
      month: cleanMonth,
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      ip: callerIp(req),
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

/** The months a confirm link names, in words: "USCIS reaches I-765s filed online in October 2026". */
const monthFollowList = (follows: readonly { form: string; month: string }[]) =>
  escapeHtml(follows.flatMap((f) => {
    const t = monthTarget(f.form);
    return t ? [t.reaches(f.month)] : [];
  }).join(", and when "));

http.route({
  path: "/month-alert/confirm",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    if (!monthFollowsOpen()) return messagePage("Not open yet", escapeHtml(FILING_MONTH_ALERTS_CLOSED));
    const staged = await ctx.runQuery(internal.monthAlerts.pendingForToken, { token });
    const which = staged.length > 0 ? monthFollowList(staged) : "the month you picked is reached";
    const promises = [...new Set(staged.flatMap((f) => monthTarget(f.form)?.promise ?? []))].map(escapeHtml).join(" ");
    return messagePage(
      "Get an email when your month is reached?",
      `This is for when ${which}. ${promises || "We'll send one email."}`,
      { post: `/month-alert/confirm?token=${encodeURIComponent(token)}`, label: "Confirm" },
    );
  }),
});

http.route({
  path: "/month-alert/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    if (!monthFollowsOpen()) return messagePage("Not open yet", escapeHtml(FILING_MONTH_ALERTS_CLOSED));
    const result = await ctx.runMutation(internal.monthAlerts.confirmByToken, { token });
    if (!result) return badLinkPage("This confirmation link is no longer valid.");
    const waiting = result.follows.filter((f) => f.reached === null);
    const done = result.follows.filter((f) => f.reached !== null);
    const lines = [
      ...(waiting.length > 0
        ? [result.already ? `Nothing more to do: we'll email you when ${monthFollowList(waiting)}.` : `We'll email you once, when ${monthFollowList(waiting)}.`]
        : []),
      ...(done.length > 0 ? [`${done.map((f) => escapeHtml((monthTarget(f.form)?.hasReached(f.month) ?? "").replace(" has reached ", " has already reached "))).join(", and ")}, so there's nothing to wait for.`] : []),
    ];
    return messagePage(
      result.already ? "You're already following" : "You're following",
      `${lines.join(" ")} The figures are on permtracker.app${result.follows[0] ? monthTarget(result.follows[0].form)?.page(result.follows[0].month) ?? "" : ""}.`,
      undefined,
      confirmOffers("month"),
    );
  }),
});

/** Each followable form's months after a sample load, from the server (convex/monthAlerts.ts recordReached). */
http.route({
  path: "/month-update",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const gate = await uscisCheckerGate(req);
    if (gate) return gate;
    const raw = await req.text();
    if (raw.length > 1_000_000) return serverJson({ ok: false, message: "Too large." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return serverJson({ ok: false, message: "Malformed request." }, 400);
    }
    // The reached rule runs here, on the body, before the mutation: it's the pages' own (convex/lib/sampleMonths.ts).
    const parsed = parseMonthUpdate(body);
    if (!parsed) return serverJson({ ok: false, message: "Malformed request." }, 400);
    const got = await ctx.runMutation(internal.monthAlerts.recordReached, parsed);
    return serverJson({ ok: true, ...got }, 200);
  }),
});

/** State's scheduling table, from the server (scripts/consulate_update.py): each consulate's month by kind of case. */
http.route({
  path: "/consulate-update",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const gate = await uscisCheckerGate(req);
    if (gate) return gate;
    const raw = await req.text();
    if (raw.length > 100_000) return serverJson({ ok: false, message: "Too large." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return serverJson({ ok: false, message: "Malformed request." }, 400);
    }
    const parsed = parseConsulateUpdate(body);
    if (!parsed) return serverJson({ ok: false, message: "Malformed request." }, 400);
    const got = await ctx.runMutation(internal.monthAlerts.recordReached, parsed);
    return serverJson({ ok: true, ...got }, 200);
  }),
});

// ============================================================================
// Following USCIS's posted processing time: a form's, or a field office's I-485 or N-400 time (convex/postedAlerts.ts)
//
// The month follow's posture: the form sends an address, a form and, from a field office's page, its office code. The
// form must have a page and the office be a field office on the list, so nothing the caller types reaches an inbox.
// GET pages only render; every change is a POST. /posted-update is the server's, after each posted-times load,
// behind the checker's secret.
// ============================================================================

http.route({
  path: "/posted-alert/subscribe",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/posted-alert/subscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const raw = await req.text();
    if (raw.length > 2000) return json({ ok: false, message: "Malformed request." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) return json({ ok: false, message: "Malformed request." }, 400);
    const { email, form, office, column, post, source } = body as Record<string, unknown>;
    let cleanForm: string;
    let cleanOffice: string | undefined;
    if (column !== undefined || post !== undefined) {
      // A consulate wait follow: one of State's columns and a consulate's page slug (convex/lib/visaWaitFollows.ts).
      const target = typeof column === "string" && typeof post === "string" ? waitTargetOf(column.slice(0, 24), post.slice(0, 60)) : null;
      if (typeof email !== "string" || !target) return json({ ok: false, message: "An email address, a consulate and a visa are all required." }, 400);
      ({ form: cleanForm, office: cleanOffice } = target);
    } else {
      if (typeof email !== "string" || typeof form !== "string" || (office !== undefined && office !== null && typeof office !== "string")) {
        return json({ ok: false, message: "An email address and what to follow are both required." }, 400);
      }
      // Lengths cut before any pattern reads them.
      cleanForm = form.slice(0, 12).trim().toUpperCase();
      cleanOffice = typeof office === "string" && office.trim() !== "" ? office.slice(0, 8).trim().toUpperCase() : undefined;
      if (!followTarget(cleanForm, cleanOffice)) return json({ ok: false, message: "Pick a form, or a field office." }, 400);
    }
    const result = await ctx.runMutation(internal.postedAlerts.subscribe, {
      email: email.slice(0, 320),
      form: cleanForm,
      office: cleanOffice,
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      ip: callerIp(req),
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/posted-alert/confirm",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const staged = await ctx.runQuery(internal.postedAlerts.pendingForToken, { token });
    const which = staged.what.length > 0 ? escapeHtml(staged.what.join(", ")) : "the processing time you asked about";
    return messagePage(
      staged.wait ? "Get an email when these figures change?" : "Get an email when USCIS posts a new time?",
      staged.wait
        ? `We'll email you when there's a new figure from the State Department or USCIS for ${which}, until you stop following.`
        : `We'll email you when USCIS posts a new processing time for ${which}, until you stop following.`,
      { post: `/posted-alert/confirm?token=${encodeURIComponent(token)}`, label: "Confirm" },
    );
  }),
});

http.route({
  path: "/posted-alert/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const result = await ctx.runMutation(internal.postedAlerts.confirmByToken, { token });
    if (!result) return badLinkPage("This confirmation link is no longer valid.");
    const which = escapeHtml(result.follows.join(", "));
    return messagePage(
      result.already ? "You're already following" : "You're following",
      `${result.already ? "Nothing more to do: we'll" : "We'll"} email you when ${result.wait ? "there's a new figure from the State Department or USCIS" : "USCIS posts a new processing time"} for ${which}, until you stop following. Every email has a link to stop it.`,
      undefined,
      confirmOffers("posted"),
    );
  }),
});

/** USCIS's newest posting after a posted-times load, from the server (convex/postedAlerts.ts recordPosting). */
http.route({
  path: "/posted-update",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const gate = await uscisCheckerGate(req);
    if (gate) return gate;
    const raw = await req.text();
    if (raw.length > 1_000_000) return serverJson({ ok: false, message: "Too large." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return serverJson({ ok: false, message: "Malformed request." }, 400);
    }
    // The figures a follow hears about are made here, on the body, by the pages' own rule (convex/lib/postedAlerts.ts).
    const parsed = parsePostedUpdate(body);
    if (!parsed) return serverJson({ ok: false, message: "Malformed request." }, 400);
    const got = await ctx.runMutation(internal.postedAlerts.recordPosting, parsed);
    return serverJson({ ok: true, ...got }, 200);
  }),
});

/** State's newest wait table after a load, from the server (convex/postedAlerts.ts recordVisaWaits). */
http.route({
  path: "/visa-wait-update",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const gate = await uscisCheckerGate(req);
    if (gate) return gate;
    const raw = await req.text();
    if (raw.length > 1_000_000) return serverJson({ ok: false, message: "Too large." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return serverJson({ ok: false, message: "Malformed request." }, 400);
    }
    const parsed = parseVisaWaitUpdate(body);
    if (!parsed) return serverJson({ ok: false, message: "Malformed request." }, 400);
    const got = await ctx.runMutation(internal.postedAlerts.recordVisaWaits, parsed);
    return serverJson({ ok: true, ...got }, 200);
  }),
});

// ============================================================================
// Following policy changes: the kinds picked on /policy-changes (convex/policyAlerts.ts)
//
// The posted time follow's posture: the form sends an address and kinds from a fixed list, so nothing the caller types
// reaches an inbox. GET pages only render; every change is a POST. /policy-update is the server's, after each read of
// the sources, behind the checker's secret.
// ============================================================================

http.route({
  path: "/policy-alert/subscribe",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/policy-alert/subscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const raw = await req.text();
    if (raw.length > 2000) return json({ ok: false, message: "Malformed request." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) return json({ ok: false, message: "Malformed request." }, 400);
    const { email, groups, source } = body as Record<string, unknown>;
    if (typeof email !== "string" || !Array.isArray(groups)) {
      return json({ ok: false, message: "An email address and what to follow are both required." }, 400);
    }
    const picked = cleanGroups(groups);
    if (!picked) return json({ ok: false, message: "Pick at least one kind of change." }, 400);
    const result = await ctx.runMutation(internal.policyAlerts.subscribe, {
      email: email.slice(0, 320),
      groups: picked,
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      ip: callerIp(req),
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/policy-alert/confirm",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const staged = await ctx.runQuery(internal.policyAlerts.pendingForToken, { token });
    return messagePage(
      confirmQuestion(staged),
      followLine(staged),
      { post: `/policy-alert/confirm?token=${encodeURIComponent(token)}`, label: "Confirm" },
    );
  }),
});

http.route({
  path: "/policy-alert/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();
    const result = await ctx.runMutation(internal.policyAlerts.confirmByToken, { token });
    if (!result) return badLinkPage("This confirmation link is no longer valid.");
    return messagePage(
      result.already ? "You're already following" : "You're following",
      `${result.already ? "Nothing more to do. " : ""}${followLine(result.groups)}`,
      undefined,
      confirmOffers(offeredAfter(result.groups)),
    );
  }),
});

/** The policy record's newest items, from the server after each read of the sources (convex/policyAlerts.ts recordNews). */
http.route({
  path: "/policy-update",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const gate = await uscisCheckerGate(req);
    if (gate) return gate;
    const raw = await req.text();
    if (raw.length > 500_000) return serverJson({ ok: false, message: "Too large." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return serverJson({ ok: false, message: "Malformed request." }, 400);
    }
    const items = parsePolicyUpdate(body);
    if (!items) return serverJson({ ok: false, message: "Malformed request." }, 400);
    const got = await ctx.runMutation(internal.policyAlerts.recordNews, { items });
    return serverJson({ ok: true, ...got }, 200);
  }),
});

// ============================================================================
// The green card quiz left before its result: the screen it was left on, nothing else (convex/quizResults.ts
// recordLeft). A tiny body, its value checked against the quiz's own screens there.
const QUIZ_LEFT_BODY_MAX = 64;
http.route({
  path: "/quiz/left",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});
http.route({
  path: "/quiz/left",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const raw = await req.text();
    if (raw.length > QUIZ_LEFT_BODY_MAX) return json({ ok: false }, 413);
    let screen: unknown;
    try {
      screen = (JSON.parse(raw) as { screen?: unknown } | null)?.screen;
    } catch {
      return json({ ok: false }, 400);
    }
    if (typeof screen !== "string") return json({ ok: false }, 400);
    const result = await ctx.runMutation(internal.quizResults.recordLeft, { screen });
    return json({ ok: result.ok }, result.ok ? 200 : result.refused === "budget" ? 429 : 400);
  }),
});

// The green card quiz's anonymous count (convex/quizResults.ts)
//
// A finished quiz POSTs its result (the codes that fit) and the page that opened it, nothing else. The body is capped
// and its shape narrowed here; quizResults.record checks the values against the quiz's own lists and charges the daily
// budget before it counts. No address is read or passed on.
// ============================================================================

/** A quiz result's body: at most seven short codes and a page name, so anything longer is refused unread. */
const QUIZ_RESULT_BODY_MAX = 600;

http.route({
  path: "/quiz/result",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/quiz/result",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    if (Number(req.headers.get("content-length") ?? "0") > QUIZ_RESULT_BODY_MAX) return json({ ok: false }, 413);
    const raw = await req.text();
    if (raw.length > QUIZ_RESULT_BODY_MAX) return json({ ok: false }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ ok: false }, 400);
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) return json({ ok: false }, 400);
    const { fits, from, answers } = body as Record<string, unknown>;
    if (!Array.isArray(fits) || !fits.every((c): c is string => typeof c === "string") || typeof from !== "string") {
      return json({ ok: false }, 400);
    }
    // The answers ride along when they have the quiz's shape; anything else is dropped here and the result still counts.
    const a = answers as Record<string, unknown> | null | undefined;
    const shaped =
      a && typeof a === "object" && typeof a.sponsor === "string" && typeof a.qualification === "string" &&
      (a.job === undefined || a.job === null || typeof a.job === "string") &&
      Array.isArray(a.statements) && a.statements.length <= 5 && a.statements.every((s) => typeof s === "string")
        ? { sponsor: a.sponsor, qualification: a.qualification, job: (a.job as string | null | undefined) ?? null, statements: a.statements as string[] }
        : undefined;
    const result = await ctx.runMutation(internal.quizResults.record, { fits, from, ...(shaped ? { answers: shaped } : {}) });
    return json({ ok: result.ok }, result.ok ? 200 : result.refused === "budget" ? 429 : 400);
  }),
});

// ============================================================================
// "Ask us to check this block" (convex/blockRequests.ts)
//
// The block page POSTs a block (nothing else) to vote for it, and GETs where it stands (only reads). The checker pulls
// the open requests and sends back its line, both behind its secret, like /block-update.
// ============================================================================

http.route({
  path: "/block-request",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/block-request",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const raw = await req.text();
    if (raw.length > 200) return json({ ok: false, message: "Malformed request." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    const block = typeof body === "object" && body !== null ? (body as Record<string, unknown>).block : undefined;
    if (typeof block !== "string") return json({ ok: false, message: "A receipt block is required." }, 400);
    const clean = block.slice(0, 12).toUpperCase();
    if (!isWalkBlock(clean) || yearNotStarted(clean)) return json({ ok: false, message: "That isn't a receipt block." }, 400);
    const result = await ctx.runMutation(internal.blockRequests.vote, { block: clean, ip: callerIp(req) });
    return json(result, result.ok ? 200 : result.throttled ? 429 : result.done ? 409 : 400);
  }),
});

http.route({
  path: "/block-queue",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const headers = { ...corsHeaders(req.headers.get("Origin")), "Content-Type": "application/json", "Cache-Control": "no-store" };
    const block = (new URL(req.url).searchParams.get("block") ?? "").slice(0, 12).toUpperCase();
    if (!isWalkBlock(block)) return new Response(JSON.stringify({ ok: false, message: "That isn't a receipt block." }), { status: 400, headers });
    const standing = await ctx.runQuery(internal.blockRequests.standing, { block });
    return new Response(JSON.stringify({ ok: true, ...standing }), { status: 200, headers });
  }),
});

/** The checker's pull of the open requests, behind its secret. */
http.route({
  path: "/block-requests",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const gate = await uscisCheckerGate(req);
    if (gate) return gate;
    const requests = await ctx.runQuery(internal.blockRequests.openRequests, {});
    return serverJson({ ok: true, requests }, 200);
  }),
});

/** The checker's line, every 10 minutes, behind its secret. */
http.route({
  path: "/block-queue-state",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const gate = await uscisCheckerGate(req);
    if (gate) return gate;
    const raw = await req.text();
    if (raw.length > 200_000) return serverJson({ ok: false, message: "Too large." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return serverJson({ ok: false, message: "Malformed request." }, 400);
    }
    const parsed = parseBlockQueue(body);
    if (!parsed) return serverJson({ ok: false, message: "Malformed request." }, 400);
    const got = await ctx.runMutation(internal.blockRequests.recordQueue, parsed);
    return serverJson({ ok: true, ...got }, 200);
  }),
});

// ============================================================================
// Claim a law firm's page (convex/firmClaims.ts)
//
// The request and edit-link forms POST JSON from the site to this .convex.site
// twin, like the alert forms. The firm's NAME comes from our records, looked up
// here from the slug, and the domain check runs here too (both read the public
// mirror, which only an action can). The confirm and edit pages are emailed
// links, branded onto permtracker.app (next.config.ts, nginx), where a GET only
// renders and every change is a POST.
// ============================================================================

/** The profile fields a JSON body may carry, typed and capped before the mutation sees them. */
function profileFromJson(raw: unknown): ProfileInput & {
  website?: string;
  description?: string;
  languages?: string[];
  offices?: { city: string; state: string }[];
  focus?: string[];
} {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const str = (x: unknown, max: number) => (typeof x === "string" ? x.slice(0, max) : undefined);
  const strs = (x: unknown, n: number, max: number) =>
    Array.isArray(x) ? x.slice(0, n).filter((y): y is string => typeof y === "string").map((y) => y.slice(0, max)) : undefined;
  const offices = Array.isArray(o.offices)
    ? o.offices.slice(0, 11).map((x) => {
        const r = (typeof x === "object" && x !== null ? x : {}) as Record<string, unknown>;
        return { city: str(r.city, 120) ?? "", state: str(r.state, 4) ?? "" };
      })
    : undefined;
  return {
    website: str(o.website, 400),
    description: str(o.description, 1200),
    languages: strs(o.languages, 13, 80),
    offices,
    focus: strs(o.focus, 12, 20),
  };
}


for (const path of ["/firm-claim/request", "/firm-claim/edit-link"]) {
  http.route({
    path,
    method: "OPTIONS",
    handler: httpAction(async (_ctx, req) => {
      return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
    }),
  });
}

http.route({
  path: "/firm-claim/request",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) return json({ ok: false, message: "Malformed request." }, 400);
    const { email, slug, role, source, profile } = body as Record<string, unknown>;
    if (typeof email !== "string" || typeof slug !== "string" || typeof role !== "string") {
      return json({ ok: false, message: "A work email, the firm and your role are all required." }, 400);
    }
    const cleanSlug = slug.slice(0, 120);
    if (!FIRM_SLUG_RE.test(cleanSlug)) return json({ ok: false, message: "We don't know that firm." }, 400);
    const cleanEmail = email.slice(0, 320);
    let firmName: string | null;
    let verdict: { verified: boolean; filings: number; reason?: string };
    try {
      firmName = await firmNameFor(cleanSlug);
      verdict = firmName ? await verdictFor(cleanSlug, cleanEmail) : { verified: false, filings: 0 };
    } catch (error) {
      await recordError(ctx, "webhook", "http.firmClaim.lookup", error);
      return json({ ok: false, message: "We can't check that firm right now. Please try again shortly.", throttled: true }, 503);
    }
    if (!firmName) return json({ ok: false, message: "We don't know that firm." }, 400);
    const result = await ctx.runMutation(internal.firmClaims.request, {
      slug: cleanSlug,
      firmName: firmName.slice(0, 200),
      email: cleanEmail,
      role: role.slice(0, 240),
      profile: profileFromJson(profile),
      verdict,
      source: typeof source === "string" ? source.slice(0, 64) : undefined,
      ip: callerIp(req),
    });
    return json(result, result.ok ? 200 : "throttled" in result && result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/firm-claim/edit-link",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    const { email, slug } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
    if (typeof email !== "string" || typeof slug !== "string") {
      return json({ ok: false, message: "An email address and the firm are both required." }, 400);
    }
    const result = await ctx.runMutation(internal.firmClaims.requestEditLink, {
      email: email.slice(0, 320),
      slug: slug.slice(0, 120),
      ip: callerIp(req),
    });
    return json(result, result.ok ? 200 : "throttled" in result && result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/firm-claim/confirm",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return firmBadLinkPage();
    return messagePage(
      "Confirm your claim?",
      "Confirm that you claim this firm's page on PERM Tracker. Once we've checked it, what you sent shows on the page as the firm's own words, apart from DOL's figures.",
      { post: `/firm-claim/confirm?token=${encodeURIComponent(token)}`, label: "Confirm the claim" },
    );
  }),
});

http.route({
  path: "/firm-claim/confirm",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return firmBadLinkPage();
    const result = await ctx.runMutation(internal.firmClaims.confirmByToken, { token });
    if (!result) return firmBadLinkPage("This confirmation link has expired or was already used.");
    const parts: string[] = [];
    if (result.published.length > 0) {
      const firms = escapeHtml(result.published.map((p) => p.firmName).join(", "));
      const one = result.published.length === 1;
      parts.push(`${one ? "The page" : "The pages"} for ${firms} now ${one ? "carries" : "carry"} your profile. It can take a few minutes to show.`);
    }
    if (result.submitted.length > 0) {
      parts.push(
        `You're confirmed for ${escapeHtml(result.submitted.map((p) => p.firmName).join(", "))}. We'll read your profile before it goes up on the page, and email you when it's done.`,
      );
    }
    if (result.already.length > 0) parts.push(`Your claim on ${escapeHtml(result.already.join(", "))} was already confirmed.`);
    if (result.review.length > 0) {
      parts.push(
        `We'll check the claim on ${escapeHtml(result.review.join(", "))} by hand, because DOL's files don't tie this address's domain to the firm. We'll email you when it's done.`,
      );
    }
    const title =
      result.published.length > 0 || result.submitted.length > 0 ? "You're confirmed" : result.review.length > 0 ? "Thanks, we'll take a look" : "Already confirmed";
    return messagePage(
      title,
      parts.join(" "),
      result.editToken ? { href: `/firm-claim/edit?token=${encodeURIComponent(result.editToken)}`, label: "Edit the profile" } : undefined,
    );
  }),
});

async function editEmail(req: Request): Promise<string | null> {
  const token = new URL(req.url).searchParams.get("token");
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!token || !secret) return null;
  return verifyExpiringToken(token, secret, "firm-edit", Date.now());
}

http.route({
  path: "/firm-claim/edit",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const email = await editEmail(req);
    if (!email) return firmBadLinkPage("This edit link has expired.");
    const token = new URL(req.url).searchParams.get("token")!;
    const firms = await ctx.runQuery(internal.firmClaims.editStateFor, { email });
    return firmEditPage(firms, token);
  }),
});

http.route({
  path: "/firm-claim/edit",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const email = await editEmail(req);
    if (!email) return firmBadLinkPage("This edit link has expired.");
    const url = new URL(req.url);
    const token = url.searchParams.get("token")!;
    const slug = (url.searchParams.get("slug") ?? "").slice(0, 120);
    if (!FIRM_SLUG_RE.test(slug)) return firmBadLinkPage();
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return firmBadLinkPage();
    }
    const get = (n: string) => {
      const x = form.get(n);
      return typeof x === "string" ? x : null;
    };
    const getAll = (n: string) => form.getAll(n).filter((x): x is string => typeof x === "string");
    const action = get("action");
    const submitted = profileFromForm(get, getAll);
    const typed = submitted as {
      website?: string;
      description?: string;
      languages?: string[];
      offices?: { city: string; state: string }[];
      focus?: string[];
    };
    const result = await ctx.runMutation(internal.firmClaims.saveProfile, {
      email,
      slug,
      action: action === "hide" || action === "show" ? action : "save",
      profile: {
        website: typed.website,
        description: typed.description,
        languages: typed.languages,
        offices: typed.offices,
        focus: typed.focus,
      },
    });
    const notice: EditNotice = { slug, ok: result.ok, message: result.message, errors: result.errors, submitted };
    const firms = await ctx.runQuery(internal.firmClaims.editStateFor, { email });
    return firmEditPage(firms, token, notice);
  }),
});

// ============================================================================
// The email preference center
//
// Magic link: prove the inbox, then see everything we send to that address
// and turn any of it off. OFF ONLY - turning anything on goes through the
// flow that owns it (double opt-in forms, or the signed-in settings page).
// See convex/emailPrefs.ts for why that asymmetry is deliberate.
// ============================================================================

http.route({
  path: "/prefs/request",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/prefs/request",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { ...cors, "Content-Type": "application/json" },
      });

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    const { email } = body as Record<string, unknown>;
    if (typeof email !== "string") {
      return json({ ok: false, message: "An email address is required." }, 400);
    }

    const result = await ctx.runMutation(internal.emailPrefs.requestLink, {
      email: email.slice(0, 320),
      ip: callerIp(req),
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/prefs",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const url = new URL(req.url);
    const token = url.searchParams.get("token");
    if (!token) return badLinkPage();
    const state = await ctx.runMutation(internal.emailPrefs.stateByToken, { token });
    if (!state) return badLinkPage("This link has expired or was changed.");
    return prefsPage(state, token, url.searchParams.get("focus"));
  }),
});

// ============================================================================
// Accepting a policy change (convex/policyConsent.ts)
//
// The change email's link opens this page. GET shows what changed and a POST button, because mail gateways fetch
// the links in inbound mail and a GET that accepted would let a scanner accept for someone. It sits under /prefs,
// which nginx and next.config.ts already relay to Convex, so the page's relative form posts back here. The token
// is signed for the address AND the version in `v`: a link for one version never accepts another.
// ============================================================================

function policyParams(req: Request): { token: string; version: string } | null {
  const url = new URL(req.url);
  const token = (url.searchParams.get("token") ?? "").slice(0, 512);
  const version = (url.searchParams.get("v") ?? "").slice(0, 16);
  if (!token || !isPolicyVersion(version)) return null;
  return { token, version };
}

const POLICY_CHANGES = `${SITE_URL}/privacy#changes-to-this-policy`;

http.route({
  path: "/prefs/policy",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const p = policyParams(req);
    if (!p) return badLinkPage();
    if (p.version !== POLICY_CONSENT_VERSION) {
      return messagePage(
        "This link is for an earlier version",
        `The policy has changed again since this email was sent, so this link can't accept it. Nothing was changed. <a href="${POLICY_CHANGES}">Read the current policy</a>.`,
      );
    }
    const secret = process.env.UNSUBSCRIBE_SECRET;
    const email = secret ? await verifyUnsubscribeToken(p.token, secret, policyAcceptPurpose(p.version)) : null;
    if (!email) return badLinkPage("This link was changed, or it isn't for this version of the policy.");
    const summary = POLICY_CHANGE_SUMMARIES[p.version];
    return messagePage(
      "Accept the updated policy?",
      `${summary ? `${escapeHtml(summary)} ` : ""}The change affects how we use information you&rsquo;ve already given us, so until you accept it, the email we send ${escapeHtml(email)} keeps running under the version you last agreed to. <a href="${POLICY_CHANGES}">Read what changed</a>.`,
      { post: `/prefs/policy?token=${encodeURIComponent(p.token)}&v=${encodeURIComponent(p.version)}`, label: "Accept" },
    );
  }),
});

http.route({
  path: "/prefs/policy",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const p = policyParams(req);
    if (!p) return badLinkPage();
    const { status } = await ctx.runMutation(internal.policyConsent.acceptByToken, { token: p.token, version: p.version, ip: callerIp(req) });
    if (status === "throttled") {
      return htmlPage(
        "Too many tries",
        `<h1>Too many tries</h1><p class="muted">This connection has sent a lot of requests in the last hour. Wait a little and try the link again.</p>`,
        429,
      );
    }
    if (status === "bad") return badLinkPage("This link was changed, or it isn't for this version of the policy.");
    if (status === "stale") {
      return messagePage("This link is for an earlier version", `The policy has changed again since this email was sent, so nothing was accepted. <a href="${POLICY_CHANGES}">Read the current policy</a>.`);
    }
    return messagePage(
      status === "already" ? "Already accepted" : "Accepted",
      `Thank you. The updated policy now applies to the email we send you. <a href="${POLICY_CHANGES}">Read it any time</a>.`,
    );
  }),
});

// ============================================================================
// Saying yes to a new thing an alert may tell (convex/lib/alertUses.ts)
//
// The line in the alert opens this page. GET shows what it would send and a POST button, for the same reason the
// policy's page does: a scanner that opens the link agrees to nothing.
// ============================================================================

http.route({
  path: "/prefs/also",
  method: "GET",
  handler: httpAction(async (_ctx, req) => {
    const params = new URL(req.url).searchParams;
    const token = (params.get("token") ?? "").slice(0, 512);
    const use = params.get("use");
    const secret = process.env.UNSUBSCRIBE_SECRET;
    if (!token || !isAlertUse(use) || !secret) return badLinkPage();
    if (!(await verifyUnsubscribeToken(token, secret, alertUsePurpose(use)))) return badLinkPage("This link was changed.");
    const words = ALERT_USE_PAGE[use];
    return messagePage(words.title, escapeHtml(words.ask), { post: `/prefs/also?token=${encodeURIComponent(token)}&use=${use}`, label: "Yes, tell me" });
  }),
});

http.route({
  path: "/prefs/also",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const params = new URL(req.url).searchParams;
    const use = params.get("use");
    if (!isAlertUse(use)) return badLinkPage();
    const said = await ctx.runMutation(internal.alertUses.agree, { token: (params.get("token") ?? "").slice(0, 512), use, ip: callerIp(req) });
    if (said === "throttled") {
      return htmlPage(
        "Too many tries",
        `<h1>Too many tries</h1><p class="muted">This connection has sent a lot of requests in the last hour. Wait a little and try the link again.</p>`,
        429,
      );
    }
    if (said === "bad") return badLinkPage("This link was changed.");
    return messagePage(said === "already" ? "You've already said yes" : "Done", escapeHtml(ALERT_USE_PAGE[use].done));
  }),
});

// ============================================================================
// Undoing a change of an account's email (convex/emailMove.ts), from the notice its old address got. GET shows the
// button and changes nothing: scanners open every link.
// ============================================================================

const UNDO_PATH = "/prefs/email-undo";
const undoGone = () =>
  badLinkPage("This link has run out, or the email was already changed back.", "The button works once, for 7 days. If you can't get into your account, write to support@permtracker.app.");

http.route({
  path: UNDO_PATH,
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const params = new URL(req.url).searchParams;
    const [token, id] = [(params.get("token") ?? "").slice(0, 512), (params.get("m") ?? "").slice(0, 64)];
    if (!token || !id || !(await ctx.runQuery(internal.emailMove.canUndo, { token, id }))) return undoGone();
    return messagePage(
      "Change the email back?",
      "Your PERM Tracker account goes back to this address. Every device is signed out and the password is removed, so only this inbox can set a new one.",
      { post: `${UNDO_PATH}?m=${encodeURIComponent(id)}&token=${encodeURIComponent(token)}`, label: "Change it back" },
    );
  }),
});

http.route({
  path: UNDO_PATH,
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const params = new URL(req.url).searchParams;
    const done = await ctx.runMutation(internal.emailMove.undo, { token: (params.get("token") ?? "").slice(0, 512), id: (params.get("m") ?? "").slice(0, 64) });
    if (!done) return undoGone();
    return messagePage(
      "Your email is changed back",
      `Sign in again ${done.google ? "with Google, or " : ""}with a new password: we&rsquo;ll send a code to this address. Then look through Settings for an API key, a calendar address or a linked chat you didn&rsquo;t add.`,
      { href: `${SITE_URL}/reset-password`, label: "Set a new password" },
    );
  }),
});

// ============================================================================
// One-click unsubscribe for the preference-center kinds.
//
// The `List-Unsubscribe` header on subscriber mail needs a URL a mail client
// can POST to (RFC 8058: the client sends `List-Unsubscribe=One-Click` as the
// body and expects the address to be off afterwards, no page, no second
// click). The per-kind alert routes already had one; the weekly digest had
// none, because its opt-out was the preference page. This route serves any
// kind the page knows, keyed on the same `prefs` token. GET renders a confirm
// page with a POST button, so a mail gateway prefetching the link never
// unsubscribes anyone.
// ============================================================================

const ONE_CLICK_KINDS = [...PREFS_KINDS, "alerts"] as const;
type OneClickKind = (typeof ONE_CLICK_KINDS)[number];
const KIND_WORDS: Record<OneClickKind, string> = {
  case: `this ${MAIL_KINDS.case.one.toLowerCase()}`,
  uscis: "alerts for this USCIS receipt",
  queue: `this ${MAIL_KINDS.queue.one.toLowerCase()}`,
  bulletin: `this ${MAIL_KINDS.bulletin.one.toLowerCase()}`,
  employer: "this employer alert",
  block: "alerts for this receipt block",
  month: "the email for this filing month",
  posted: "emails about this posted processing time",
  policy: "emails about policy changes",
  alerts: "every alert this address gets (case, USCIS receipt, receipt block, filing month, posted time, policy change, queue, bulletin and employer)",
  newsletter: `the ${MAIL_KINDS.newsletter.name.toLowerCase()}`,
  news: MAIL_KINDS.news.name.toLowerCase(),
  digest: `your ${MAIL_KINDS.digest.name.toLowerCase()}`,
};

/** The kinds whose link names one alert by its id. The others turn off a whole list for the address. */
const ONE_ROW_KINDS: ReadonlySet<string> = new Set(["case", "uscis", "block", "month", "posted", "policy", "queue", "bulletin", "employer"]);

function oneClickParams(req: Request): { token: string; kind: OneClickKind; id?: string } | null {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  const kind = url.searchParams.get("kind") ?? "";
  const id = url.searchParams.get("id") ?? undefined;
  if (!token || !(ONE_CLICK_KINDS as readonly string[]).includes(kind)) return null;
  // These four turn off ONE row, named by its id. Without the id there's nothing to turn off, and the page
  // must not answer "Turned off": it's a bad link.
  if (ONE_ROW_KINDS.has(kind) && !id) return null;
  return { token, kind: kind as OneClickKind, id: id?.slice(0, 64) };
}

http.route({
  path: "/prefs/unsubscribe",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const p = oneClickParams(req);
    if (!p) return badLinkPage();
    const state = await ctx.runMutation(internal.emailPrefs.stateByToken, { token: p.token });
    if (!state) return badLinkPage("This link has expired or was changed.");
    const action = `/prefs/unsubscribe?token=${encodeURIComponent(p.token)}&kind=${p.kind}${p.id ? `&id=${encodeURIComponent(p.id)}` : ""}`;
    return messagePage(
      "Stop these emails?",
      `This turns off ${KIND_WORDS[p.kind]} for ${escapeHtml(state.email)}. Everything else you get stays as it is, and all of it is on your <a href="/prefs?token=${encodeURIComponent(p.token)}">email preferences</a> page.`,
      { post: action, label: "Turn off" },
    );
  }),
});

http.route({
  path: "/prefs/unsubscribe",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const p = oneClickParams(req);
    if (!p) return badLinkPage();
    const state = await ctx.runMutation(internal.emailPrefs.disableByToken, { token: p.token, kind: p.kind, id: p.id });
    if (!state) return badLinkPage("This link has expired or was changed.");
    return messagePage(
      "Turned off",
      `${KIND_WORDS[p.kind].charAt(0).toUpperCase()}${KIND_WORDS[p.kind].slice(1)} won't be sent to ${escapeHtml(state.email)} any more. Anything else you get is on your <a href="/prefs?token=${encodeURIComponent(p.token)}">email preferences</a> page.`,
    );
  }),
});

http.route({
  path: "/prefs/update",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const token = new URL(req.url).searchParams.get("token");
    if (!token) return badLinkPage();

    // The buttons submit as form-encoded, being plain HTML forms on a page
    // served from this same host.
    let kind = "";
    let id: string | undefined;
    // A Remove on a sign-up still waiting takes back that request alone, never an alert already on.
    let waiting = false;
    try {
      const form = await req.formData();
      kind = String(form.get("kind") ?? "");
      waiting = form.get("waiting") === "1";
      const rawId = form.get("id");
      id = typeof rawId === "string" && rawId.length > 0 ? rawId : undefined;
    } catch {
      return badLinkPage("That request was incomplete.");
    }

    let state: PrefsState | null = null;
    if (waiting) {
      if (!isWaitingKind(kind)) return badLinkPage("That request was incomplete.");
      state = await ctx.runMutation(internal.emailPrefs.removeWaitingByToken, { token, kind, id: id?.slice(0, 64) });
    } else if (kind === "all") {
      state = await ctx.runMutation(internal.emailPrefs.unsubscribeAllByToken, { token });
      if (state?.moved) return messagePage("Everything is stopped", "No alert, digest or product news goes to that account's email any more, or to this one.");
    } else if (isPrefsKind(kind)) {
      state = await ctx.runMutation(internal.emailPrefs.disableByToken, {
        token,
        kind,
        id: id?.slice(0, 64),
      });
    } else {
      return badLinkPage("That request was incomplete.");
    }

    if (!state) return badLinkPage("This link has expired or was changed.");
    return prefsPage(state, token);
  }),
});


/** A hex SHA-256, for the edit keys and push endpoints below: only the hash is stored. */
async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The legacy milestone reports for a PERM case, read only. The table is
 * closed: community timelines (/timeline/*, below) took its place, so it has
 * no write route. See convex/caseMilestones.ts.
 */
http.route({
  path: "/milestone/summary",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const cors = { ...corsHeaders(req.headers.get("Origin")), "Access-Control-Allow-Methods": "GET, OPTIONS" };
    const caseNumber = new URL(req.url).searchParams.get("case") ?? "";
    if (caseNumber.length === 0 || caseNumber.length > 24) {
      return new Response(JSON.stringify({ ok: false, message: "A case number is required." }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    const summary = await ctx.runQuery(internal.caseMilestones.summary, { caseNumber });
    return new Response(JSON.stringify(summary), {
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=60" },
    });
  }),
});


/**
 * Community timelines: a person's dates after PERM (convex/communityTimelines.ts).
 *
 * The browser keeps a random 64-hex edit key per timeline; only its SHA-256 is
 * stored, so whoever holds the key can change or remove the row and nobody
 * else can. Reading your own row is a POST so the key never sits in a URL or
 * an access log. Every limit lives in the internal mutation; the address is
 * hashed here. Length caps run before any other look at the body.
 */
const TIMELINE_BODY_MAX = 4_000;
const HEX64_KEY = /^[0-9a-f]{64}$/;

async function timelineBody(
  req: Request,
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; status: number; message: string }> {
  const text = await req.text();
  if (text.length > TIMELINE_BODY_MAX) return { ok: false, status: 400, message: "Malformed request." };
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, message: "Malformed request." };
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, status: 400, message: "Malformed request." };
  }
  const b = body as Record<string, unknown>;
  // A PERM case number is optional (a case's page sends its own; an EB-1 or waiver case has none).
  if (b.caseNumber !== undefined && b.caseNumber !== null && (typeof b.caseNumber !== "string" || b.caseNumber.length > 24)) {
    return { ok: false, status: 400, message: "Malformed request." };
  }
  if (typeof b.key !== "string" || !HEX64_KEY.test(b.key)) {
    return { ok: false, status: 400, message: "Malformed request." };
  }
  return { ok: true, body: b };
}

/** The case number a timeline request names, or none. */
const timelineCase = (b: Record<string, unknown>): string | undefined =>
  typeof b.caseNumber === "string" && b.caseNumber.trim() !== "" ? b.caseNumber : undefined;

/**
 * A request's account updates narrowed to plain short strings, or null when they aren't that shape. One past the
 * limit still passes, so the mutation can refuse it in words.
 */
function timelineEvents(raw: unknown): { on: string | null; form: string | null; code: string | null }[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ACCOUNT_EVENTS + 1) return null;
  const short = (x: unknown, max: number): string | null | undefined =>
    x === undefined || x === null || x === "" ? null : typeof x === "string" && x.length <= max ? x : undefined;
  const out: { on: string | null; form: string | null; code: string | null }[] = [];
  for (const e of raw) {
    if (typeof e !== "object" || e === null) return null;
    const r = e as Record<string, unknown>;
    const on = short(r.on, 10);
    const form = short(r.form, 8);
    const code = short(r.code, 8);
    if (on === undefined || form === undefined || code === undefined) return null;
    out.push({ on, form, code });
  }
  return out;
}

/** What a person did to move the case, narrowed to short strings; the mutation checks the day and the kind. */
function timelineContacts(raw: unknown): { on: string | null; kind: string | null }[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_CONTACTS + 1) return null;
  const out: { on: string | null; kind: string | null }[] = [];
  for (const e of raw) {
    if (typeof e !== "object" || e === null) return null;
    const r = e as Record<string, unknown>;
    const short = (x: unknown, max: number): string | null | undefined =>
      x === undefined || x === null || x === "" ? null : typeof x === "string" && x.length <= max ? x : undefined;
    const on = short(r.on, 10);
    const kind = short(r.kind, 24);
    if (on === undefined || kind === undefined) return null;
    out.push({ on, kind });
  }
  return out;
}

/** The papers beside the case, narrowed to short strings and a yes or no; the mutation checks their meaning. */
function timelinePapers(raw: unknown): NonNullable<TimelineWire["papers"]> | null {
  if (!Array.isArray(raw) || raw.length > MAX_PAPERS + 1) return null;
  const out: NonNullable<TimelineWire["papers"]> = [];
  for (const e of raw) {
    if (typeof e !== "object" || e === null) return null;
    const r = e as Record<string, unknown>;
    const row: Record<string, string | boolean | null> = {};
    for (const k of ["kind", "filedOn", "decidedOn", "cardOn"] as const) {
      const x = r[k];
      if (x === undefined || x === null || x === "") row[k] = null;
      else if (typeof x === "string" && x.length <= 24) row[k] = x;
      else return null;
    }
    if (typeof r.premium === "boolean") row.premium = r.premium;
    out.push(row);
  }
  return out;
}

/** The RFEs after the first, narrowed to short strings; the mutation checks their meaning. */
function timelineMoreRfes(raw: unknown): (Record<"form" | "reason" | "issuedOn" | "respondedOn" | "outcome", string | null> & { notice?: string | null })[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_MORE_RFES + 1) return null;
  const out: (Record<"form" | "reason" | "issuedOn" | "respondedOn" | "outcome", string | null> & { notice?: string | null })[] = [];
  for (const e of raw) {
    if (typeof e !== "object" || e === null) return null;
    const r = e as Record<string, unknown>;
    const row = {} as Record<"form" | "reason" | "issuedOn" | "respondedOn" | "outcome", string | null> & { notice?: string | null };
    for (const k of ["form", "reason", "issuedOn", "respondedOn", "outcome", ...(NOID_OPEN ? (["notice"] as const) : [])] as const) {
      const x = r[k];
      if (x === undefined || x === null || x === "") row[k] = null;
      else if (typeof x === "string" && x.length <= 24) row[k] = x;
      else return null;
    }
    out.push(row);
  }
  return out;
}

for (const path of ["/timeline/save", "/timeline/mine", "/timeline/remove"]) {
  http.route({
    path,
    method: "OPTIONS",
    handler: httpAction(async (_ctx, req) => {
      return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
    }),
  });
}

http.route({
  path: "/timeline/save",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const parsed = await timelineBody(req);
    if (!parsed.ok) return json({ ok: false, message: parsed.message }, parsed.status);
    const b = parsed.body;
    // Narrow every field to a short string, a boolean or nothing; the mutation
    // validates meaning. A field not in the list is dropped: the National Visa
    // Center's steps are, until their switch is on.
    const input: Record<string, string | boolean | null> = {};
    for (const k of timelineTextFields(NVC_TIMELINE_OPEN, BIOMETRICS_OUTCOME_OPEN, WORK_DETAILS_OPEN, INTERVIEW_FOR_OPEN, figureDates(DENIED_DATES_OPEN, I130_INTERVIEW_OPEN, CONSULATE_STEPS_OPEN, INTERVIEW_SCHEDULED_OPEN), INTERVIEW_COVERED_OPEN, undefined, undefined, NOID_OPEN, CONSULATE_OPEN, HELD_STATUS_OPEN, PRIORITY_DATE_OPEN)) {
      const x = b[k];
      if (x === undefined || x === null || x === "") continue;
      if (typeof x !== "string" || x.length > 24) return json({ ok: false, message: "Malformed request." }, 400);
      input[k] = x;
    }
    if (typeof b.premium === "boolean") input.premium = b.premium;
    input.public = b.public === true;
    let accountEvents: ReturnType<typeof timelineEvents> = null;
    if (b.accountEvents !== undefined && b.accountEvents !== null) {
      accountEvents = timelineEvents(b.accountEvents);
      if (accountEvents === null) return json({ ok: false, message: "Malformed request." }, 400);
    }
    let moreRfes: ReturnType<typeof timelineMoreRfes> = null;
    if (b.moreRfes !== undefined && b.moreRfes !== null) {
      moreRfes = timelineMoreRfes(b.moreRfes);
      if (moreRfes === null) return json({ ok: false, message: "Malformed request." }, 400);
    }
    let contacts: ReturnType<typeof timelineContacts> = null;
    if (b.contacts !== undefined && b.contacts !== null) {
      contacts = timelineContacts(b.contacts);
      if (contacts === null) return json({ ok: false, message: "Malformed request." }, 400);
    }
    let papers: ReturnType<typeof timelinePapers> = null;
    if (PAPERS_OPEN && b.papers !== undefined && b.papers !== null) {
      papers = timelinePapers(b.papers);
      if (papers === null) return json({ ok: false, message: "Malformed request." }, 400);
    }
    // The account reader's save box: the time it was ticked, sent only when it was. The mutation decides what's kept.
    const tick = b.readerConsentAt;
    if (tick !== undefined && tick !== null && (typeof tick !== "number" || !Number.isFinite(tick))) {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    const ip = callerIp(req);
    const [ipHash, editKeyHash] = await Promise.all([
      hashIp("timeline", ip),
      sha256Hex(`timeline-key:${b.key as string}`),
    ]);
    const result = await ctx.runMutation(internal.communityTimelines.save, {
      caseNumber: timelineCase(b),
      editKeyHash,
      ipHash,
      input: { ...input, ...(accountEvents ? { accountEvents } : {}), ...(contacts ? { contacts } : {}), ...(moreRfes ? { moreRfes } : {}), ...(papers ? { papers } : {}) } as TimelineWire,
      ...(typeof tick === "number" ? { readerConsentAt: tick } : {}),
      ...(b.nvcOnRow === true ? { nvcOnRow: true } : {}),
      ...(b.officeOnRow === true ? { officeOnRow: true } : {}),
      ...(b.inSearch === true ? { inSearch: true } : {}),
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/timeline/mine",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const parsed = await timelineBody(req);
    if (!parsed.ok) return json({ ok: false, message: parsed.message }, parsed.status);
    const editKeyHash = await sha256Hex(`timeline-key:${parsed.body.key as string}`);
    const mine = await ctx.runQuery(internal.communityTimelines.mine, {
      caseNumber: timelineCase(parsed.body),
      editKeyHash,
    });
    return json({ ok: true, mine });
  }),
});

http.route({
  path: "/timeline/remove",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const parsed = await timelineBody(req);
    if (!parsed.ok) return json({ ok: false, message: parsed.message }, parsed.status);
    const editKeyHash = await sha256Hex(`timeline-key:${parsed.body.key as string}`);
    const result = await ctx.runMutation(internal.communityTimelines.remove, {
      caseNumber: timelineCase(parsed.body),
      editKeyHash,
    });
    return json(result, result.ok ? 200 : 400);
  }),
});

http.route({
  path: "/timeline/summary",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const cors = { ...corsHeaders(req.headers.get("Origin")), "Access-Control-Allow-Methods": "GET, OPTIONS" };
    const caseNumber = new URL(req.url).searchParams.get("case") ?? "";
    if (caseNumber.length === 0 || caseNumber.length > 24) {
      return new Response(JSON.stringify({ ok: false, message: "A case number is required." }), {
        status: 400,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }
    const summary = await ctx.runQuery(internal.communityTimelines.caseSummary, { caseNumber });
    return new Response(JSON.stringify(summary), {
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=60" },
    });
  }),
});

/**
 * Consulate reports: what happened at a consulate's interview (convex/consularReports.ts).
 *
 * The same shape as the timelines above: the browser keeps a random 64-hex edit key per consulate, only its
 * SHA-256 is stored, and reading your own report is a POST so the key never sits in a URL or an access log.
 * The body's length is capped before it's parsed, every field is narrowed to a short string or nothing, and
 * the address is hashed here. Every limit lives in the internal mutation.
 */
// Room for the answers and for Cloudflare's token (up to 2,048 characters).
const REPORT_BODY_MAX = 4_500;

async function reportBody(
  req: Request,
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; status: number; message: string }> {
  const text = await req.text();
  if (text.length > REPORT_BODY_MAX) return { ok: false, status: 400, message: "Malformed request." };
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, message: "Malformed request." };
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, status: 400, message: "Malformed request." };
  }
  const b = body as Record<string, unknown>;
  if (typeof b.post !== "string" || b.post.length > 60) return { ok: false, status: 400, message: "A consulate is required." };
  if (typeof b.key !== "string" || !HEX64_KEY.test(b.key)) return { ok: false, status: 400, message: "Malformed request." };
  return { ok: true, body: b };
}


for (const path of ["/consular-report/save", "/consular-report/mine", "/consular-report/remove"]) {
  http.route({
    path,
    method: "OPTIONS",
    handler: httpAction(async (_ctx, req) => {
      return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
    }),
  });
}

http.route({
  path: "/consular-report/save",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const parsed = await reportBody(req);
    if (!parsed.ok) return json({ ok: false, message: parsed.message }, parsed.status);
    const b = parsed.body;
    // Narrow every field to a short string or nothing; the mutation validates meaning.
    const input: Record<string, string> = {};
    for (const k of REPORT_FIELD_KEYS) {
      const x = b[k];
      if (x === undefined || x === null || x === "") continue;
      if (typeof x !== "string" || x.length > 24) return json({ ok: false, message: "Malformed request." }, 400);
      input[k] = x;
    }
    // A report names a consulate the site lists, checked after the cheap shape tests. When the list can't be
    // read, the report goes through and the owner is told: reports post at once and are moderated after, so a
    // lost report is worse than a junk slug the moderator removes.
    if (POST_SLUG.test(b.post as string)) {
      let listed: boolean | null = null;
      try {
        listed = await consulateListed(b.post as string);
      } catch (error) {
        await recordError(ctx, "webhook", "http.consularReport.postList", error);
      }
      if (listed === false) return json({ ok: false, message: "That isn't a consulate this site lists." }, 400);
    }
    const human = await checkForm(b.turnstile, FORM_CHECK_ACTIONS.consularReport, callerIp(req));
    if (human === "refused") return json({ ok: false, message: FORM_CHECK_FAILED }, 400);
    const [ipHash, editKeyHash] = await Promise.all([
      hashIp("consular", callerIp(req)),
      sha256Hex(`consular-key:${b.key as string}`),
    ]);
    const result = await ctx.runMutation(internal.consularReports.save, {
      post: b.post as string,
      editKeyHash,
      ipHash,
      input: input as ReportWire,
      ...(human === "unchecked" ? { unchecked: true } : {}),
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/consular-report/mine",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const parsed = await reportBody(req);
    if (!parsed.ok) return json({ ok: false, message: parsed.message }, parsed.status);
    const editKeyHash = await sha256Hex(`consular-key:${parsed.body.key as string}`);
    const mine = await ctx.runQuery(internal.consularReports.mine, { post: parsed.body.post as string, editKeyHash });
    return json({ ok: true, mine });
  }),
});

http.route({
  path: "/consular-report/remove",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const parsed = await reportBody(req);
    if (!parsed.ok) return json({ ok: false, message: parsed.message }, parsed.status);
    const editKeyHash = await sha256Hex(`consular-key:${parsed.body.key as string}`);
    const result = await ctx.runMutation(internal.consularReports.remove, { post: parsed.body.post as string, editKeyHash });
    return json(result, result.ok ? 200 : 400);
  }),
});

/**
 * Browser push alerts for a case, no account and no email. The subscription
 * the browser hands back is the only thing stored. POST subscribes; a second
 * POST to /stop with the endpoint closes every row for that browser. Both
 * limits live in the internal mutation; the address is hashed here.
 */
http.route({
  path: "/case-alert/push",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/case-alert/push",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) return json({ ok: false, message: "Malformed request." }, 400);
    const { caseNumber, subscription } = body as Record<string, unknown>;
    if (typeof caseNumber !== "string" || typeof subscription !== "string") {
      return json({ ok: false, message: "A case number and a browser subscription are both required." }, 400);
    }
    if (caseNumber.length > 24 || subscription.length > 2000) return json({ ok: false, message: "Malformed request." }, 400);
    const ip = callerIp(req);
    const ipHash = await hashIp("push", ip);
    let endpoint: string | null = null;
    try {
      const parsed = JSON.parse(subscription) as { endpoint?: unknown };
      endpoint = typeof parsed.endpoint === "string" && parsed.endpoint.length <= 1000 ? parsed.endpoint : null;
    } catch {
      endpoint = null;
    }
    if (!endpoint) return json({ ok: false, message: "The browser didn't hand back a usable subscription." }, 400);
    const endpointHash = await sha256Hex(endpoint);
    const result = await ctx.runMutation(internal.casePushAlerts.subscribe, { caseNumber, subscription, endpointHash, ipHash });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/case-alert/push/stop",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/case-alert/push/stop",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const stop = await pushStopBody(req, "caseNumber");
    if (!stop) return json({ ok: false, message: "Malformed request." }, 400);
    return json(await ctx.runMutation(internal.casePushAlerts.stop, { endpointHash: stop.endpointHash, caseNumber: stop.one }), 200);
  }),
});

/**
 * Browser push when a new visa bulletin is out, for one category and country (bulletinPushAlerts.ts). The
 * same shape as the case routes above: POST subscribes; POST /stop with the endpoint closes this browser's
 * bulletin lines. Limits live in the internal mutation; the address is hashed here.
 */
http.route({
  path: "/bulletin-alert/push",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/bulletin-alert/push",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    if (typeof body !== "object" || body === null) return json({ ok: false, message: "Malformed request." }, 400);
    const { category, country, subscription } = body as Record<string, unknown>;
    if (typeof category !== "string" || typeof country !== "string" || typeof subscription !== "string") {
      return json({ ok: false, message: "A category, a country and a browser subscription are all required." }, 400);
    }
    if (category.length > 8 || country.length > 16 || subscription.length > 2000) return json({ ok: false, message: "Malformed request." }, 400);
    const ipHash = await hashIp("push", callerIp(req));
    let endpoint: string | null = null;
    try {
      const parsed = JSON.parse(subscription) as { endpoint?: unknown };
      endpoint = typeof parsed.endpoint === "string" && parsed.endpoint.length <= 1000 ? parsed.endpoint : null;
    } catch {
      endpoint = null;
    }
    if (!endpoint) return json({ ok: false, message: "The browser didn't hand back a usable subscription." }, 400);
    const endpointHash = await sha256Hex(endpoint);
    const result = await ctx.runMutation(internal.bulletinPushAlerts.subscribe, { category, country, subscription, endpointHash, ipHash });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/bulletin-alert/push/stop",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/bulletin-alert/push/stop",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    const endpoint = typeof body === "object" && body !== null ? (body as Record<string, unknown>).endpoint : null;
    if (typeof endpoint !== "string" || endpoint.length === 0 || endpoint.length > 1000) {
      return json({ ok: false, message: "Malformed request." }, 400);
    }
    const result = await ctx.runMutation(internal.bulletinPushAlerts.stop, { endpointHash: await sha256Hex(endpoint) });
    return json(result, 200);
  }),
});

/**
 * Browser push for a USCIS receipt (uscisPushAlerts.ts) and a receipt block (blockPushAlerts.ts), beside their email
 * forms. The same shape as the case and bulletin routes above, with the body read once by `pushSubscribeBody`.
 * Under /uscis-alert and /block-alert, so nginx's forms relay, next.config's rewrite and the defense's
 * SECTION_NEVER already cover them. Off (USCIS_PUSH_ON), the subscribe routes answer 404 before reading anything;
 * the stop routes always work.
 */
type PushBody = { fields: Record<string, unknown>; subscription: string; endpointHash: string; ipHash: string };

async function pushSubscribeBody(req: Request, caps: Record<string, number>): Promise<PushBody | { error: string; status: number }> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { error: "Malformed request.", status: 400 };
  }
  if (typeof body !== "object" || body === null) return { error: "Malformed request.", status: 400 };
  const fields = body as Record<string, unknown>;
  const subscription = fields.subscription;
  if (typeof subscription !== "string" || subscription.length > 2000) return { error: "The browser didn't hand back a usable subscription.", status: 400 };
  for (const [name, cap] of Object.entries(caps)) {
    const value = fields[name];
    if (value !== undefined && (typeof value !== "string" || value.length > cap)) return { error: "Malformed request.", status: 400 };
  }
  let endpoint: string | null = null;
  try {
    const parsed = JSON.parse(subscription) as { endpoint?: unknown };
    endpoint = typeof parsed.endpoint === "string" && parsed.endpoint.length <= 1000 ? parsed.endpoint : null;
  } catch {
    endpoint = null;
  }
  if (!endpoint) return { error: "The browser didn't hand back a usable subscription.", status: 400 };
  const [endpointHash, ipHash] = await Promise.all([sha256Hex(endpoint), hashIp("push", callerIp(req))]);
  return { fields, subscription, endpointHash, ipHash };
}

/** The longest case or receipt number a stop may name. */
const STOP_NUMBER_MAX = 24;

/**
 * The browser a stop is for, and the one number it names in `field` when it stops only that. Null for a body that isn't
 * one: a number that can't be read never turns into a stop of everything.
 */
async function pushStopBody(req: Request, field?: string): Promise<{ endpointHash: string; one?: string } | null> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return null;
  }
  if (typeof body !== "object" || body === null) return null;
  const { endpoint, ...rest } = body as Record<string, unknown>;
  if (typeof endpoint !== "string" || endpoint.length === 0 || endpoint.length > 1000) return null;
  const one = field ? rest[field] : undefined;
  if (one !== undefined && (typeof one !== "string" || one.length === 0 || one.length > STOP_NUMBER_MAX)) return null;
  return { endpointHash: await sha256Hex(endpoint), one };
}

const pushStopHash = async (req: Request): Promise<string | null> => (await pushStopBody(req))?.endpointHash ?? null;

for (const path of ["/uscis-alert/push", "/uscis-alert/push/stop", "/block-alert/push", "/block-alert/push/stop"]) {
  http.route({
    path,
    method: "OPTIONS",
    handler: httpAction(async (_ctx, req) => new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) })),
  });
}

http.route({
  path: "/uscis-alert/push",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    if (!USCIS_PUSH_ON) return json({ ok: false, message: USCIS_PUSH_OFF_REPLY }, 404);
    const parsed = await pushSubscribeBody(req, { receipt: 40 });
    if ("error" in parsed) return json({ ok: false, message: parsed.error }, parsed.status);
    if (typeof parsed.fields.receipt !== "string") return json({ ok: false, message: "A receipt number and a browser subscription are both required." }, 400);
    const result = await ctx.runMutation(internal.uscisPushAlerts.subscribe, {
      receipt: parsed.fields.receipt,
      subscription: parsed.subscription,
      endpointHash: parsed.endpointHash,
      ipHash: parsed.ipHash,
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : result.full ? 503 : 400);
  }),
});

http.route({
  path: "/uscis-alert/push/stop",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const stop = await pushStopBody(req, "receipt");
    if (!stop) return json({ ok: false, message: "Malformed request." }, 400);
    return json(await ctx.runMutation(internal.uscisPushAlerts.stop, { endpointHash: stop.endpointHash, receipt: stop.one }), 200);
  }),
});

http.route({
  path: "/block-alert/push",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    if (!USCIS_PUSH_ON) return json({ ok: false, message: BLOCK_PUSH_OFF_REPLY }, 404);
    const parsed = await pushSubscribeBody(req, { block: 16, form: 16 });
    if ("error" in parsed) return json({ ok: false, message: parsed.error }, parsed.status);
    const { block, form } = parsed.fields;
    if (typeof block !== "string") return json({ ok: false, message: "A receipt block and a browser subscription are both required." }, 400);
    const result = await ctx.runMutation(internal.blockPushAlerts.subscribe, {
      block,
      form: typeof form === "string" && form !== "" ? form : undefined,
      subscription: parsed.subscription,
      endpointHash: parsed.endpointHash,
      ipHash: parsed.ipHash,
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/block-alert/push/stop",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const endpointHash = await pushStopHash(req);
    if (!endpointHash) return json({ ok: false, message: "Malformed request." }, 400);
    return json(await ctx.runMutation(internal.blockPushAlerts.stop, { endpointHash }), 200);
  }),
});

/**
 * Browser push for a followed filing month, posted time or policy kinds (followPushAlerts.ts), under each email form's
 * own path. Off (FOLLOW_PUSH_ON), the subscribe routes answer 404 before reading anything; the stop routes always work.
 */
for (const topic of ["month", "posted", "policy"] as const) {
  const subscribePath = `/${topic}-alert/push`;
  const stopPath = `${subscribePath}/stop`;
  for (const path of [subscribePath, stopPath]) {
    http.route({
      path,
      method: "OPTIONS",
      handler: httpAction(async (_ctx, req) => new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) })),
    });
  }
  const answer = (req: Request, body: unknown, status: number) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders(req.headers.get("Origin")), "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  http.route({
    path: subscribePath,
    method: "POST",
    handler: httpAction(async (ctx, req) => {
      if (!FOLLOW_PUSH_ON) return answer(req, { ok: false, message: FOLLOW_PUSH_OFF_REPLY }, 404);
      const parsed = await pushSubscribeBody(req, { form: 120, month: 7, office: 16, groups: 600 });
      if ("error" in parsed) return answer(req, { ok: false, message: parsed.error }, parsed.status);
      const { form, month, office, groups } = parsed.fields as Record<string, string | undefined>;
      const result = await ctx.runMutation(internal.followPushAlerts.subscribe, {
        topic,
        form,
        month,
        office,
        groups,
        subscription: parsed.subscription,
        endpointHash: parsed.endpointHash,
        ipHash: parsed.ipHash,
      });
      return answer(req, result, result.ok ? 200 : result.throttled ? 429 : 400);
    }),
  });
  http.route({
    path: stopPath,
    method: "POST",
    handler: httpAction(async (ctx, req) => {
      const endpointHash = await pushStopHash(req);
      if (!endpointHash) return answer(req, { ok: false, message: "Malformed request." }, 400);
      return answer(req, await ctx.runMutation(internal.followPushAlerts.stop, { topic, endpointHash }), 200);
    }),
  });
}

/**
 * Browser push for DOL's queue reaching a month (queuePushAlerts.ts) and an employer's moves (employerPushAlerts.ts),
 * beside their email forms, the same shape as the receipt and block routes. Under /queue-alert and /employer-alert, so
 * the forms relay, next.config's rewrite and the defense's SECTION_NEVER already cover them. The employer's name is
 * looked up here from the slug, as the email follow's is. Off (QUEUE_CHANNELS_ON, EMPLOYER_CHANNELS_ON), the subscribe
 * routes answer 404 before reading anything; the stop routes always work.
 */
for (const path of ["/queue-alert/push", "/queue-alert/push/stop", "/employer-alert/push", "/employer-alert/push/stop"]) {
  http.route({
    path,
    method: "OPTIONS",
    handler: httpAction(async (_ctx, req) => new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) })),
  });
}

http.route({
  path: "/queue-alert/push",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    if (!QUEUE_CHANNELS_ON) return json({ ok: false, message: QUEUE_PUSH_OFF_REPLY }, 404);
    const parsed = await pushSubscribeBody(req, { queue: 16, filingMonth: 7 });
    if ("error" in parsed) return json({ ok: false, message: parsed.error }, parsed.status);
    const { queue, filingMonth } = parsed.fields;
    if (typeof queue !== "string" || typeof filingMonth !== "string") {
      return json({ ok: false, message: "A queue, a filing month and a browser subscription are all required." }, 400);
    }
    const result = await ctx.runMutation(internal.queuePushAlerts.subscribe, {
      queue,
      filingMonth,
      subscription: parsed.subscription,
      endpointHash: parsed.endpointHash,
      ipHash: parsed.ipHash,
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/queue-alert/push/stop",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const endpointHash = await pushStopHash(req);
    if (!endpointHash) return json({ ok: false, message: "Malformed request." }, 400);
    return json(await ctx.runMutation(internal.queuePushAlerts.stop, { endpointHash }), 200);
  }),
});

http.route({
  path: "/employer-alert/push",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    if (!EMPLOYER_CHANNELS_ON) return json({ ok: false, message: EMPLOYER_PUSH_OFF_REPLY }, 404);
    const parsed = await pushSubscribeBody(req, { slug: 120 });
    if ("error" in parsed) return json({ ok: false, message: parsed.error }, parsed.status);
    const { slug } = parsed.fields;
    if (typeof slug !== "string" || !EMPLOYER_SLUG_RE.test(slug)) return json({ ok: false, message: "We don't know that employer." }, 400);
    let employerName: string | null;
    try {
      employerName = await employerNameFor(slug);
    } catch (error) {
      await recordError(ctx, "webhook", "http.employerPush.lookup", error);
      return json({ ok: false, message: "We can't check that employer right now. Please try again shortly.", throttled: true }, 503);
    }
    if (!employerName) return json({ ok: false, message: "We don't know that employer." }, 400);
    const result = await ctx.runMutation(internal.employerPushAlerts.subscribe, {
      slug,
      employerName: employerName.slice(0, 200),
      subscription: parsed.subscription,
      endpointHash: parsed.endpointHash,
      ipHash: parsed.ipHash,
    });
    return json(result, result.ok ? 200 : result.throttled ? 429 : 400);
  }),
});

http.route({
  path: "/employer-alert/push/stop",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });
    const endpointHash = await pushStopHash(req);
    if (!endpointHash) return json({ ok: false, message: "Malformed request." }, 400);
    return json(await ctx.runMutation(internal.employerPushAlerts.stop, { endpointHash }), 200);
  }),
});

// ============================================================================
// The server's watched-case check (scripts/check_watched_cases.py --from-convex)
// ============================================================================

const serverJson = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

async function watchedGate(req: Request): Promise<Response | null> {
  const verdict = await watchedSecretOk(req.headers.get("x-watched-secret"));
  if (verdict === "off") return serverJson({ ok: false, message: "This route is off." }, 503);
  if (verdict === "denied") return serverJson({ ok: false, message: "Not allowed." }, 401);
  return null;
}

// ============================================================================
// Inbound mail from Cloudflare Email Routing (workers/mail/)
// ============================================================================

/**
 * The mail Worker posts each message it received here, after forwarding it to
 * the owner's inbox itself, so it's stored for a threaded reply
 * (supportEmail:replyToEmail) as Resend-received mail was. Gated by
 * INBOUND_EMAIL_SECRET (header x-inbound-key); unset means off.
 */
http.route({
  path: "/inbound-email",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const gate = await sharedSecretOk(req.headers.get("x-inbound-key"), process.env.INBOUND_EMAIL_SECRET);
    if (gate === "off") return serverJson({ ok: false, message: "This route is off." }, 503);
    if (gate === "denied") return serverJson({ ok: false, message: "Not allowed." }, 401);
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return serverJson({ ok: false, message: "Bad JSON." }, 400);
    }
    const text = (x: unknown, max: number) => (typeof x === "string" && x.length > 0 ? x.slice(0, max) : undefined);
    const messageId = text(body.messageId, 500) ?? `cloudflare-${Date.now()}`;
    const stored = await ctx.runMutation(internal.supportEmail.storeCloudflareInbound, {
      fromEmail: text(body.from, EMAIL_MAX) ?? "",
      fromName: text(body.fromName, 200),
      toEmail: text(body.to, EMAIL_MAX) ?? "",
      subject: text(body.subject, 500) ?? "(No subject)",
      bodyHtml: text(body.html, 300_000),
      bodyText: text(body.text, 200_000),
      messageId,
      inReplyTo: text(body.inReplyTo, 1000),
      references: text(body.references, 4000),
      forwarded: body.forwarded === true,
      held: body.held === true,
      notice: body.notice === true,
      forwardFailed: body.forwardFailed === true,
      aiFailed: body.aiFailed === true,
      spamScore: typeof body.spamScore === "number" && Number.isFinite(body.spamScore) ? body.spamScore : undefined,
      spamReasons: Array.isArray(body.spamReasons)
        ? body.spamReasons.filter((r): r is string => typeof r === "string").map((r) => r.slice(0, 200)).slice(0, 12)
        : undefined,
    });
    return serverJson({ ok: true, stored }, 200);
  }),
});

/**
 * The spam filter's verdict for one message, asked by the mail Worker before it
 * forwards (convex/inboundFilter.ts). The Worker forwards anyway when this route
 * is slow or says anything but "hold", so a fault here never loses mail.
 */
http.route({
  path: "/inbound-email/verdict",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const gate = await sharedSecretOk(req.headers.get("x-inbound-key"), process.env.INBOUND_EMAIL_SECRET);
    if (gate === "off") return serverJson({ ok: false, message: "This route is off." }, 503);
    if (gate === "denied") return serverJson({ ok: false, message: "Not allowed." }, 401);
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return serverJson({ ok: false, message: "Bad JSON." }, 400);
    }
    const text = (x: unknown, max: number) => (typeof x === "string" && x.length > 0 ? x.slice(0, max) : undefined);
    const ai = body.ai === "spam" || body.ai === "not_spam" || body.ai === "unsure" ? body.ai : undefined;
    const verdict = await ctx.runQuery(internal.inboundFilter.verdict, {
      from: text(body.from, EMAIL_MAX) ?? "",
      fromName: text(body.fromName, 200),
      subject: text(body.subject, 500) ?? "",
      text: text(body.text, 20_000),
      listUnsubscribe: text(body.listUnsubscribe, 1000),
      replyTo: text(body.replyTo, EMAIL_MAX),
      spamFlag: text(body.spamFlag, 100),
      thread: text(body.thread, 4000),
      ai,
    });
    return serverJson({ ok: true, ...verdict }, 200);
  }),
});

/** Case numbers only: never an address, a name or an endpoint. */
http.route({
  path: "/watched-cases",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const refused = await watchedGate(req);
    if (refused) return refused;
    const list = await ctx.runQuery(internal.watchedCases.watchedCaseNumbers, {});
    return serverJson({ ok: true, ...list }, 200);
  }),
});

/**
 * The shared timelines, consulate reports and counted app cases the server merges into the list of reported cases
 * (scripts/build_reported_cases.py --from-convex): dates and categories only, behind the server's secret.
 */
http.route({
  path: "/reported-export",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const refused = await watchedGate(req);
    if (refused) return refused;
    const [listed, timelines, consular, cases, reports, details, asylum, forms] = await Promise.all([
      // The public list's own rows, for the master search: nothing the list doesn't show. Closed, none are read or sent.
      LISTED_SEARCH_OPEN ? ctx.runQuery(internal.communityTimelines.listedForSearch, {}) : null,
      ctx.runQuery(internal.communityTimelines.exportForMerge, {}),
      ctx.runQuery(internal.consularReports.exportForMerge, {}),
      // The saved cases of accounts that chose to count them in the public figures: dates only.
      ctx.runQuery(internal.caseFigures.exportForMerge, {}),
      // Every consulate report, any kind of visa, for the reports' own figures on each consulate's page.
      ctx.runQuery(internal.consularReports.exportReports, {}),
      // The NIW and EB-1 details, in their own list with no date, for their totals only.
      ctx.runQuery(internal.communityTimelines.exportDetails, {}),
      // Asylum timelines, in their own list with no date, for their totals only. While they're closed there's no such
      // list, and the server drops the totals it had.
      ASYLUM_TIMELINES_OPEN ? ctx.runQuery(internal.communityTimelines.exportAsylum, {}) : null,
      // Each form shared on its own, for that form's totals only. The server's builder reads this list as `afterCard`.
      openForms().length > 0 ? ctx.runQuery(internal.communityTimelines.exportForms, {}) : null,
    ]);
    return serverJson(
      {
        ok: true,
        ...(listed ? { listed: listedSearchRows(listed as BoardRow[]), listedColumns: LISTED_COLUMNS } : {}),
        timelines, consular, cases, reports, details,
        ...(asylum ? { asylum } : {}),
        ...(forms ? { afterCard: forms } : {}),
      },
      200,
    );
  }),
});

/** A watched case moved: run the email, browser-push, Telegram and webhook sweeps now. Each is idempotent. */
http.route({
  path: "/watched-cases/sweep",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const refused = await watchedGate(req);
    if (refused) return refused;
    await ctx.scheduler.runAfter(0, internal.caseAlerts.sweepCaseChanges, {});
    await ctx.scheduler.runAfter(30_000, internal.casePushAlertsSweep.sweep, {});
    // Telegram chats following a case (convex/telegramAlerts.ts), once the switch is on.
    if (TELEGRAM_ON) await ctx.scheduler.runAfter(45_000, internal.telegramSend.sweepCases, {});
    await ctx.scheduler.runAfter(0, internal.webhookSweeps.sweepCaseWatches, {});
    await ctx.scheduler.runAfter(0, internal.appCaseWatch.sweepAppCaseStatuses, {});
    return serverJson(
      {
        ok: true,
        scheduled: [
          "caseAlerts.sweepCaseChanges",
          "casePushAlertsSweep.sweep",
          ...(TELEGRAM_ON ? ["telegramSend.sweepCases"] : []),
          "webhookSweeps.sweepCaseWatches",
          "appCaseWatch.sweepAppCaseStatuses",
        ],
      },
      202,
    );
  }),
});

// ============================================================================
// The private checker's two routes for the USCIS receipt tracking beta (contract: convex/lib/uscisWatch.ts)
//
// Shaped like /watched-cases, with the same secret and the same check, sent as `Authorization: Bearer`.
// Receipt numbers go out and statuses come back; no response says who watches anything.
// ============================================================================

/** The checker's gate: 401 for a missing or wrong secret, 503 (off, never open) when the deployment has none. */
async function uscisCheckerGate(req: Request): Promise<Response | null> {
  const verdict = await watchedSecretOk(bearerToken(req.headers.get("Authorization")));
  if (verdict === "off") return serverJson({ ok: false, message: "This route is off." }, 503);
  if (verdict === "denied") return serverJson({ ok: false, message: "Not allowed." }, 401);
  return null;
}

// Typed receipt numbers for the sample (convex/uscisTyped.ts). The page sends a number once it reads as a receipt;
// the route checks the length and shape before the mutation, which charges the per-address limit and the day's global
// budget before it writes. 400 is a malformed number, 429 a busy address or a full day: either way nothing is kept.
http.route({
  path: "/uscis-typed",
  method: "OPTIONS",
  handler: httpAction(async (_ctx, req) => {
    return new Response(null, { status: 204, headers: corsHeaders(req.headers.get("Origin")) });
  }),
});

http.route({
  path: "/uscis-typed",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
    const raw = await req.text();
    if (raw.length > 200) return json({ ok: false }, 413);
    let receipt: unknown;
    try {
      receipt = (JSON.parse(raw) as { receipt?: unknown } | null)?.receipt;
    } catch {
      return json({ ok: false }, 400);
    }
    if (typeof receipt !== "string" || !watchableReceipt(receipt.slice(0, 40))) return json({ ok: false }, 400);
    const got = await ctx.runMutation(internal.uscisTyped.record, { receipt: receipt.slice(0, 40), ip: callerIp(req) });
    return json({ ok: got.ok }, got.ok ? 200 : got.why === "shape" ? 400 : 429);
  }),
});

/** The sample checker's pull of typed numbers, behind its secret: ?after=<ms>&limit=<n>, oldest first. */
http.route({
  path: "/uscis-typed",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const refused = await uscisCheckerGate(req);
    if (refused) return refused;
    const q = new URL(req.url).searchParams;
    const after = Number(q.get("after") ?? "0");
    const limit = Number(q.get("limit") ?? "500");
    const got = await ctx.runQuery(internal.uscisTyped.typedSince, {
      after: Number.isFinite(after) ? after : 0,
      limit: Number.isFinite(limit) ? limit : 500,
    });
    return serverJson(got, 200);
  }),
});

http.route({
  path: "/uscis-watched",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    const refused = await uscisCheckerGate(req);
    if (refused) return refused;
    const list = await ctx.runQuery(internal.uscisAlerts.watchedReceipts, {});
    return serverJson({ receipts: list.receipts, capped: list.capped }, 200);
  }),
});

http.route({
  path: "/uscis-watched/results",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const refused = await uscisCheckerGate(req);
    if (refused) return refused;
    // The length before the parse, the cheap guard first.
    const raw = await req.text();
    if (raw.length > RESULTS_BODY_MAX_CHARS) return serverJson({ ok: false, message: "The body is too long." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return serverJson({ ok: false, message: "Bad JSON." }, 400);
    }
    const parsed = parseResults(body, Date.now());
    if (!parsed.ok) return serverJson({ ok: false, message: parsed.message }, 400);
    const { recorded } = await ctx.runMutation(internal.uscisAlerts.recordResults, { results: parsed.results });
    return serverJson({ recorded }, 200);
  }),
});

/**
 * One watched receipt's dated history from USCIS's case status API (plan N27, "E and L, from USCIS's official API"),
 * behind the checker's secret: {"receipt", "history": [{"date": "YYYY-MM-DD", "text"}]} -> 200 {"kept": n}. Merged into
 * the statuses the receipt keeps; nothing is written while the history setting is off or nobody watches it.
 */
http.route({
  path: "/uscis-watched/history",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const refused = await uscisCheckerGate(req);
    if (refused) return refused;
    const raw = await req.text();
    if (raw.length > HISTORY_BODY_MAX_CHARS) return serverJson({ ok: false, message: "The body is too long." }, 413);
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return serverJson({ ok: false, message: "Bad JSON." }, 400);
    }
    const parsed = parseHistory(body, Date.now());
    if (!parsed.ok) return serverJson({ ok: false, message: parsed.message }, 400);
    const { kept } = await ctx.runMutation(internal.uscisAlerts.fillHistory, { receipt: parsed.receipt, entries: parsed.entries });
    return serverJson({ kept }, 200);
  }),
});

// Telegram: the forms' one-time links and the bot's webhook (convex/lib/telegramRoutes.ts).
addTelegramRoutes(http, corsHeaders);

// A saved case's private calendar address (convex/calendarFeeds.ts), relayed from permtracker.app/cal/.
http.route({
  pathPrefix: "/cal/",
  method: "GET",
  handler: serveFeed,
});

// A case's own file, for the site's /api/case-documents with the person's session.
http.route({ path: "/case-file", method: "GET", handler: serveCaseFile });

export default http;
