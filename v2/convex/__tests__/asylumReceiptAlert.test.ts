/**
 * The status alert for a person's own I-589 (ASYLUM_RECEIPT_ALERTS_OPEN). The Privacy Policy line covers the hourly check
 * and the email for the case a person turns it on for, and nothing more: never on by itself, never for a case kept for
 * someone else, and no day on the case filled from it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { OWN_CASE_ROLE } from "../lib/audience";
import { receiptsOfCase } from "../lib/caseReceipts";
import { buildDefaultProfile } from "../lib/userDefaults";

setupSchedulerTests();
vi.mock("../lib/caseReceipts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/caseReceipts")>()),
  RECEIPT_ALERT_ONE_CLICK: true,
}));
afterEach(() => vi.unstubAllEnvs());

const RECEIPT = "IOE0000000021";
const ASYLUM = { employerName: "", positionTitle: "", caseBasis: "asylum" as const };

async function setup(side: "waiting" | "managing", open = true) {
  vi.stubEnv("FIRM_ROADS_OPEN", "on");
  vi.stubEnv("ASYLUM_RECEIPT_ALERTS_OPEN", open ? "on" : "");
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Asylum");
  await t.run(async (ctx) => {
    const u = (await ctx.db.get(me.userId))!;
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "google", providerAccountId: u.email! });
  });
  const caseId = await me.mutation(api.cases.create, ASYLUM);
  await t.run(async (ctx) => {
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(me.userId), jobTitle: side === "waiting" ? OWN_CASE_ROLE : "Immigration Attorney" });
    await ctx.db.patch(caseId, { ownRoad: side === "waiting" ? true : undefined });
  });
  await me.mutation(api.cases.update, { id: caseId, i589ReceiptNumber: RECEIPT, i589FilingDate: "2026-08-03" });
  await finishScheduledFunctions(t);
  const watches = () => t.run((ctx) => ctx.db.query("uscisWatches").collect());
  return { t, me, caseId, watches };
}

describe("the I-589's status alert", () => {
  it("is off until the person turns it on, and typing the number never starts it", async () => {
    const { t, me, caseId, watches } = await setup("waiting");
    expect(await watches()).toEqual([]);
    expect(await me.query(api.caseReceipts.asylumAlert, { caseId })).toMatchObject({ receipt: RECEIPT, canWatch: true, watch: { state: "off" } });

    expect((await me.mutation(api.caseReceipts.watchAsylum, { caseId })).state).toBe("on");
    expect(await watches()).toMatchObject([{ receipt: RECEIPT, source: "case" }]);
    expect((await me.query(api.caseReceipts.asylumAlert, { caseId }))!.watch.state).toBe("on");

    await me.mutation(api.caseReceipts.stop, { receipt: RECEIPT });
    expect(await watches()).toEqual([]);
    await finishScheduledFunctions(t);
  });

  it("ends when the number leaves the case, and when the case is deleted", async () => {
    for (const leave of ["clear", "delete"] as const) {
      const { t, me, caseId, watches } = await setup("waiting");
      await me.mutation(api.caseReceipts.watchAsylum, { caseId });
      if (leave === "clear") await me.mutation(api.cases.update, { id: caseId, i589ReceiptNumber: "" });
      else await me.mutation(api.cases.remove, { id: caseId });
      await finishScheduledFunctions(t);
      expect(await watches(), leave).toEqual([]);
    }
  });

  it("is never offered or started for a case kept for someone else, for another account, or while the switch is off", async () => {
    for (const [side, open] of [["managing", true], ["waiting", false]] as const) {
      const { me, caseId, watches } = await setup(side, open);
      expect(await me.query(api.caseReceipts.asylumAlert, { caseId }), side).toBeNull();
      await expect(me.mutation(api.caseReceipts.watchAsylum, { caseId })).rejects.toThrow(/no asylum receipt/);
      expect(await watches()).toEqual([]);
    }
    const { t, caseId, watches } = await setup("waiting");
    const other = await createAuthenticatedContext(t, "Other");
    expect(await other.query(api.caseReceipts.asylumAlert, { caseId })).toBeNull();
    await expect(other.mutation(api.caseReceipts.watchAsylum, { caseId })).rejects.toThrow(/no asylum receipt/);
    expect(await watches()).toEqual([]);
  });

  it("stays out of the list whose receipts start alerts by themselves, fill days and show to a firm", () => {
    expect(receiptsOfCase({ ...ASYLUM, i589ReceiptNumber: RECEIPT } as never)).toEqual([]);
  });
});
