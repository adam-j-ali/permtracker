/**
 * The button in a code's email opens a second tab, which has the code but not the address it was sent to. A tab of this
 * site still waiting for that code in the same browser tells it, over a BroadcastChannel, which reaches this site's
 * pages alone. The address is never stored and never in a link. With no such tab (another device, or it was closed) the
 * second tab asks for the address.
 */
import type { CodeUse } from "@convex/lib/codeLink";
import { safeReturnPath } from "@/lib/auth/returnTo";
import { EMAIL_MAX } from "@convex/lib/emailShape";

const CHANNEL = "pt-code-tabs";
/** How long the second tab listens: a tab that is there answers in a few milliseconds. */
const LISTEN_MS = 3_000;

/** What the waiting tab says: the address, which page it is, and where it would have gone on to. */
export interface WaitingTab {
  email: string;
  page: "login" | "signup" | "reset";
  onward: string;
}

const open = (): BroadcastChannel | null => {
  try {
    return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
  } catch {
    return null;
  }
};

const isAsk = (data: unknown, use: CodeUse) => typeof data === "object" && data !== null && (data as { ask?: unknown }).ask === use;

function answerIn(data: unknown): WaitingTab | null {
  if (typeof data !== "object" || data === null) return null;
  const { email, page, onward } = data as Record<string, unknown>;
  if (typeof email !== "string" || !email || email.length > EMAIL_MAX) return null;
  if (page !== "login" && page !== "signup" && page !== "reset") return null;
  return { email, page, onward: safeReturnPath(typeof onward === "string" ? onward : null) ?? "/dashboard" };
}

/** The second tab's question. The first answer counts, and the returned function stops listening. */
export function askWaitingTab(use: CodeUse, onAnswer: (tab: WaitingTab) => void): () => void {
  const channel = open();
  if (!channel) return () => {};
  const stop = () => {
    clearTimeout(timer);
    channel.close();
  };
  const timer = setTimeout(stop, LISTEN_MS);
  channel.onmessage = ({ data }) => {
    const tab = answerIn(data);
    if (!tab) return;
    stop();
    onAnswer(tab);
  };
  channel.postMessage({ ask: use });
  return stop;
}

/** The waiting tab's side, for as long as it's on its code step. */
export function answerCodeTab(use: CodeUse, tell: () => WaitingTab, onAsked: () => void): () => void {
  const channel = open();
  if (!channel) return () => {};
  channel.onmessage = ({ data }) => {
    if (!isAsk(data, use)) return;
    onAsked();
    channel.postMessage(tell());
  };
  return () => channel.close();
}
