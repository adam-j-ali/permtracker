/**
 * The receipts on a saved case in the signed-in app: each one's alert state, the one-click alert for a proved
 * address, the double opt-in for an unproved one, and the stop, all on the receipt alert's own table.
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
import { RECEIPT_NEWS_VERSION } from "../lib/policyConsent";
import { MAX_RECEIPTS_ON_SAVED_CASES, MAX_RECEIPTS_PER_ADDRESS } from "../lib/uscisWatch";

setupSchedulerTests();

// The one-click start and the in-app news, as they run with their Privacy Policy lines (caseReceiptsConfirmFirst.test.ts holds the off path).
vi.mock("../lib/caseReceipts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/caseReceipts")>()),
  RECEIPT_ALERT_ONE_CLICK: true,
}));
vi.mock("../lib/receiptNotifications", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/receiptNotifications")>()),
  ALERT_NEWS_IN_APP: true,
}));

const CASE = {
  employerName: "Acme",
  positionTitle: "Engineer",
  i140FilingDate: "2024-06-01",
  i140ApprovalDate: "2024-09-01",
  i140ReceiptNumber: "LIN5590000001",
  greenCardPath: "adjustment" as const,
  i485FilingDate: "2025-01-10",
  i485ReceiptNumber: "ioe 0000 0000 01",
  eadReceiptNumber: "IOE0000000002",
};

async function owner(verified: boolean, name = "Owner") {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, name);
  const email = await t.run(async (ctx) => {
    const u = (await ctx.db.get(user.userId))!;
    if (verified) {
      await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: u.email! });
    }
    // An account opened today holds the current policy version from sign-up (convex/auth.ts), so the news reaches it.
    await ctx.db.patch(user.userId, { policyAcceptedVersion: RECEIPT_NEWS_VERSION, policyAcceptedAt: 1 });
    return u.email!.toLowerCase();
  });
  return { t, user, email };
}

const watches = (t: ReturnType<typeof createTestContext>) => t.run((ctx) => ctx.db.query("uscisWatches").collect());
const held = (t: ReturnType<typeof createTestContext>) => t.run((ctx) => ctx.db.query("uscisReceipts").collect());

describe("a case's receipts in the app", () => {
  it("lists each receipt on the case with its form, read as the alert reads it, none watched yet", async () => {
    const { t, user } = await owner(true);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);

    const got = await user.query(api.caseReceipts.forCase, { caseId });
    expect(got).toMatchObject({ verified: true, canWatch: true });
    expect(got!.receipts.map((r) => [r.field, r.form, r.receipt, r.watch.state])).toEqual([
      ["i140ReceiptNumber", "I-140", "LIN5590000001", "off"],
      ["i485ReceiptNumber", "I-485", "IOE0000000001", "off"],
      ["eadReceiptNumber", "I-765", "IOE0000000002", "off"],
    ]);
    expect(got!.receipts[0]!.caseLabel).toBe("Acme");
  });

  it("carries each receipt's own filing and decision days", async () => {
    const { t, user } = await owner(true);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    const days = async () => (await user.query(api.caseReceipts.forCase, { caseId }))!.receipts.map((r) => r.days);

    expect(await days()).toEqual([
      { filed: "2024-06-01", received: null, approved: "2024-09-01", denied: null },
      { filed: "2025-01-10", received: null, approved: null, denied: null },
      { filed: null, received: null, approved: null, denied: null },
    ]);
    await t.run((ctx) => ctx.db.patch(caseId, { i485DenialDate: "2025-08-01" }));
    expect((await days())[1]!.denied).toBe("2025-08-01");
  });

  it("watches a receipt at once for a proved address, on the receipt alert's own table", async () => {
    const { t, user, email } = await owner(true);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);

    const reply = await user.mutation(api.caseReceipts.watch, { caseId, field: "i485ReceiptNumber" });
    expect(reply.state).toBe("on");
    const [row] = await watches(t);
    expect(row).toMatchObject({ email, receipt: "IOE0000000001", source: "case" });
    expect(row!.confirmedAt).toBeTypeOf("number");
    expect(await held(t)).toEqual([expect.objectContaining({ receipt: "IOE0000000001", watchers: 1 })]);

    const after = await user.query(api.caseReceipts.forCase, { caseId });
    expect(after!.receipts.find((r) => r.field === "i485ReceiptNumber")!.watch.state).toBe("on");
  });

  it("shows the status the alert's checker last read for a watched receipt", async () => {
    const { t, user } = await owner(true);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    await user.mutation(api.caseReceipts.watch, { caseId, field: "i485ReceiptNumber" });
    await t.run(async (ctx) => {
      const r = (await ctx.db.query("uscisReceipts").first())!;
      await ctx.db.patch(r._id, { status: "Case Was Approved", group: "approved", form: "I-485", checkedAt: 1_000, changedAt: 900 });
    });
    const got = await user.query(api.caseReceipts.forCase, { caseId });
    expect(got!.receipts.find((r) => r.field === "i485ReceiptNumber")!.watch).toEqual({
      state: "on",
      status: "Case Was Approved",
      group: "approved",
      checkedAt: 1_000,
      changedAt: 900,
      notFound: false,
    });
  });

  it("sends an unproved address the ordinary confirmation, and waits for its click", async () => {
    const { t, user, email } = await owner(false);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);

    const reply = await user.mutation(api.caseReceipts.watch, { caseId, field: "eadReceiptNumber" });
    expect(reply.state).toBe("pending");
    const [row] = await watches(t);
    expect(row).toMatchObject({ email, receipt: "IOE0000000002" });
    expect(row!.confirmedAt).toBeUndefined();
    expect(await held(t)).toEqual([]);
    const got = await user.query(api.caseReceipts.forCase, { caseId });
    expect(got!.receipts.find((r) => r.field === "eadReceiptNumber")!.watch.state).toBe("pending");
  });

  it("stops a watch: the row goes, and the receipt with its last watcher", async () => {
    const { t, user } = await owner(true);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    await user.mutation(api.caseReceipts.watch, { caseId, field: "i140ReceiptNumber" });

    const reply = await user.mutation(api.caseReceipts.stop, { receipt: "lin5590000001" });
    expect(reply.state).toBe("off");
    expect(await watches(t)).toEqual([]);
    expect(await held(t)).toEqual([]);
  });

  it("never touches another address's watch of the same receipt", async () => {
    const { t, user } = await owner(true);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    await user.mutation(api.caseReceipts.watch, { caseId, field: "i140ReceiptNumber" });
    await t.run(async (ctx) => {
      await ctx.db.insert("uscisWatches", { email: "someone@example.com", receipt: "LIN5590000001", createdAt: 1, confirmedAt: 1 });
      const r = (await ctx.db.query("uscisReceipts").first())!;
      await ctx.db.patch(r._id, { watchers: 2 });
    });
    await user.mutation(api.caseReceipts.stop, { receipt: "LIN5590000001" });
    expect((await watches(t)).map((w) => w.email)).toEqual(["someone@example.com"]);
    expect(await held(t)).toEqual([expect.objectContaining({ watchers: 1 })]);
  });

  it("lets a firm watch its clients' receipts past the public sign-up's ceiling", async () => {
    // A firm's saved client cases are checked like the account holder's own (the owner, Nov 23 2026): the public
    // sign-up's 25 is for one person's filings, so a receipt saved on the account's own case has its own allowance.
    const { t, user, email } = await owner(true);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < MAX_RECEIPTS_PER_ADDRESS + 5; i++) {
        await ctx.db.insert("uscisWatches", { email, receipt: `EAC35${String(i).padStart(8, "0")}`, createdAt: 1 });
      }
    });
    const reply = await user.mutation(api.caseReceipts.watch, { caseId, field: "i485ReceiptNumber" });
    expect(reply.state).toBe("on");
    expect(MAX_RECEIPTS_ON_SAVED_CASES).toBeGreaterThan(MAX_RECEIPTS_PER_ADDRESS);
  });

  it("refuses a new watch past the address's ceiling, and says so plainly to its own account", async () => {
    const { t, user, email } = await owner(true);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    await t.run(async (ctx) => {
      for (let i = 0; i < MAX_RECEIPTS_ON_SAVED_CASES; i++) {
        await ctx.db.insert("uscisWatches", { email, receipt: `EAC35${String(i).padStart(8, "0")}`, createdAt: 1 });
      }
    });
    const reply = await user.mutation(api.caseReceipts.watch, { caseId, field: "i485ReceiptNumber" });
    expect(reply.state).toBe("off");
    expect(reply.message).toContain(String(MAX_RECEIPTS_ON_SAVED_CASES));
    expect((await watches(t)).some((w) => w.receipt === "IOE0000000001")).toBe(false);
  });

  it("can't read or watch a receipt on someone else's case", async () => {
    const { t, user } = await owner(true);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    const other = await createAuthenticatedContext(t, "Other");
    expect(await other.query(api.caseReceipts.forCase, { caseId })).toBeNull();
    await expect(other.mutation(api.caseReceipts.watch, { caseId, field: "i485ReceiptNumber" })).rejects.toThrow();
    expect(await watches(t)).toEqual([]);
  });

  it("lists every receipt on every live case for the dashboard, and none from a deleted one", async () => {
    const { t, user } = await owner(true);
    const first = await user.mutation(api.cases.create, CASE);
    const second = await user.mutation(api.cases.create, {
      employerName: "Beta",
      positionTitle: "Analyst",
      i140ReceiptNumber: "SRC6012345678",
    });
    const gone = await user.mutation(api.cases.create, { employerName: "Gone", positionTitle: "X", i140ReceiptNumber: "WAC7012345678" });
    await finishScheduledFunctions(t);
    await t.run((ctx) => ctx.db.patch(gone, { deletedAt: Date.now() }));

    const got = await user.query(api.caseReceipts.mine, {});
    expect(got!.receipts.map((r) => [r.caseId, r.receipt])).toEqual(
      expect.arrayContaining([
        [first, "LIN5590000001"],
        [first, "IOE0000000001"],
        [first, "IOE0000000002"],
        [second, "SRC6012345678"],
      ]),
    );
    expect(got!.receipts.some((r) => r.receipt === "WAC7012345678")).toBe(false);
  });

  it("lists a receipt the account's proved address follows by email but no case holds, once", async () => {
    const { t, user, email } = await owner(true);
    await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    await t.run(async (ctx) => {
      const now = Date.now();
      // Followed from the public lookup before the account existed, and one a case already holds.
      await ctx.db.insert("uscisWatches", { email, receipt: "LIN5590000009", createdAt: now, confirmedAt: now, source: "lookup" });
      await ctx.db.insert("uscisWatches", { email, receipt: "LIN5590000001", createdAt: now, confirmedAt: now, source: "lookup" });
    });
    const got = await user.query(api.caseReceipts.mine, {});
    expect(got!.followed.map((f) => f.receipt)).toEqual(["LIN5590000009"]);
    expect(got!.followed[0]!.watch.state).toBe("on");
    expect(got!.receipts.filter((r) => r.receipt === "LIN5590000001")).toHaveLength(1);
  });

  it("never lists an address's follows for an account that hasn't proved it", async () => {
    const { t, user, email } = await owner(false);
    await t.run((ctx) => ctx.db.insert("uscisWatches", { email, receipt: "LIN5590000009", createdAt: 1, confirmedAt: 1, source: "lookup" }));
    const got = await user.query(api.caseReceipts.mine, {});
    expect(got!.followed).toEqual([]);
  });

  it("answers nothing when signed out", async () => {
    const t = createTestContext();
    expect(await t.query(api.caseReceipts.mine, {})).toBeNull();
  });

  it("goes with the account: deleting it removes its receipt alerts, block follows and their notifications", async () => {
    const { t, user, email } = await owner(true);
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    await clearNotifications(t);
    await user.mutation(api.caseReceipts.watch, { caseId, field: "i485ReceiptNumber" });
    await user.mutation(api.caseReceipts.watch, { caseId, field: "eadReceiptNumber" });
    const follow = await t.run((ctx) => ctx.db.insert("blockAlerts", { email, block: "IOE00000", confirmedAt: 1, createdAt: 1 }));
    await t.mutation(internal.blockAlerts.recordTold, { id: follow, keys: ["every"], title: "Every number in IOE00000 has been checked" });
    await finishScheduledFunctions(t);
    expect(await t.run((ctx) => ctx.db.query("notifications").collect())).toHaveLength(1);

    await t.run((ctx) => ctx.db.patch(user.userId, { deletedAt: Date.now() - 24 * 60 * 60 * 1000 }));
    await t.action(internal.accountDeletion.cleanupAndPurge, { userId: user.userId });

    expect(await watches(t)).toEqual([]);
    expect(await held(t)).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get(follow)))?.unsubscribedAt).toBeTypeOf("number");
    expect(await t.run((ctx) => ctx.db.query("notifications").collect())).toEqual([]);
  });
});
