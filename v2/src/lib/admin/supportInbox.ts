import { makeFunctionReference } from "convex/server";

/**
 * The mail screen inside /admin (components/admin/SupportInbox*.tsx): the shapes convex/supportInbox.ts answers with,
 * and the names the screen calls it by.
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

export const supportInbox = {
  threads: makeFunctionReference<"query", { folder: Folder; q: string; cursor: string | null }, { rows: ThreadRow[]; next: string | null; unread: number }>("supportInbox:threads"),
  thread: makeFunctionReference<"query", { key: string }, { messages: Message[] } | null>("supportInbox:thread"),
  setRead: makeFunctionReference<"mutation", { keys: string[]; read: boolean }, null>("supportInbox:setRead"),
  setAllRead: makeFunctionReference<"mutation", Record<string, never>, null>("supportInbox:setAllRead"),
};
