/**
 * Support Email Functions
 *
 * Handles inbound support emails received via Resend webhook.
 * - Stores emails in supportEmails table
 * - Forwards inbound human mail to the catch-all inbox (excludes DMARC machine
 *   reports and the forward target itself; replaces the ImprovMX catch-all)
 * - Sends threaded replies with In-Reply-To/References headers
 * - Notifies admin of new support emails
 *
 * @module
 */

import { quoteAsText, replyQuoteOf, replySubject } from "./lib/replyQuote";
import { v } from "convex/values";
import { internalMutation, internalAction, internalQuery, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { getResend, FROM_EMAIL, sendOrQueue } from "./lib/email";
import { requireAdmin } from "./lib/admin";
import { loggers } from "./lib/logging";
import { recordError } from "./lib/errorRecording";
import { shouldForwardInbound } from "./lib/supportEmailForward";
import { SITE_URL } from "./lib/links";
import { replyGreetingName } from "./lib/replyName";
import { BUDGETS, noteRefusal, windowFor } from "./lib/alertBudgets";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { fileMail } from "./lib/mailRows";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import { MS_PER_DAY } from "./lib/time";

const log = loggers.email;

/** Escape HTML special characters to prevent XSS in forwarded email templates */
function escapeHtml(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Inbox that mail received through Resend is forwarded to: the owner's address
 * (SECURITY_ALERT_EMAIL), unless SUPPORT_FORWARD_EMAIL names another. Mail
 * addressed to this same address is not re-forwarded (loop guard). Since Oct 12
 * 2026 inbound mail arrives through Cloudflare, which forwards it itself, so this
 * path only runs if the MX ever points back at Resend. */
const forwardTo = (): string =>
  process.env.SUPPORT_FORWARD_EMAIL || process.env.SECURITY_ALERT_EMAIL || "support@permtracker.app";

// ============================================================================
// INTERNAL MUTATIONS
// ============================================================================

/** Messages kept whole a day, from one address and from everyone. A stranger decides how much mail arrives. */
export const KEPT_WHOLE = { perSender: 30, everyone: 500, textPastIt: 4_000 };

/**
 * What to store of a message's body. Past the day's bound a message is still stored, with its sender, its subject and
 * the start of its text, so nothing a person wrote goes unseen; only the bulk (the HTML, a very long text) is left out.
 */
async function bodyToKeep(ctx: MutationCtx, fromEmail: string, body: { bodyHtml?: string; bodyText?: string }) {
  const day = (limit: number) => ({ windowMs: MS_PER_DAY, limit });
  const sender = await checkAndRecordRateLimit(ctx, fromEmail.toLowerCase(), "inbound_kept_sender", day(KEPT_WHOLE.perSender));
  if (sender.allowed && (await checkAndRecordRateLimit(ctx, "all", "inbound_kept_all", day(KEPT_WHOLE.everyone))).allowed) return body;
  return { bodyHtml: undefined, bodyText: (body.bodyText ?? "(Text left out: too much mail that day.)").slice(0, KEPT_WHOLE.textPastIt) };
}

/**
 * Store an inbound support email in the database.
 */
export const storeSupportEmail = internalMutation({
  args: {
    fromEmail: v.string(),
    fromName: v.optional(v.string()),
    toEmail: v.string(),
    subject: v.string(),
    bodyHtml: v.optional(v.string()),
    bodyText: v.optional(v.string()),
    messageId: v.string(),
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.string()),
    resendEmailId: v.string(),
    status: v.union(
      v.literal("received"),
      v.literal("forwarded")
    ),
  },
  handler: async (ctx, args) => {
    const id = await ctx.db.insert("supportEmails", {
      ...args,
      ...(await bodyToKeep(ctx, args.fromEmail, { bodyHtml: args.bodyHtml, bodyText: args.bodyText })),
      createdAt: Date.now(),
    });
    await fileMail(ctx, id);
    return id;
  },
});

/**
 * Store a message Cloudflare Email Routing received (the Worker in
 * workers/mail/ has already forwarded it to the owner's inbox, free, outside
 * Resend's allowance). Once per Message-ID: a delivery Cloudflare retries is
 * not stored twice. Returns whether it was new.
 */
export const storeCloudflareInbound = internalMutation({
  args: {
    fromEmail: v.string(),
    fromName: v.optional(v.string()),
    toEmail: v.string(),
    subject: v.string(),
    bodyHtml: v.optional(v.string()),
    bodyText: v.optional(v.string()),
    messageId: v.string(),
    inReplyTo: v.optional(v.string()),
    references: v.optional(v.string()),
    forwarded: v.boolean(),
    /** The content check held it (convex/inboundFilter.ts): stored, not sent on. */
    held: v.optional(v.boolean()),
    notice: v.optional(v.boolean()),
    spamScore: v.optional(v.number()),
    spamReasons: v.optional(v.array(v.string())),
    /** The Worker's forward failed twice (the morning report counts these). */
    forwardFailed: v.optional(v.boolean()),
    /** The spam check ran without its AI opinion. */
    aiFailed: v.optional(v.boolean()),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("supportEmails")
      .withIndex("by_message_id", (q) => q.eq("messageId", args.messageId))
      .first();
    if (existing) return false;
    const { forwarded, held, notice, spamReasons, forwardFailed, aiFailed, ...fields } = args;
    const now = Date.now();
    const id = await ctx.db.insert("supportEmails", {
      ...fields,
      ...(await bodyToKeep(ctx, fields.fromEmail, { bodyHtml: fields.bodyHtml, bodyText: fields.bodyText })),
      ...(notice ? { notice: true } : {}),
      ...(forwardFailed ? { forwardFailed: true } : {}),
      ...(aiFailed ? { aiFailed: true } : {}),
      ...(spamReasons && spamReasons.length > 0 ? { spamReasons: spamReasons.slice(0, 12) } : {}),
      ...(held ? { heldAt: now } : {}),
      resendEmailId: `cloudflare:${args.messageId}`.slice(0, 600),
      status: held ? "held" : forwarded ? "forwarded" : "received",
      createdAt: now,
    });
    await fileMail(ctx, id);
    return true;
  },
});

/**
 * Charge the day's forward pool for one inbound message. False past it: the
 * message stays stored (status "received", listed on the admin page) and the
 * refusal is counted, so a flood of inbound spam can't spend the day's email.
 */
export const admitForward = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => {
    const r = await checkAndRecordRateLimit(ctx, "all", BUDGETS.supportForward.key, windowFor("supportForward"));
    if (!r.allowed) await noteRefusal(ctx, "supportForward");
    return r.allowed;
  },
});

/** Mark a stored inbound email as forwarded to the human inbox. */
export const markForwarded = internalMutation({
  args: { id: v.id("supportEmails") },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, { status: "forwarded" });
    await fileMail(ctx, args.id);
  },
});

// ============================================================================
// INTERNAL ACTIONS
// ============================================================================

/**
 * Process an inbound email from the Resend webhook.
 *
 * 1. Fetches full email content from Resend API (webhook only has metadata)
 * 2. If to support@: stores email + notifies admin
 * 3. If to anything else: forwards to catch-all address (replaces ImprovMX)
 */
export const processInboundEmail = internalAction({
  args: {
    resendEmailId: v.string(),
    fromEmail: v.string(),
    fromName: v.optional(v.string()),
    toEmails: v.array(v.string()),
    subject: v.string(),
    messageId: v.string(),
  },
  handler: async (ctx, args) => {
    const resend = getResend();

    // Fetch full email content (webhook only contains metadata)
    let bodyHtml: string | undefined;
    let bodyText: string | undefined;
    let inReplyTo: string | undefined;
    let references: string | undefined;

    try {
      const fullEmail = await resend.emails.receiving.get(args.resendEmailId);
      if (fullEmail?.data) {
        bodyHtml = fullEmail.data.html ?? undefined;
        bodyText = fullEmail.data.text ?? undefined;
        // Extract threading headers if available
        const headers = fullEmail.data.headers;
        if (headers) {
          inReplyTo = headers["in-reply-to"] || headers["In-Reply-To"];
          references = headers["references"] || headers["References"];
        }
      }
    } catch (err) {
      log.error("Failed to fetch full email content from Resend", {
        resendEmailId: args.resendEmailId,
        error: err instanceof Error ? err.message : "Unknown",
      });
      await recordError(ctx, "action", "supportEmail.processInbound.fetchContent", err, { resourceId: args.resendEmailId });
      // Continue with metadata only — still store the email
    }

    const toEmail = args.toEmails[0] || "";

    // Store ALL inbound emails.
    const supportEmailId = await ctx.runMutation(internal.supportEmail.storeSupportEmail, {
      fromEmail: args.fromEmail,
      fromName: args.fromName,
      toEmail,
      subject: args.subject,
      bodyHtml,
      bodyText,
      messageId: args.messageId,
      inReplyTo,
      references,
      resendEmailId: args.resendEmailId,
      status: "received",
    });

    log.info("Email stored", { resourceId: supportEmailId });

    // Forward inbound human mail to the catch-all inbox. DMARC machine reports
    // (dmarc@), the forward target itself and our own outbound mail are excluded — see shouldForwardInbound.
    // DMARC reports are still stored above for the record.
    const target = forwardTo();
    if (shouldForwardInbound(toEmail, target, args.fromEmail) && !(await ctx.runMutation(internal.supportEmail.admitForward, {}))) {
      log.warn("Forward pool spent for today; the email is stored, not forwarded", { resourceId: supportEmailId });
    } else if (shouldForwardInbound(toEmail, target, args.fromEmail)) {
      try {
        const { error } = await sendOrQueue(ctx, "support-forward", resend, {
          from: FROM_EMAIL,
          to: [target],
          subject: `[Fwd] ${args.subject}`,
          replyTo: args.fromEmail,
          text: `---------- Forwarded Email ----------\nFrom: ${args.fromName ? `${args.fromName} <${args.fromEmail}>` : args.fromEmail}\nTo: ${toEmail}\nSubject: ${args.subject}\n-------------------------------------\n\n${bodyText || "(No text content)"}`,
          html: bodyHtml
            ? `<div style="padding:12px;background:#f4f4f5;border-radius:8px;margin-bottom:16px;font-size:13px;color:#71717a"><strong>Forwarded Email</strong><br/>From: ${args.fromName ? `${escapeHtml(args.fromName)} &lt;${escapeHtml(args.fromEmail)}&gt;` : escapeHtml(args.fromEmail)}<br/>To: ${escapeHtml(toEmail)}<br/>Subject: ${escapeHtml(args.subject)}</div>${bodyHtml}`
            : undefined,
        }, { priority: "public" });

        if (error) {
          log.error("Failed to forward email", {
            error: error.message,
            resourceId: supportEmailId,
          });
          await recordError(ctx, "action", "supportEmail.processInbound.forwardApi", new Error(error.message), { resourceId: args.resendEmailId });
        } else {
          try {
            await ctx.runMutation(internal.supportEmail.markForwarded, { id: supportEmailId });
          } catch (markError) {
            // The email already forwarded — a status-mark failure must not throw
            // out of the action (that would read as a failed forward and retry).
            await recordError(ctx, "action", "supportEmail.processInbound.markForwarded", markError, { resourceId: args.resendEmailId });
          }
          log.info("Email forwarded to catch-all", { resourceId: supportEmailId });
        }
      } catch (err) {
        log.error("Error forwarding email", {
          error: err instanceof Error ? err.message : "Unknown",
        });
        await recordError(ctx, "action", "supportEmail.processInbound.forward", err, { resourceId: args.resendEmailId });
      }

    }
  },
});

/**
 * Reply to any inbound email with proper threading headers.
 *
 * Usage via CLI:
 *   npx convex run supportEmail:replyToEmail '{"supportEmailId":"<id>","replyBody":"Your reply text"}' --prod
 *
 * To find the ID, check the supportEmails table in the Convex dashboard,
 * or run: npx convex run supportEmail:listSupportEmails '{}' --prod
 */
export const replyToEmail = internalAction({
  args: {
    supportEmailId: v.id("supportEmails"),
    replyBody: v.string(),
    fromName: v.optional(v.string()),
    /** The name to greet; by default the sender's first name (replyGreetingName). */
    recipientName: v.optional(v.string()),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args): Promise<{ success: boolean; to: string; subject: string }> => {
    // Get the original email
    const original = await ctx.runQuery(
      internal.supportEmail.getEmailById,
      { id: args.supportEmailId }
    ) as { fromEmail: string; fromName?: string; toEmail: string; subject: string; messageId: string; references?: string; bodyText?: string; bodyHtml?: string; _creationTime: number } | null;

    if (!original) {
      throw new Error("Email not found");
    }

    const resend = getResend();

    // Reply from the address they emailed (support@, notifications@, etc.)
    // Default to support@ if the original toEmail isn't a permtracker address
    const replyFromAddress = original.toEmail.includes("permtracker.app")
      ? original.toEmail
      : "support@permtracker.app";
    const fromDisplay = args.fromName || "PERM Tracker";
    const fromHeader = `${fromDisplay} <${replyFromAddress}>`;

    // Build References header: original references + original messageId
    const refsArray = original.references
      ? [original.references, original.messageId]
      : [original.messageId];
    const referencesHeader = refsArray.join(" ");

    // Render branded HTML using AdminEmail template
    const { render } = await import("react-email");
    const { AdminEmail } = await import("../src/emails/AdminEmail");

    // The template adds the greeting and sign-off, so the body is the message alone.
    const recipientName = args.recipientName?.trim() || replyGreetingName(original.fromName, original.fromEmail);
    // Their own message under the reply, so it never arrives out of the blue.
    const quoted = replyQuoteOf(original, original.fromName?.trim() || original.fromEmail);
    const text = `Hi ${recipientName},\n\n${args.replyBody.trim()}\n\nBest regards,\nThe PERM Tracker team\npermtracker.app${quoted ? `\n\n${quoteAsText(quoted)}` : ""}\n\n${TEXT_LEGAL_LINE}`;

    const html = await render(
      AdminEmail({
        recipientName,
        subject: replySubject(original.subject),
        body: args.replyBody,
        appUrl: SITE_URL,
        quoted,
      })
    );

    const copies = { ...(args.cc?.length ? { cc: args.cc } : {}), ...(args.bcc?.length ? { bcc: args.bcc } : {}) };
    const { data, error } = await sendOrQueue(ctx, "support-reply", resend, {
      from: fromHeader,
      to: [original.fromEmail],
      ...copies,
      subject: replySubject(original.subject),
      text,
      html,
      headers: {
        "In-Reply-To": original.messageId,
        References: referencesHeader,
      },
    });

    if (error) {
      log.error("Failed to send reply", {
        error: error.message,
        supportEmailId: args.supportEmailId,
      });
      await recordError(ctx, "action", "supportEmail.replyToEmail", new Error(error.message), { resourceId: String(args.supportEmailId) });
      throw new Error(`Failed to send reply: ${error.message}`);
    }

    // Update the email with reply info
    await ctx.runMutation(internal.supportEmail.markReplied, {
      id: args.supportEmailId,
      replyBody: args.replyBody,
      replyMessageId: data?.id || "",
      ...copies,
    });

    log.info("Reply sent", { resourceId: args.supportEmailId });

    return { success: true, to: original.fromEmail, subject: replySubject(original.subject) };
  },
});

// ============================================================================
// INTERNAL QUERIES (for use by actions)
// ============================================================================

/**
 * Get a support email by ID (internal use).
 */
export const getEmailById = internalQuery({
  args: { id: v.id("supportEmails") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

// ============================================================================
// INTERNAL MUTATIONS (status updates)
// ============================================================================

/**
 * Mark a support email as replied.
 */
export const markReplied = internalMutation({
  args: {
    id: v.id("supportEmails"),
    replyBody: v.string(),
    replyMessageId: v.string(),
    cc: v.optional(v.array(v.string())),
    bcc: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      status: "replied",
      replyBody: args.replyBody,
      replyMessageId: args.replyMessageId,
      replyCc: args.cc,
      replyBcc: args.bcc,
      repliedAt: Date.now(),
    });
    await fileMail(ctx, args.id);
  },
});

/** The reason a message marked by hand carries in spamReasons. */
export const SPAM_BY_HAND = "Spam or marketing, marked by hand";

/**
 * Spam or marketing: a message that gets no reply, archived so nothing lists it as waiting. Run by hand, like a
 * reply: `npx convex run supportEmail:markSpamOrMarketing '{"supportEmailId":"<id>"}' --prod`. Marking it twice
 * changes nothing; a message already replied to keeps its reply and is archived too.
 */
export const markSpamOrMarketing = internalMutation({
  args: { supportEmailId: v.id("supportEmails") },
  returns: v.union(v.null(), v.object({ was: v.string() })),
  handler: async (ctx, { supportEmailId }) => {
    const row = await ctx.db.get(supportEmailId);
    if (!row) return null;
    const reasons = row.spamReasons ?? [];
    await ctx.db.patch(supportEmailId, {
      status: "archived",
      spamReasons: reasons.includes(SPAM_BY_HAND) ? reasons : [...reasons, SPAM_BY_HAND],
    });
    await fileMail(ctx, supportEmailId);
    return { was: row.status };
  },
});

// ============================================================================
// ADMIN QUERIES
// ============================================================================

/**
 * List support emails (admin only, for future admin UI).
 */
export const listSupportEmails = query({
  args: {
    status: v.optional(
      v.union(
        v.literal("received"),
        v.literal("replied"),
        v.literal("forwarded"),
        v.literal("archived"),
        v.literal("held")
      )
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    // Admin only
    await requireAdmin(ctx);

    let q = ctx.db.query("supportEmails").order("desc");

    if (args.status) {
      q = ctx.db
        .query("supportEmails")
        .withIndex("by_status", (q) => q.eq("status", args.status!))
        .order("desc");
    }

    const emails = await q.take(args.limit || 50);
    return emails;
  },
});
