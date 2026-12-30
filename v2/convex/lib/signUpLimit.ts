/**
 * The per-caller limit of every email sign-up, in one place.
 *
 * A signed-in account asking at its own proved address is counted by account: its request comes through the site's own
 * server (/api/follow), so an address would be the server's and everybody signed in would share one limit. Everyone
 * else is counted by the address they came from, where one is known. The global budgets are the sign-up's own.
 */
import type { MutationCtx } from "../_generated/server";
import { SUBSCRIBE_IP_LIMIT } from "./alertBudgets";
import { ownProvedAccount, type SignUpReply } from "./ownAddress";
import { checkAndRecordRateLimit } from "./rateLimit";
import { connectionThrottleReply, waitPhrase } from "./throttleReply";

/** The refusal to answer with, or null to go on. `action` names the kind's own counter; `email` is already lowercased. */
export async function overSignUpLimit(
  ctx: MutationCtx,
  action: string,
  a: { email: string; ip?: string; fromQueue?: boolean },
): Promise<SignUpReply | null> {
  // The confirmation queue's replay passed this on the first call.
  if (a.fromQueue) return null;
  const own = await ownProvedAccount(ctx, a.email);
  const ip = a.ip?.trim();
  // "unknown" is skipped: one bucket for every such caller would throttle them against each other.
  const who = own ? `account:${own}` : ip && ip !== "unknown" ? ip : null;
  if (!who) return null;
  const result = await checkAndRecordRateLimit(ctx, who, action, SUBSCRIBE_IP_LIMIT);
  if (result.allowed) return null;
  const message = own
    ? `That's a lot of requests from your account in a short time. Try again in ${waitPhrase(result.resetInMs)}.`
    : connectionThrottleReply(result.resetInMs);
  return { ok: false, throttled: true, message };
}
