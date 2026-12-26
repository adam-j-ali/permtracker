/**
 * What the admin mail screen (convex/supportInbox.ts) keeps on a stored message: its conversation, the words the search
 * reads, and whether anyone still has to look at it. Written as the message is stored, so no list has to work it out.
 */
export interface ThreadedMail {
  fromEmail: string;
  fromName?: string;
  toEmail: string;
  subject: string;
  bodyText?: string;
  messageId: string;
  inReplyTo?: string;
  references?: string;
  notice?: boolean;
  held?: boolean;
}

/** Machine mail no list shows: DMARC reports and a service's notices. */
export const isMachineMail = (row: { notice?: boolean; toEmail: string }): boolean =>
  row.notice === true || row.toEmail.toLowerCase().startsWith("dmarc");

const firstId = (header: string | undefined): string | undefined => header?.match(/<[^<>\s]{3,300}>/)?.[0];

/**
 * The conversation a message belongs to: the first id its References header names (the mail that started it), else the
 * one it answers, else its own.
 */
export const threadOf = (m: Pick<ThreadedMail, "messageId" | "inReplyTo" | "references">): string =>
  (firstId(m.references) ?? firstId(m.inReplyTo) ?? m.messageId).slice(0, 320);

/** How much of a message's text the search reads. */
const FIND_TEXT = 2_000;

export function inboxFields(m: ThreadedMail, now: number): { thread: string; find: string; readAt?: number } {
  const find = [m.fromName, m.fromEmail, m.subject, m.bodyText?.slice(0, FIND_TEXT)].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  return { thread: threadOf(m), find, ...(isMachineMail(m) || m.held ? { readAt: now } : {}) };
}
