/**
 * With its switches off (RECEIPT_ALERT_ONE_CLICK, ALERT_NEWS_IN_APP), the app's receipt alert starts the way the
 * lookup's does: a confirmation email first, even for an account whose address sign-in proved, and no receipt or block
 * news reaches the notifications. Both are on while the Privacy Policy names them (policy-covers-switches.test.ts);
 * this holds the way back should either be turned off.
 */
import { describe, expect, it, vi } from "vitest";
import {
  createAuthenticatedContext,
  createTestContext,
  clearNotifications,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { RECEIPT_ALERT_ONE_CLICK } from "../lib/caseReceipts";
import { ALERT_NEWS_IN_APP } from "../lib/receiptNotifications";

vi.mock("../lib/caseReceipts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/caseReceipts")>()),
  RECEIPT_ALERT_ONE_CLICK: false,
}));
vi.mock("../lib/receiptNotifications", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/receiptNotifications")>()),
  ALERT_NEWS_IN_APP: false,
}));

setupSchedulerTests();

describe("the app's receipt alert with its switches off", () => {
  it("reads the switches as off here", () => {
    expect(RECEIPT_ALERT_ONE_CLICK).toBe(false);
    expect(ALERT_NEWS_IN_APP).toBe(false);
  });

  it("puts no receipt or block news in the notifications while the notices are held", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Owner");
    const email = await t.run(async (ctx) => {
      const u = (await ctx.db.get(user.userId))!;
      await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: u.email! });
      return u.email!.toLowerCase();
    });
    await user.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", i485ReceiptNumber: "IOE0000000001" });
    await finishScheduledFunctions(t);
    await clearNotifications(t);
    const follow = await t.run(async (ctx) => {
      await ctx.db.insert("uscisWatches", { email, receipt: "IOE0000000001", createdAt: 1, confirmedAt: 1, lastAlertedStatus: "Case Was Received" });
      await ctx.db.insert("uscisReceipts", { receipt: "IOE0000000001", watchers: 1, status: "Case Was Received", group: "waiting", checkedAt: 1 });
      return await ctx.db.insert("blockAlerts", { email, block: "IOE00000", confirmedAt: 1, createdAt: 1 });
    });
    await t.mutation(internal.uscisAlerts.recordResults, {
      results: [{ receipt: "IOE0000000001", status: "Case Was Approved", group: "approved", form: "I-485", checkedAt: 2 }],
    });
    await t.mutation(internal.blockAlerts.recordTold, { id: follow, keys: ["every"], title: "Every number in IOE00000 has been checked" });
    vi.advanceTimersByTime(1);
    await t.finishInProgressScheduledFunctions();
    expect(await t.run((ctx) => ctx.db.query("notifications").take(5))).toEqual([]);
  });

  it("asks even a proved address to confirm by email, and watches nothing until it does", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Owner");
    const email = await t.run(async (ctx) => {
      const u = (await ctx.db.get(user.userId))!;
      await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: u.email! });
      return u.email!.toLowerCase();
    });
    const caseId = await user.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", i140ReceiptNumber: "LIN5590000001" });
    await finishScheduledFunctions(t);

    const reply = await user.mutation(api.caseReceipts.watch, { caseId, field: "i140ReceiptNumber" });
    expect(reply.state).toBe("pending");
    const rows = await t.run((ctx) => ctx.db.query("uscisWatches").withIndex("by_email", (q) => q.eq("email", email)).take(5));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.confirmedAt).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.query("uscisReceipts").take(5))).toEqual([]);
  });
});
