/**
 * The shapes the extension's sign-in hands around, apart from the rest of convex/lib/extensionLink.ts so the site's
 * connect page and routes can read them without pulling the case rules into a browser bundle.
 */

/** A session token: this prefix, then 40 random letters and digits (about 238 bits). */
export const SESSION_TOKEN_PREFIX = "pt_ext_";
export const SESSION_TOKEN_BODY = 40;
export const SESSION_TOKEN_RE = /^pt_ext_[0-9A-Za-z]{40}$/;

/** A Chrome extension's id: 32 letters, a to p. */
export const EXTENSION_ID_RE = /^[a-p]{32}$/;

/** The address Chrome hands back to the extension that asked, and only to it. */
export function redirectFor(extensionId: string): string {
  return `https://${extensionId}.chromiumapp.org/connected`;
}
