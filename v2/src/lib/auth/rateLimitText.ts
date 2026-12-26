/**
 * What an auth form says when a sign-in, sign-up or reset is refused as "too
 * many". The server states how long to wait, and the form says so: "wait a
 * moment" would send people back within seconds to a refusal lasting an hour.
 */
import { AUTH_MAIL_REFUSED, AUTH_MAIL_SITE_BUSY, CODES_ASKED_OFTEN } from "@convex/lib/authMailGate";

/** Convex Auth's failed-attempt limit: 10 an hour per account, one back every 6 minutes. */
const FAILED_ATTEMPTS_TEXT =
  "Too many wrong passwords or codes for this account. Wait about 6 minutes and try again.";

/**
 * Production masks the library's failed-attempt limit as the same "Server Error" a wrong password gets, so from the
 * eleventh try even the right password reads as wrong. After this many refusals in a row the sign-in page says there's
 * a wait, for any address, so the words tell nobody whether it has an account.
 */
export const REFUSED_BEFORE_WAIT = 10;
export const REPEATED_REFUSALS_TEXT =
  "That's a lot of tries in a row, so even the right password may be refused for a few minutes. Wait about 6 minutes, or reset your password.";

/** How the site's server words a refusal by the per-email limit (src/lib/auth/authGate.ts). */
const EMAIL_LIMIT_PREFIX = "Too many sign-in attempts for this email address.";

export function emailLimitText(retryMs: number): string {
  const minutes = Math.max(1, Math.ceil(retryMs / 60_000));
  return `${EMAIL_LIMIT_PREFIX} Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

export function authRateLimitText(message: string): string {
  // Our own refusal already says how long to wait.
  const own = message.indexOf(EMAIL_LIMIT_PREFIX);
  if (own >= 0) return message.slice(own);
  for (const said of [AUTH_MAIL_REFUSED, AUTH_MAIL_SITE_BUSY, CODES_ASKED_OFTEN]) {
    if (message.includes(said)) return said;
  }
  if (/toomanyfailedattempts/i.test(message)) return FAILED_ATTEMPTS_TEXT;
  return "Too many attempts. Wait a minute and try again.";
}
