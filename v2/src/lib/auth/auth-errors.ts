/**
 * Auth-flow error-string classification.
 *
 * Single source of truth for the substring-matching rules used by the login,
 * signup, and reset-password clients to decide how to handle a thrown error
 * (network blip vs rate limit vs bad OTP/code vs expired). Each predicate
 * takes the raw error message and returns a boolean.
 *
 * Convex Auth and Cloudflare surface errors as opaque strings, so substring
 * matching is the only signal available client-side. Centralizing it here
 * keeps the three auth clients from drifting apart.
 */

import { ACCOUNT_LOCKED_TEXT } from "@convex/lib/suspension";

const NETWORK_RE = /network|offline|failed to fetch|load failed/i;
const RATE_LIMIT_RE = /toomanyfailedattempts|rate limit|too many/i;
const INVALID_CODE_RE = /invalid|incorrect|could not verify/i;
const EXPIRED_RE = /expired/i;
// The auth proxy answered with a page instead of JSON: a firewall challenge
// ("<!DOCTYPE"), a rate-limit reply ("Too Many Requests"), or Safari's
// wording for the same parse failure. Sentry 4A, 4D, 4G.
const BLOCKED_RE = /is not valid JSON|unexpected token|unexpected end of JSON|did not match the expected pattern/i;
// The front door's own answer when the site can't take the request that moment ('{"error":"busy"}' with a 503,
// @pt_busy_api in scripts/oracle/nginx/permtracker.conf). Unnamed, it read as a wrong password. Sentry 6M, 7E.
const BUSY_RE = /^(?:Error: )?busy$/i;
// Convex masks every error thrown inside a production function as
// "[Request ID: <hex>] Server Error". Convex Auth's own "Could not verify
// code" (signIn.js) arrives this way, so at a code step a masked error is a
// wrong or stale code far more often than a server fault. Sentry 2Q, 44.
const MASKED_SERVER_RE = /\[Request ID: [0-9a-f]+\] Server Error/i;
// The sign-up's one-time Turnstile pass was missing, used or expired
// (PASS_REFUSED in convex/lib/turnstilePass.ts, a ConvexError).
const SECURITY_CHECK_EXPIRED_RE = /security check expired/i;

/** True for transient connectivity failures (retry-friendly). */
export function isNetworkError(message: string): boolean {
  return NETWORK_RE.test(message);
}

/** True when the user/IP has been rate limited. */
export function isRateLimitError(message: string): boolean {
  return RATE_LIMIT_RE.test(message);
}

/** True when the server refused a sign-in because the admin locked the account (convex/lib/accountLock.ts). */
export function isAccountLockedError(message: string): boolean {
  return message.includes(ACCOUNT_LOCKED_TEXT);
}

/** True for a rejected OTP / reset code (wrong or unverifiable). */
export function isInvalidCodeError(message: string): boolean {
  return INVALID_CODE_RE.test(message);
}

/** True when a verification / reset code has expired. */
export function isExpiredError(message: string): boolean {
  return EXPIRED_RE.test(message);
}

/**
 * True when the auth request was answered by something other than the auth
 * proxy: a challenge or rate-limit page, so the reply wasn't JSON, or the front
 * door's "busy". Check it FIRST: "Too Many R..." also matches the rate-limit
 * pattern, and nothing about the person's password was tested.
 */
export function isBlockedResponseError(message: string): boolean {
  return BLOCKED_RE.test(message) || BUSY_RE.test(message);
}

/**
 * True when the server refused the address itself: convex/auth.ts's "Enter a valid email address" for a blank, missing
 * or malformed one (Nov 30 2026), and the older "invalid email" and "email format" wordings.
 */
export function isInvalidEmailError(message: string): boolean {
  return /invalid email|email format|valid email address/i.test(message);
}

/** The server's own sentence for a name it refused (convex/lib/nameValidation.ts), without Convex's wrapping, or null. */
export function nameRefusalText(message: string): string | null {
  return (
    /Names must be \d+ characters or fewer\.|Names can't contain (?:web links|emojis)\.|Your name contains (?:invalid characters|repeated content)\./.exec(
      message,
    )?.[0] ?? null
  );
}

/**
 * The server's own sentence for a code email that didn't leave (AUTH_MAIL_NOT_SENT in convex/lib/authMailGate.ts),
 * without Convex's wrapping, or null. Only a sign-in with the right password and a new account's sign-up get it, so it
 * tells a stranger nothing about an address. Check it before isMaskedServerError, which matches the wrapping.
 */
export function serverSentence(message: string): string | null {
  return /We couldn't send your code right now\. Please try again in a moment\./.exec(message)?.[0] ?? null;
}

/** True for Convex's production mask over a thrown server error. */
export function isMaskedServerError(message: string): boolean {
  return MASKED_SERVER_RE.test(message);
}

/**
 * Why a password sign-up was refused when it wasn't a network, rate-limit, security-check or field error:
 * "exists" for Convex Auth's plain "Account <email> already exists", "masked" for Convex's production mask, null
 * otherwise. Production hides the first behind the second, and hides every other server failure the same way, so the
 * two can't be told apart (Sentry 2Q). Both get SIGNUP_REFUSED_TEXT, which doesn't say whether the address has an
 * account: "This email already has an account" told anyone who typed an address that it did (Nov 4 2026). Check the
 * rate-limit and network errors first; their own words are more useful.
 */
export function signupRefusal(message: string): "exists" | "masked" | null {
  if (/already exists|duplicate/i.test(message)) return "exists";
  if (isMaskedServerError(message)) return "masked";
  return null;
}

/** The start of the refused sign-up's sentence; the page links "sign in" and "reset your password" after it. */
export const SIGNUP_REFUSED_TEXT = "We couldn't create that account. If you already have one,";

/** What to tell the person when something in front of the auth proxy answered. */
export function blockedResponseMessage(message: string): string {
  if (BUSY_RE.test(message)) return "The site is busy for a moment. Try again in about 15 seconds.";
  return /too many r/i.test(message)
    ? "Too many attempts from this network. Wait a minute and try again."
    : "Our security check stopped this request. Reload the page and try again. If it keeps happening, email support@permtracker.app.";
}

/** True when the server refused a sign-up for want of a live Turnstile pass. */
export function isSecurityCheckExpired(message: string): boolean {
  return SECURITY_CHECK_EXPIRED_RE.test(message);
}
