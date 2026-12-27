/**
 * Whether a browser goes on getting the account's notifications after someone signs out. The account keeps one browser's
 * push address. Signing out there, signing out the other devices and a password reset each take it off by their own
 * rule; running out of time takes nothing off, since people count on case news arriving while they're signed out.
 */
import { afterEach, describe, expect, it } from "vitest";

import { settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import { calculateChanges } from "../lib/audit";
import { buildDefaultProfile } from "../lib/userDefaults";

const DAY = 86_400_000;
const PAT = "pat@example.com";
const PHONE = "https://fcm.googleapis.com/fcm/send/phone";
const LAPTOP = "https://updates.push.services.mozilla.com/wpush/v2/laptop";
const saved = (endpoint: string) => JSON.stringify({ endpoint, keys: { p256dh: "p", auth: "a" } });

afterEach(settleScheduled);

/** Pat, signed in twice, with notifications going to `browser`; Sam's go to the same browser; and it follows a case with no account. */
async function setup(browser = PHONE) {
  const t = trackedTestContext();
  const ids = await t.run(async (ctx) => {
    const person = async (email: string) => {
      const userId = await ctx.db.insert("users", { email });
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId), pushSubscription: saved(browser), pushNotificationsEnabled: true });
      return userId;
    };
    const session = (userId: Awaited<ReturnType<typeof person>>) => ctx.db.insert("authSessions", { userId, expirationTime: Date.now() + 30 * DAY });
    const pat = await person(PAT);
    const sam = await person("sam@example.com");
    await ctx.db.insert("authAccounts", { userId: pat, provider: "password", providerAccountId: PAT, secret: "x", emailVerified: PAT });
    await ctx.db.insert("caseStatusPushAlerts", { caseNumber: "G-100-26001-123456", subscription: saved(browser), endpointHash: "h", createdAt: 1, failures: 0 });
    return { pat, sam, here: await session(pat), there: await session(pat) };
  });
  const as = (session: string) => t.withIdentity({ subject: `${ids.pat}|${session}` });
  /** Where Pat's notifications go, and whether Settings shows them on. */
  const pats = () =>
    t.run(async (ctx) => {
      const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", ids.pat)).unique();
      return { to: p?.pushSubscription, on: p?.pushNotificationsEnabled };
    });
  /** Nothing here belongs to Pat's account. */
  const others = () =>
    t.run(async (ctx) => ({
      sam: (await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", ids.sam)).unique())?.pushSubscription,
      follows: (await ctx.db.query("caseStatusPushAlerts").collect()).filter((r) => r.closedAt === undefined).length,
    }));
  return { t, ...ids, as, pats, others, untouched: { sam: saved(browser), follows: 1 } };
}
const OFF = { to: undefined, on: false };
const stillGoesTo = (browser: string) => ({ to: saved(browser), on: true });

describe("the account's notifications after a sign-out", () => {
  it("stop in the browser someone signs out of, and go on in another", async () => {
    const { t, as, here, pats, others, untouched } = await setup();
    expect(await as(here).mutation(api.pushSubscriptions.leaveBrowser, { endpoint: LAPTOP })).toBe(false);
    expect(await pats()).toEqual(stillGoesTo(PHONE));

    expect(await as(here).mutation(api.pushSubscriptions.leaveBrowser, { endpoint: PHONE })).toBe(true);
    expect(await pats()).toEqual(OFF);
    expect(await others()).toEqual(untouched);
    expect(await t.mutation(api.pushSubscriptions.leaveBrowser, { endpoint: PHONE })).toBe(false);
  });

  it("stop everywhere but the browser that signed the others out", async () => {
    const phone = await setup(PHONE);
    expect(await phone.as(phone.here).mutation(api.accountLock.signOutElsewhere, { here: PHONE })).toBe(false);
    expect(await phone.pats()).toEqual(stillGoesTo(PHONE));
    expect(await phone.as(phone.here).mutation(api.accountLock.signOutElsewhere, { here: LAPTOP })).toBe(true);
    expect(await phone.pats()).toEqual(OFF);
    expect(await phone.others()).toEqual(phone.untouched);

    const without = await setup(PHONE);
    await without.as(without.here).mutation(api.accountLock.signOutElsewhere, { here: null });
    expect(await without.pats()).toEqual(OFF);

    // A page opened before this shipped doesn't say which browser it is, so nothing is guessed.
    const older = await setup(PHONE);
    expect(await older.as(older.here).mutation(api.accountLock.signOutElsewhere, {})).toBe(false);
    expect(await older.pats()).toEqual(stillGoesTo(PHONE));
  });

  it("always stop once a password reset is finished", async () => {
    const { t, here, pats, others, untouched } = await setup();
    await t.mutation(internal.users.afterPasswordReset, { email: PAT, keep: here });
    expect(await pats()).toEqual(OFF);
    expect(await others()).toEqual(untouched);
  });

  it("go on after a session that ran out or was idle", async () => {
    const { t, as, here, there, pats } = await setup();
    // The idle sign-out is the library's own sign-out alone.
    await as(here).mutation(internal.auth.store, { args: { type: "signOut" } });
    await t.run((ctx) => ctx.db.patch(there, { expirationTime: Date.now() - DAY }));
    expect(await pats()).toEqual(stillGoesTo(PHONE));
    // A session that's over can't turn them off either.
    expect(await as(here).mutation(api.pushSubscriptions.leaveBrowser, { endpoint: PHONE })).toBe(false);
    expect(await pats()).toEqual(stillGoesTo(PHONE));
  });

  it("stay off when the person signs in again, until they turn them on", async () => {
    const { t, as, pat, here, pats } = await setup();
    await as(here).mutation(api.pushSubscriptions.leaveBrowser, { endpoint: PHONE });
    await as(here).mutation(internal.auth.store, { args: { type: "signOut" } });
    const again = as(await t.run((ctx) => ctx.db.insert("authSessions", { userId: pat, expirationTime: Date.now() + 30 * DAY })));
    await again.mutation(api.users.ensureUserProfile, {});
    await again.mutation(api.users.recordMyLogin, {});
    expect(await pats()).toEqual(OFF);
    await again.mutation(api.users.savePushSubscription, { subscription: saved(PHONE) });
    expect(await pats()).toEqual(stillGoesTo(PHONE));
    // The change log keeps that they were turned on, and never the address.
    const log = JSON.stringify(await t.run((ctx) => ctx.db.query("auditLogs").collect()));
    expect(log).toContain("pushSubscription");
    expect(log).not.toContain("fcm.googleapis.com");
  });
});

describe("the change log", () => {
  it("says a saved push address changed, and never holds one", () => {
    const [change, ...more] = calculateChanges({ pushSubscription: saved(PHONE), timezone: "UTC" }, { pushSubscription: saved(LAPTOP), timezone: "UTC" });
    expect(more).toEqual([]);
    expect(change).toEqual({ field: "pushSubscription", oldValue: "[REDACTED]", newValue: "[REDACTED]" });
    expect(calculateChanges({ pushSubscription: saved(PHONE) }, { pushSubscription: saved(PHONE) })).toEqual([]);
  });
});
