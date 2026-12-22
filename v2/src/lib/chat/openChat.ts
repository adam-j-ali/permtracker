/**
 * Which chat is open, kept for one sign-in: a reload resumes it, and a new sign-in starts a fresh one. Older chats stay
 * in the history list either way. The sign-in is read from the auth token's subject ("user|session"), which changes
 * with every sign-in and not on a token refresh.
 */

const KEY = "perm.openChat";

export function signInOf(token: string | null): string | null {
  const payload = token?.split(".")[1];
  if (!payload) return null;
  try {
    const { sub } = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))) as { sub?: unknown };
    return typeof sub === "string" ? (sub.split("|")[1] ?? null) : null;
  } catch {
    return null;
  }
}

/** The chat open in this sign-in, or null: none was, or it was another sign-in's. */
export function readOpenChat(signIn: string): string | null {
  try {
    const stored = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { signIn?: unknown; chat?: unknown } | null;
    return stored?.signIn === signIn && typeof stored.chat === "string" ? stored.chat : null;
  } catch {
    return null;
  }
}

export function writeOpenChat(signIn: string, chat: string | null): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ signIn, chat }));
  } catch {
    // Storage blocked: the next load starts a fresh chat.
  }
}
