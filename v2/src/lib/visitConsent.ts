/**
 * The one answer to "may this browser keep analytics storage?" (PostHog and Google Analytics both ask it, so does the
 * record of how someone found the site). No for a browser sending Global Privacy Control or switched off (footer switch
 * or account). Otherwise the visitor's saved answer; with none, yes except where the law asks first (ga4.asksFirst,
 * an unknown country included), where nothing is stored until a yes.
 */
import { analyticsOffHere } from "@/lib/analytics";
import { asksFirst, GA4_CONSENT_KEY } from "@/lib/ga4";
import { VISIT_LINKS_ON } from "@/lib/visitLinks";

/** The answer to the one question about cookies, kept in the visitor's browser: "yes" or "no". */
export const COOKIES_CONSENT_KEY = "pt_cookies";

export type CookieAnswer = "yes" | "no";

function read(key: string): CookieAnswer | null {
  try {
    const value = window.localStorage.getItem(key);
    return value === "yes" || value === "no" ? value : null;
  } catch {
    return null;
  }
}

/**
 * The saved answer. With the switch on, the question covers both tools, so an earlier yes to Google Analytics alone
 * doesn't count for PostHog (they're asked once more); an earlier no still holds.
 */
export function cookieAnswer(linksOn: boolean = VISIT_LINKS_ON): CookieAnswer | null {
  if (!linksOn) return read(GA4_CONSENT_KEY);
  return read(COOKIES_CONSENT_KEY) ?? (read(GA4_CONSENT_KEY) === "no" ? "no" : null);
}

export function saveCookieAnswer(answer: CookieAnswer, linksOn: boolean = VISIT_LINKS_ON): void {
  try {
    window.localStorage.setItem(linksOn ? COOKIES_CONSENT_KEY : GA4_CONSENT_KEY, answer);
  } catch {
    // Storage refused: the answer holds for this page load only.
  }
}

/** "yes": keep it. "no": keep nothing. "ask": the law wants a yes first. */
export function visitConsent(country: string | null, linksOn: boolean = VISIT_LINKS_ON): CookieAnswer | "ask" {
  if (analyticsOffHere()) return "no";
  return cookieAnswer(linksOn) ?? (asksFirst(country) ? "ask" : "yes");
}
