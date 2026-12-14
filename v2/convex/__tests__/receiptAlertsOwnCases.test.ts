/**
 * A receipt typed into one of the person's own cases starts its alert, whatever case it is: the road, a case beside
 * it, a family member's, or an older waiting account's case saved before the road had its marker. A case manager's
 * client cases start one only on a click, and the sample never does. Dec 13 2026: 13 of 69 saved receipts had no
 * alert, all off the road.
 */
import { describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { OWN_CASE_ROLE } from "../lib/audience";
import { RECEIPT_NEWS_VERSION } from "../lib/policyConsent";
import { buildDefaultProfile } from "../lib/userDefaults";

setupSchedulerTests();

vi.mock("../lib/caseReceipts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/caseReceipts")>()),
  RECEIPT_ALERT_ONE_CLICK: true,
}));

const RECEIPT = "IOE0000000003";
const CASE = { employerName: "Acme", positionTitle: "Engineer", i140FilingDate: "2024-06-01", i140ApprovalDate: "2024-09-01" };

async function account(role: string | null) {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, "Owner");
  await t.run(async (ctx) => {
    const u = (await ctx.db.get(user.userId))!;
    await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: u.email! });
    await ctx.db.patch(user.userId, { policyAcceptedVersion: RECEIPT_NEWS_VERSION, policyAcceptedAt: 1 });
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(user.userId), ...(role ? { jobTitle: role } : {}) });
  });
  return { t, user };
}

const watched = (t: ReturnType<typeof createTestContext>) =>
  t.run(async (ctx) => (await ctx.db.query("uscisWatches").collect()).map((w) => w.receipt));

describe("a receipt typed into a case starts the account's own alert on the waiting side", () => {
  it("on a waiting account's case that isn't marked as its road", async () => {
    const { t, user } = await account(OWN_CASE_ROLE);
    const caseId = await user.mutation(api.cases.create, CASE);
    await user.mutation(api.cases.update, { id: caseId, i485ReceiptNumber: RECEIPT });
    expect(await watched(t)).toContain(RECEIPT);
  });

  it("never on a case manager's client case, and never on the sample", async () => {
    const managing = await account("Immigration Attorney");
    const caseId = await managing.user.mutation(api.cases.create, CASE);
    await managing.user.mutation(api.cases.update, { id: caseId, i485ReceiptNumber: RECEIPT });
    expect(await watched(managing.t)).toEqual([]);

    const waiting = await account(OWN_CASE_ROLE);
    const sampleId = await waiting.user.mutation(api.cases.create, CASE);
    await waiting.t.run((ctx) => ctx.db.patch(sampleId, { isSample: true }));
    await waiting.user.mutation(api.cases.update, { id: sampleId, i485ReceiptNumber: RECEIPT });
    expect(await watched(waiting.t)).toEqual([]);
  });
});
