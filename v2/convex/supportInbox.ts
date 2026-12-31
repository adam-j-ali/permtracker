/**
 * The mail screen inside the admin page: what people wrote to our addresses, by conversation, with our replies in place.
 *
 * SECURITY: requireAdmin on every function here; the rows carry people's addresses and words. A message is given as text
 * only: its HTML never leaves the database, so nothing a stranger wrote can run or load on the admin page.
 */
import { ConvexError, v, type Infer } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { action, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { requireAdmin } from "./lib/admin";
import { contactRowIdOf } from "./lib/contactMessageRef";
import { isPlausibleEmail } from "./lib/emailShape";
import { fileMail, ofThread } from "./lib/mailRows";
import { textOfHtml } from "./lib/replyQuote";
import { replyGreetingName } from "./lib/replyName";
import { SUPPORT_REPLY_MAX, SUPPORT_COPIES_MAX, GREETING_NAME_MAX, MAIL_PAGE_MAX } from "./lib/validation";

type Mail = Doc<"supportEmails">;
type Row = Doc<"mailRows">;

/** Conversations a page when the screen names no size, and the most rows one page may look through for them. */
const PAGE = 12;
const SCAN = 300;
/** A conversation's messages are shown newest first until this many characters of them are read. */
const THREAD_CHARS = 3_000_000;
/** The unread count stops here: the screen shows "99+". */
const UNREAD_MAX = 100;
/** The longest text given of one message. */
const TEXT_MAX = 60_000;

const folder = v.union(v.literal("open"), v.literal("answered"), v.literal("held"), v.literal("all"), v.literal("trash"));
type Folder = Infer<typeof folder>;

const threadRow = v.object({
  key: v.string(),
  /** Its newest message. */
  newest: v.string(),
  name: v.union(v.string(), v.null()),
  address: v.string(),
  subject: v.string(),
  snippet: v.string(),
  at: v.number(),
  count: v.number(),
  unread: v.boolean(),
  replied: v.boolean(),
  held: v.boolean(),
  deleted: v.boolean(),
});

const message = v.object({
  id: v.string(),
  way: v.union(v.literal("in"), v.literal("out")),
  name: v.union(v.string(), v.null()),
  address: v.string(),
  to: v.string(),
  cc: v.array(v.string()),
  bcc: v.array(v.string()),
  at: v.number(),
  subject: v.string(),
  text: v.string(),
  /** Its Message-ID, for a message that was forwarded to the owner's inbox: the original is there, with its files. */
  original: v.union(v.string(), v.null()),
});

/** A conversation is in a folder by its newest message, so one that comes back after our reply is open again. */
const inFolder = (newest: Row, which: Folder): boolean =>
  which === "all" ? newest.kind !== "held" && newest.kind !== "machine" && newest.kind !== "trash" : newest.kind === which;

const rowOf = (rows: Row[]) => {
  const newest = rows[0]!;
  return {
    key: newest.thread,
    newest: newest.mail as string,
    name: newest.name ?? null,
    address: newest.address,
    subject: newest.subject,
    snippet: newest.snippet,
    at: Math.max(newest.at, newest.repliedAt ?? 0),
    count: rows.length + rows.filter((r) => r.repliedAt !== undefined).length,
    unread: rows.some((r) => !r.read),
    replied: newest.repliedAt !== undefined,
    held: newest.kind === "held",
    deleted: newest.kind === "trash",
  };
};

/** One page of conversations, newest first, and how many messages nobody has opened. `cursor` is the last page's `next`. */
export const threads = query({
  args: { folder, q: v.string(), cursor: v.union(v.string(), v.null()), per: v.optional(v.number()) },
  returns: v.object({ rows: v.array(threadRow), next: v.union(v.string(), v.null()), unread: v.number() }),
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const unread = (
      await ctx.db
        .query("mailRows")
        .withIndex("by_read", (q) => q.eq("read", false))
        .take(UNREAD_MAX)
    ).length;
    const per = Math.min(Math.max(Math.floor(args.per ?? PAGE) || PAGE, 1), MAIL_PAGE_MAX);
    const words = args.q.trim().slice(0, 200);
    const seen = new Set<string>();
    const rows: ReturnType<typeof rowOf>[] = [];
    const add = async (row: Row) => {
      if (seen.has(row.thread)) return;
      seen.add(row.thread);
      const all = await ofThread(ctx, row.thread);
      // Listed where its newest message is: an older one met on a later page is the same conversation.
      if (!words && all[0]?._id !== row._id) return;
      if (inFolder(all[0]!, args.folder)) rows.push(rowOf(all));
    };

    if (words) {
      const found = await ctx.db
        .query("mailRows")
        .withSearchIndex("search_find", (q) => q.search("find", words))
        .take(per * 2);
      for (const row of found) await add(row);
      return { rows: rows.sort((a, b) => b.at - a.at).slice(0, per), next: null, unread };
    }

    const before = args.cursor === null ? Infinity : Number(args.cursor);
    if (Number.isNaN(before)) throw new Error("That page of mail can't be read: start from the first one.");
    let scanned = 0;
    let next: string | null = null;
    const which = args.folder;
    const rowsBefore =
      which === "all"
        ? ctx.db.query("mailRows").withIndex("by_at", (q) => q.lt("at", before))
        : ctx.db.query("mailRows").withIndex("by_kind", (q) => q.eq("kind", which).lt("at", before));
    for await (const row of rowsBefore.order("desc")) {
      await add(row);
      if (rows.length >= per || ++scanned >= SCAN) {
        next = String(row.at);
        break;
      }
    }
    return { rows, next, unread };
  },
});

const textOf = (mail: Mail): string =>
  (mail.bodyText?.trim() ? mail.bodyText : textOfHtml(mail.bodyHtml ?? "")).slice(0, TEXT_MAX).trim();

/** The mail Worker keeps a message's words and never its files, so one it forwarded is found again in the inbox by this. */
const originalOf = (m: Mail): string | null =>
  (m.status === "forwarded" || m.status === "replied") && !m.forwardFailed && contactRowIdOf(m.messageId) === null ? m.messageId.replace(/^<|>$/g, "") : null;

/** One conversation, oldest first, our replies among it. */
export const thread = query({
  args: { key: v.string() },
  returns: v.union(v.null(), v.object({ messages: v.array(message) })),
  handler: async (ctx, { key }) => {
    await requireAdmin(ctx);
    const rows = await ofThread(ctx, key);
    if (rows.length === 0) return null;
    const messages = [];
    let read = 0;
    for (const row of rows) {
      if (read > THREAD_CHARS) break;
      const m = await ctx.db.get("supportEmails", row.mail);
      if (!m) continue;
      read += (m.bodyHtml?.length ?? 0) + (m.bodyText?.length ?? 0);
      messages.push({ id: m._id as string, way: "in" as const, name: row.name ?? null, address: m.fromEmail, to: m.toEmail, cc: [], bcc: [], at: m.createdAt, subject: m.subject, text: textOf(m), original: originalOf(m) });
      if (m.replyBody)
        messages.push({ id: `${m._id}:reply`, way: "out" as const, name: null, address: m.toEmail, to: m.fromEmail, cc: m.replyCc ?? [], bcc: m.replyBcc ?? [], at: m.repliedAt ?? m.createdAt, subject: m.subject, text: m.replyBody, original: null });
    }
    return { messages: messages.sort((a, b) => a.at - b.at) };
  },
});

/** A copy line's addresses, each once. */
function copiesOf(addresses: string[] | undefined): string[] {
  const out = [...new Set((addresses ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean))];
  const bad = out.find((a) => !isPlausibleEmail(a));
  if (bad) throw new ConvexError(`${bad.slice(0, 100)} isn't an email address.`);
  if (out.length > SUPPORT_COPIES_MAX) throw new ConvexError(`A reply takes up to ${SUPPORT_COPIES_MAX} addresses on each copy line.`);
  return out;
}

/** The message a reply from the screen answers: the newest one of its conversation. Admin only, for the action below too. */
async function answering(ctx: QueryCtx, key: string) {
  await requireAdmin(ctx);
  const newest = (await ofThread(ctx, key))[0];
  const m = newest ? await ctx.db.get("supportEmails", newest.mail) : null;
  if (!newest || !m || newest.kind === "machine" || newest.kind === "held" || newest.kind === "trash") return null;
  return { id: m._id, to: m.fromEmail, name: replyGreetingName(m.fromName, m.fromEmail), answered: m.repliedAt !== undefined };
}

/** Who a reply would go to and the name it greets, to show around the words before they're sent. Null: nobody to answer. */
export const replyTo = query({
  args: { key: v.string() },
  returns: v.union(v.null(), v.object({ to: v.string(), name: v.string(), answered: v.boolean() })),
  handler: async (ctx, { key }) => {
    const found = await answering(ctx, key);
    return found && { to: found.to, name: found.name, answered: found.answered };
  },
});

export const answeringNow = internalQuery({
  args: { key: v.string() },
  returns: v.union(v.null(), v.object({ id: v.id("supportEmails"), to: v.string(), name: v.string(), answered: v.boolean() })),
  handler: async (ctx, { key }) => await answering(ctx, key),
});

/**
 * Sends the admin's reply to a conversation's newest message, by the same route as one sent by hand
 * (supportEmail.replyToEmail: the greeting, their message quoted under it, the sign-off, the day's count). `to` is the
 * address the screen showed: a message that arrived since from anyone else stops it. A message holds one reply, so a
 * second to the same one waits until they write again.
 */
export const reply = action({
  args: { key: v.string(), to: v.string(), name: v.string(), body: v.string(), cc: v.optional(v.array(v.string())), bcc: v.optional(v.array(v.string())) },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const found: { id: Mail["_id"]; to: string; answered: boolean } | null = await ctx.runQuery(internal.supportInbox.answeringNow, { key: args.key });
    if (!found || found.to !== args.to) throw new ConvexError("This conversation changed. Open it again before you reply.");
    if (found.answered) throw new ConvexError("This message already has its reply.");
    const body = args.body.trim();
    if (!body || body.length > SUPPORT_REPLY_MAX) throw new ConvexError(`A reply holds 1 to ${SUPPORT_REPLY_MAX.toLocaleString("en-US")} characters.`);
    const cc = copiesOf(args.cc);
    await ctx.runAction(internal.supportEmail.replyToEmail, {
      supportEmailId: found.id,
      replyBody: body,
      recipientName: args.name.trim().slice(0, GREETING_NAME_MAX) || undefined,
      cc,
      bcc: copiesOf(args.bcc).filter((a) => !cc.includes(a)),
    });
    return null;
  },
});

/** Marks conversations read, or the newest message of each new again. */
export const setRead = mutation({
  args: { keys: v.array(v.string()), read: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { keys, read }) => {
    await requireAdmin(ctx);
    for (const key of [...new Set(keys)].slice(0, MAIL_PAGE_MAX)) {
      const rows = await ofThread(ctx, key);
      for (const r of read ? rows.filter((x) => !x.read) : rows.slice(0, 1)) await ctx.db.patch("mailRows", r._id, { read });
    }
    return null;
  },
});

/** Rows marked in one go. */
const BATCH = 500;

async function readAll(ctx: MutationCtx): Promise<void> {
  const rows = await ctx.db
    .query("mailRows")
    .withIndex("by_read", (q) => q.eq("read", false))
    .take(BATCH);
  for (const r of rows) await ctx.db.patch("mailRows", r._id, { read: true });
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

/** Messages filed in one go: each is read whole, and one may hold 600,000 characters. */
const FILL_BATCH = 12;

/**
 * Files the mail stored before this screen, oldest first so each conversation starts where it did, counted as read. Run
 * once after the deploy: `npx convex run supportInbox:fillIn '{}' --prod`. It goes on by itself, and a second run
 * changes nothing.
 */
export const fillIn = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.number(),
  handler: async (ctx, { cursor }) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query("supportEmails")
      .withIndex("by_created_at")
      .paginate({ cursor: cursor ?? null, numItems: FILL_BATCH });
    for (const m of page) await fileMail(ctx, m._id, true);
    if (!isDone) await ctx.scheduler.runAfter(0, internal.supportInbox.fillIn, { cursor: continueCursor });
    return page.length;
  },
});
