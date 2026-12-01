/**
 * The API's receipt alerts and block follows (/v1/watches): the site's own email alerts, asked for by a key with the
 * webhooks scope, sent to the key's account's own proved address only, through the same sign-up and the same stop.
 * Nothing is watched or followed until the click in the confirmation email.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { hashApiKey } from "../lib/apiKeyFormat";
import { DAILY_MOVES } from "../lib/blockUpdate";
import { MAX_RECEIPTS_PER_ADDRESS, WATCHED_RECEIPTS_CAP } from "../lib/uscisWatch";
import { FULL_REPLY } from "../uscisAlerts";

type T = ReturnType<typeof createTestContext>;

const SERVER = "server-secret-for-tests";
// Receipt numbers USCIS hasn't issued: fiscal years 30 to 89.
const RECEIPT = "LIN5590000001";
const OTHER_RECEIPT = "EAC3512345678";

async function makeUser(t: T, email: string, verified = true): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", {
      userId,
      provider: "password",
      providerAccountId: email,
      ...(verified ? { emailVerified: email } : {}),
    });
    return userId;
  });
}

async function keyFor(t: T, userId: Id<"users">, opts: { scopes?: string[] } = {}): Promise<string> {
  // A key is made only by a proved address: prove it for the making, as the account did when it made its key.
  const made = await t.withIdentity({ subject: userId }).action(api.apiKeys.create, { name: "k", ...opts });
  if (!made.ok) throw new Error(made.message);
  return await hashApiKey(made.key);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("API_SERVER_SECRET", SERVER);
  vi.stubEnv("UNSUBSCRIBE_SECRET", "unsubscribe-secret-for-tests");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("receipt alerts through the API", () => {
  it("asks the account's own address to confirm, watches nothing until it does, and lists it as pending", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "Dev@Example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };

    const added = await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "receipt", target: "lin 559 000 0001" });
    expect(added).toMatchObject({ ok: true, kind: "receipt", target: RECEIPT, state: "pending", already: false });
    const rows = await t.run((ctx) => ctx.db.query("uscisWatches").take(50));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ email: "dev@example.com", receipt: RECEIPT, source: "api" });
    expect(rows[0]!.confirmedAt).toBeUndefined();
    // The checker reads confirmed watches only: no receipt row until the click.
    expect(await t.run((ctx) => ctx.db.query("uscisReceipts").take(50))).toEqual([]);

    const listed = await t.mutation(api.webhooks.apiList, door);
    expect(listed.ok && listed.receipts).toEqual([
      { id: rows[0]!._id, receipt: RECEIPT, state: "pending", status: null, checkedAt: null, notFound: false },
    ]);
    expect(listed.ok && listed.blocks).toEqual([]);
  });

  it("sends nothing for a receipt already watched, and says so", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    await t.run(async (ctx) => {
      await ctx.db.insert("uscisWatches", { email: "dev@example.com", receipt: RECEIPT, createdAt: 1, confirmedAt: 1, lastAlertedStatus: "Case Was Received" });
      await ctx.db.insert("uscisReceipts", { receipt: RECEIPT, watchers: 1, status: "Case Was Received", group: "waiting", checkedAt: 5 });
    });
    const again = await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "receipt", target: RECEIPT });
    expect(again).toMatchObject({ ok: true, state: "on", already: true });
    const listed = await t.mutation(api.webhooks.apiList, door);
    expect(listed.ok && listed.receipts).toMatchObject([{ receipt: RECEIPT, state: "on", status: "Case Was Received", checkedAt: 5 }]);
  });

  it("stops a receipt by its id or its number, and never another address's", async () => {
    const t = createTestContext();
    const mine = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, mine), serverSecret: SERVER };
    const theirs = await t.run(async (ctx) => {
      await ctx.db.insert("uscisWatches", { email: "dev@example.com", receipt: RECEIPT, createdAt: 1, confirmedAt: 1 });
      await ctx.db.insert("uscisReceipts", { receipt: RECEIPT, watchers: 1, status: "Case Was Received", group: "waiting", checkedAt: 5 });
      return await ctx.db.insert("uscisWatches", { email: "someone@example.com", receipt: OTHER_RECEIPT, createdAt: 1, confirmedAt: 1 });
    });
    expect(await t.mutation(api.webhooks.apiRemoveAlert, { ...door, kind: "receipt", target: theirs })).toEqual({ ok: true, removed: false });
    expect(await t.run((ctx) => ctx.db.get(theirs))).not.toBeNull();

    expect(await t.mutation(api.webhooks.apiRemoveAlert, { ...door, kind: "receipt", target: RECEIPT.toLowerCase() })).toEqual({ ok: true, removed: true });
    const left = await t.run((ctx) => ctx.db.query("uscisWatches").take(50));
    expect(left.map((r) => r.receipt)).toEqual([OTHER_RECEIPT]);
    // The receipt's status goes with its last watch, as the preference page's stop does.
    expect(await t.run((ctx) => ctx.db.query("uscisReceipts").take(50))).toEqual([]);
    expect(await t.mutation(api.webhooks.apiRemoveAlert, { ...door, kind: "receipt", target: RECEIPT })).toEqual({ ok: true, removed: false });
  });

  it("tells the account's key when its address holds the most receipts one address can", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    await t.run(async (ctx) => {
      for (let i = 0; i < MAX_RECEIPTS_PER_ADDRESS; i++) {
        await ctx.db.insert("uscisWatches", { email: "dev@example.com", receipt: `EAC35${String(i).padStart(8, "0")}`, createdAt: 1, confirmedAt: 1 });
      }
    });
    expect(await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "receipt", target: RECEIPT })).toMatchObject({ ok: false, code: "plan_room" });
  });

  it("refuses what isn't a receipt, and an alert of no known kind", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    const bad = await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "receipt", target: "LIN55900" });
    expect(bad).toMatchObject({ ok: false, message: expect.stringMatching(/three letters and ten digits/) });
    expect("code" in bad && bad.code).toBeFalsy();
    expect(await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "case", target: RECEIPT })).toMatchObject({ ok: false });
    expect(await t.run((ctx) => ctx.db.query("uscisWatches").take(50))).toEqual([]);
  });

  it("answers busy when the beta is full, writing nothing", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    await t.run((ctx) => ctx.db.insert("uscisWatchMeta", { key: "main", receipts: WATCHED_RECEIPTS_CAP }));
    // A full beta answers everyone alike (uscisAlerts.FULL_REPLY); the API answers it as "try again later".
    expect(await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "receipt", target: RECEIPT })).toMatchObject({
      ok: false,
      code: "busy",
      message: FULL_REPLY,
    });
    expect(await t.run((ctx) => ctx.db.query("uscisWatches").take(5))).toEqual([]);
  });
});

describe("block follows through the API", () => {
  it("stages a follow for the account's address until the click, and lists what the click would make live", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    const added = await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "block", target: "eac 359021", form: "i-485" });
    expect(added).toMatchObject({ ok: true, kind: "block", target: "EAC359021", form: "I-485", state: "pending", already: false });
    const row = (await t.run((ctx) => ctx.db.query("blockAlerts").take(50)))[0]!;
    expect(row).toMatchObject({ email: "dev@example.com", pendingBlock: "EAC359021", pendingForm: "I-485", source: "api" });
    expect(row.confirmedAt).toBeUndefined();
    const listed = await t.mutation(api.webhooks.apiList, door);
    expect(listed.ok && listed.blocks).toEqual([{ id: row._id, block: "EAC359021", form: "I-485", state: "pending" }]);
  });

  it("leaves a live follow alone when it's asked for again, so it never pauses for a second click", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    const id = await t.run((ctx) => ctx.db.insert("blockAlerts", { email: "dev@example.com", block: "IOE09366", confirmedAt: 1, createdAt: 1 }));
    const again = await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "block", target: "IOE09366" });
    expect(again).toMatchObject({ ok: true, state: "on", already: true, form: null });
    const row = await t.run((ctx) => ctx.db.get(id));
    expect(row!.pendingBlock).toBeUndefined();
    expect(row!.lastConfirmationSentAt).toBeUndefined();
  });

  it("stops a follow by its block or its id, live or still waiting for its click", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    const [live, waiting, stopped] = await t.run(async (ctx) => [
      await ctx.db.insert("blockAlerts", { email: "dev@example.com", block: "IOE09366", confirmedAt: 1, createdAt: 1 }),
      await ctx.db.insert("blockAlerts", { email: "dev@example.com", block: "IOE09367", pendingBlock: "IOE09367", createdAt: 1 }),
      // Stopped once, then asked for again inside a confirmation's ten minutes: a tombstone with an ask staged on it.
      await ctx.db.insert("blockAlerts", { email: "dev@example.com", block: "IOE09368", confirmedAt: 1, unsubscribedAt: 2, pendingBlock: "IOE09368", createdAt: 1 }),
    ]);
    expect(await t.mutation(api.webhooks.apiRemoveAlert, { ...door, kind: "block", target: "ioe09366" })).toEqual({ ok: true, removed: true });
    expect(await t.mutation(api.webhooks.apiRemoveAlert, { ...door, kind: "block", target: waiting })).toEqual({ ok: true, removed: true });
    expect(await t.mutation(api.webhooks.apiRemoveAlert, { ...door, kind: "block", target: stopped })).toEqual({ ok: true, removed: true });
    const rows = await t.run(async (ctx) => [await ctx.db.get(live), await ctx.db.get(waiting), await ctx.db.get(stopped)]);
    expect(rows[0]!.unsubscribedAt).toBeDefined();
    for (const r of rows) expect(r!.pendingBlock).toBeUndefined();
    expect(await t.mutation(api.webhooks.apiList, door)).toMatchObject({ ok: true, blocks: [] });
    expect(await t.mutation(api.webhooks.apiRemoveAlert, { ...door, kind: "block", target: "IOE09366" })).toEqual({ ok: true, removed: false });
  });

  it("leaves the daily email of the blocks that moved out of the block list, since it follows no block", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    const block = await t.run(async (ctx) => {
      await ctx.db.insert("blockAlerts", { email: "dev@example.com", block: DAILY_MOVES, confirmedAt: 1, createdAt: 1 });
      return await ctx.db.insert("blockAlerts", { email: "dev@example.com", block: "IOE09366", confirmedAt: 1, createdAt: 1 });
    });
    const listed = await t.mutation(api.webhooks.apiList, door);
    expect(listed.ok && listed.blocks).toEqual([{ id: block, block: "IOE09366", form: null, state: "on" }]);
    expect(await t.mutation(api.webhooks.apiRemoveAlert, { ...door, kind: "block", target: DAILY_MOVES })).toEqual({ ok: true, removed: false });
  });

  it("refuses a name that isn't a block, and a form that isn't one", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    expect(await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "block", target: "XYZ12345" })).toMatchObject({
      ok: false,
      message: expect.stringMatching(/isn't a receipt block/),
    });
    expect(await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "block", target: "IOE09366", form: "green card" })).toMatchObject({
      ok: false,
      message: expect.stringMatching(/form must be a USCIS form/),
    });
    expect(await t.run((ctx) => ctx.db.query("blockAlerts").take(50))).toEqual([]);
  });
});

describe("whose address", () => {
  it("lists no alerts, and adds none, for an account whose address was never proved", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    // The address the key was made under is later unproved (a changed address, say): nothing goes to it.
    await t.run(async (ctx) => {
      for (const a of await ctx.db.query("authAccounts").take(50)) await ctx.db.patch(a._id, { emailVerified: undefined });
    });
    expect(await t.mutation(api.webhooks.apiList, door)).toMatchObject({ ok: true, receipts: null, blocks: null });
    expect(await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "receipt", target: RECEIPT })).toMatchObject({ ok: false, code: "refused" });
    expect(await t.mutation(api.webhooks.apiRemoveAlert, { ...door, kind: "block", target: "IOE09366" })).toMatchObject({ ok: false, code: "refused" });
    expect(await t.run((ctx) => ctx.db.query("uscisWatches").take(50))).toEqual([]);
  });

  it("refuses a key without the webhooks scope, and a call without the server's secret", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const readOnly = await keyFor(t, userId, { scopes: ["read"] });
    expect(await t.mutation(api.webhooks.apiAddAlert, { keyHash: readOnly, serverSecret: SERVER, kind: "receipt", target: RECEIPT })).toMatchObject({
      ok: false,
      message: 'This key needs the "webhooks" scope.',
    });
    const keyHash = await keyFor(t, userId);
    const shut = { ok: false, message: expect.stringMatching(/PERM Tracker API/) };
    expect(await t.mutation(api.webhooks.apiAddAlert, { keyHash, serverSecret: "guess", kind: "receipt", target: RECEIPT })).toMatchObject(shut);
    expect(await t.mutation(api.webhooks.apiRemoveAlert, { keyHash, serverSecret: "", kind: "receipt", target: RECEIPT })).toMatchObject(shut);
    expect(await t.run((ctx) => ctx.db.query("uscisWatches").take(50))).toEqual([]);
  });

  it("confirms through the emailed link like any other sign-up, and the watch is then on", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, "dev@example.com");
    const door = { keyHash: await keyFor(t, userId), serverSecret: SERVER };
    await t.mutation(api.webhooks.apiAddAlert, { ...door, kind: "receipt", target: RECEIPT });
    const { makeUnsubscribeToken } = await import("../lib/unsubscribeToken");
    const token = await makeUnsubscribeToken("dev@example.com", "unsubscribe-secret-for-tests", "uscis-confirm");
    await t.mutation(internal.uscisAlerts.confirmByToken, { token });
    const listed = await t.mutation(api.webhooks.apiList, door);
    expect(listed.ok && listed.receipts).toMatchObject([{ receipt: RECEIPT, state: "on" }]);
  });
});
