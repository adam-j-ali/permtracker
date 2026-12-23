"use node";

/**
 * The older password check, run in Node. Lucia's Scrypt in JavaScript took 15 to 20 seconds in Convex's own runtime, so
 * the first sign-in after Dec 19 2026 looked frozen, and so did a mistyped password. Node's native scrypt does the same
 * work in well under a second. Only the sign-in action calls this (convex/auth.ts upgradeLegacyPassword). The settings
 * are Lucia's own (node_modules/lucia/dist/crypto.js).
 */

import { scrypt, timingSafeEqual } from "node:crypto";

import { v } from "convex/values";

import { internalAction } from "./_generated/server";

const KEY_BYTES = 64;
/** Lucia's settings use 32 MB, which is Node's default ceiling, so the ceiling is raised. */
const SETTINGS = { N: 16_384, r: 16, p: 1, maxmem: 64 * 1024 * 1024 };

/** Whether a password matches one of Lucia's Scrypt hashes, "salt:key". */
export async function matchesLegacyHash(password: string, stored: string): Promise<boolean> {
  const [salt, key, ...rest] = stored.split(":");
  if (rest.length || !salt || !key || !/^[0-9a-f]{128}$/.test(key)) return false;
  const derived = await new Promise<Buffer>((resolve, reject) => {
    // The salt is the hex text itself, as Lucia encodes it, never the bytes it spells.
    scrypt(password.normalize("NFKC"), salt, KEY_BYTES, SETTINGS, (error, out) => (error ? reject(error) : resolve(out)));
  });
  return timingSafeEqual(derived, Buffer.from(key, "hex"));
}

export const matches = internalAction({
  args: { password: v.string(), stored: v.string() },
  returns: v.boolean(),
  handler: async (_ctx, { password, stored }) => matchesLegacyHash(password, stored),
});
