/**
 * Two counts for Google Analytics, so its channels can say which visits end in something: a new account, and an alert
 * asked for. Each is a name and nothing else. No case, email, name, account id, alert kind or page goes with it: Google
 * fills in the page's address and title by itself, so both are replaced here with the site's own.
 *
 * It sends only where Google Analytics already runs (src/components/analytics/GoogleAnalytics.tsx): never with analytics
 * off in the browser, never before a yes where the law asks first. A count made while it's still starting, or while the
 * question is on screen, waits in this page's memory; a "no" drops it.
 *
 * GA4_COUNTS_OPEN (src/lib/ga4.ts) turns it on; the Privacy Policy's Google Analytics paragraph names the two counts.
 */
import { analyticsOffHere } from "@/lib/analytics";
import { GA4_COUNTS_OPEN, GA4_ID } from "@/lib/ga4";

/** Google's own name for a new account, and ours for an alert. */
export type GoogleCount = "sign_up" | "alert_sign_up";

const waiting = new Set<GoogleCount>();

type GaWindow = Window & { gtag?: (...args: unknown[]) => void };

function send(name: GoogleCount): boolean {
  const gtag = (window as GaWindow).gtag;
  if (!gtag) return false;
  const site = `${window.location.origin}/`;
  gtag("event", name, { page_location: site, page_referrer: site, page_title: "PERM Tracker" });
  return true;
}

/** Count one, now or once Google Analytics has started. Never throws. */
export function countInGoogle(name: GoogleCount): void {
  try {
    if (!GA4_COUNTS_OPEN || !GA4_ID || analyticsOffHere()) return;
    if (!send(name)) waiting.add(name);
  } catch {
    // A count is never worth a broken form.
  }
}

/** Google Analytics has started: send what waited. */
export function sendWaitingCounts(): void {
  const names = [...waiting];
  waiting.clear();
  names.forEach(countInGoogle);
}

/** The visitor said no: what waited is never sent. */
export function dropWaitingCounts(): void {
  waiting.clear();
}

/** What a recorded sign-in answered (users.recordMyLogin): counted when it was the account's first. */
export function countNewAccount(answer: { newAccount: boolean } | null | undefined): void {
  if (answer?.newAccount) countInGoogle("sign_up");
}
