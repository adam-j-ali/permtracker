import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { prefsPage } from "../lib/mailPages";
import { SUBSCRIBER_KINDS } from "../lib/mailKinds";
import { CONFIRM_ROUTES } from "../lib/waitingSignups";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

/**
 * Sign-ups waiting for a confirmation, on the page the emailed preferences link opens: seen and acted on only with that
 * link's own token, confirmed only when asked for, and removed without touching an alert that's already on.
 */
const SECRET = "test-unsubscribe-secret";
const EMAIL = "reader@example.com";
const prefsToken = () => makeUnsubscribeToken(EMAIL, SECRET, "prefs");
type Ctx = ReturnType<typeof createTestContext>;

beforeEach(() => {
  vi.stubEnv("UNSUBSCRIBE_SECRET", SECRET);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const askQueue = (t: Ctx, email = EMAIL, filingMonth = "2026-03") =>
  t.mutation(internal.queueAlerts.subscribe, { email, filingMonth, ip: "unknown" });
const askBulletin = (t: Ctx) =>
  t.mutation(internal.bulletinAlerts.subscribe, { email: EMAIL, category: "EB2", country: "india", ip: "unknown" });
const queueRow = (t: Ctx, email = EMAIL) =>
  t.run(async (ctx) => ctx.db.query("dolQueueAlerts").withIndex("by_email", (q) => q.eq("email", email)).first());
const page = async (t: Ctx, token: string) => t.mutation(internal.emailPrefs.stateByToken, { token });
const tokenIn = (path: string) => decodeURIComponent(path.split("token=")[1]!);

describe("sign-ups waiting on the preferences page", () => {
  it("are listed with a confirm link that turns on what was asked for, and then leave the list", async () => {
    const t = createTestContext();
    await askQueue(t);
    await askBulletin(t);
    const token = await prefsToken();
    const state = await page(t, token);
    expect(state!.waiting!.map((k) => [k.kind, k.items.map((i) => i.detail)])).toEqual([
      ["queue", ["When DOL reaches PERM cases filed in March 2026"]],
      ["bulletin", [expect.stringContaining("When the visa bulletin moves")]],
    ]);
    const confirm = state!.waiting!.find((k) => k.kind === "queue")!.confirm!;
    expect(confirm.startsWith("/queue-alert/confirm?token=")).toBe(true);
    expect(await t.mutation(internal.queueAlerts.confirmByToken, { token: tokenIn(confirm) })).not.toBeNull();
    expect((await page(t, token))!.waiting!.map((k) => k.kind)).toEqual(["bulletin"]);
  });

  it("show to nobody without the emailed link's own token: another purpose, a signed-in list, another address", async () => {
    const t = createTestContext();
    await askQueue(t);
    // The confirm link of one kind doesn't open the page, and a changed token opens nothing.
    expect(await page(t, await makeUnsubscribeToken(EMAIL, SECRET, "bulletin-confirm"))).toBeNull();
    const row = await queueRow(t);
    const others = await makeUnsubscribeToken("else@example.com", SECRET, "prefs");
    expect((await page(t, others))!.waiting).toEqual([]);
    await t.mutation(internal.emailPrefs.removeWaitingByToken, { token: others, kind: "queue", id: row!._id });
    expect((await queueRow(t))!.unsubscribedAt).toBeUndefined();
    // The signed-in list carries no confirm links.
    const userId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { email: EMAIL });
      await ctx.db.insert("authAccounts", { userId: id, provider: "password", providerAccountId: EMAIL, emailVerified: EMAIL });
      return id;
    });
    const mine = await t.withIdentity({ subject: `${userId}|s` }).query(api.emailPrefs.mine, {});
    expect(mine).not.toBeNull();
    expect(mine).not.toHaveProperty("waiting");
  });

  it("a removed one can't be confirmed by its first email any more", async () => {
    const t = createTestContext();
    await askQueue(t);
    const row = await queueRow(t);
    const after = await t.mutation(internal.emailPrefs.removeWaitingByToken, { token: await prefsToken(), kind: "queue", id: row!._id });
    expect(after!.waiting).toEqual([]);
    const old = await makeUnsubscribeToken(EMAIL, SECRET, "queue-confirm");
    expect(await t.mutation(internal.queueAlerts.confirmByToken, { token: old })).toBeNull();
  });

  it("removing a change waiting on an alert that's on leaves the alert on as it was", async () => {
    const t = createTestContext();
    await askQueue(t);
    await t.mutation(internal.queueAlerts.confirmByToken, { token: await makeUnsubscribeToken(EMAIL, SECRET, "queue-confirm") });
    const row = await queueRow(t);
    await t.run(async (ctx) => ctx.db.patch(row!._id, { pendingFilingMonth: "2026-05" }));
    const token = await prefsToken();
    expect((await page(t, token))!.waiting!.map((k) => k.items[0]!.detail)).toEqual(["When DOL reaches PERM cases filed in May 2026"]);
    const after = await t.mutation(internal.emailPrefs.removeWaitingByToken, { token, kind: "queue", id: row!._id });
    expect(after!.waiting).toEqual([]);
    expect(after!.queueAlerts).toMatchObject([{ filingMonth: "2026-03", active: true }]);
  });

  it("never offers to confirm an alert someone stopped", async () => {
    const t = createTestContext();
    await askQueue(t);
    const token = await prefsToken();
    await t.mutation(internal.queueAlerts.confirmByToken, { token: await makeUnsubscribeToken(EMAIL, SECRET, "queue-confirm") });
    await t.mutation(internal.emailPrefs.disableByToken, { token, kind: "queue", id: (await queueRow(t))!._id });
    expect((await page(t, token))!.waiting).toEqual([]);
  });

  it("has a confirm route for every subscriber kind but product news", () => {
    expect(Object.keys(CONFIRM_ROUTES).sort()).toEqual(SUBSCRIBER_KINDS.filter((k) => k !== "news").sort());
  });

  it("draws one Confirm a kind and a Remove on each", async () => {
    const t = createTestContext();
    await askQueue(t);
    const token = await prefsToken();
    const html = await prefsPage((await page(t, token))!, token).text();
    expect(html).toContain("Waiting for you to confirm");
    expect(html).toMatch(/action="\/queue-alert\/confirm\?token=/);
    expect(html).toContain('name="waiting" value="1"');
    expect(html).not.toContain("Nothing is on for this address right now");
  });
});
