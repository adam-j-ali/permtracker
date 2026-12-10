/**
 * USCIS's record held against the receipts saved on a case: the checker's answer moves a receipt typed on the wrong
 * step of the person's own road, fills its dates with the day USCIS received it, corrects a date that differs, and
 * tells the person in the app; "keep mine" puts it back. A receipt the checker already read is checked the moment
 * it's saved. The check's record is the server's alone.
 */
import { describe, expect, it, vi } from "vitest";
import {
  createAuthenticatedContext,
  createTestContext,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { RECEIPT_NEWS_VERSION } from "../lib/policyConsent";

setupSchedulerTests();

vi.mock("../lib/caseReceipts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/caseReceipts")>()),
  RECEIPT_ALERT_ONE_CLICK: true,
}));

const TYPO = "MSC5590000932";

async function owner() {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, "Owner");
  await t.run(async (ctx) => {
    const u = (await ctx.db.get(user.userId))!;
    await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: u.email! });
    await ctx.db.patch(user.userId, { policyAcceptedVersion: RECEIPT_NEWS_VERSION, policyAcceptedAt: 1 });
  });
  return { t, user };
}

const road = async (t: ReturnType<typeof createTestContext>) =>
  (await t.run(async (ctx) => (await ctx.db.query("cases").collect()).find((c) => c.ownRoad === true)))!;

const answer = (over: Record<string, unknown> = {}) => ({
  receipt: TYPO,
  status: "Case Was Received",
  group: "waiting" as const,
  form: "I-485",
  checkedAt: 2_000,
  uscisOn: "2025-02-27",
  ...over,
});

describe("a receipt held against USCIS's record", () => {
  it("moves a receipt typed on the wrong step of the person's road, dates it, and says so", async () => {
    const { t, user } = await owner();
    await user.mutation(api.myRoad.add, { number: TYPO, form: "I-130" });
    expect((await road(t)).i130ReceiptNumber).toBe(TYPO);

    await t.mutation(internal.uscisAlerts.recordResults, { results: [answer()] });
    await finishScheduledFunctions(t);

    const c = await road(t);
    expect(c.i130ReceiptNumber).toBeUndefined();
    expect(c.i485ReceiptNumber).toBe(TYPO);
    expect(c.i485FilingDate).toBe("2025-02-27");
    expect(c.i485ReceiptDate).toBe("2025-02-27");
    const told = await t.run((ctx) => ctx.db.query("notifications").collect());
    expect(told.map((n) => n.title)).toContain("Receipt moved to your I-485");
  });

  it("puts the receipt back where the person typed it, and leaves it there on the next answer", async () => {
    const { t, user } = await owner();
    await user.mutation(api.myRoad.add, { number: TYPO, form: "I-130" });
    await t.mutation(internal.uscisAlerts.recordResults, { results: [answer()] });
    await finishScheduledFunctions(t);
    const caseId = (await road(t))._id;

    const kept = await user.mutation(api.receiptChecks.keepMine, { caseId, field: "i485ReceiptNumber", what: "form" });
    expect(kept.ok).toBe(true);
    expect((await road(t)).i130ReceiptNumber).toBe(TYPO);

    await t.mutation(internal.uscisAlerts.recordResults, { results: [answer({ status: "Case Was Approved", group: "approved", checkedAt: 3_000, uscisOn: "2026-12-01" })] });
    await finishScheduledFunctions(t);
    expect((await road(t)).i130ReceiptNumber).toBe(TYPO);
  });

  it("corrects a typed receipt date on the road to USCIS's day, and puts the typed one back on keep", async () => {
    const { t, user } = await owner();
    await user.mutation(api.myRoad.add, { number: TYPO, form: "I-485" });
    const caseId = (await road(t))._id;
    await user.mutation(api.cases.update, { id: caseId, i485FilingDate: "2025-03-03", i485ReceiptDate: "2025-03-03" });
    await t.mutation(internal.uscisAlerts.recordResults, { results: [answer()] });
    await finishScheduledFunctions(t);
    expect((await road(t)).i485ReceiptDate).toBe("2025-02-27");

    await user.mutation(api.receiptChecks.keepMine, { caseId, field: "i485ReceiptNumber", what: "date" });
    expect((await road(t)).i485ReceiptDate).toBe("2025-03-03");
  });

  it("checks a receipt the checker already read the moment it's saved on the road", async () => {
    const { t, user } = await owner();
    await t.run(async (ctx) => {
      await ctx.db.insert("uscisReceipts", { receipt: TYPO, watchers: 1, status: "Case Was Received", group: "waiting", form: "I-485", checkedAt: 1_000 });
      await ctx.db.insert("uscisReceiptSteps", { receipt: TYPO, status: "Case Was Received", group: "waiting", form: "I-485", seenAt: 1_000, uscisOn: "2025-02-27" });
    });
    const r = await user.mutation(api.myRoad.add, { number: TYPO, form: "I-130" });
    expect(r.message).toContain("Form I-485");
    const c = await road(t);
    expect(c.i485ReceiptNumber).toBe(TYPO);
    expect(c.i485FilingDate).toBe("2025-02-27");
  });

  it("keeps the check's record out of a person's own edit", async () => {
    const { t, user } = await owner();
    await user.mutation(api.myRoad.add, { number: TYPO, form: "I-485" });
    const caseId = (await road(t))._id;
    await expect(
      user.mutation(api.cases.update, { id: caseId, receiptChecks: {} } as never),
    ).rejects.toThrow();
  });
});

describe("what a save hands back", () => {
  it("applies nothing held for a receipt the account doesn't watch with a confirmed alert", async () => {
    const t = createTestContext();
    // An account with no proved address: its receipt alert waits for the confirmation email, so nothing is applied.
    const user = await createAuthenticatedContext(t, "Unproved");
    await t.run(async (ctx) => {
      await ctx.db.insert("uscisReceipts", { receipt: TYPO, watchers: 1, status: "Case Was Received", group: "waiting", form: "I-485", checkedAt: 1_000 });
      await ctx.db.insert("uscisReceiptSteps", { receipt: TYPO, status: "Case Was Received", group: "waiting", form: "I-485", seenAt: 1_000, uscisOn: "2025-02-27" });
    });
    const r = await user.mutation(api.myRoad.add, { number: TYPO, form: "I-130" });
    expect(r.message).not.toContain("I-485");
    const c = await road(t);
    expect(c.i130ReceiptNumber).toBe(TYPO);
    expect(c.i485FilingDate).toBeUndefined();
  });
});

describe("an I-130 receipt starts the family road", () => {
  it("makes an empty road family-based when its first number is an I-130 receipt", async () => {
    const { t, user } = await owner();
    await user.mutation(api.myRoad.start, {});
    await user.mutation(api.myRoad.add, { number: "IOE0000000086", form: "I-130" });
    const c = await road(t);
    expect(c.caseBasis).toBe("family");
    expect(c.i130ReceiptNumber).toBe("IOE0000000086");
  });
});
