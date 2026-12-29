/**
 * Connected apps: the yes on /connect-app, the list in Settings, Remove, and the nightly prune. The tokens are in
 * convex/connectorTokens.ts; which apps may ask, in lib/connectorClients.ts.
 *
 * OFF until `CONNECTOR_SIGN_IN_OPEN` is set: its Privacy Policy sentence has to be live first.
 */
import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import { action, internalMutation, mutation, query } from "./_generated/server";
import { lockedByAdmin, openIdentity, signedInNow } from "./lib/accountLock";
import { randomBase62 } from "./lib/apiKeyFormat";
import { extractUserIdFromAction, getCurrentUserIdOrNull, isEmailVerified } from "./lib/auth";
import { allowedRedirect, clientName } from "./lib/connectorClients";
import { connectorOpen } from "./lib/connectorOpen";
import { answerUrl } from "./lib/connectorRequest";
import { CHALLENGE_RE, CODE_LENGTH, CODE_MS, RESOURCE, SCOPE, sha256Hex } from "./lib/connectorRules";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { MS_PER_DAY, MS_PER_HOUR } from "./lib/time";

const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const PER_HOUR = { limit: 30, windowMs: MS_PER_HOUR };
const PRUNE_BATCH = 500;

export const open = query({
  args: {},
  returns: v.boolean(),
  handler: async () => connectorOpen(),
});

const approved = v.union(v.object({ ok: v.literal(true), redirect: v.string() }), v.object({ ok: v.literal(false), message: v.string() }));
type Approved = typeof approved.type;

const SIGN_IN = "Sign in to connect this app.";

/** The person pressed Allow: a code, good for one minute and one exchange, sent back to the app's own address. */
export const approve = action({
  args: { clientId: v.string(), redirectUri: v.string(), challenge: v.string(), state: v.union(v.string(), v.null()) },
  returns: approved,
  handler: async (ctx, args): Promise<Approved> => {
    const identity = await openIdentity(ctx);
    if (!identity) return { ok: false, message: SIGN_IN };
    if (!connectorOpen() || !allowedRedirect(args.clientId, args.redirectUri) || !CHALLENGE_RE.test(args.challenge)) {
      return { ok: false, message: "This app can't be connected. Start again from the app." };
    }
    const code = randomBase62(CODE_LENGTH, randomBytes);
    const saved: { ok: true } | { ok: false; message: string } = await ctx.runMutation(internal.connectorApps.insertCode, {
      userId: extractUserIdFromAction(identity.subject),
      codeHash: await sha256Hex(code),
      clientId: args.clientId,
      redirectUri: args.redirectUri,
      challenge: args.challenge,
      // Used only when the account has no API account yet.
      newAccount: `acct_${randomBase62(20, randomBytes)}`,
    });
    if (!saved.ok) return saved;
    return { ok: true, redirect: answerUrl(args.redirectUri, { code }, args.state) };
  },
});

export const insertCode = internalMutation({
  args: {
    userId: v.id("users"),
    codeHash: v.string(),
    clientId: v.string(),
    redirectUri: v.string(),
    challenge: v.string(),
    newAccount: v.string(),
  },
  returns: v.union(v.object({ ok: v.literal(true) }), v.object({ ok: v.literal(false), message: v.string() })),
  handler: async (ctx, args) => {
    if ((await signedInNow(ctx)) !== args.userId) return { ok: false as const, message: SIGN_IN };
    const user = await ctx.db.get(args.userId);
    if (!user || user.deletedAt || (await lockedByAdmin(ctx, args.userId))) {
      return { ok: false as const, message: "This account can't connect apps." };
    }
    if (!(await isEmailVerified(ctx, args.userId))) {
      return { ok: false as const, message: "Confirm your email address first: sign out and back in with the code we send." };
    }
    const allowed = await checkAndRecordRateLimit(ctx, `account:${args.userId}`, "connectorConsent", PER_HOUR);
    if (!allowed.allowed) return { ok: false as const, message: "That's a lot of connections at once. Try again in an hour." };

    const acct = await ctx.db
      .query("apiAccounts")
      .withIndex("by_user", (q) => q.eq("userId", args.userId))
      .unique();
    if (!acct) await ctx.db.insert("apiAccounts", { userId: args.userId, account: args.newAccount, plan: "free", createdAt: Date.now() });
    await ctx.db.insert("connectorCodes", {
      userId: args.userId,
      codeHash: args.codeHash,
      clientId: args.clientId,
      redirectUri: args.redirectUri,
      challenge: args.challenge,
      scope: SCOPE,
      resource: RESOURCE,
      expiresAt: Date.now() + CODE_MS,
    });
    return { ok: true as const };
  },
});

/** The signed-in person's connected apps, newest first. */
export const mine = query({
  args: {},
  returns: v.union(
    v.null(),
    v.array(v.object({ id: v.id("connectorGrants"), appId: v.string(), name: v.string(), createdAt: v.number() })),
  ),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    const rows = await ctx.db
      .query("connectorGrants")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((g) => ({ id: g._id, appId: g.appId, name: clientName(g.clientId) ?? "An app", createdAt: g.createdAt }));
  },
});

export const remove = mutation({
  args: { id: v.id("connectorGrants") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) throw new ConvexError("Sign in to remove an app.");
    const grant = await ctx.db.get(args.id);
    if (!grant || grant.userId !== userId) throw new ConvexError("That app isn't connected to your account.");
    await ctx.db.delete(grant._id);
    // The site drops its minute's copy at once.
    await ctx.scheduler.runAfter(0, internal.apiKeys.pushRevoke, { keyIds: [grant.appId] });
    return null;
  },
});

/** Nightly: connections unused past their life, and codes a day old (kept that long so a second use is still caught). */
export const prune = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    const grants = await ctx.db
      .query("connectorGrants")
      .withIndex("by_refresh_expiry", (q) => q.lt("refreshExpiresAt", now))
      .take(PRUNE_BATCH);
    const codes = await ctx.db
      .query("connectorCodes")
      .withIndex("by_expiry", (q) => q.lt("expiresAt", now - MS_PER_DAY))
      .take(PRUNE_BATCH);
    for (const row of [...grants, ...codes]) await ctx.db.delete(row._id);
    if (grants.length === PRUNE_BATCH || codes.length === PRUNE_BATCH) {
      await ctx.scheduler.runAfter(0, internal.connectorApps.prune, {});
    }
    return null;
  },
});
