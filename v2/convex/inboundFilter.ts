/**
 * The spam filter for mail to our addresses and the contact form (owner's yes, Oct
 * 25 2026). The rules live in convex/lib/spamCheck.ts; this file holds what needs
 * the database: the owner's word on a sender, whether a message answers one we
 * sent, the held list on the admin page, "Not spam", "Delete", "Spam", the 30-day
 * clean-up and the morning report's line.
 *
 * Nothing here deletes a message the owner hasn't seen listed: held mail stays on
 * the admin page for HELD_KEEP_DAYS, and the morning report counts it every day.
 * "Delete" and "Spam" there move a conversation to Deleted, where it can be put
 * back; only "Delete for good" erases it.
 */

import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, mutation, query, type DatabaseReader, type DatabaseWriter, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getSecurityAlertEmail, requireAdmin } from "./lib/admin";
import { contactRowIdOf } from "./lib/contactMessageRef";
import { getResend } from "./lib/email";
import { recordError } from "./lib/errorRecording";
import { emailPreview, fileMail, isInTrash, isMachineMail, ofThread, restoreRows, trashRows, unfileMail } from "./lib/mailRows";
import { sendOwnerMail } from "./lib/ownerMail";
import { HELD_KEEP_DAYS, isSenderKey, senderKey, senderKeys, verdictFor, type AiOpinion, type MailForCheck, type SenderLists } from "./lib/spamCheck";
import { MS_PER_DAY } from "./lib/time";
import { MAIL_ACT_MAX } from "./lib/validation";

/** The message ids a thread header names, at most ten. */
function threadIds(thread: string | undefined): string[] {
  return [...new Set((thread ?? "").match(/<[^<>\s]{3,300}>/g) ?? [])].slice(0, 10);
}

/**
 * The owner's word on a sender, and whether the mail answers us. The address is read first, then its domain, then
 * each parent domain, so a word on a service's domain covers the subdomains it writes from.
 */
export async function senderListsFor(ctx: QueryCtx, from: string, thread?: string): Promise<SenderLists> {
  let allowed = false;
  let blocked = false;
  for (const key of senderKeys(from)) {
    const row = await ctx.db
      .query("mailSenderVerdicts")
      .withIndex("by_key", (q) => q.eq("key", key))
      .first();
    if (!row) continue;
    if (row.verdict === "allow") allowed = true;
    else blocked = true;
    break; // the nearest word wins: the address's own, then its domain's, then a parent domain's
  }
  let answersUs = false;
  for (const id of threadIds(thread)) {
    const ours = await ctx.db
      .query("supportEmails")
      .withIndex("by_message_id", (q) => q.eq("messageId", id))
      .first();
    if (ours?.repliedAt) {
      answersUs = true;
      break;
    }
  }
  return { allowed, blocked, answersUs };
}

const mailArgs = {
  from: v.string(),
  fromName: v.optional(v.string()),
  subject: v.string(),
  text: v.optional(v.string()),
  listUnsubscribe: v.optional(v.string()),
  replyTo: v.optional(v.string()),
  spamFlag: v.optional(v.string()),
  thread: v.optional(v.string()),
  extra: v.optional(v.array(v.object({ weight: v.number(), why: v.string() }))),
  ai: v.optional(v.union(v.literal("spam"), v.literal("not_spam"), v.literal("unsure"))),
};

const verdictValidator = v.object({
  action: v.union(v.literal("forward"), v.literal("hold"), v.literal("notice")),
  score: v.number(),
  reasons: v.array(v.string()),
});

/** The verdict for one message: the rules, the owner's word on the sender, and the AI's opinion. */
export const verdict = internalQuery({
  args: mailArgs,
  returns: verdictValidator,
  handler: async (ctx, args) => {
    const { ai, ...fields } = args;
    const mail: MailForCheck = fields;
    const lists = await senderListsFor(ctx, args.from, args.thread);
    return verdictFor(mail, lists, ai as AiOpinion | undefined);
  },
});

/**
 * Ask the mail Worker for Cloudflare's AI opinion of a message (its /classify
 * route, the same key as /owner). Undefined when the Worker isn't set up, is slow
 * or answers anything else: the rules then decide alone.
 */
export async function aiOpinionFromWorker(
  mail: MailForCheck,
  /** Hears why the AI gave no opinion, so the stored message carries `aiFailed` for the morning report. */
  onFailure?: (why: string) => void,
): Promise<AiOpinion | undefined> {
  const ownerUrl = process.env.OWNER_MAIL_URL;
  const key = process.env.OWNER_MAIL_KEY;
  if (!ownerUrl || !key) return undefined;
  const url = ownerUrl.replace(/\/owner\/?$/, "/classify");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-owner-mail-key": key },
      body: JSON.stringify({ from: mail.from, subject: mail.subject, text: (mail.text ?? "").slice(0, 4_000) }),
      signal: controller.signal,
    });
    if (!res.ok) {
      onFailure?.(`the Worker's /classify answered ${res.status}`);
      return undefined;
    }
    const body = (await res.json()) as { verdict?: unknown; error?: unknown };
    if (body.verdict === "spam" || body.verdict === "not_spam" || body.verdict === "unsure") return body.verdict;
    onFailure?.(typeof body.error === "string" ? body.error : "no verdict");
    return undefined;
  } catch (e) {
    onFailure?.(e instanceof Error ? e.message : "the Worker didn't answer");
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

// ============================================================================
// The admin page
// ============================================================================

const snippet = (row: Doc<"supportEmails">): string => emailPreview(row);

const listRow = (row: Doc<"supportEmails">) => ({
  id: row._id,
  fromEmail: row.fromEmail,
  fromName: row.fromName,
  toEmail: row.toEmail,
  subject: row.subject,
  snippet: snippet(row),
  receivedAt: row.createdAt,
  heldAt: row.heldAt,
  score: row.spamScore,
  reasons: row.spamReasons ?? [],
  status: row.status,
});

const listRowValidator = v.object({
  id: v.id("supportEmails"),
  fromEmail: v.string(),
  fromName: v.optional(v.string()),
  toEmail: v.string(),
  subject: v.string(),
  snippet: v.string(),
  receivedAt: v.number(),
  heldAt: v.optional(v.number()),
  score: v.optional(v.number()),
  reasons: v.array(v.string()),
  status: v.string(),
});

/** Mail on the held list, newest first: what was deleted there waits in Deleted. */
async function onHeldList(ctx: QueryCtx, max: number): Promise<Doc<"supportEmails">[]> {
  const held = await ctx.db
    .query("supportEmails")
    .withIndex("by_status", (q) => q.eq("status", "held"))
    .order("desc")
    .take(max);
  const gone = await Promise.all(held.map((r) => isInTrash(ctx, r._id)));
  return held.filter((_, i) => !gone[i]);
}

/**
 * Held mail, newest first, and the mail that got through lately, for the admin
 * page. SECURITY: requireAdmin; rows carry senders' addresses and words.
 */
export const forAdmin = query({
  args: {},
  returns: v.object({ held: v.array(listRowValidator), recent: v.array(listRowValidator) }),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const held = await onHeldList(ctx, 100);
    const recent: Doc<"supportEmails">[] = [];
    let scanned = 0;
    for await (const row of ctx.db.query("supportEmails").withIndex("by_created_at").order("desc")) {
      if (++scanned > 400) break;
      if (row.status === "held" || isMachineMail(row)) continue;
      recent.push(row);
      if (recent.length >= 20) break;
    }
    return { held: held.map(listRow), recent: recent.map(listRow) };
  },
});

const verdictOn = (ctx: { db: DatabaseReader }, key: string): Promise<Doc<"mailSenderVerdicts"> | null> =>
  ctx.db
    .query("mailSenderVerdicts")
    .withIndex("by_key", (q) => q.eq("key", key))
    .first();

async function setVerdict(
  ctx: { db: DatabaseWriter },
  key: string,
  verdict: "allow" | "block",
): Promise<void> {
  const now = Date.now();
  const existing = await verdictOn(ctx, key);
  if (existing) await ctx.db.patch(existing._id, { verdict, at: now });
  else await ctx.db.insert("mailSenderVerdicts", { key, verdict, at: now });
}

/**
 * The owner's word on a sender, set or taken back from the command line: the way to let a service through before its
 * first message, and to undo a "Not spam" or a "Spam" pressed by mistake.
 * `npx convex run inboundFilter:setSenderVerdict '{"key":"@service.example","verdict":"allow"}' --prod`. The key is
 * one address, or "@" and a domain; a free-mail domain is refused, because it would cover everyone who uses it.
 */
export const setSenderVerdict = internalMutation({
  args: { key: v.string(), verdict: v.union(v.literal("allow"), v.literal("block"), v.literal("clear")) },
  returns: v.string(),
  handler: async (ctx, args) => {
    const key = args.key.trim().toLowerCase();
    const shape = isSenderKey(key);
    if (shape === "free-mail") throw new Error(`"${key}" is a free-mail domain: name the one address instead`);
    if (shape !== "ok") throw new Error(`"${key}" isn't an address or @domain`);
    if (args.verdict !== "clear") {
      await setVerdict(ctx, key, args.verdict);
      return `${key}: ${args.verdict}`;
    }
    const existing = await verdictOn(ctx, key);
    if (!existing) return "nothing to clear";
    await ctx.db.delete(existing._id);
    return "cleared";
  },
});

/**
 * What the mail screen does with the conversations picked, a page of them or one, in calls of MAIL_ACT_MAX:
 * - "release", "Not spam" on held mail: sent on to the owner, and its sender let through from now on;
 * - "delete": to Deleted, where it stays until it's put back or deleted for good (held mail still goes 30 days after it
 *   was held);
 * - "spam": the same, and its sender's mail is held from now on;
 * - "restore": out of Deleted, and the word on the sender that a "Spam" changed goes back to what it was;
 * - "purge", "Delete for good": erases it, from Deleted alone.
 * Returns how many conversations changed. SECURITY: requireAdmin.
 */
export const act = mutation({
  args: {
    keys: v.array(v.string()),
    what: v.union(v.literal("release"), v.literal("delete"), v.literal("spam"), v.literal("restore"), v.literal("purge")),
  },
  returns: v.number(),
  handler: async (ctx, { keys, what }) => {
    await requireAdmin(ctx);
    if (keys.length > MAIL_ACT_MAX) throw new Error(`Up to ${MAIL_ACT_MAX} conversations a call.`);
    let changed = 0;
    for (const key of new Set(keys)) {
      const rows = await ofThread(ctx, key);
      const newest = rows[0];
      if (!newest) continue;
      const deleted = newest.kind === "trash";
      if (what === "release") {
        if (newest.kind !== "held") continue;
        await letThrough(ctx, newest.mail, newest.address);
      } else if (what === "delete" || what === "spam") {
        if (deleted || newest.kind === "machine") continue;
        await trashRows(ctx, rows);
        if (what === "spam") {
          const sender = senderKey(newest.address);
          const before = (await verdictOn(ctx, sender))?.verdict;
          if (before !== "block") {
            await setVerdict(ctx, sender, "block");
            await ctx.db.patch("mailRows", newest._id, { senderWas: before ?? "none" });
          }
        }
      } else if (!deleted) {
        continue;
      } else if (what === "restore") {
        for (const r of rows) {
          const word = r.senderWas && (await verdictOn(ctx, senderKey(r.address)));
          if (!word || word.verdict !== "block") continue;
          if (r.senderWas === "allow") await setVerdict(ctx, word.key, "allow");
          else await ctx.db.delete(word._id);
        }
        await restoreRows(ctx, rows);
      } else {
        for (const r of rows) {
          const mail = r.kind === "trash" ? await ctx.db.get(r.mail) : null;
          if (mail) await eraseMail(ctx, mail);
        }
      }
      changed += 1;
    }
    return changed;
  },
});

/** Lets a held message's sender through from now on, and sends the message to the owner. */
async function letThrough(ctx: MutationCtx, id: Doc<"supportEmails">["_id"], from: string): Promise<void> {
  await setVerdict(ctx, senderKey(from), "allow");
  await ctx.scheduler.runAfter(0, internal.inboundFilter.sendReleased, { id });
}

// `release`, `deleteHeld` and `markSpam`, one message each, stay for admin pages opened before `act`.

/**
 * "Not spam": send the held message to the owner now, and let this sender's mail
 * through from now on. The send runs in an action; the row reads "forwarded" once
 * it went. SECURITY: requireAdmin.
 */
export const release = mutation({
  args: { id: v.id("supportEmails") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.status !== "held") return null;
    await letThrough(ctx, id, row.fromEmail);
    return null;
  },
});

/** Send a released message to the owner, the reply going to the person who wrote. */
export const sendReleased = internalAction({
  args: { id: v.id("supportEmails") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const row: Doc<"supportEmails"> | null = await ctx.runQuery(internal.supportEmail.getEmailById, { id });
    if (!row || row.status !== "held") return null;
    const to = getSecurityAlertEmail();
    if (!to) {
      await recordError(ctx, "action", "inboundFilter.sendReleased", new Error("no owner address configured"));
      return null;
    }
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const who = row.fromName ? `${row.fromName} <${row.fromEmail}>` : row.fromEmail;
    const text = `Let through from the held list. From ${who}, to ${row.toEmail}.\n\n${row.bodyText || "(No text content)"}`;
    const result = await sendOwnerMail(ctx, "spam-release", getResend(), {
      to,
      replyTo: row.fromEmail,
      subject: row.subject,
      text,
      html:
        `<p style="color:#555">Let through from the held list. From ${esc(who)}, to ${esc(row.toEmail)}.</p>` +
        (row.bodyHtml || `<p style="white-space:pre-wrap">${esc(row.bodyText || "(No text content)")}</p>`),
      priority: "public",
    });
    if (result.error) {
      await recordError(ctx, "action", "inboundFilter.sendReleased", new Error(`release send failed: ${JSON.stringify(result.error)}`));
      return null;
    }
    await ctx.runMutation(internal.inboundFilter.markReleased, { id });
    return null;
  },
});

export const markReleased = internalMutation({
  args: { id: v.id("supportEmails") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (!row || row.status !== "held") return null;
    // heldAt goes, so the 30-day clean-up's index holds only mail still held.
    await ctx.db.patch(id, { status: "forwarded", releasedAt: Date.now(), heldAt: undefined });
    await fileMail(ctx, id);
    return null;
  },
});

/**
 * Erase one message, and the contact form's own row when it came through the form.
 * The form stores its row first, with the sender's IP, and files a copy with support
 * mail; "deleted 30 days later" has to be true of both (convex/lib/contactMessageRef.ts).
 */
async function eraseMail(ctx: MutationCtx, row: Doc<"supportEmails">): Promise<void> {
  const formRowId = contactRowIdOf(row.messageId);
  const contactId = formRowId ? ctx.db.normalizeId("contactMessages", formRowId) : null;
  if (contactId && (await ctx.db.get(contactId))) await ctx.db.delete(contactId);
  await unfileMail(ctx, row._id);
  await ctx.db.delete(row._id);
}

/** "Delete": a held message the owner has read and doesn't want. SECURITY: requireAdmin. */
export const deleteHeld = mutation({
  args: { id: v.id("supportEmails") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (row?.status === "held") await eraseMail(ctx, row);
    return null;
  },
});

/**
 * "Spam" on mail that got through: hold this sender's mail from now on (the
 * message itself already reached the owner's inbox). SECURITY: requireAdmin.
 */
export const markSpam = mutation({
  args: { id: v.id("supportEmails") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) return null;
    await setVerdict(ctx, senderKey(row.fromEmail), "block");
    return null;
  },
});

// ============================================================================
// Clean-up and the morning report
// ============================================================================

/** Delete held mail older than HELD_KEEP_DAYS, a bounded batch per run (convex/retention.ts runs it daily). */
export const pruneHeld = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const cutoff = Date.now() - HELD_KEEP_DAYS * MS_PER_DAY;
    const old = await ctx.db
      .query("supportEmails")
      .withIndex("by_held_at", (q) => q.gt("heldAt", 0).lt("heldAt", cutoff))
      .take(200);
    let removed = 0;
    for (const row of old) {
      if (row.status !== "held") continue;
      await eraseMail(ctx, row);
      removed += 1;
    }
    return removed;
  },
});

/**
 * Held in the last day, waiting in all, and the newest subjects, for the
 * morning report (convex/dailyReport.ts). A plain helper, so the report's query
 * reads it without a ctx.runQuery round.
 */
export async function heldSummary(
  ctx: QueryCtx,
  since: number,
): Promise<{
  heldSince: number;
  waiting: number;
  newest: Array<{ subject: string; domain: string }>;
  forwardFailedSince: number;
  aiFailedSince: number;
}> {
  const waitingRows = await onHeldList(ctx, 500);
  const recent = waitingRows.filter((r) => (r.heldAt ?? 0) >= since);
  // Counted whether or not it's been deleted since: this is what the filter did.
  const heldSince = await ctx.db
    .query("supportEmails")
    .withIndex("by_held_at", (q) => q.gte("heldAt", since))
    .take(500);
  // The day's arrivals, for the two failures the mail Worker reports: a message that never reached the owner, and a
  // check that ran without its AI. Bounded: a day brings far fewer than this.
  const arrived = await ctx.db
    .query("supportEmails")
    .withIndex("by_created_at", (q) => q.gte("createdAt", since))
    .take(2000);
  return {
    heldSince: heldSince.length,
    waiting: waitingRows.length,
    newest: recent.slice(0, 5).map((r) => ({
      // The report holds no address: one typed into a subject is taken out.
      subject: r.subject.replace(/\S+@\S+/g, "(an address)").slice(0, 120),
      domain: r.fromEmail.split("@")[1] ?? "",
    })),
    forwardFailedSince: arrived.filter((r) => r.forwardFailed === true).length,
    aiFailedSince: arrived.filter((r) => r.aiFailed === true).length,
  };
}
