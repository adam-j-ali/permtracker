/**
 * How one person's ways of signing in share one account (convex/auth.ts): the address every flow reads, the password a
 * Google-only account adds through a reset, and the unproven password a verified Google sign-in takes off an account.
 *
 * @module
 */
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { getUserByEmail } from "./auth";
import { isPlausibleEmail } from "./emailShape";

/**
 * The address an account is filed under: trimmed and lowercased, as the users index, the password account's id and
 * every sign-in flow read it. Gmail's dots and a "+tag" stay as typed: each spelling is its own account, the way it is
 * at every other sign-in.
 */
export function accountAddress(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

/** Password accounts on one user, at most this many (one per address, and a user has one address). */
const PASSWORDS_READ = 10;

/**
 * Delete the password accounts added to an existing account that no emailed code ever proved, with their waiting codes.
 * Such a password signs in to nothing (every sign-in with it sends a code to the address first), and it may be a
 * stranger's, typed for an address they don't hold; a sign-in that proved the address removes it. A password that made
 * the account (its first way in) stays: it's how the account began (on Dec 9 2026 three people had made theirs that way
 * and added Google later), and it still opens nothing without the code. Returns how many went.
 */
export async function dropUnprovenPasswords(ctx: MutationCtx, userId: Id<"users">): Promise<number> {
  // Every way into the account, oldest first: the first one is how the account began.
  const all = await ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) => q.eq("userId", userId))
    .take(PASSWORDS_READ * 2);
  const first = all.reduce<(typeof all)[number] | undefined>((a, b) => (!a || b._creationTime < a._creationTime ? b : a), undefined);
  const rows = all.filter((r) => r.provider === "password");
  let n = 0;
  for (const row of rows) {
    if (row.emailVerified) continue;
    if (first && row._id === first._id) continue;
    const codes = await ctx.db
      .query("authVerificationCodes")
      .withIndex("accountId", (q) => q.eq("accountId", row._id))
      .take(10);
    for (const code of codes) await ctx.db.delete(code._id);
    await ctx.db.delete(row._id);
    n += 1;
  }
  return n;
}

/**
 * A password reset asked for an address whose account signs in only with Google: give the account a password account
 * with no password yet, so the reset's code goes to the address and finishing it sets the account's first password.
 * Nothing for an address with no account, one that already has a password account, or an account with no Google
 * sign-in. Returns whether one was made.
 */
export async function passwordForGoogleOnlyReset(ctx: MutationCtx, email: string): Promise<boolean> {
  const address = accountAddress(email);
  if (!isPlausibleEmail(address)) return false;
  const existing = await ctx.db
    .query("authAccounts")
    .withIndex("providerAndAccountId", (q) => q.eq("provider", "password").eq("providerAccountId", address))
    .unique();
  if (existing) return false;
  const user = await getUserByEmail(ctx, address);
  if (!user) return false;
  const google = await ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) => q.eq("userId", user._id).eq("provider", "google"))
    .first();
  if (!google) return false;
  await ctx.db.insert("authAccounts", { userId: user._id, provider: "password", providerAccountId: address });
  return true;
}
