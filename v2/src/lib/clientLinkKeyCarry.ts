/**
 * An invitation to a shared case carries its key after the `#` (/cases/shared/accept#pcl_..., convex/lib/clientCaseLinks.ts),
 * which no browser sends to a server. A visitor who isn't signed in is sent to sign in first and lands there with the
 * key still after the `#`. The sign-in pages move it into this tab's session storage and out of the address
 * (stashClientLinkKey), so no link built from the address carries it; the accept page takes it back after sign-in
 * (takeClientLinkKey). Return addresses leave it out too (src/lib/auth/returnTo.ts).
 */
const STORE = "pt-client-link-key";
const KEY_IN_HASH = /^#(pcl_[A-Za-z0-9]{40})$/;

/** A key after the `#` moves to the tab and leaves the address. True when one did. */
export function stashClientLinkKey(): boolean {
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

/** The key a sign-in page kept for this tab, once; null when there's none. */
export function takeClientLinkKey(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const key = window.sessionStorage.getItem(STORE);
    window.sessionStorage.removeItem(STORE);
    return key && /^pcl_[A-Za-z0-9]{40}$/.test(key) ? key : null;
  } catch {
    return null;
  }
}
