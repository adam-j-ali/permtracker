/**
 * The fixed rules of the assistants' sign-in: the one issuer, resource and scope, the token shapes and their lives.
 * Plain module, no imports: Convex and the site both read it.
 */

export const ISSUER = "https://permtracker.app";
/** The only thing a token is ever for. */
export const RESOURCE = `${ISSUER}/mcp`;
export const SCOPE = "records:read";

export const CODE_MS = 60_000;
export const ACCESS_MS = 60 * 60_000;
export const REFRESH_MS = 60 * 24 * 60 * 60_000;
/** Apps one account may have connected; the oldest goes to make room. */
export const MAX_APPS = 20;

export const ACCESS_PREFIX = "pt_oat_";
export const REFRESH_PREFIX = "pt_ort_";
export const CODE_LENGTH = 43;
export const SECRET_LENGTH = 43;
/** A refresh token names its connection with these, so an old one that comes back can end it. */
export const FAMILY_LENGTH = 16;
/** A connection's public name in the usage counts, the length of a key's id. */
export const APP_ID_LENGTH = 8;

export const CODE_RE = /^[0-9A-Za-z]{43}$/;
export const ACCESS_TOKEN_RE = /^pt_oat_[0-9A-Za-z]{43}$/;
export const REFRESH_TOKEN_RE = /^pt_ort_[0-9A-Za-z]{59}$/;
/** RFC 7636: what a verifier may hold. */
export const VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;
/** An S256 challenge: 32 bytes, base64url. */
export const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export async function sha256Hex(text: string): Promise<string> {
  return Array.from(await sha256(text), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function challengeOf(verifier: string): Promise<string> {
  return btoa(String.fromCharCode(...(await sha256(verifier)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Equality that takes the same time wherever the two differ. */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
