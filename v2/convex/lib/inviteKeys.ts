/**
 * The key inside an emailed invitation: a case shared with someone (lib/clientCaseLinks.ts) and a place on a firm's
 * team (lib/team.ts). Each kind has its own prefix, so a key is recognisable wherever it might leak into a page
 * address, and its own purpose in the stored hash, so one kind's key never opens the other's invitation.
 *
 * The key rides after the `#` of the invitation's page, which no browser sends to a server. Sign-in carries it in the
 * tab (src/lib/inviteKeyCarry.ts) and never in a return address (src/lib/auth/returnTo.ts); src/lib/analyticsRedact.ts
 * blanks it for PostHog, Sentry and the browser's error reports, and PostHog never starts on a page load whose address
 * carries one.
 *
 * @module
 */
export const CLIENT_LINK_KEY_PREFIX = "pcl_";
export const TEAM_KEY_PREFIX = "ptm_";
export type InviteKeyPrefix = typeof CLIENT_LINK_KEY_PREFIX | typeof TEAM_KEY_PREFIX;

/** The signed-in pages an invitation opens, its key after the `#`. */
export const CLIENT_ACCEPT_PATH = "/cases/shared/accept";
export const TEAM_ACCEPT_PATH = "/cases/team/accept";

/** Whether a page is one an invitation opens or leads to: the two above, and the shared case itself. */
export const isInvitationPage = (pathname: string): boolean => pathname === TEAM_ACCEPT_PATH || pathname.startsWith("/cases/shared/");

/** Random base62 characters after the prefix: about 238 bits. */
export const INVITE_KEY_BODY = 40;

/** Any kind's key, for a pattern: its prefix is the first group. */
export const INVITE_KEY_SOURCE = `(${CLIENT_LINK_KEY_PREFIX}|${TEAM_KEY_PREFIX})[A-Za-z0-9]{${INVITE_KEY_BODY}}`;
const WHOLE_KEY = new RegExp(`^${INVITE_KEY_SOURCE}$`);

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/**
 * A new key. `randomBytes` is crypto.getRandomValues in production, called in an action: queries and mutations have
 * no true randomness. A byte of 248 or more is skipped, so every character is equally likely.
 */
export function newInviteKey(prefix: InviteKeyPrefix, randomBytes: (n: number) => Uint8Array): string {
  let body = "";
  while (body.length < INVITE_KEY_BODY) {
    for (const b of randomBytes(INVITE_KEY_BODY * 2)) {
      if (b < 248) body += ALPHABET[b % 62];
      if (body.length === INVITE_KEY_BODY) break;
    }
  }
  return `${prefix}${body}`;
}

/** Whether text has the shape of a key of this kind. The length is checked first, so a long string costs nothing. */
export function isInviteKey(prefix: InviteKeyPrefix, text: string): boolean {
  return text.length === prefix.length + INVITE_KEY_BODY && text.startsWith(prefix) && WHOLE_KEY.test(text);
}

/**
 * What's stored for a key: the SHA-256 of `<purpose>:<key>`, lowercase hex. The purpose is part of the hashed text, so
 * a key or hash from any other table (an API key, a share link, a calendar address) never matches.
 */
export async function hashInviteKey(purpose: string, key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${purpose}:${key}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
