/**
 * A number's alert lives as long as a case holds it. When a receipt or a DOL case number leaves a case (the case is
 * deleted, or the box is cleared or changed, as when a typo is fixed), the alert that case started stops, unless
 * another live case of the account still holds the number. Alerts started elsewhere (the lookup page, the extension)
 * are the person's own and stay.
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
const RIGHT = "IOE0000000086";
const CASE = { employerName: "Self", positionTitle: "Spouse", caseBasis: "family" as const, i130FilingDate: "2026-11-20", i130ReceiptNumber: TYPO };

async function owner() {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, "Owner");
  const email = await t.run(async (ctx) => {
    const u = (await ctx.db.get(user.userId))!;
    await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: u.email! });
    await ctx.db.patch(user.userId, { policyAcceptedVersion: RECEIPT_NEWS_VERSION, policyAcceptedAt: 1 });
    return u.email!.toLowerCase();
  });
  return { t, user, email };
}

const watched = async (t: ReturnType<typeof createTestContext>) =>
  (await t.run((ctx) => ctx.db.query("uscisWatches").collect())).map((w) => w.receipt).sort();

describe("an alert ends when its number leaves the case", () => {
  it("stops the receipt alert when the case is deleted", async () => {
    const { t, user } = await owner();
    const caseId = await user.mutation(api.cases.create, CASE);
    await user.mutation(api.caseReceipts.watch, { caseId, field: "i130ReceiptNumber" });
    expect(await watched(t)).toEqual([TYPO]);

    await user.mutation(api.cases.remove, { id: caseId });
    await finishScheduledFunctions(t);
    expect(await watched(t)).toEqual([]);
  });

  it("stops the old receipt's alert when a typo is fixed, and keeps none for a number no longer held", async () => {
    const { t, user } = await owner();
    const caseId = await user.mutation(api.cases.create, CASE);
    await user.mutation(api.caseReceipts.watch, { caseId, field: "i130ReceiptNumber" });

    await user.mutation(api.cases.update, { id: caseId, i130ReceiptNumber: RIGHT });
    await finishScheduledFunctions(t);
    expect(await watched(t)).not.toContain(TYPO);
  });

  it("keeps the alert while another live case holds the same receipt", async () => {
    const { t, user } = await owner();
    const first = await user.mutation(api.cases.create, CASE);
    await user.mutation(api.cases.create, { ...CASE, positionTitle: "Copy" });
    await user.mutation(api.caseReceipts.watch, { caseId: first, field: "i130ReceiptNumber" });

    await user.mutation(api.cases.remove, { id: first });
    await finishScheduledFunctions(t);
    expect(await watched(t)).toEqual([TYPO]);
  });

  it("leaves an alert started on the lookup page alone", async () => {
    const { t, user, email } = await owner();
    const caseId = await user.mutation(api.cases.create, CASE);
    await t.run(async (ctx) => {
      await ctx.db.insert("uscisWatches", { email, receipt: TYPO, createdAt: 1, confirmedAt: 1, source: "lookup" });
    });

    await user.mutation(api.cases.remove, { id: caseId });
    await finishScheduledFunctions(t);
    expect(await watched(t)).toEqual([TYPO]);
  });

  it("stops the DOL case follow the road started when the case goes", async () => {
    const { t, user, email } = await owner();
    await user.mutation(api.myRoad.add, { number: "G-100-26089-740589" });
    const road = await t.run(async (ctx) => (await ctx.db.query("cases").collect()).find((c) => c.ownRoad === true)!);
    const live = async () =>
      (await t.run((ctx) => ctx.db.query("caseStatusAlerts").collect())).filter((a) => a.email === email && a.unsubscribedAt === undefined);
    expect(await live()).toHaveLength(1);

    await user.mutation(api.cases.remove, { id: road._id });
    await finishScheduledFunctions(t);
    expect(await live()).toHaveLength(0);
  });
});

describe("the one sweep for alerts left before the rule", () => {
  it("ends a case's receipt alert no live case holds, and leaves a held one and a lookup page's alone", async () => {
    const { t, user, email } = await owner();
    await user.mutation(api.cases.create, { ...CASE, i130ReceiptNumber: RIGHT });
    await t.run(async (ctx) => {
      await ctx.db.insert("uscisWatches", { email, receipt: TYPO, createdAt: 1, confirmedAt: 1, source: "case" });
      await ctx.db.insert("uscisWatches", { email, receipt: RIGHT, createdAt: 1, confirmedAt: 1, source: "case" });
      await ctx.db.insert("uscisWatches", { email, receipt: "EAC5590000001", createdAt: 1, confirmedAt: 1, source: "lookup" });
    });
    await t.mutation(internal.caseAlertsCleanup.endOrphanCaseAlerts, {});
    await finishScheduledFunctions(t);
    expect(await watched(t)).toEqual(["EAC5590000001", RIGHT]);
  });
});
