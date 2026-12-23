/**
 * Password hashes. Convex Auth hashes and checks a password inside a mutation, which has a 1-second limit, and Lucia's
 * Scrypt (the library's default, pure JavaScript) ran past it from Dec 19 2026: every password sign-in failed. New hashes
 * are PBKDF2-HMAC-SHA-512 over Web Crypto (native, milliseconds). A sign-in to an account with an older Scrypt hash checks
 * it in Node (convex/legacyPassword.ts) and upgrades it first (convex/auth.ts upgradeLegacyPassword), so nobody has to
 * reset a password. The check here reads an older hash too, in 15 to 20 seconds: it's the way back if Node can't answer.
 */

import { Scrypt } from "lucia";

const PREFIX = "pbkdf2-sha512";
/** OWASP's floor for PBKDF2-HMAC-SHA-512. */
export const PBKDF2_ITERATIONS = 210_000;

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFKC")), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-512", salt, iterations }, key, 512);
  return new Uint8Array(bits);
}

/** Equal bytes, compared in constant time. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

/** A hash from before Dec 19 2026 (Lucia's Scrypt, "salt:key"), which only the slow check can read. */
export function isLegacyHash(stored: string): boolean {
  return !stored.startsWith(`${PREFIX}$`);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await derive(password, salt, PBKDF2_ITERATIONS);
  return `${PREFIX}$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(key)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (isLegacyHash(stored)) return new Scrypt().verify(stored, password);
  const [, rounds, saltText, keyText, ...rest] = stored.split("$");
  if (rest.length || !rounds || !saltText || !keyText) return false;
  const iterations = Number(rounds);
  if (!Number.isInteger(iterations) || iterations < 100_000 || iterations > 5_000_000) return false;
  let salt: Uint8Array<ArrayBuffer>;
  let key: Uint8Array;
  try {
    salt = fromBase64(saltText);
    key = fromBase64(keyText);
  } catch {
    return false;
  }
  return sameBytes(await derive(password, salt, iterations), key);
}
