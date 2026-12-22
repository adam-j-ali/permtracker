/**
 * Receipt alerts and block follows told to an API account's webhooks too (convex/lib/alertWebhooks.ts): a confirmed
 * receipt's move and a followed block's news reach the endpoints that asked for receipt.status_changed or
 * receipt_block.updated, signed like every other event, for the account whose proved address the alert is made out to
 * and no other. Nothing for an alert still waiting for its click, and never the address in the body.
 */
import { Webhook } from "svix";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";

// Every host resolves to a public address, so the delivery runs without the network.
vi.mock("node:dns/promises", () => ({ lookup: async () => [{ address: "93.184.216.34", family: 4 }] }));
// The connection itself (convex/lib/pinnedPost.ts, tested on its own) answers through the same `fetch` stand-in.
vi.mock("../lib/pinnedPost", async (original) => ({
  ...(await original<typeof import("../lib/pinnedPost")>()),
  pinnedPost: async (p: { url: string; headers: Record<string, string>; body: string; addresses: { address: string }[] }) => {
    if (p.addresses[0]?.address !== "93.184.216.34") throw new Error("sent to an address that wasn't checked");
    const res = await fetch(p.url, { method: "POST", headers: p.headers, body: p.body });
    return { statusCode: res.status };
  },
}));
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";
import { addWatcher } from "../lib/uscisWatchStore";
import { WEBHOOK_EVENTS } from "../lib/webhookSign";

type T = ReturnType<typeof createTestContext>;

// A receipt number and a block USCIS hasn't issued.
const RECEIPT = "LIN5590000001";
const BLOCK = "IOE00000";
const DEV = "dev@example.com";
const HOOK = "https://hooks.example.com/perm";
const OTHER_HOOK = "https://other.example.com/perm";

async function makeUser(t: T, email: string): Promise<Id<"users">> {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    return userId;
  });
}

async function endpoint(t: T, userId: Id<"users">, events: string[], url = HOOK) {
  const r = await t.withIdentity({ subject: userId }).action(api.webhooks.createEndpoint, { url, events });
  if (!r.ok) throw new Error(r.message);
  return r;
}

/** A watch on RECEIPT for `email`, confirmed or still waiting for its click; a confirmed one holds the receipt. */
async function watch(t: T, email: string, confirmed = true): Promise<void> {
  await t.run(async (ctx) => {
    if (confirmed) await addWatcher(ctx, RECEIPT);
    await ctx.db.insert("uscisWatches", { email, receipt: RECEIPT, createdAt: Date.now(), ...(confirmed ? { confirmedAt: Date.now() } : {}) });
  });
}

/** What the checker found for RECEIPT, a minute after the last finding. */
async function found(t: T, status: string, group: "waiting" | "approved" | "rfe" = "waiting") {
  vi.setSystemTime(Date.now() + 60_000);
  return await t.mutation(internal.uscisAlerts.recordResults, {
    results: [{ receipt: RECEIPT, status, group, form: "I-485", checkedAt: Date.now() }],
  });
}

const counts = (total: number, approved: number) => ({ total, approved, denied: 0, rfe: 0, waiting: total - approved });

async function follow(t: T, email: string, extra: Record<string, unknown> = {}) {
  return await t.run(async (ctx) =>
    ctx.db.insert("blockAlerts", { email, block: BLOCK, form: "I-765", createdAt: Date.now(), confirmedAt: Date.now(), toldKeys: [], ...extra }),
  );
}

async function blockUpdate(t: T, approved: number) {
  vi.setSystemTime(Date.now() + 60_000);
  return await t.mutation(internal.blockAlerts.recordUpdate, {
    asOf: "2026-11-26",
    blocks: [{ block: BLOCK, every: false, checked: 100, byForm: { "I-765": counts(100, approved) } }],
  });
}

/** Every request the tests make, the Resend emails and the webhook deliveries alike. */
let sent: { url: string; init: RequestInit }[] = [];
const deliveries = (url = HOOK) => sent.filter((s) => s.url === url);
const run = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-26T15:00:00Z"));
  vi.stubEnv("OAUTH_ENCRYPTION_KEY", "b".repeat(64));
  vi.stubEnv("UNSUBSCRIBE_SECRET", "unsubscribe-secret-for-tests");
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("BLOCKED_EMAILS", "");
  vi.stubEnv("EMAIL_DAILY_LIMIT", "1600");
  sent = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), init });
    return new Response(JSON.stringify({ id: "stub" }), { status: 200, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the event types", () => {
  it("are ones an endpoint can ask for", () => {
    expect(WEBHOOK_EVENTS).toContain("receipt.status_changed");
    expect(WEBHOOK_EVENTS).toContain("receipt_block.updated");
  });
});

describe("a confirmed receipt changes", () => {
  it("delivers one event to the account's endpoint, signed the Standard Webhooks way, with no address in it", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    const made = await endpoint(t, userId, ["receipt.status_changed"]);
    await watch(t, DEV);
    await found(t, "Case Was Received");
    await run(t);
    // The first status found is the baseline: the account already knows it.
    expect(deliveries()).toHaveLength(0);

    await found(t, "Case Was Approved", "approved");
    await run(t);
    expect(deliveries()).toHaveLength(1);
    const { init } = deliveries()[0]!;
    const headers = init.headers as Record<string, string>;
    const body = String(init.body);
    expect(() => new Webhook(made.secret).verify(body, headers)).not.toThrow();
    expect(() => new Webhook(made.secret).verify(`${body} `, headers)).toThrow();
    const parsed = JSON.parse(body) as { type: string; version: number; data: Record<string, unknown> };
    expect(parsed.type).toBe("receipt.status_changed");
    expect(parsed.version).toBe(2);
    expect(parsed.data).toEqual({
      receipt: RECEIPT,
      form: "I-485",
      from: "Case Was Received",
      to: "Case Was Approved",
      group: "approved",
      isFinal: true,
      observedOn: "2026-11-26",
      url: `https://permtracker.app/uscis-case-status?receipt=${RECEIPT}`,
    });
    expect(body).not.toContain("@");
    expect(body.toLowerCase()).not.toContain(DEV);
  });

  it("tells a move and its move back as two events, and the same status found again as none", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    await endpoint(t, userId, ["receipt.status_changed"]);
    await watch(t, DEV);
    await found(t, "Case Was Received");
    await found(t, "Request for Additional Evidence Was Sent", "rfe");
    await found(t, "Request for Additional Evidence Was Sent", "rfe");
    await found(t, "Case Was Received");
    await found(t, "Case Was Received");
    await run(t);
    const tos = deliveries().map((d) => (JSON.parse(String(d.init.body)) as { data: { to: string } }).data.to);
    expect(tos.sort()).toEqual(["Case Was Received", "Request for Additional Evidence Was Sent"]);
  });

  it("delivers nothing for a watch still waiting for its click", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    await endpoint(t, userId, ["receipt.status_changed"]);
    await watch(t, DEV, false);
    // Someone else's confirmed watch holds the receipt, so the checker reads it and it moves.
    await watch(t, "someone@example.com");
    await found(t, "Case Was Received");
    await found(t, "Case Was Approved", "approved");
    await run(t);
    expect(deliveries()).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("webhookEvents").take(50))).toEqual([]);
  });

  it("delivers nothing to another account's endpoint", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    const other = await makeUser(t, "other@example.com");
    await endpoint(t, userId, ["receipt.status_changed"]);
    await endpoint(t, other, ["receipt.status_changed"], OTHER_HOOK);
    await watch(t, DEV);
    await found(t, "Case Was Received");
    await found(t, "Case Was Approved", "approved");
    await run(t);
    expect(deliveries()).toHaveLength(1);
    expect(deliveries(OTHER_HOOK)).toHaveLength(0);
    const rows = await t.run((ctx) => ctx.db.query("webhookDeliveries").take(50));
    expect(rows).toHaveLength(1);
  });

  it("delivers nothing to an endpoint that didn't ask for the event", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    await endpoint(t, userId, ["case.status_changed"]);
    await watch(t, DEV);
    await found(t, "Case Was Received");
    await found(t, "Case Was Approved", "approved");
    await run(t);
    expect(deliveries()).toHaveLength(0);
  });

  it("delivers nothing once the account's address isn't proved", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    await endpoint(t, userId, ["receipt.status_changed"]);
    await t.run(async (ctx) => {
      const acct = (await ctx.db.query("authAccounts").withIndex("userIdAndProvider", (q) => q.eq("userId", userId)).first())!;
      await ctx.db.patch(acct._id, { emailVerified: undefined });
    });
    await watch(t, DEV);
    await found(t, "Case Was Received");
    await found(t, "Case Was Approved", "approved");
    await run(t);
    expect(deliveries()).toHaveLength(0);
  });

  it("still emails the address, as before", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    await endpoint(t, userId, ["receipt.status_changed"]);
    await watch(t, DEV);
    await found(t, "Case Was Received");
    await found(t, "Case Was Approved", "approved");
    await run(t);
    const emails = sent.filter((s) => s.url.includes("resend"));
    expect(emails.map((e) => JSON.parse(String(e.init.body)) as { to: unknown; subject: string })).toEqual(
      expect.arrayContaining([expect.objectContaining({ subject: expect.stringContaining("USCIS updated") })]),
    );
  });
});

describe("a followed block has news", () => {
  it("delivers it once to the account's endpoint, signed, with the block, the news in words and no address", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    const made = await endpoint(t, userId, ["receipt_block.updated"]);
    await follow(t, DEV);
    await blockUpdate(t, 30);
    await run(t);
    expect(deliveries()).toHaveLength(1);
    const { init } = deliveries()[0]!;
    const body = String(init.body);
    expect(() => new Webhook(made.secret).verify(body, init.headers as Record<string, string>)).not.toThrow();
    const parsed = JSON.parse(body) as { type: string; data: Record<string, unknown> };
    expect(parsed.type).toBe("receipt_block.updated");
    expect(parsed.data).toEqual({
      block: BLOCK,
      form: "I-765",
      news: ["approved_past_25"],
      headline: `${BLOCK} passed 25% approved`,
      lines: [`30% of the block's I-765 cases are approved now (30 of 100), past 25%.`],
      counts: { total: 100, approved: 30, denied: 0, rfe: 0, waiting: 70 },
      observedOn: "2026-11-26",
      url: `https://permtracker.app/uscis-receipt-blocks/${BLOCK}#form=I-765`,
    });
    expect(body).not.toContain("@");

    // The same counts again are no news; a new milestone is.
    await blockUpdate(t, 30);
    await run(t);
    expect(deliveries()).toHaveLength(1);
    await blockUpdate(t, 55);
    await run(t);
    expect(deliveries()).toHaveLength(2);
    expect((JSON.parse(String(deliveries()[1]!.init.body)) as { data: { news: string[] } }).data.news).toEqual(["approved_past_50"]);
  });

  it("delivers it even when the email already told the same news first, and the email still goes", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    await endpoint(t, userId, ["receipt_block.updated"]);
    await follow(t, DEV);
    await blockUpdate(t, 30);
    await run(t);
    expect(deliveries()).toHaveLength(1);
    const emails = sent.filter((s) => s.url.includes("resend"));
    expect(emails.length).toBeGreaterThan(0);
    const row = (await t.run((ctx) => ctx.db.query("blockAlerts").first()))!;
    expect(row.toldKeys).toEqual(["m25:I-765"]);
  });

  it("delivers nothing for a follow still waiting for its click", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    await endpoint(t, userId, ["receipt_block.updated"]);
    await follow(t, DEV, { confirmedAt: undefined, pendingBlock: BLOCK, pendingForm: "I-765" });
    await follow(t, "someone@example.com");
    await blockUpdate(t, 30);
    await run(t);
    expect(deliveries()).toHaveLength(0);
  });

  it("delivers nothing to another account's endpoint", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    const other = await makeUser(t, "other@example.com");
    await endpoint(t, userId, ["receipt_block.updated"]);
    await endpoint(t, other, ["receipt_block.updated"], OTHER_HOOK);
    await follow(t, DEV);
    await blockUpdate(t, 30);
    await run(t);
    expect(deliveries()).toHaveLength(1);
    expect(deliveries(OTHER_HOOK)).toHaveLength(0);
  });

  it("never replays to a new endpoint what the email told before it", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    await follow(t, DEV);
    await blockUpdate(t, 30);
    await run(t);
    await endpoint(t, userId, ["receipt_block.updated"]);
    await blockUpdate(t, 30);
    await run(t);
    expect(deliveries()).toHaveLength(0);
  });

  it("starts over at a confirming click, as the email does", async () => {
    const t = createTestContext();
    const userId = await makeUser(t, DEV);
    await endpoint(t, userId, ["receipt_block.updated"]);
    const id = await follow(t, DEV);
    await blockUpdate(t, 30);
    await run(t);
    const row = (await t.run((ctx) => ctx.db.get(id)))!;
    expect(row.hookToldKeys).toEqual(["m25:I-765"]);
    // A form change, confirmed: what the page showed for the new form isn't news, and the old keys are gone.
    await t.run((ctx) => ctx.db.patch(id, { pendingBlock: BLOCK, pendingForm: "I-485" }));
    const token = await makeUnsubscribeToken(DEV, "unsubscribe-secret-for-tests", "block-confirm");
    await t.mutation(internal.blockAlerts.confirmByToken, { token });
    const after = (await t.run((ctx) => ctx.db.get(id)))!;
    expect(after.hookToldKeys).toBeUndefined();
  });
});
