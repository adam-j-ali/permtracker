/**
 * The assistants' tokens: a code traded for them, a refresh token traded for new ones, handed back, and checked.
 *
 * The raw code and tokens are only ever seen by the actions here, which make new ones (actions can use
 * cryptographic randomness) and pass their SHA-256 to the mutations. Every mutation is internal, and none writes
 * unless it was handed the hash of something we issued.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, internalMutation, query, type MutationCtx } from "./_generated/server";
import { lockedByAdmin } from "./lib/accountLock";
import { randomBase62 } from "./lib/apiKeyFormat";
import { entitlementFor } from "./lib/apiPlans";
import { connectorOpen } from "./lib/connectorOpen";
import {
  ACCESS_MS,
  ACCESS_PREFIX,
  ACCESS_TOKEN_RE,
  APP_ID_LENGTH,
  CODE_RE,
  FAMILY_LENGTH,
  MAX_APPS,
  REFRESH_MS,
  REFRESH_PREFIX,
  REFRESH_TOKEN_RE,
  RESOURCE,
  SECRET_LENGTH,
  VERIFIER_RE,
  challengeOf,
  sameText,
  sha256Hex,
} from "./lib/connectorRules";

const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const random = (n: number) => randomBase62(n, randomBytes);
const familyOf = (refreshToken: string) => refreshToken.slice(REFRESH_PREFIX.length, REFRESH_PREFIX.length + FAMILY_LENGTH);

const issued = v.union(
  v.object({ ok: v.literal(true), access: v.string(), refresh: v.string(), expiresIn: v.number() }),
  v.object({ ok: v.literal(false), error: v.literal("invalid_grant") }),
);
type Issued = typeof issued.type;
const BAD: Issued = { ok: false, error: "invalid_grant" };

/** A new pair of tokens for the family, and the hashes of them. */
async function pair(family: string) {
  const access = `${ACCESS_PREFIX}${random(SECRET_LENGTH)}`;
  const refresh = `${REFRESH_PREFIX}${family}${random(SECRET_LENGTH)}`;
  return { access, refresh, hashes: { accessHash: await sha256Hex(access), refreshHash: await sha256Hex(refresh) } };
}

const answer = (p: { access: string; refresh: string }): Issued => ({ ok: true, access: p.access, refresh: p.refresh, expiresIn: ACCESS_MS / 1000 });

/** An account that may still be acted for. */
async function standing(ctx: MutationCtx, userId: Id<"users">): Promise<boolean> {
  const user = await ctx.db.get(userId);
  return !!user && !user.deletedAt && !(await lockedByAdmin(ctx, userId));
}

export const exchange = action({
  args: { code: v.string(), verifier: v.string(), clientId: v.string(), redirectUri: v.string(), resource: v.string() },
  returns: issued,
  handler: async (ctx, args): Promise<Issued> => {
    if (!connectorOpen() || !CODE_RE.test(args.code) || !VERIFIER_RE.test(args.verifier) || args.resource !== RESOURCE) return BAD;
    const family = random(FAMILY_LENGTH);
    const made = await pair(family);
    const ok: boolean = await ctx.runMutation(internal.connectorTokens.redeem, {
      codeHash: await sha256Hex(args.code),
      challenge: await challengeOf(args.verifier),
      clientId: args.clientId,
      redirectUri: args.redirectUri,
      appId: random(APP_ID_LENGTH),
      familyHash: await sha256Hex(family),
      ...made.hashes,
    });
    return ok ? answer(made) : BAD;
  },
});

export const redeem = internalMutation({
  args: {
    codeHash: v.string(),
    challenge: v.string(),
    clientId: v.string(),
    redirectUri: v.string(),
    appId: v.string(),
    familyHash: v.string(),
    accessHash: v.string(),
    refreshHash: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const code = await ctx.db
      .query("connectorCodes")
      .withIndex("by_hash", (q) => q.eq("codeHash", args.codeHash))
      .unique();
    if (!code) return false;
    // A code tried a second time was copied: what it made ends.
    if (code.usedAt !== undefined) {
      if (code.grantId && (await ctx.db.get(code.grantId))) await ctx.db.delete(code.grantId);
      return false;
    }
    const now = Date.now();
    // Spent by any try, so a copied code gets one guess at the rest.
    await ctx.db.patch(code._id, { usedAt: now });
    const fits =
      code.expiresAt > now &&
      code.clientId === args.clientId &&
      code.redirectUri === args.redirectUri &&
      sameText(code.challenge, args.challenge);
    if (!fits || !(await standing(ctx, code.userId))) return false;

    const held = await ctx.db
      .query("connectorGrants")
      .withIndex("by_user", (q) => q.eq("userId", code.userId))
      .collect();
    const oldest = held.sort((a, b) => a.createdAt - b.createdAt).slice(0, Math.max(0, held.length - (MAX_APPS - 1)));
    for (const g of oldest) await ctx.db.delete(g._id);
    const grantId = await ctx.db.insert("connectorGrants", {
      userId: code.userId,
      appId: args.appId,
      clientId: code.clientId,
      scope: code.scope,
      resource: code.resource,
      createdAt: now,
      familyHash: args.familyHash,
      accessHash: args.accessHash,
      accessExpiresAt: now + ACCESS_MS,
      refreshHash: args.refreshHash,
      refreshExpiresAt: now + REFRESH_MS,
    });
    await ctx.db.patch(code._id, { grantId });
    return true;
  },
});

export const refresh = action({
  args: { refreshToken: v.string(), clientId: v.string(), resource: v.string() },
  returns: issued,
  handler: async (ctx, args): Promise<Issued> => {
    if (!connectorOpen() || !REFRESH_TOKEN_RE.test(args.refreshToken) || args.resource !== RESOURCE) return BAD;
    const family = familyOf(args.refreshToken);
    const made = await pair(family);
    const ok: boolean = await ctx.runMutation(internal.connectorTokens.rotate, {
      familyHash: await sha256Hex(family),
      presentedHash: await sha256Hex(args.refreshToken),
      clientId: args.clientId,
      ...made.hashes,
    });
    return ok ? answer(made) : BAD;
  },
});

export const rotate = internalMutation({
  args: { familyHash: v.string(), presentedHash: v.string(), clientId: v.string(), accessHash: v.string(), refreshHash: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const grant = await ctx.db
      .query("connectorGrants")
      .withIndex("by_family", (q) => q.eq("familyHash", args.familyHash))
      .unique();
    if (!grant) return false;
    const now = Date.now();
    // Any token of this connection but the newest one has been used already: two holders, so nobody keeps it.
    if (!sameText(grant.refreshHash, args.presentedHash) || grant.refreshExpiresAt <= now) {
      await ctx.db.delete(grant._id);
      return false;
    }
    if (grant.clientId !== args.clientId || !(await standing(ctx, grant.userId))) return false;
    await ctx.db.patch(grant._id, {
      accessHash: args.accessHash,
      accessExpiresAt: now + ACCESS_MS,
      refreshHash: args.refreshHash,
      refreshExpiresAt: now + REFRESH_MS,
    });
    return true;
  },
});

/** RFC 7009: either token ends the whole connection. Answers nothing about whether there was one. */
export const revoke = action({
  args: { token: v.string(), clientId: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const access = ACCESS_TOKEN_RE.test(args.token);
    if (!access && !REFRESH_TOKEN_RE.test(args.token)) return null;
    await ctx.runMutation(internal.connectorTokens.end, {
      ...(access ? { accessHash: await sha256Hex(args.token) } : { familyHash: await sha256Hex(familyOf(args.token)) }),
      ...(args.clientId === undefined ? {} : { clientId: args.clientId }),
    });
    return null;
  },
});

export const end = internalMutation({
  args: { accessHash: v.optional(v.string()), familyHash: v.optional(v.string()), clientId: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { accessHash, familyHash } = args;
    const grant = accessHash
      ? await ctx.db.query("connectorGrants").withIndex("by_access", (q) => q.eq("accessHash", accessHash)).unique()
      : familyHash
        ? await ctx.db.query("connectorGrants").withIndex("by_family", (q) => q.eq("familyHash", familyHash)).unique()
        : null;
    if (!grant || (args.clientId !== undefined && grant.clientId !== args.clientId)) return null;
    await ctx.db.delete(grant._id);
    await ctx.scheduler.runAfter(0, internal.apiKeys.pushRevoke, { keyIds: [grant.appId] });
    return null;
  },
});

/**
 * The site's check of an access token, by hash, in the shape `apiKeys.verify` answers, so one cache and one set of
 * limits serve both (src/lib/api/auth.ts). The token's end is the site's clock to judge.
 */
export const verify = query({
  args: { tokenHash: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      keyId: v.string(),
      revoked: v.literal(false),
      account: v.string(),
      plan: v.union(v.literal("free"), v.literal("plus")),
      accountPlan: v.union(v.literal("free"), v.literal("plus")),
      paywall: v.boolean(),
      webhookWatches: v.number(),
      scopes: v.array(v.string()),
      sandbox: v.boolean(),
      expiresAt: v.number(),
      graceUntil: v.null(),
    }),
  ),
  handler: async (ctx, args) => {
    if (!connectorOpen() || !/^[0-9a-f]{64}$/.test(args.tokenHash)) return null;
    const grant = await ctx.db
      .query("connectorGrants")
      .withIndex("by_access", (q) => q.eq("accessHash", args.tokenHash))
      .unique();
    if (!grant || grant.resource !== RESOURCE) return null;
    const user = await ctx.db.get(grant.userId);
    if (!user || user.deletedAt || (await lockedByAdmin(ctx, grant.userId))) return null;
    const acct = await ctx.db
      .query("apiAccounts")
      .withIndex("by_user", (q) => q.eq("userId", grant.userId))
      .unique();
    if (!acct) return null;
    const ent = entitlementFor(acct);
    return {
      keyId: grant.appId,
      revoked: false as const,
      account: acct.account,
      plan: ent.plan.id,
      accountPlan: ent.accountPlan,
      paywall: ent.paywall,
      webhookWatches: ent.plan.webhookWatches,
      scopes: ["read", "live_lookup"],
      sandbox: false,
      expiresAt: grant.accessExpiresAt,
      graceUntil: null,
    };
  },
});
