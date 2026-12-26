/**
 * "Delete now" can't be undone, so it asks again who's there (convex/deleteNow.ts): the account's password, or for one
 * made with Google a sign-in from the last 10 minutes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { finishScheduledNow, settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import { hashPassword } from "../lib/passwordHash";

const PAT = "pat@example.com";
const PASSWORD = "a long password";
const DAY = 86_400_000;
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-26T19:10:00Z"), toFake: ["Date"] });
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-unsubscribe-secret");
  vi.stubGlobal("fetch", async () => Response.json({ id: "stub", unsubscribed: false }));
});
afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** An account signed in now whose deletion is waiting out its 30 days. */
async function leaving(how: { password?: boolean }) {
  const t = trackedTestContext();
  const secret = how.password ? await hashPassword(PASSWORD) : undefined;
  const { userId, session } = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email: PAT, name: "Pat" });
    if (secret) await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: PAT, secret, emailVerified: PAT });
    else await ctx.db.insert("authAccounts", { userId, provider: "google", providerAccountId: "google-pat" });
    return { userId, session: await ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 30 * DAY }) };
  });
  const as = t.withIdentity({ subject: `${userId}|${session}` });
  await as.mutation(api.users.ensureUserProfile, {});
  await as.mutation(api.users.requestAccountDeletion, {});
  await finishScheduledNow(t);
  const there = () => t.run(async (ctx) => (await ctx.db.get(userId)) !== null);
  return { t, as, userId, session, there };
}

describe("deleting an account now", () => {
  it("takes the account's password, and a wrong or missing one changes nothing", async () => {
    const { t, as, userId, there } = await leaving({ password: true });
    expect(await as.query(api.deleteNow.asks, {})).toEqual({ email: "pat@example.com", hasPassword: true });
    expect(await as.action(api.deleteNow.check, { password: "not it" })).toEqual({ why: "password", message: "That isn't your password." });
    await expect(as.action(api.users.immediateAccountDeletion, { password: "not it" })).rejects.toThrow("That isn't your password.");
    // A page open since before the password was asked for has no box for it.
    await expect(as.action(api.users.immediateAccountDeletion, {})).rejects.toThrow(/Reload this page/);
    const due = await t.run(async (ctx) => (await ctx.db.get(userId))?.deletedAt);
    expect(due).toBeGreaterThan(Date.now() + 29 * DAY);

    expect(await as.action(api.deleteNow.check, { password: PASSWORD })).toBeNull();
    expect(await there()).toBe(true);
    await as.action(api.users.immediateAccountDeletion, { password: PASSWORD });
    expect(await there()).toBe(false);
  });

  it("takes a sign-in from the last 10 minutes where there's no password", async () => {
    const late = await leaving({});
    expect(await late.as.query(api.deleteNow.asks, {})).toEqual({ email: "pat@example.com", hasPassword: false });
    vi.advanceTimersByTime(11 * MINUTE);
    expect(await late.as.action(api.deleteNow.check, {})).toMatchObject({ why: "signin" });
    await expect(late.as.action(api.users.immediateAccountDeletion, {})).rejects.toThrow(/Sign in with Google again/);
    expect(await late.there()).toBe(true);

    const lately = await leaving({});
    vi.advanceTimersByTime(9 * MINUTE);
    expect(await lately.as.action(api.deleteNow.check, {})).toBeNull();
    await lately.as.action(api.users.immediateAccountDeletion, {});
    expect(await lately.there()).toBe(false);
  });

  it("never takes a password whose address was never proved: anyone could have typed it at sign-up", async () => {
    const { t, as } = await leaving({ password: true });
    await t.run(async (ctx) => {
      for (const row of await ctx.db.query("authAccounts").collect()) await ctx.db.patch(row._id, { emailVerified: undefined });
    });
    vi.advanceTimersByTime(11 * MINUTE);
    expect(await as.query(api.deleteNow.asks, {})).toEqual({ email: "pat@example.com", hasPassword: false });
    expect(await as.action(api.deleteNow.check, { password: PASSWORD })).toMatchObject({ why: "signin" });
  });

  it("is refused at the write itself once the session has ended", async () => {
    const { t, as, userId, session, there } = await leaving({ password: true });
    await t.run((ctx) => ctx.db.delete(session));
    await expect(as.mutation(internal.users.prepareImmediateDeletion, { userId })).rejects.toThrow("Not authenticated");
    await expect(as.action(api.users.immediateAccountDeletion, { password: PASSWORD })).rejects.toThrow("Not authenticated");
    expect(await as.query(api.deleteNow.asks, {})).toBeNull();
    expect(await there()).toBe(true);
  });
});
