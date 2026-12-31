/**
 * The small rows the admin mail screen lists (the mailRows table; convex/supportInbox.ts reads them): one a stored
 * support message, with its conversation, the words its search reads and whether anyone has opened it.
 *
 * Every change to a support message ends with `fileMail`, and every delete with `unfileMail`, in the same mutation, so a
 * row never says something its message doesn't. mailRows.test.ts reads the sources for one that doesn't.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

type Mail = Doc<"supportEmails">;
type Row = Doc<"mailRows">;

/** Machine mail no list shows: DMARC reports and a service's notices. */
export const isMachineMail = (row: Pick<Mail, "notice" | "toEmail">): boolean =>
  row.notice === true || row.toEmail.toLowerCase().startsWith("dmarc");

/** How much of a message the preview reads: its 280 characters come from the start, so the rest is never needed. */
const PREVIEW_READ_MAX = 4_000;

/**
 * The admin page's preview of a message. A stranger writes the body (up to 300,000 characters stored), and the tag
 * regex is quadratic on unclosed brackets, so the body is cut before any regex reads it.
 */
export function emailPreview(row: Pick<Mail, "bodyText" | "bodyHtml">): string {
  const words = row.bodyText
    ? row.bodyText.slice(0, PREVIEW_READ_MAX)
    : (row.bodyHtml ?? "").slice(0, PREVIEW_READ_MAX).replace(/<[^>]+>/g, " ");
  return words.replace(/\s+/g, " ").trim().slice(0, 280);
}

/** Where the screen lists a message. */
function kindOf(m: Mail): Row["kind"] {
  if (isMachineMail(m)) return "machine";
  if (m.status === "held") return "held";
  if (m.status === "archived") return "archived";
  return m.repliedAt === undefined ? "open" : "answered";
}

const firstId = (header: string | undefined): string | undefined => header?.match(/<[^<>\s]{3,300}>/)?.[0];

/** The message that started the conversation, as a message's own headers name it: the first of its References, else the one it answers, else itself. */
export const namedThread = (m: Pick<Mail, "messageId" | "inReplyTo" | "references">): string =>
  (firstId(m.references) ?? firstId(m.inReplyTo) ?? m.messageId).slice(0, 320);

/**
 * The conversation a message is filed under: the mail it says it started from, and the address it came from. The headers
 * are the sender's own words, so the address is part of the key: a stranger who names someone else's message, or takes
 * its id, starts their own conversation and never stands in that person's. Held and machine mail is each its own, so
 * mail held under a person's address can't move their conversation out of sight.
 */
function threadFor(m: Mail, kind: Row["kind"]): string {
  const key = `${namedThread(m)}|${m.fromEmail.trim().toLowerCase().slice(0, 320)}`;
  return kind === "held" || kind === "machine" ? `${key}|${m._id}` : key;
}

/** Messages of one conversation read for the screen, the newest ones. */
const THREAD_MAX = 60;

/** A conversation's rows, newest first. */
export const ofThread = (ctx: QueryCtx, key: string): Promise<Row[]> =>
  ctx.db
    .query("mailRows")
    .withIndex("by_thread", (q) => q.eq("thread", key))
    .order("desc")
    .take(THREAD_MAX);

const rowOfMail = (ctx: QueryCtx, id: Id<"supportEmails">): Promise<Row | null> =>
  ctx.db
    .query("mailRows")
    .withIndex("by_mail", (q) => q.eq("mail", id))
    .unique();

/** Whether a message was deleted on the screen and is still here. */
export const isInTrash = async (ctx: QueryCtx, id: Id<"supportEmails">): Promise<boolean> => (await rowOfMail(ctx, id))?.kind === "trash";

/** How much of a message's text the search reads. */
const FIND_TEXT = 1_500;
const SUBJECT_MAX = 300;

/** Writes the row of one stored message, or brings it up to date (a deleted one stays deleted). `read`: count a message met for the first time as read. */
export async function fileMail(ctx: MutationCtx, id: Id<"supportEmails">, read = false): Promise<void> {
  const m = await ctx.db.get("supportEmails", id);
  if (!m) return;
  const kind = kindOf(m);
  const existing = await rowOfMail(ctx, id);
  if (existing) {
    await ctx.db.patch("mailRows", existing._id, { kind: existing.kind === "trash" ? "trash" : kind, repliedAt: m.repliedAt, read: existing.read || kind === "answered" || kind === "archived" });
    return;
  }
  const subject = m.subject.slice(0, SUBJECT_MAX);
  await ctx.db.insert("mailRows", {
    mail: id,
    thread: threadFor(m, kind),
    kind,
    ...(m.fromName?.trim() ? { name: m.fromName.trim().slice(0, 200) } : {}),
    address: m.fromEmail.slice(0, 320),
    subject,
    snippet: emailPreview(m),
    find: [m.fromName?.slice(0, 200), m.fromEmail.slice(0, 320), subject, m.bodyText?.slice(0, FIND_TEXT)].filter(Boolean).join(" ").replace(/\s+/g, " ").trim(),
    at: m.createdAt,
    ...(m.repliedAt === undefined ? {} : { repliedAt: m.repliedAt }),
    read: read || kind !== "open",
  });
}

/** Deletes a message's row, beside the message itself. */
export async function unfileMail(ctx: MutationCtx, id: Id<"supportEmails">): Promise<void> {
  const row = await rowOfMail(ctx, id);
  if (row) await ctx.db.delete("mailRows", row._id);
}

/** Puts a conversation's messages in Deleted, read: nothing is erased, and `restoreRows` undoes it. */
export async function trashRows(ctx: MutationCtx, rows: Row[]): Promise<void> {
  for (const r of rows) if (r.kind !== "machine" && r.kind !== "trash") await ctx.db.patch("mailRows", r._id, { kind: "trash", read: true });
}

/** Lists deleted messages again where their own state says: held, answered, or open. */
export async function restoreRows(ctx: MutationCtx, rows: Row[]): Promise<void> {
  for (const r of rows) {
    if (r.kind !== "trash") continue;
    await ctx.db.patch("mailRows", r._id, { kind: "open", senderWas: undefined });
    await fileMail(ctx, r.mail);
  }
}
