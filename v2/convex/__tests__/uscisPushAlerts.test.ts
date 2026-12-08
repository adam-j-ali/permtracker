import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Browser notifications for a USCIS receipt and a receipt block (convex/uscisPushAlerts.ts, convex/blockPushAlerts.ts,
 * convex/alertPushSend.ts): the switch that keeps them off, the sign-up's guards in the order the public-endpoint
 * checklist wants, the receipt held for the checker like an email watch, the silent baseline, one notification per
 * move through the shared sender, and every way a row ends. Mocked at web-push; the switch is flipped per test.
 */

const flag = vi.hoisted(() => ({ on: true }));
vi.mock("../../src/lib/alertChannels", () => ({
  get USCIS_PUSH_ON() {
    return flag.on;
  },
  TELEGRAM_ON: false,
  TELEGRAM_RATINGS_ON: false,
}));
const sendNotification = vi.fn();
vi.mock("web-push", () => ({ setVapidDetails: vi.fn(), sendNotification }));

const { settleScheduled, finishScheduledNow, trackedTestContext: createTestContext } = await import("../../test-utils/convexSettle");
const { internal } = await import("../_generated/api");
const { RECEIPTS_PER_BROWSER, PUSH_BUDGETS } = await import("../lib/alertBudgets");
const { WATCHED_RECEIPTS_CAP } = await import("../lib/uscisWatch");

type T = ReturnType<typeof createTestContext>;

const sub = (n: number) => JSON.stringify({ endpoint: `https://fcm.googleapis.com/fcm/send/${n}`, keys: { p256dh: "p".repeat(20), auth: "a".repeat(10) } });
const hash = (s: string) => s.padStart(64, "0").slice(0, 64);
const R = "EAC3512345678";
const R2 = "IOE0000000011";
const BLOCK = "IOE09366";

const subscribeReceipt = (t: T, receipt = R, n = 1, ip = "ip1") =>
  t.mutation(internal.uscisPushAlerts.subscribe, { receipt, subscription: sub(n), endpointHash: hash(`e${n}`), ipHash: hash(ip) });
const receiptRows = (t: T) => t.run(async (ctx) => ctx.db.query("uscisPushAlerts").collect());
const held = (t: T, receipt = R) =>
  t.run(async (ctx) => ctx.db.query("uscisReceipts").withIndex("by_receipt", (q) => q.eq("receipt", receipt)).first());
const result = (receipt: string, status: string, group: "waiting" | "approved" | "none" = "waiting", checkedAt = Date.now()) => ({
  receipt,
  status,
  group,
  form: "I-485",
  checkedAt,
});
const pushed = () => sendNotification.mock.calls.map((c) => JSON.parse(String(c[1])) as { title: string; body: string; url: string; tag: string });

beforeEach(() => {
  flag.on = true;
  sendNotification.mockReset();
  sendNotification.mockResolvedValue({ statusCode: 201 });
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  vi.stubEnv("IP_HASH_SECRET", "test-ip-secret");
});

afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
});

describe("a receipt's browser notification: signing up", () => {
  it("is refused while the switch is off, before anything is written", async () => {
    flag.on = false;
    const t = createTestContext();
    const r = await subscribeReceipt(t);
    expect(r.ok).toBe(false);
    expect(await receiptRows(t)).toHaveLength(0);
    expect(await t.run(async (ctx) => ctx.db.query("rateLimits").take(5))).toHaveLength(0);
  });

  it("holds the receipt for the checker like an email watch, and takes the held status as its silent baseline", async () => {
    const t = createTestContext();
    await t.run(async (ctx) => {
      await ctx.db.insert("uscisReceipts", { receipt: R, watchers: 1, status: "Case Was Received" });
      await ctx.db.insert("uscisWatchMeta", { key: "main", receipts: 1 });
    });
    expect((await subscribeReceipt(t)).ok).toBe(true);
    expect((await held(t))?.watchers).toBe(2);
    expect((await receiptRows(t))[0]?.lastSeenStatus).toBe("Case Was Received");
    const watched = await t.query(internal.uscisAlerts.watchedReceipts, {});
    expect(watched.receipts).toContain(R);
  });

  it("makes a receipt nobody watched yet, and counts it against the beta", async () => {
    const t = createTestContext();
    expect((await subscribeReceipt(t, R2)).ok).toBe(true);
    expect((await held(t, R2))?.watchers).toBe(1);
    const meta = await t.run(async (ctx) => ctx.db.query("uscisWatchMeta").first());
    expect(meta?.receipts).toBe(1);
  });

  it("refuses a bad receipt or subscription before charging any limit", async () => {
    const t = createTestContext();
    expect((await subscribeReceipt(t, "hello")).ok).toBe(false);
    const badSub = await t.mutation(internal.uscisPushAlerts.subscribe, { receipt: R, subscription: "{}", endpointHash: hash("e1"), ipHash: hash("ip1") });
    expect(badSub.ok).toBe(false);
    expect(await t.run(async (ctx) => ctx.db.query("rateLimits").take(5))).toHaveLength(0);
  });

  it("says a repeat is already on, with one row, and lets one browser watch its allowance and no more", async () => {
    const t = createTestContext();
    await subscribeReceipt(t);
    const again = await subscribeReceipt(t);
    expect(again.message).toMatch(/already/);
    expect(await receiptRows(t)).toHaveLength(1);
    for (let i = 1; i < RECEIPTS_PER_BROWSER; i++) {
      const r = await subscribeReceipt(t, `EAC35${String(10000000 + i).padStart(8, "0")}`, 1, `ip${i % 10}`);
      expect(r.ok, `receipt ${i}`).toBe(true);
    }
    const over = await subscribeReceipt(t, "EAC3599999999", 1, "ip-last");
    expect(over.ok).toBe(false);
    expect(over.message).toMatch(new RegExp(`${RECEIPTS_PER_BROWSER} receipts`));
  });

  it("refuses a new receipt when the beta is full, spending nothing", async () => {
    const t = createTestContext();
    await t.run(async (ctx) => ctx.db.insert("uscisWatchMeta", { key: "main", receipts: WATCHED_RECEIPTS_CAP }));
    const r = await subscribeReceipt(t, R2);
    expect(r.ok).toBe(false);
    expect(r.full).toBe(true);
    expect(await receiptRows(t)).toHaveLength(0);
    const global = await t.run(async (ctx) => (await ctx.db.query("rateLimits").collect()).filter((x) => x.action === PUSH_BUDGETS.receiptSubscribe.key));
    expect(global).toHaveLength(0);
  });

  it("stops every receipt of a browser and lets go of a receipt nobody else holds", async () => {
    const t = createTestContext();
    await subscribeReceipt(t);
    const stopped = await t.mutation(internal.uscisPushAlerts.stop, { endpointHash: hash("e1") });
    expect(stopped.closed).toBe(1);
    expect(await held(t)).toBeNull();
    expect((await receiptRows(t))[0]?.closedAt).toBeTypeOf("number");
    // Back again: its own row reopens with a fresh baseline.
    expect((await subscribeReceipt(t)).ok).toBe(true);
    const rows = await receiptRows(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.closedAt).toBeUndefined();
  });
});

describe("a receipt's browser notification: what the checker finds", () => {
  it("is silent on the first status found, then sends one notification per move, once", async () => {
    const t = createTestContext();
    await subscribeReceipt(t, R2);
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    await finishScheduledNow(t);
    expect(sendNotification).not.toHaveBeenCalled();
    expect((await receiptRows(t))[0]?.lastSeenStatus).toBe("Case Was Received");

    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Interview Was Scheduled")] });
    await finishScheduledNow(t);
    expect(pushed()).toEqual([
      {
        title: `USCIS updated ${R2}`,
        body: "USCIS changed the status from Case Was Received to Interview Was Scheduled. Tap to open the receipt.",
        tag: `receipt-${R2}`,
        url: `https://permtracker.app/uscis-case-status?receipt=${R2}`,
      },
    ]);
    // The same status again owes nothing.
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Interview Was Scheduled")] });
    await finishScheduledNow(t);
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("says nothing for a receipt USCIS can't find", async () => {
    const t = createTestContext();
    await subscribeReceipt(t, R2);
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "", "none")] });
    await finishScheduledNow(t);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("schedules nothing while the switch is off", async () => {
    const t = createTestContext();
    await subscribeReceipt(t, R2);
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    flag.on = false;
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Approved", "approved")] });
    const jobs = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("alertPushSend")));
    expect(jobs).toHaveLength(0);
    await finishScheduledNow(t);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("closes a subscription the push service calls gone, and lets go of its receipt", async () => {
    const t = createTestContext();
    await subscribeReceipt(t, R2);
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    sendNotification.mockRejectedValue(Object.assign(new Error("gone"), { statusCode: 410 }));
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Approved", "approved")] });
    await finishScheduledNow(t);
    expect((await receiptRows(t))[0]?.closedAt).toBeTypeOf("number");
    expect(await held(t, R2)).toBeNull();
  });

  it("puts a failed send back for the next check, and closes after five failures in a row", async () => {
    const t = createTestContext();
    await subscribeReceipt(t, R2);
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Received")] });
    sendNotification.mockRejectedValue(Object.assign(new Error("busy"), { statusCode: 503 }));
    const out = await t.action(internal.alertPushSend.sendForReceipts, { receipts: [R2] });
    expect(out).toEqual({ sent: 0, closed: 0, failed: 0 });
    await t.run(async (ctx) => {
      const held = await ctx.db.query("uscisReceipts").first();
      await ctx.db.patch(held!._id, { status: "Case Was Approved" });
    });
    for (let i = 1; i <= 5; i++) {
      const r = await t.action(internal.alertPushSend.sendForReceipts, { receipts: [R2] });
      expect(r.failed, `run ${i}`).toBe(1);
      const row = (await receiptRows(t))[0]!;
      expect(row.lastSeenStatus).toBe("Case Was Received");
      expect(row.failures).toBe(i);
      if (i < 5) expect(row.closedAt).toBeUndefined();
      else expect(row.closedAt).toBeTypeOf("number");
    }
  });

  it("ends with the receipt's email watches a year after a final decision", async () => {
    const t = createTestContext();
    await subscribeReceipt(t, R2);
    const yearAgo = Date.now() - 400 * 24 * 60 * 60 * 1000;
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Approved", "approved", yearAgo)] });
    await t.mutation(internal.uscisAlerts.recordResults, { results: [result(R2, "Case Was Approved", "approved")] });
    await finishScheduledNow(t);
    expect((await receiptRows(t))[0]?.closedAt).toBeTypeOf("number");
    expect(await held(t, R2)).toBeNull();
  });
});

describe("a receipt block's browser notification", () => {
  const counts = (approved: number) => ({ total: 400, approved, denied: 10, rfe: 20, waiting: 370 - approved });
  const subscribeBlock = (t: T, form?: string, n = 1) =>
    t.mutation(internal.blockPushAlerts.subscribe, { block: BLOCK, form, subscription: sub(n), endpointHash: hash(`b${n}`), ipHash: hash("ip1") });
  const load = (t: T, approved: number) =>
    t.mutation(internal.blockAlerts.recordUpdate, {
      asOf: "2026-11-29",
      blocks: [{ block: BLOCK, every: false, checked: 400, byForm: { "I-765": counts(approved) } }],
    });
  const blockRows = (t: T) => t.run(async (ctx) => ctx.db.query("blockPushAlerts").collect());

  it("is refused while the switch is off", async () => {
    flag.on = false;
    const t = createTestContext();
    expect((await subscribeBlock(t, "I-765")).ok).toBe(false);
    expect(await blockRows(t)).toHaveLength(0);
  });

  it("marks what the page already showed as told, then sends each new piece of news once", async () => {
    const t = createTestContext();
    await load(t, 110); // past a quarter already
    await finishScheduledNow(t);
    expect((await subscribeBlock(t, "I-765")).ok).toBe(true);
    expect((await blockRows(t))[0]?.toldKeys).toEqual(["m25:I-765"]);

    await load(t, 210); // past a half now
    await finishScheduledNow(t);
    expect(pushed()).toHaveLength(1);
    expect(pushed()[0]).toMatchObject({ title: `${BLOCK} passed 50% approved`, url: `https://permtracker.app/uscis-receipt-blocks/${BLOCK}#form=I-765` });

    await load(t, 215);
    await finishScheduledNow(t);
    expect(sendNotification).toHaveBeenCalledTimes(1);
  });

  it("follows another form of the same block from the same browser, without a second row", async () => {
    const t = createTestContext();
    await subscribeBlock(t, "I-765");
    const other = await subscribeBlock(t, "I-485");
    expect(other.ok).toBe(true);
    const rows = await blockRows(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.form).toBe("I-485");
  });

  it("puts failed news back for the next load", async () => {
    const t = createTestContext();
    await subscribeBlock(t, "I-765");
    sendNotification.mockRejectedValue(Object.assign(new Error("busy"), { statusCode: 500 }));
    await load(t, 210);
    await finishScheduledNow(t);
    const row = (await blockRows(t))[0]!;
    expect(row.toldKeys).toEqual([]);
    expect(row.failures).toBe(1);
  });

  it("stops every block of a browser", async () => {
    const t = createTestContext();
    await subscribeBlock(t, "I-765");
    const stopped = await t.mutation(internal.blockPushAlerts.stop, { endpointHash: hash("b1") });
    expect(stopped.closed).toBe(1);
    await load(t, 210);
    await finishScheduledNow(t);
    expect(sendNotification).not.toHaveBeenCalled();
  });
});

describe("the push routes", () => {
  const post = (t: T, path: string, body: unknown) =>
    t.fetch(path, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://permtracker.app" }, body: JSON.stringify(body) });

  it("answer 404 to a sign-up while the switch is off, and stop works anyway", async () => {
    flag.on = false;
    const t = createTestContext();
    expect((await post(t, "/uscis-alert/push", { receipt: R, subscription: sub(1) })).status).toBe(404);
    expect((await post(t, "/block-alert/push", { block: BLOCK, subscription: sub(1) })).status).toBe(404);
    const stop = await post(t, "/uscis-alert/push/stop", { endpoint: "https://fcm.googleapis.com/fcm/send/1" });
    expect(stop.status).toBe(200);
    expect((await post(t, "/block-alert/push/stop", { endpoint: "https://fcm.googleapis.com/fcm/send/1" })).status).toBe(200);
  });

  it("sign a browser up, and a stop with its endpoint ends it", async () => {
    const t = createTestContext();
    const on = await post(t, "/uscis-alert/push", { receipt: R2, subscription: sub(7) });
    expect(on.status).toBe(200);
    const block = await post(t, "/block-alert/push", { block: BLOCK, form: "I-765", subscription: sub(7) });
    expect(block.status).toBe(200);
    expect((await post(t, "/uscis-alert/push", { receipt: "x".repeat(41), subscription: sub(7) })).status).toBe(400);
    const stop = await post(t, "/uscis-alert/push/stop", { endpoint: "https://fcm.googleapis.com/fcm/send/7" });
    expect(((await stop.json()) as { closed: number }).closed).toBe(1);
  });
});
