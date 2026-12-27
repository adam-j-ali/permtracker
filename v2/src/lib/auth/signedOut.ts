/**
 * Why someone was signed out: the words the sign-in page shows them, and a note for this browser's other tabs.
 *
 * The note names the session that ended. A tab that still holds that session (it had no connection when the time came,
 * so its cookies stayed) finishes the sign-out when it opens again, and a new sign-in is never mistaken for it.
 */

import { ACCOUNT_DELETION_DAYS, IDLE_SIGN_OUT_MINUTES } from "@/lib/auth/session";
import { browserStore, type KeyValueStore } from "@/lib/caseWatchMemory";

/** What this tab did: ran out of time, was asked to, or closed the account now or in the days people can change their mind. */
export type SignOutWhy = "idle" | "chosen" | "deleted" | "deletion";
/**
 * What the sign-in page was told, in `?out=`: those, or that the account's notifications stopped in this browser too, or
 * that another tab signed out, or that the session was over.
 */
export type SignedOutReason = SignOutWhy | "quiet" | "elsewhere" | "ended";

export const OUT_PARAM = "out";

const TEXT: Record<SignedOutReason, string> = {
  idle: `You were signed out after ${IDLE_SIGN_OUT_MINUTES} minutes without activity. Sign in to pick up where you left off.`,
  chosen: "You're signed out.",
  quiet: "You're signed out here, notifications included. Email alerts go on as before.",
  elsewhere: "You signed out in another tab. Sign in to come back to this page.",
  ended: "Your session ended. Sign in to go back to your page.",
  deletion: `Your account will be deleted in ${ACCOUNT_DELETION_DAYS} days. To keep it, sign in and cancel in Settings.`,
  deleted: "Your account is deleted.",
};

/** The reason in the sign-in page's address, or null. `expired=1` is what the error pages send. */
export function signedOutReason(search: string): SignedOutReason | null {
  const params = new URLSearchParams(search);
  const out = params.get(OUT_PARAM);
  if (out && Object.hasOwn(TEXT, out)) return out as SignedOutReason;
  return params.get("expired") === "1" ? "ended" : null;
}

export const signedOutText = (reason: SignedOutReason): string => TEXT[reason];

const NOTE_KEY = "pt:signed-out";

export interface SignOutNote {
  why: SignOutWhy;
  at: number;
  /** The session that ended, or null when the page held none. */
  session: string | null;
  /** How many times signing this session out was started. */
  tries: number;
}

export function leaveSignOutNote(note: SignOutNote, store: KeyValueStore | null = browserStore()): void {
  try {
    store?.setItem(NOTE_KEY, JSON.stringify(note));
  } catch {
    // Storage refused: the other tabs say "Your session ended".
  }
}

export function signOutNote(store: KeyValueStore | null = browserStore()): SignOutNote | null {
  try {
    const n = JSON.parse(store?.getItem(NOTE_KEY) ?? "null") as SignOutNote | null;
    return n && typeof n.at === "number" && Object.hasOwn(TEXT, n.why) ? n : null;
  } catch {
    return null;
  }
}

export function dropSignOutNote(store: KeyValueStore | null = browserStore()): void {
  try {
    store?.removeItem(NOTE_KEY);
  } catch {
    // Nothing was kept.
  }
}

/** What a tab that lost its session tells the sign-in page, from the note another tab left about that session. */
export function reasonForLostSession(session: string | null, note: SignOutNote | null): SignedOutReason {
  if (!note || !session || note.session !== session) return "ended";
  return note.why === "chosen" ? "elsewhere" : note.why;
}

/** The session a sign-in token belongs to: the second half of its subject ("user|session"). */
export function sessionOf(token: string | null): string | null {
  try {
    const body = (token ?? "").split(".")[1] ?? "";
    const { sub } = JSON.parse(atob(body.replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: unknown };
    return typeof sub === "string" ? (sub.split("|")[1] ?? null) : null;
  } catch {
    return null;
  }
}
