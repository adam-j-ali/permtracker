/**
 * The mail screen inside the admin page: what people wrote to our addresses, by conversation, with our replies in place.
 *
 * SECURITY: requireAdmin on every function here; the rows carry people's addresses and words. A message is given as text
 * only: its HTML never leaves the database, so nothing a stranger wrote can run or load on the admin page.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { emailPreview } from "./inboundFilter";
import { requireAdmin } from "./lib/admin";
import { textOfHtml } from "./lib/replyQuote";
import { inboxFields, isMachineMail } from "./lib/supportThreads";

type Mail = Doc<"supportEmails">;

/** Conversations a page, and the most messages one page may look through for them. */
const PAGE = 25;
const SCAN = 300;
/** Messages of one conversation shown, the newest ones. */
const THREAD_MAX = 60;
/** The unread count stops here: the screen shows "99+". */
const UNREAD_MAX = 100;
/** The longest text given of one message, and of an HTML-only one (cut before any tag is read: a stranger wrote it). */
const TEXT_MAX = 60_000;
const HTML_MAX = 20_000;

const folder = v.union(v.literal("open"), v.literal("answered"), v.literal("held"), v.literal("all"));

const threadRow = v.object({
  key: v.string(),
  name: v.union(v.string(), v.null()),
  address: v.string(),
  subject: v.string(),
  snippet: v.string(),
  at: v.number(),
  count: v.number(),
  unread: v.boolean(),
  replied: v.boolean(),
  held: v.boolean(),
  attachments: v.number(),
});

const message = v.object({
  id: v.string(),
  way: v.union(v.literal("in"), v.literal("out")),
  name: v.union(v.string(), v.null()),
  address: v.string(),
  to: v.string(),
  cc: v.array(v.string()),
  at: v.number(),
  subject: v.string(),
  text: v.string(),
  attachments: v.array(v.object({ name: v.string(), size: v.number() })),
});

const ofThread = (ctx: QueryCtx, key: string) =>
  ctx.db
    .query("supportEmails")
    .withIndex("by_thread", (q) => q.eq("thread", key))
    .order("desc")
    .take(THREAD_MAX);

/** A conversation is in a folder by its newest message, so one that comes back after our reply is open again. */
function inFolder(newest: Mail, which: "open" | "answered" | "held" | "all"): boolean {
  if (isMachineMail(newest)) return false;
  if (which === "held") return newest.status === "held";
  if (newest.status === "held") return false;
  if (which === "all") return true;
  if (newest.status === "archived") return false;
  return (newest.repliedAt !== undefined) === (which === "answered");
}

const rowOf = (key: string, mails: Mail[]) => {
  const newest = mails[0]!;
  return {
    key,
    name: newest.fromName?.trim() || null,
    address: newest.fromEmail,
    subject: newest.subject,
    snippet: emailPreview(newest),
    at: Math.max(newest.createdAt, newest.repliedAt ?? 0),
    count: mails.length + mails.filter((m) => m.replyBody).length,
    unread: mails.some((m) => m.readAt === undefined),
    replied: newest.repliedAt !== undefined,
    held: newest.status === "held",
    // The mail Worker keeps a message's words, never its files: those are in the inbox it forwards to.
    attachments: 0,
  };
};

/** One page of conversations, newest first, and how many messages nobody has opened. `cursor` is the last page's `next`. */
export const threads = query({
  args: { folder, q: v.string(), cursor: v.union(v.string(), v.null()) },
  returns: v.object({ rows: v.array(threadRow), next: v.union(v.string(), v.null()), unread: v.number() }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const unread = await ctx.db
      .query("supportEmails")
      .withIndex("by_read_at", (q) => q.eq("readAt", undefined))
      .take(UNREAD_MAX);
    const words = args.q.trim().slice(0, 200);
    const seen = new Set<string>();
    const rows: ReturnType<typeof rowOf>[] = [];
    const add = async (mail: Mail) => {
      const key = mail.thread;
      if (!key || seen.has(key)) return;
      seen.add(key);
      const mails = await ofThread(ctx, key);
      // Listed where its newest message is: an older one met on a later page is the same conversation.
      if (!words && mails[0]?._id !== mail._id) return;
      if (inFolder(mails[0]!, args.folder)) rows.push(rowOf(key, mails));
    };

    if (words) {
      const found = await ctx.db
        .query("supportEmails")
        .withSearchIndex("search_find", (q) => q.search("find", words))
        .take(PAGE * 2);
      for (const mail of found) await add(mail);
      return { rows: rows.sort((a, b) => b.at - a.at).slice(0, PAGE), next: null, unread: unread.length };
    }

    const before = args.cursor === null ? Infinity : Number(args.cursor);
    if (Number.isNaN(before)) throw new Error("That page of mail can't be read: start from the first one.");
    let scanned = 0;
    let next: string | null = null;
    for await (const mail of ctx.db
      .query("supportEmails")
      .withIndex("by_created_at", (q) => q.lt("createdAt", before))
      .order("desc")) {
      await add(mail);
      if (rows.length >= PAGE || ++scanned >= SCAN) {
        next = String(mail.createdAt);
        break;
      }
    }
    return { rows, next, unread: unread.length };
  },
});

const textOf = (mail: Mail): string =>
  (mail.bodyText?.trim() ? mail.bodyText.slice(0, TEXT_MAX) : textOfHtml((mail.bodyHtml ?? "").slice(0, HTML_MAX))).trim();

/** One conversation, oldest first, our replies among it. */
export const thread = query({
  args: { key: v.string() },
  returns: v.union(v.null(), v.object({ messages: v.array(message) })),
  handler: async (ctx, { key }) => {
    await requireAdmin(ctx);
    const mails = await ofThread(ctx, key);
    if (mails.length === 0) return null;
    const messages = mails.flatMap((m) => [
      { id: m._id as string, way: "in" as const, name: m.fromName?.trim() || null, address: m.fromEmail, to: m.toEmail, cc: [], at: m.createdAt, subject: m.subject, text: textOf(m), attachments: [] },
      ...(m.replyBody
        ? [{ id: `${m._id}:reply`, way: "out" as const, name: null, address: m.toEmail, to: m.fromEmail, cc: [], at: m.repliedAt ?? m.createdAt, subject: m.subject, text: m.replyBody, attachments: [] }]
        : []),
    ]);
    return { messages: messages.sort((a, b) => a.at - b.at) };
  },
});

/** Marks conversations read, or the newest message of each new again. */
export const setRead = mutation({
  args: { keys: v.array(v.string()), read: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { keys, read }) => {
    await requireAdmin(ctx);
    const now = Date.now();
    for (const key of [...new Set(keys)].slice(0, PAGE)) {
      const mails = await ofThread(ctx, key);
      const change = read ? mails.filter((m) => m.readAt === undefined) : mails.slice(0, 1);
      for (const m of change) await ctx.db.patch(m._id, { readAt: read ? now : undefined });
    }
    return null;
  },
});

/** Messages marked in one go: each is read whole to be patched. */
const BATCH = 100;

async function readAll(ctx: MutationCtx): Promise<void> {
  const now = Date.now();
  const rows = await ctx.db
    .query("supportEmails")
    .withIndex("by_read_at", (q) => q.eq("readAt", undefined))
    .take(BATCH);
  for (const m of rows) await ctx.db.patch(m._id, { readAt: now });
  if (rows.length === BATCH) await ctx.scheduler.runAfter(0, internal.supportInbox.readTheRest, {});
}

export const setAllRead = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    await readAll(ctx);
    return null;
  },
});

export const readTheRest = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await readAll(ctx);
    return null;
  },
});

/**
 * Gives the mail stored before this screen its conversation and search words, and counts it as read. Run once after the
 * deploy: `npx convex run supportInbox:fillIn '{}' --prod`. It goes on by itself and changes no row twice.
 */
export const fillIn = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("supportEmails")
      .withIndex("by_thread", (q) => q.eq("thread", undefined))
      .take(BATCH);
    for (const m of rows) await ctx.db.patch(m._id, { ...inboxFields(m, m.createdAt), readAt: m.readAt ?? m.createdAt });
    if (rows.length === BATCH) await ctx.scheduler.runAfter(0, internal.supportInbox.fillIn, {});
    return rows.length;
  },
});
