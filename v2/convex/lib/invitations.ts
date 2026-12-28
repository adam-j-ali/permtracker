/**
 * What every emailed invitation to an account checks in the database, whatever it invites to: the charges a send makes
 * before it goes (convex/clientCaseLinks.ts, convex/team.ts), and whether the signed-in person is who it was sent to.
 *
 * @module
 */
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { admitConfirmation, confirmationWouldWait } from "../confirmationQueue";
import { noteRefusal, type BudgetName } from "./alertBudgets";
import { isEmailBlocked } from "./emailBlocklist";
import { checkAndRecordRateLimit } from "./rateLimit";

/** Why a send was refused: the account's day is spent, the day's pool is full, or the address is one we won't email. */
export type InviteRefusal = "day" | "pool" | "blocked";

/**
 * The charges every send makes, in order: the account's day, then the pool (read first, charged last). Null when it may
 * go. Every try is charged to the account's day, whatever the address, so the blocklist can't be read by trying
 * addresses: a returned refusal still commits that charge. A full pool answers before the address is looked at, so it
 * answers every address alike; it's counted for the admin panel and nothing is queued.
 */
export async function chargeInvite(
  ctx: MutationCtx,
  o: {
    userId: Id<"users">;
    email: string;
    /** The per-account cap: its key in the rate-limit table, and its size. */
    action: string;
    perAccount: { limit: number; windowMs: number };
    pool: BudgetName;
  },
): Promise<InviteRefusal | null> {
  const day = await checkAndRecordRateLimit(ctx, o.userId, o.action, o.perAccount);
  if (!day.allowed) return "day";
  const full = async (): Promise<InviteRefusal> => {
    await noteRefusal(ctx, o.pool);
    return "pool";
  };
  if (await confirmationWouldWait(ctx, o.pool)) return await full();
  if (isEmailBlocked(o.email)) return "blocked";
  return (await admitConfirmation(ctx, o.pool)).allowed ? null : await full();
}

/**
 * One inbox, strictly, for deciding who may take an invitation: trimmed and lowercased, and only on Gmail its dots and
 * a "+tag" dropped (Gmail delivers those to one inbox). Elsewhere a "+tag" or a dot can be another person's mailbox, so
 * nothing more is folded: canonicalAddress folds a "+tag" on every domain, which is the safe side for a refusal list
 * and the unsafe side for handing over a case.
 */
export function strictInbox(email: string): string {
  const lower = email.trim().toLowerCase();
  const at = lower.lastIndexOf("@");
  if (at < 0) return lower;
  const domain = lower.slice(at + 1);
  if (domain !== "gmail.com" && domain !== "googlemail.com") return lower;
  let local = lower.slice(0, at);
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  return `${local.replace(/\./g, "") || local}@gmail.com`;
}

/** The addresses a sign-in confirmed for an account: a password sign-in's confirmed address, and for a Google sign-in
 * the account's address, which Google confirms. Never the profile's address alone. */
async function confirmedAddresses(ctx: QueryCtx, userId: Id<"users">): Promise<string[]> {
  const user = await ctx.db.get("users", userId);
  const out: string[] = [];
  for await (const a of ctx.db.query("authAccounts").withIndex("userIdAndProvider", (q) => q.eq("userId", userId))) {
    if (a.provider === "password" && typeof a.emailVerified === "string" && a.emailVerified) out.push(a.emailVerified);
    if (a.provider === "google" && user?.email) out.push(user.email);
  }
  return out;
}

/**
 * Whether an invitation went to this account: the invited address is one a sign-in confirmed for it. A forwarded or
 * leaked link otherwise hands what it opens to whoever presses it first.
 */
export async function wasSentTo(ctx: QueryCtx, userId: Id<"users">, invitedEmail: string | undefined): Promise<boolean> {
  if (!invitedEmail) return false;
  const invited = strictInbox(invitedEmail);
  return (await confirmedAddresses(ctx, userId)).some((a) => strictInbox(a) === invited);
}
