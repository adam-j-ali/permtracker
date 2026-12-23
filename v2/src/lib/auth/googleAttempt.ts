/**
 * A Google sign-in that didn't finish (Google refused an unverified address, or the person cancelled) lands back on the
 * sign-in or sign-up page with no word from Convex Auth, whose callback redirects without an error. So the page marks
 * the attempt in this tab before leaving for Google, says so when the person comes back without being signed in, and a
 * signed-in page clears the mark. Kept in sessionStorage: this tab only, gone when it closes.
 */

const KEY = "pt-google-started";
/** An attempt older than this is a forgotten one, never this visit's. */
const RECENT_MS = 15 * 60 * 1000;

export function markGoogleStarted(now: number = Date.now()): void {
  try {
    window.sessionStorage.setItem(KEY, String(now));
  } catch {
    /* a browser that keeps nothing: no notice, as before */
  }
}

export function clearGoogleStarted(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* nothing kept */
  }
}

/** Whether a Google attempt from this tab came back unfinished; reading it clears it, so the notice shows once. */
export function googleDidNotFinish(now: number = Date.now()): boolean {
  try {
    const at = Number(window.sessionStorage.getItem(KEY));
    window.sessionStorage.removeItem(KEY);
    return Number.isFinite(at) && at > 0 && now - at >= 0 && now - at < RECENT_MS;
  } catch {
    return false;
  }
}

/**
 * Runs `onReturn` when a page left for Google is shown again as it was: the back button brings it from the browser's
 * memory with nothing mounted afresh, so its button would still be saying "Connecting...".
 */
export function onReturnFromGoogle(onReturn: () => void): () => void {
  const shown = (event: PageTransitionEvent) => {
    if (event.persisted) onReturn();
  };
  window.addEventListener("pageshow", shown);
  return () => window.removeEventListener("pageshow", shown);
}

export const GOOGLE_UNFINISHED_TEXT = "Google sign-in didn't finish. Try again, or use your email instead.";
