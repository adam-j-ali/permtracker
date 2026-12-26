/**
 * Who's asking, asked again before something a stranger at an open computer mustn't do: move the account to another
 * email (convex/emailMove.ts) or delete it now (convex/deleteNow.ts). The account's password answers, or for an account
 * with none, a sign-in from the last 10 minutes.
 */
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { ActionCtx, QueryCtx } from "../_generated/server";
import { getAuthSessionId } from "./authUserId";
import { MS_PER_MINUTE } from "./time";

const FRESH_SIGN_IN_MS = 10 * MS_PER_MINUTE;

export interface Asking {
  email: string;
  hasPassword: boolean;
  /** Signed in lately enough to stand in for a password. */
  fresh: boolean;
}

export const passwordsOf = (ctx: Pick<QueryCtx, "db">, userId: Id<"users">) =>
  ctx.db
    .query("authAccounts")
    .withIndex("userIdAndProvider", (q) => q.eq("userId", userId).eq("provider", "password"))
    .collect();

/** A password that signs in: set, and its address proved. */
const works = (row: Doc<"authAccounts">) => Boolean(row.secret && row.emailVerified);

export const hasPassword = async (ctx: Pick<QueryCtx, "db">, userId: Id<"users">): Promise<boolean> =>
  (await passwordsOf(ctx, userId)).some(works);

export async function askingNow(ctx: QueryCtx, user: { _id: Id<"users">; email: string }): Promise<Asking> {
  const sessionId = await getAuthSessionId(ctx);
  const session = sessionId ? await ctx.db.get(sessionId) : null;
  return {
    email: user.email,
    hasPassword: await hasPassword(ctx, user._id),
    fresh: session !== null && Date.now() - session._creationTime < FRESH_SIGN_IN_MS,
  };
}

export interface Unproven {
  /** Where the page says it: at the password box, or beside a button that signs in again. */
  why: "password" | "signin";
  message: string;
}

/** Null once the person has proved it's them. Wrong passwords count against the account's sign-in tries. */
export async function refuseUnproven(ctx: Pick<ActionCtx, "runAction">, me: Asking, password: string | undefined): Promise<Unproven | null> {
  if (!me.hasPassword) return me.fresh ? null : { why: "signin", message: "Sign in with Google again first, so we know it's you." };
  if (!password) return { why: "password", message: "Enter your password." };
  const answer: "right" | "wrong" | "often" = await ctx.runAction(internal.auth.checkPassword, { email: me.email, password });
  if (answer === "right") return null;
  return { why: "password", message: answer === "often" ? "Too many wrong passwords. Wait an hour and try again." : "That isn't your password." };
}
