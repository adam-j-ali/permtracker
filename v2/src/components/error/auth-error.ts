/**
 * Auth & Deployment Error Detection
 *
 * Shared patterns for identifying recoverable errors across error boundaries.
 * - Auth errors: redirect to /login
 * - Stale deployment: reload to pick up new Server Action hashes
 */

import { IDLE_LIMIT_MS, idleTimeLeft } from "@/lib/auth/idleClock";

/** Errors that indicate session expiry, not real crashes */
export const AUTH_ERROR_PATTERN = /not authenticated|User profile not found|Unauthenticated|could not verify identity/i;

/** Check if an error message indicates an expired session */
export function isAuthError(message: string): boolean {
  return AUTH_ERROR_PATTERN.test(message);
}

/**
 * Check if user has been inactive long enough that an error is likely
 * caused by session expiry rather than a real crash.
 *
 * When a laptop sleeps, JS timers freeze. On wake, Convex reconnects and
 * queries may throw before the inactivity timeout handler runs. This
 * catches that race: once the idle clock (src/lib/auth/idleClock.ts) has run
 * out, treat the error as a session timeout and redirect gracefully.
 */
export function isLikelySessionTimeout(): boolean {
  try {
    const now = Date.now();
    // A sign-in is activity too. The clock is the previous session's until the app's first page starts it again, so a
    // page that failed on its first render after signing in read as hours idle and was sent back to sign-in.
    const signedIn = Number(localStorage.getItem(LAST_LOGIN_KEY)) || 0;
    return idleTimeLeft(now) <= 0 && now - signedIn >= IDLE_LIMIT_MS;
  } catch {
    return false;
  }
}

/** Where the sign-in pages and LoginTracker record the last sign-in. */
export const LAST_LOGIN_KEY = "perm_last_login_at";

/** Check if an error is from a stale deployment (Server Action hash mismatch) */
export function isStaleDeploymentError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return (
    msg.includes("Server Action") &&
    msg.includes("was not found on the server")
  );
}

/** Handle stale deployment by reloading. Returns true if handled. */
export function handleStaleDeployment(error: unknown): boolean {
  if (isStaleDeploymentError(error)) {
    window.location.reload();
    return true;
  }
  return false;
}
