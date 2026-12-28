/**
 * An emailed invitation carries its key after the `#` (/cases/shared/accept#pcl_..., /cases/team/accept#ptm_...,
 * convex/lib/inviteKeys.ts), which no browser sends to a server. A visitor who isn't signed in is sent to sign in first
 * and lands there with the key still after the `#`. The sign-in pages move it into this tab's session storage and out of
 * the address (stashInviteKey), so no link built from the address carries it; the invitation's page takes it back after
 * sign-in (takeInviteKey). Return addresses leave it out too (src/lib/auth/returnTo.ts).
 */
import { INVITE_KEY_SOURCE, isInviteKey, type InviteKeyPrefix } from "@convex/lib/inviteKeys";

const STORE = "pt-client-link-key";
// eslint-disable-next-line security/detect-non-literal-regexp -- the source is a constant in convex/lib/inviteKeys.ts, never a visitor's text
const KEY_IN_HASH = new RegExp(`^#(${INVITE_KEY_SOURCE})$`);

/** A key after the `#` moves to the tab and leaves the address. True when one did. */
export function stashInviteKey(): boolean {
  if (typeof window === "undefined") return false;
  const m = KEY_IN_HASH.exec(window.location.hash);
  if (!m) return false;
  try {
    window.sessionStorage.setItem(STORE, m[1]!);
  } catch {
    // Storage blocked: the key stays in the address, which no server reads.
    return false;
  }
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  return true;
}

/** The key of this kind a sign-in page kept for this tab, once; null when there's none. */
export function takeInviteKey(prefix: InviteKeyPrefix): string | null {
  if (typeof window === "undefined") return null;
  try {
    const key = window.sessionStorage.getItem(STORE);
    // Another kind's key stays for its own page.
    if (!key || !isInviteKey(prefix, key)) return null;
    window.sessionStorage.removeItem(STORE);
    return key;
  } catch {
    return null;
  }
}
