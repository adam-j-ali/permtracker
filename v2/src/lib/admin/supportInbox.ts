/**
 * The mail screen inside /admin (components/admin/SupportInbox*.tsx): the shapes convex/supportInbox.ts answers with,
 * for the screen's parts. A conversation's key is an opaque string.
 */

export type Folder = "open" | "answered" | "held" | "all" | "trash";

/** What the picked conversations can have done to them (convex/inboundFilter.ts `act`). */
export type MailAct = "release" | "delete" | "spam" | "restore" | "purge";

export interface ThreadRow {
  key: string;
  /** Its newest message's id. */
  newest: string;
  name: string | null;
  address: string;
  subject: string;
  snippet: string;
  at: number;
  count: number;
  unread: boolean;
  replied: boolean;
  held: boolean;
  deleted: boolean;
}

export interface Message {
  id: string;
  way: "in" | "out";
  name: string | null;
  address: string;
  to: string;
  cc: string[];
  bcc: string[];
  at: number;
  subject: string;
  text: string;
  /** Its Message-ID, once it was forwarded to the owner's inbox. */
  original: string | null;
}

/** The original in Gmail, found by its Message-ID: the files a message came with are there. */
export const inboxHref = (messageId: string): string => `https://mail.google.com/mail/#search/${encodeURIComponent(`rfc822msgid:${messageId}`)}`;

/** The addresses typed on a copy line, however they're parted. */
export const typedAddresses = (line: string): string[] => line.split(/[\s,;]+/).filter(Boolean);

/** Who else a reply goes to, after its first address. */
export const copiesInWords = (cc: string[], bcc: string[]): string =>
  `${cc.length ? `, copy to ${cc.join(", ")}` : ""}${bcc.length ? `, blind copy to ${bcc.join(", ")}` : ""}`;
