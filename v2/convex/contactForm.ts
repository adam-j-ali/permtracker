import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery, mutation } from "./_generated/server";
import { getCurrentUserId } from "./lib/auth";
import { getResend } from "./lib/email";
import { getSecurityAlertEmail } from "./lib/admin";
import { sendOwnerMail } from "./lib/ownerMail";
import { recordError } from "./lib/errorRecording";
import { MS_PER_DAY, MS_PER_HOUR } from "./lib/time";
import { contactMailId } from "./lib/contactMessageRef";
import { aiOpinionFromWorker } from "./inboundFilter";

/**
 * The contact form's write path. Public-endpoint checklist applied:
 *
 * - The mutation is INTERNAL: the only way in is the HTTP route, which owns
 *   field narrowing, length caps and the honeypot. A public mutation would be
 *   a second entry point that skips all three.
 * - The per-IP limit raises the cost of naive abuse; the control that cannot
 *   be rotated around is the GLOBAL daily budget, because the finite thing
 *   being protected is the shared 100/day Resend quota.
 * - Store first, forward second: the message is durable before any email
 *   moves, so a Resend failure costs latency, never the message.
 */

const GLOBAL_PER_DAY = 25;
const PER_IP_PER_HOUR = 10;

/** The support address a message is filed under, as if it had been mailed there. */
const CONTACT_INBOX = "support@permtracker.app";

export const submit = internalMutation({
  args: {
    name: v.string(),
    email: v.string(),
    message: v.string(),
    ip: v.string(),
    checkSignals: v.optional(v.array(v.object({ weight: v.number(), why: v.string() }))),
  },
  returns: v.object({
    ok: v.boolean(),
    throttled: v.optional(v.boolean()),
    message: v.string(),
  }),
  handler: async (ctx, args) => {
    const now = Date.now();

    // Global budget: bounded read via the index range, newest first.
    let today = 0;
    const dayFloor = now - MS_PER_DAY;
    for await (const row of ctx.db
      .query("contactMessages")
      .withIndex("by_created", (q) => q.gte("createdAt", dayFloor))) {
      today += 1;
      if (today >= GLOBAL_PER_DAY) {
        return {
          ok: false,
          throttled: true,
          message:
            "The contact form has reached its daily limit. Email us directly instead.",
        };
      }
      void row;
    }

    // Per-IP cost raiser.
    let mine = 0;
    for await (const row of ctx.db
      .query("contactMessages")
      .withIndex("by_ip_created", (q) =>
        q.eq("ip", args.ip).gte("createdAt", now - MS_PER_HOUR),
      )) {
      mine += 1;
      if (mine >= PER_IP_PER_HOUR) {
        return {
          ok: false,
          throttled: true,
          message: "That's a few messages in a row. Give it an hour, or email us directly.",
        };
      }
      void row;
    }

    const id = await ctx.db.insert("contactMessages", {
      name: args.name,
      email: args.email,
      message: args.message,
      ip: args.ip,
      createdAt: now,
      ...(args.checkSignals && args.checkSignals.length > 0 ? { checkSignals: args.checkSignals } : {}),
    });
    await ctx.scheduler.runAfter(0, internal.contactForm.forward, { id });
    return { ok: true, message: "Sent. We read everything and reply by email." };
  },
});

/** What the person says it is; it opens the message we read. Absent from tabs opened before the choice: a bug report. */
const FEEDBACK_KINDS = { broken: "Bug report", idea: "Idea", other: "Feedback" } as const;

/** Feedback or a bug from inside the signed-in app: filed and forwarded like a contact message, under the account's own
 *  name and address, with the page it was sent from. The same daily budget applies, and an account can send five an
 *  hour (its key in the per-sender index is the account, never an IP). */
const BUG_REPORTS_PER_HOUR = 5;
const BUG_TEXT_MAX = 4000;
const BUG_PAGE_MAX = 300;

export const reportBug = mutation({
  args: { message: v.string(), page: v.string(), kind: v.optional(v.union(v.literal("broken"), v.literal("idea"), v.literal("other"))) },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const text = args.message.trim();
    if (!text) return { ok: false, message: "Write something first." };
    if (text.length > BUG_TEXT_MAX) return { ok: false, message: "That's longer than we can take here. Shorten it, or email us." };
    const page = args.page.startsWith("/") && args.page.length <= BUG_PAGE_MAX ? args.page : "(not given)";
    const now = Date.now();

    let today = 0;
    for await (const row of ctx.db.query("contactMessages").withIndex("by_created", (q) => q.gte("createdAt", now - MS_PER_DAY))) {
      void row;
      if (++today >= GLOBAL_PER_DAY) return { ok: false, message: "We've had a lot of messages today. Email us directly instead." };
    }
    const sender = `account:${userId}`;
    let mine = 0;
    for await (const row of ctx.db
      .query("contactMessages")
      .withIndex("by_ip_created", (q) => q.eq("ip", sender).gte("createdAt", now - MS_PER_HOUR))) {
      void row;
      if (++mine >= BUG_REPORTS_PER_HOUR) return { ok: false, message: "That's a few messages in a row. Give it an hour, or email us." };
    }

    const user = await ctx.db.get(userId);
    const email = user?.email;
    if (!email) return { ok: false, message: "Your account has no email address to answer. Email us instead." };
    const id = await ctx.db.insert("contactMessages", {
      name: user?.name || email,
      email,
      message: `${FEEDBACK_KINDS[args.kind ?? "broken"]} from the app\nPage: ${page}\n\n${text}`,
      ip: sender,
      createdAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.contactForm.forward, { id });
    return { ok: true, message: "Sent. We read everything and reply by email." };
  },
});

export const forward = internalAction({
  args: { id: v.id("contactMessages") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const row = await ctx.runQuery(internal.contactForm.getById, { id });
    if (!row || row.notifiedAt) return null;

    const esc = (t: string) =>
      t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const subject = `Contact form: ${row.name}`;
    // The spam check (convex/inboundFilter.ts): the rules, the owner's word on
    // the sender, the route's Turnstile signal and Cloudflare's AI. A held
    // message is filed for the admin page and not sent on.
    const mail = {
      from: row.email,
      fromName: row.name,
      subject: "Contact form message",
      text: row.message,
      extra: row.checkSignals,
    };
    let aiFailed = false;
    const ai = await aiOpinionFromWorker(mail, () => {
      aiFailed = true;
    });
    const verdict = await ctx.runQuery(internal.inboundFilter.verdict, { ...mail, ai });
    const held = verdict.action === "hold";
    // Filed with the support mail, so supportEmail:replyToEmail answers it in a
    // thread, as when it went to support@ and came back in (Oct 12 2026: that
    // round trip spent a Resend send and the forward another).
    await ctx.runMutation(internal.supportEmail.storeCloudflareInbound, {
      fromEmail: row.email,
      fromName: row.name,
      toEmail: CONTACT_INBOX,
      subject,
      bodyText: row.message,
      messageId: contactMailId(id),
      forwarded: !held,
      held,
      spamScore: verdict.score,
      spamReasons: verdict.reasons,
      ...(aiFailed ? { aiFailed: true } : {}),
    });
    if (held) return null;
    const to = getSecurityAlertEmail();
    if (!to) {
      await recordError(ctx, "action", "contactForm.forward", new Error("no owner address configured"));
      return null;
    }
    // Straight to the owner's inbox through the free Worker, a reply going to
    // the person who wrote; Resend only if the Worker can't take it.
    const result = await sendOwnerMail(ctx, "contact-form", getResend(), {
      to,
      replyTo: row.email,
      subject,
      html: `<p><b>${esc(row.name)}</b> &lt;${esc(row.email)}&gt;</p><p style="white-space:pre-wrap">${esc(row.message)}</p>`,
      text: `${row.name} <${row.email}>\n\n${row.message}`,
      // A stranger sets this off: on the Resend fallback it stops where
      // sign-ups do, never in the room kept for alerts.
      priority: "public",
    });
    if (result.error) {
      // The message is already stored; log and leave notifiedAt unset so a
      // later manual sweep can see exactly which forwards never went out.
      await recordError(
        ctx,
        "action",
        "contactForm.forward",
        new Error(`contact forward failed: ${JSON.stringify(result.error)}`),
      );
      return null;
    }
    await ctx.runMutation(internal.contactForm.markNotified, { id });
    return null;
  },
});

export const getById = internalQuery({
  args: { id: v.id("contactMessages") },
  returns: v.union(
    v.object({
      email: v.string(),
      name: v.string(),
      message: v.string(),
      notifiedAt: v.optional(v.number()),
      checkSignals: v.optional(v.array(v.object({ weight: v.number(), why: v.string() }))),
    }),
    v.null(),
  ),
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (!row) return null;
    return {
      email: row.email,
      name: row.name,
      message: row.message,
      notifiedAt: row.notifiedAt,
      checkSignals: row.checkSignals,
    };
  },
});

export const markNotified = internalMutation({
  args: { id: v.id("contactMessages") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await ctx.db.patch(id, { notifiedAt: Date.now() });
    return null;
  },
});
