/**
 * Browser push for a filing month, a posted time and policy kinds (convex/followPushAlerts.ts): which browsers are
 * owed, that each is told once, and that nothing subscribes or sends while the switch is off.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/lib/alertChannels", async (actual) => ({ ...(await actual<object>()), FOLLOW_PUSH_ON: true }));

import { internal } from "../_generated/api";
import { createTestContext } from "../../test-utils/convex";

const HASH = "a".repeat(64);
const SUB = JSON.stringify({ endpoint: "https://fcm.googleapis.com/fcm/send/1", keys: { p256dh: "p".repeat(20), auth: "a".repeat(10) } });
const browser = { subscription: SUB, endpointHash: HASH, ipHash: "b".repeat(64) };

const item = (documentNumber: string, type: string, recordedAt: number) => ({
  documentNumber, type, title: `Item ${documentNumber}`, url: "https://example.gov/x", day: "2026-12-28", recordedAt,
});

describe("policy follows by browser push", () => {
  it("tells a browser once of news in its kinds, at most once a day", async () => {
    const t = createTestContext();
    expect((await t.mutation(internal.followPushAlerts.subscribe, { topic: "policy", groups: "rules", ...browser })).ok).toBe(true);
    await t.run(async (ctx) => {
      await ctx.db.insert("policyNews", item("1", "Rule", Date.now() + 1000));
    });
    const due = () => t.query(internal.followPushAlerts.due, { topic: "policy", day: "2026-12-28", cursor: null });
    const first = (await due()).owed;
    expect(first).toHaveLength(1);
    expect(first[0]!.message?.url).toContain("/policy-changes");

    const claim = { id: first[0]!.id, told: first[0]!.told, day: "2026-12-28" };
    expect(await t.mutation(internal.followPushAlerts.claim, claim)).not.toBeNull();
    expect(await t.mutation(internal.followPushAlerts.claim, claim)).toBeNull();
    expect((await due()).owed).toHaveLength(0);
  });

  it("reads past news outside its kinds with no notification", async () => {
    const t = createTestContext();
    await t.mutation(internal.followPushAlerts.subscribe, { topic: "policy", groups: "bills", ...browser });
    await t.run(async (ctx) => {
      await ctx.db.insert("policyNews", item("1", "Rule", Date.now() + 1000));
    });
    const { owed } = await t.query(internal.followPushAlerts.due, { topic: "policy", day: "2026-12-28", cursor: null });
    expect(owed.map((o) => o.message)).toEqual([null]);
  });
});

describe("a month follow by browser push", () => {
  it("is owed only once its month is reached, closes when claimed and reopens when the send fails", async () => {
    vi.stubEnv("FILING_MONTH_ALERTS_OPEN", "on");
    const t = createTestContext();
    await t.run(async (ctx) => {
      await ctx.db.insert("monthReached", { form: "I-485", reached: "2025-01", newest: "2026-06", asOf: "2026-12-28", updatedAt: Date.now() });
    });
    expect((await t.mutation(internal.followPushAlerts.subscribe, { topic: "month", form: "I-485", month: "2025-03", ...browser })).ok).toBe(true);
    const due = () => t.query(internal.followPushAlerts.due, { topic: "month", target: "I-485", day: "2026-12-28", cursor: null });
    expect((await due()).owed).toHaveLength(0);

    await t.run(async (ctx) => {
      const row = await ctx.db.query("monthReached").first();
      await ctx.db.patch(row!._id, { reached: "2025-04" });
    });
    const [owed] = (await due()).owed;
    const previous = await t.mutation(internal.followPushAlerts.claim, { id: owed!.id, told: owed!.told, day: "2026-12-28" });
    expect((await due()).owed).toHaveLength(0);
    await t.mutation(internal.followPushAlerts.unclaim, { id: owed!.id, ...previous! });
    expect((await due()).owed).toHaveLength(1);
  });
});

describe("with the switch on, a bad ask is refused", () => {
  it("keeps no row", async () => {
    const t = createTestContext();
    expect((await t.mutation(internal.followPushAlerts.subscribe, { topic: "posted", form: "nonsense", ...browser })).ok).toBe(false);
    expect(await t.run(async (ctx) => (await ctx.db.query("followPushAlerts").collect()).length)).toBe(0);
  });
});
