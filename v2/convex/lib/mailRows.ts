/**
 * The small rows the admin mail screen lists (the mailRows table; convex/supportInbox.ts reads them): one a stored
 * support message, with its conversation, the words its search reads and whether anyone has opened it.
 *
 * Every change to a support message ends with `fileMail`, and every delete with `unfileMail`, in the same mutation, so a
 * row never says something its message doesn't. mailRows.test.ts reads the sources for one that doesn't.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

type Mail = Doc<"supportEmails">;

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
function kindOf(m: Mail): Doc<"mailRows">["kind"] {
  if (isMachineMail(m)) return "machine";
  if (m.status === "held") return "held";
  if (m.status === "archived") return "archived";
  return m.repliedAt === undefined ? "open" : "answered";
}

const firstId = (header: string | undefined): string | undefined => header?.match(/<[^<>\s]{3,300}>/)?.[0];

/** The message that started the conversation, as a message's own headers name it: the first of its References, else the one it answers, else itself. */
export const namedThread = (m: Pick<Mail, "messageId" | "inReplyTo" | "references">): string =>
  (firstId(m.references) ?? firstId(m.inReplyTo) ?? m.messageId).slice(0, 320);

const sameSender = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The conversation a new message is filed under. Its headers are the sender's own words, so it joins one only when the
 * mail already there came from the same address: a stranger who names someone else's message starts their own, and can't
 * stand as its newest sender. Held and machine mail joins nothing.
 */
async function threadFor(ctx: MutationCtx, m: Mail, kind: Doc<"mailRows">["kind"]): Promise<string> {
  const own = m.messageId.slice(0, 320);
  const named = namedThread(m);
  if (named === own || kind === "held" || kind === "machine") return own;
  const there = await ctx.db
    .query("mailRows")
    .withIndex("by_thread", (q) => q.eq("thread", named))
    .first();
  return !there || sameSender(there.address, m.fromEmail) ? named : own;
}

/** How much of a message's text the search reads. */
const FIND_TEXT = 1_500;
const SUBJECT_MAX = 300;

/** Writes the row of one stored message, or brings it up to date. `read`: count a message met for the first time as read. */
export async function fileMail(ctx: MutationCtx, id: Id<"supportEmails">, read = false): Promise<void> {
  const m = await ctx.db.get("supportEmails", id);
  if (!m) return;
  const kind = kindOf(m);
  const existing = await ctx.db
    .query("mailRows")
    .withIndex("by_mail", (q) => q.eq("mail", id))
    .unique();
  if (existing) {
    await ctx.db.patch("mailRows", existing._id, { kind, repliedAt: m.repliedAt, read: existing.read || kind === "answered" || kind === "archived" });
    return;
  }
  const subject = m.subject.slice(0, SUBJECT_MAX);
  await ctx.db.insert("mailRows", {
    mail: id,
    thread: await threadFor(ctx, m, kind),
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
  const row = await ctx.db
    .query("mailRows")
    .withIndex("by_mail", (q) => q.eq("mail", id))
    .unique();
  if (row) await ctx.db.delete("mailRows", row._id);
}
