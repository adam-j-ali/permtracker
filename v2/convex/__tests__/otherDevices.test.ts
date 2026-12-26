/**
 * "Sign out my other devices" in Settings: every other session of this account ends, the Chrome extension's included,
 * the one it was pressed on stays, and nobody else's is touched.
 */
import { afterEach, describe, expect, it } from "vitest";

import { finishScheduledNow, settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { api } from "../_generated/api";

const DAY = 86_400_000;

afterEach(settleScheduled);

async function setup() {
  const t = trackedTestContext();
  const made = await t.run(async (ctx) => {
    const person = async (email: string, sessions: number) => {
      const userId = await ctx.db.insert("users", { email });
      const ids = [];
      for (let i = 0; i < sessions; i += 1) {
        const sessionId = await ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 30 * DAY });
        await ctx.db.insert("authRefreshTokens", { sessionId, expirationTime: Date.now() + 30 * DAY });
        ids.push(sessionId);
      }
      await ctx.db.insert("extensionSessions", {
        userId,
        tokenHash: email,
        extensionId: "abcdefghijklmnopabcdefghijklmnop",
        createdAt: Date.now(),
        expiresAt: Date.now() + 30 * DAY,
      });
      return { userId, sessions: ids };
    };
    return { pat: await person("pat@example.com", 3), sam: await person("sam@example.com", 1) };
  });
  const on = (who: { userId: string }, session: string) => t.withIdentity({ subject: `${who.userId}|${session}`, issuer: "https://example.com" });
  const left = () =>
    t.run(async (ctx) => ({
      sessions: (await ctx.db.query("authSessions").collect()).map((s) => s._id),
      tokens: (await ctx.db.query("authRefreshTokens").collect()).map((r) => r.sessionId),
      extensions: (await ctx.db.query("extensionSessions").collect()).map((e) => e.userId),
    }));
  return { t, ...made, on, left };
}

describe("signing out the other devices", () => {
  it("ends every other session and the extension's, and keeps the one it was pressed on", async () => {
    const { t, pat, sam, on, left } = await setup();
    const [here, there] = pat.sessions;
    expect(await on(pat, here!).query(api.accountLock.elsewhere, {})).toEqual({ devices: true, extension: true });

    await on(pat, here!).mutation(api.accountLock.signOutElsewhere, {});
    await finishScheduledNow(t);
    const now = await left();
    expect(now).toEqual({ sessions: [here, sam.sessions[0]], tokens: [here, sam.sessions[0]], extensions: [sam.userId] });
    expect(await on(pat, here!).query(api.accountLock.elsewhere, {})).toEqual({ devices: false, extension: false });
    expect(await on(pat, there!).query(api.accountLock.elsewhere, {})).toBeNull();
  });

  it("is refused to a device already signed out, and to nobody signed in", async () => {
    const { t, pat, on, left } = await setup();
    const [here, there] = pat.sessions;
    await on(pat, here!).mutation(api.accountLock.signOutElsewhere, {});
    const before = await left();
    // The device just signed out still holds a token for up to an hour: it can't turn the tables.
    await expect(on(pat, there!).mutation(api.accountLock.signOutElsewhere, {})).rejects.toThrow(/Sign in/);
    await expect(t.mutation(api.accountLock.signOutElsewhere, {})).rejects.toThrow(/Sign in/);
    expect((await left()).sessions).toEqual(before.sessions);
  });
});
