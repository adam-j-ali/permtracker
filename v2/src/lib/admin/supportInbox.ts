/**
 * The mail screen inside /admin (components/admin/SupportInbox*.tsx): the shapes convex/supportInbox.ts answers with,
 * for the screen's parts. A conversation's key is an opaque string.
 */

export type Folder = "open" | "answered" | "held" | "all";

export interface ThreadRow {
  key: string;
  name: string | null;
  address: string;
  subject: string;
  snippet: string;
  at: number;
  count: number;
  unread: boolean;
  replied: boolean;
  held: boolean;
  attachments: number;
}

export interface Message {
  id: string;
  way: "in" | "out";
  name: string | null;
  address: string;
  to: string;
  cc: string[];
  at: number;
  subject: string;
  text: string;
  attachments: { name: string; size: number }[];
}
