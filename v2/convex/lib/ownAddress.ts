/**
 * The one rule about an address that's already proved: the account asking is signed in, the address it asks for is its
 * own, and sign-in proved it (a code for a password account, Google for a Google one). Such a request starts at once.
 * Any other address takes the confirmation email, so nobody can sign a stranger up.
 *
 * Every sign-up mutation asks here, so no form has a rule of its own. A call made for a signed-in account carries its
 * identity; the browser extension, connected by somebody signed in, names it. An API key isn't a signed-in person: its
 * follows take the confirmation email, as the API's documents say.
 */
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { signedInNow } from "./accountLock";
import { isEmailVerified } from "./auth";
import { stageNewsFor, stageNewsletterFor } from "./newsConsent";
import { OWN_ADDRESS_STARTS_AT_ONCE } from "./ownAddressSwitch";

/** The account's proved address, lowercased, or null: none, deleted, or never proved. */
export async function provedAddressOf(ctx: QueryCtx, userId: Id<"users">): Promise<string | null> {
  const user = await ctx.db.get(userId);
  const email = user?.email?.trim().toLowerCase();
  if (!user || user.deletedAt || !email) return null;
  return (await isEmailVerified(ctx, userId)) ? email : null;
}

/** The account that asks for `email` (already lowercased) at its own proved address, or null. */
export async function ownProvedAccount(
  ctx: MutationCtx,
  email: string,
  accountUserId?: Id<"users">,
): Promise<Id<"users"> | null> {
  if (!OWN_ADDRESS_STARTS_AT_ONCE) return null;
  const userId = accountUserId ?? (await signedInNow(ctx));
  return userId && (await provedAddressOf(ctx, userId)) === email ? userId : null;
}

/** What a sign-up mutation answers: the form's words, and which of the fates it met. */
export interface SignUpReply {
  ok: boolean;
  message: string;
  throttled?: boolean;
  queued?: boolean;
  /** It started at once, so no email was sent. */
  started?: boolean;
}

/** The reply a request that started at once gets. */
export const startedReply = (message: string): SignUpReply => ({ ok: true, message, started: true });

/**
 * The ticked extras of a form that started at once. Only what was ticked now is switched on: a choice left waiting by
 * an earlier form is never turned on by this one.
 */
export async function startTicked(
  ctx: MutationCtx,
  email: string,
  ticked: { news?: boolean; newsletter?: boolean },
  source: string | undefined,
): Promise<void> {
  if (ticked.news === true) {
    await stageNewsFor(ctx, email, source);
    await ctx.runMutation(internal.emailPrefs.confirmNewsForEmail, { email });
  }
  if (ticked.newsletter === true) {
    await stageNewsletterFor(ctx, email, source);
    await ctx.runMutation(internal.emailPrefs.confirmNewsletterForEmail, { email });
  }
}
