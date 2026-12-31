/**
 * The key in a recruitment record's share link (convex/recruitmentShares.ts): 32 random bytes, base64url, so 43
 * characters. Only its SHA-256 is stored, so the link can't be read back from the database or shown again; a
 * lost link is turned off and a new one made.
 *
 * Made in an action: queries and mutations deny cryptographic randomness. Pure otherwise, so the site can check a
 * link's shape the same way before asking Convex anything.
 */

import { toBase64Url } from "./bytes";

/** Where a share link opens, on the site. */
export const SHARE_RECRUITMENT_PATH = "/share/recruitment/";

export const SHARE_TOKEN_LENGTH = 43;
const SHARE_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** A new key. `randomBytes` is crypto.getRandomValues in production. */
export function newShareToken(randomBytes: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  return toBase64Url(randomBytes(32));
}

/** Whether text has the shape of a key. The length is checked first, so a long string costs nothing. */
export function isShareToken(text: string): boolean {
  return text.length === SHARE_TOKEN_LENGTH && SHARE_TOKEN_RE.test(text);
}

export const SHARE_TOKEN_HASH_RE = /^[0-9a-f]{64}$/;
