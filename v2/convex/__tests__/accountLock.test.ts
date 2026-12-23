/**
 * An account the admin locked by hand opens by no way of signing in, Google included, and its open sessions end; lifting
 * the lock lets the person back in. The hour's lock after wrong passwords leaves Google and the open sessions alone.
 * Convex Auth's own store runs each sign-in, as in production.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { getCurrentUserId } from "../lib/auth";
import { buildDefaultProfile } from "../lib/userDefaults";
import { ACCOUNT_LOCKED_TEXT, setSuspension } from "../lib/suspension";

const ADMIN = "admin@lock-test.com";
const PERSON = "person@example.com";
beforeAll(() => vi.stubEnv("ADMIN_EMAIL", ADMIN));
afterAll(() => vi.unstubAllEnvs());

type T = ReturnType<typeof createTestContext>;

async function seed() {
  const t = createTestContext();
  const { admin, user } = await t.run(async (ctx) => {
    const admin = await ctx.db.insert("users", { email: ADMIN });
    const user = await ctx.db.insert("users", { email: PERSON });
    await ctx.db.insert("userProfiles", buildDefaultProfile(user));
    return { admin, user };
  });
  const asAdmin = t.withIdentity({ subject: admin, email: ADMIN });
  return { t, admin, user, asAdmin, lock: (extra: { reason?: string; days?: number } = {}) => asAdmin.mutation(api.adminSecurity.adminSuspendByEmail, { email: PERSON, reason: "spam", ...extra }) };
}

/** Google's answer recorded, then its code traded for a session, as the callback and the proxy do. */
async function google(t: T) {
  const signature = `sig-${Math.random()}`;
  const verifier = await t.run((ctx) => ctx.db.insert("authVerifiers", { signature }));
  const code = (await t.mutation(internal.auth.store, {
    args: { type: "userOAuth", provider: "google", providerAccountId: "g-1", profile: { email: PERSON, emailVerified: true }, signature },
  })) as string;
  const trade = () =>
    t.mutation(internal.auth.store, {
      args: { type: "verifyCodeAndSignIn", params: { code }, verifier, generateTokens: false, allowExtraProviders: true },
    }) as Promise<{ userId: Id<"users">; sessionId: Id<"authSessions"> } | null>;
  return { code, verifier, trade };
}

const session = (t: T, userId: Id<"users">) =>
  t.mutation(internal.auth.store, { args: { type: "signIn", userId, generateTokens: false } }) as Promise<{ sessionId: Id<"authSessions"> }>;
const sessions = (t: T, userId: Id<"users">) =>
  t.run((ctx) => ctx.db.query("authSessions").withIndex("userId", (q) => q.eq("userId", userId)).collect());
const autoLock = (t: T, userId: Id<"users">) =>
  t.run(async (ctx) => {
    const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique();
    await ctx.db.patch(p!._id, setSuspension({ reason: "auto: 12 auth failures in 30min", untilMs: Date.now() + 3_600_000 }));
  });

describe("an account the admin locked", () => {
  it("can't come in by Google or any other way, and the site's server can say why", async () => {
    const { t, user, lock } = await seed();
    await lock();
    const g = await google(t);
    await expect(g.trade()).rejects.toThrow(ACCOUNT_LOCKED_TEXT);
    await expect(session(t, user)).rejects.toThrow(ACCOUNT_LOCKED_TEXT);
    expect(await sessions(t, user)).toEqual([]);

    const ask = (code: string, verifier: string) => t.query(api.accountLock.googleSignInLocked, { code, verifier });
    expect(await ask(g.code, g.verifier)).toBe(true);
    // Only for the browser that asked Google, and its own code.
    expect(await ask(g.code, "another-browser")).toBe(false);
    expect(await ask(g.code === "00000000" ? "11111111" : "00000000", g.verifier)).toBe(false);
  });

  it("loses its open sessions, and a token that outlives one opens nothing", async () => {
    vi.useFakeTimers();
    try {
      const { t, user, lock } = await seed();
      const { sessionId } = await session(t, user);
      await t.run(async (ctx) => {
        await ctx.db.insert("authRefreshTokens", { sessionId, expirationTime: Date.now() + 1e9 });
        await ctx.db.insert("extensionSessions", { userId: user, tokenHash: "a".repeat(64), extensionId: "x", createdAt: 1, expiresAt: Date.now() + 1e9 });
      });
      const as = t.withIdentity({ subject: `${user}|${sessionId}` });
      expect(await as.query(api.auth.isAuthenticated, {})).toBe(true);
      await lock();
      await t.finishAllScheduledFunctions(vi.runAllTimers);

      expect(await sessions(t, user)).toEqual([]);
      expect(await t.run((ctx) => ctx.db.query("authRefreshTokens").collect())).toEqual([]);
      expect(await t.run((ctx) => ctx.db.query("extensionSessions").collect())).toEqual([]);
      expect(await as.query(api.auth.isAuthenticated, {})).toBe(false);
      await expect(as.run((ctx) => getCurrentUserId(ctx))).rejects.toThrow(/not authenticated/);
      expect(await as.action(api.apiKeys.create, { name: "k" })).toMatchObject({ ok: false });
    } finally {
      vi.useRealTimers();
    }
  });

  it("comes back in once the lock is lifted, or its days are over", async () => {
    const { t, user, asAdmin, lock } = await seed();
    await lock();
    await asAdmin.mutation(api.adminSecurity.adminUnsuspendUser, { userId: user });
    expect((await (await google(t)).trade())?.userId).toBe(user);

    await lock({ days: 1 });
    await t.run(async (ctx) => {
      const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", user)).unique();
      await ctx.db.patch(p!._id, { suspendedUntil: Date.now() - 1 });
    });
    expect((await (await google(t)).trade())?.userId).toBe(user);
  });

  it("stays locked whatever the reason says, and is never the admin's own", async () => {
    const { t, user, asAdmin, lock } = await seed();
    await lock({ reason: "auto: looked like a script" });
    await expect(session(t, user)).rejects.toThrow(ACCOUNT_LOCKED_TEXT);
    await expect(asAdmin.mutation(api.adminSecurity.adminSuspendByEmail, { email: ADMIN, reason: "x" })).rejects.toThrow(/admin's own/);
  });
});

describe("the hour's lock after wrong passwords", () => {
  it("still opens by Google, and leaves the open sessions", async () => {
    const { t, user } = await seed();
    const { sessionId } = await session(t, user);
    await autoLock(t, user);
    const g = await google(t);
    expect((await g.trade())?.userId).toBe(user);
    expect((await sessions(t, user)).map((s) => s._id)).toContain(sessionId);
    expect(await t.query(api.abuseDetection.checkEmailSuspension, { email: PERSON })).toEqual({ suspended: true, reason: "locked" });
  });
});
