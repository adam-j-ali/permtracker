/**
 * A watched receipt's new status and a followed block's news reach the signed-in app's notifications for the account
 * that proved the address and accepted the policy that names them (RECEIPT_NEWS_VERSION), linked to its case holding
 * the receipt; never for an address no account proved, nor for an account that hasn't accepted.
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
import { POLICY_BASELINE_VERSION, RECEIPT_NEWS_VERSION } from "../lib/policyConsent";

setupSchedulerTests();

// The notices as they run with their Privacy Policy line (caseReceiptsConfirmFirst.test.ts holds the off path).
vi.mock("../lib/receiptNotifications", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/receiptNotifications")>()),
  ALERT_NEWS_IN_APP: true,
}));

const RECEIPT = "IOE0000000001";

async function account(verified: boolean, accepted: string | null = RECEIPT_NEWS_VERSION) {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, "Owner");
  const email = await t.run(async (ctx) => {
    const u = (await ctx.db.get(user.userId))!;
    if (verified) await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: u.email! });
    // null: an account that never accepted anything, as every account opened before the consent versions began.
    if (accepted !== null) await ctx.db.patch(user.userId, { policyAcceptedVersion: accepted, policyAcceptedAt: 1 });
    return u.email!.toLowerCase();
  });
  const caseId = await user.mutation(api.cases.create, {
    employerName: "Acme",
    positionTitle: "Engineer",
    greenCardPath: "adjustment",
    i485ReceiptNumber: RECEIPT,
  });
  await finishScheduledFunctions(t);
  await clearNotifications(t);
  // A confirmed watch told about "Case Was Received", the receipt's status as held.
  await t.run(async (ctx) => {
    await ctx.db.insert("uscisWatches", { email, receipt: RECEIPT, createdAt: 1, confirmedAt: 1, lastAlertedStatus: "Case Was Received" });
    await ctx.db.insert("uscisReceipts", { receipt: RECEIPT, watchers: 1, status: "Case Was Received", group: "waiting", checkedAt: 1 });
  });
  return { t, user, email, caseId };
}

/** The notices, once the ones scheduled at once have run (the alert email, minutes on, stays unsent). */
async function notices(t: ReturnType<typeof createTestContext>) {
  vi.advanceTimersByTime(1);
  await t.finishInProgressScheduledFunctions();
  return await t.run((ctx) => ctx.db.query("notifications").collect());
}

describe("the receipt alert's news in the app's notifications", () => {
  it("adds a watched receipt's new status for the account that proved the address, on its case", async () => {
    const { t, user, caseId } = await account(true);
    await t.mutation(internal.uscisAlerts.recordResults, {
      results: [{ receipt: RECEIPT, status: "Case Was Approved", group: "approved", form: "I-485", checkedAt: 2 }],
    });
    const [n] = await notices(t);
    expect(n).toMatchObject({
      userId: user.userId,
      caseId,
      type: "status_change",
      title: "USCIS updated the I-485",
      message: "USCIS now shows “Case Was Approved” for the I-485 on the case for Engineer at Acme.",
      priority: "high",
      isRead: false,
      emailSent: false,
    });
  });

  it("never keeps the receipt number in a notice, since a stop deletes the number", async () => {
    const { t } = await account(true);
    await t.mutation(internal.uscisAlerts.recordResults, {
      results: [{ receipt: RECEIPT, status: "Case Was Approved", group: "approved", form: "I-485", checkedAt: 2 }],
    });
    const [n] = await notices(t);
    expect(JSON.stringify(n)).not.toContain(RECEIPT);
  });

  it("adds nothing for a watched receipt that isn't saved on any of the account's cases", async () => {
    const { t, email } = await account(true);
    await t.run(async (ctx) => {
      await ctx.db.insert("uscisWatches", { email, receipt: "EAC3512345678", createdAt: 1, confirmedAt: 1, lastAlertedStatus: "Case Was Received" });
      await ctx.db.insert("uscisReceipts", { receipt: "EAC3512345678", watchers: 1, status: "Case Was Received", group: "waiting", checkedAt: 1 });
    });
    await t.mutation(internal.uscisAlerts.recordResults, {
      results: [{ receipt: "EAC3512345678", status: "Case Was Approved", group: "approved", form: "I-140", checkedAt: 2 }],
    });
    expect(await notices(t)).toEqual([]);
  });

  it("adds nothing when the status didn't move, and once per move", async () => {
    const { t } = await account(true);
    const same = { receipt: RECEIPT, status: "Case Was Received", group: "waiting" as const, form: "I-485", checkedAt: 2 };
    await t.mutation(internal.uscisAlerts.recordResults, { results: [same] });
    expect(await notices(t)).toEqual([]);
    const moved = { ...same, status: "Case Is Being Actively Reviewed By USCIS", checkedAt: 3 };
    await t.mutation(internal.uscisAlerts.recordResults, { results: [moved] });
    await t.mutation(internal.uscisAlerts.recordResults, { results: [{ ...moved, checkedAt: 4 }] });
    expect(await notices(t)).toHaveLength(1);
    expect((await notices(t))[0]!.priority).toBe("normal");
  });

  it("adds nothing for an address no account proved", async () => {
    const { t } = await account(false);
    await t.mutation(internal.uscisAlerts.recordResults, {
      results: [{ receipt: RECEIPT, status: "Case Was Approved", group: "approved", form: "I-485", checkedAt: 2 }],
    });
    expect(await notices(t)).toEqual([]);
  });

  it("adds a followed block's news, linked to the case with a receipt in the block", async () => {
    const { t, user, email, caseId } = await account(true);
    const id = await t.run((ctx) =>
      ctx.db.insert("blockAlerts", { email, block: "IOE00000", confirmedAt: 1, createdAt: 1 }),
    );
    await t.mutation(internal.blockAlerts.recordTold, {
      id,
      keys: ["every"],
      title: "Every number in IOE00000 has been checked",
      line: "Of its 1,234 I-485 cases, 62% are approved.",
    });
    const [n] = await notices(t);
    expect(n).toMatchObject({
      userId: user.userId,
      caseId,
      type: "system",
      title: "Every number in IOE00000 has been checked",
      message: "Of its 1,234 I-485 cases, 62% are approved.",
    });
  });

  it("records a block's news without a notice when the sender gives no words, as before", async () => {
    const { t, email } = await account(true);
    const id = await t.run((ctx) => ctx.db.insert("blockAlerts", { email, block: "IOE00000", confirmedAt: 1, createdAt: 1 }));
    await t.mutation(internal.blockAlerts.recordTold, { id, keys: ["every"] });
    expect(await notices(t)).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get(id)))!.toldKeys).toEqual(["every"]);
  });

  it("adds nothing for an account that hasn't accepted the policy naming the notices, until it does", async () => {
    for (const accepted of [null, POLICY_BASELINE_VERSION]) {
      const { t, user, email } = await account(true, accepted);
      await t.mutation(internal.uscisAlerts.recordResults, {
        results: [{ receipt: RECEIPT, status: "Case Was Approved", group: "approved", form: "I-485", checkedAt: 2 }],
      });
      const id = await t.run((ctx) => ctx.db.insert("blockAlerts", { email, block: "IOE00000", confirmedAt: 1, createdAt: 1 }));
      await t.mutation(internal.blockAlerts.recordTold, { id, keys: ["every"], title: "Every number in IOE00000 has been checked" });
      expect(await notices(t)).toEqual([]);

      await t.run((ctx) => ctx.db.patch(user.userId, { policyAcceptedVersion: RECEIPT_NEWS_VERSION, policyAcceptedAt: 3 }));
      await t.mutation(internal.uscisAlerts.recordResults, {
        results: [{ receipt: RECEIPT, status: "Card Was Mailed To Me", group: "approved", form: "I-485", checkedAt: 4 }],
      });
      expect((await notices(t)).map((n) => n.title)).toEqual(["USCIS updated the I-485"]);
    }
  });
});
