/**
 * The receipt of an I-485's Supplement J (lib/i485jReceipts.ts), kept on the case that holds the I-485, behind
 * I485J_RECEIPTS_OPEN: refused on every save while it's off (a case's form, an import, the road's number box), never
 * moved into its field by USCIS's own record while it's off, and, while it's on, put on the person's I-485 case by the
 * number box and watched for USCIS's moves like the I-485's receipt. Receipts are from the never-issued IOE00000000
 * family.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { I485J_RECEIPTS_CLOSED } from "../lib/i485jReceipts";
import { RECEIPT_NEWS_VERSION } from "../lib/policyConsent";
import { reconcileCase } from "../lib/receiptReconcile";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

const I485 = "IOE0000000021";
const I485J = "IOE0000000022";
const CASE = { employerName: "Acme", positionTitle: "Engineer", i140FilingDate: "2024-06-01", i140ApprovalDate: "2024-09-01" };

const open = (on: boolean) => vi.stubEnv("I485J_RECEIPTS_OPEN", on ? "on" : "");

/** A signed-in person with a proved address who accepted the receipt alerts' policy, so an alert starts at once. */
async function person() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  await t.run(async (ctx) => {
    const u = (await ctx.db.get(me.userId))!;
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "google", providerAccountId: u.email! });
    await ctx.db.patch(me.userId, { policyAcceptedVersion: RECEIPT_NEWS_VERSION, policyAcceptedAt: 1 });
  });
  return { t, me };
}

type T = Awaited<ReturnType<typeof person>>["t"];
const watches = (t: T) => t.run(async (ctx) => (await ctx.db.query("uscisWatches").collect()).map((w) => ({ receipt: w.receipt, on: w.confirmedAt !== undefined })));
const ownCases = (t: T) => t.run(async (ctx) => (await ctx.db.query("cases").collect()).filter((c) => !c.isSample));

describe("an I-485J receipt while the switch is off", () => {
  it("is refused by the case form, an import and the road's number box, a clear is taken, and nothing is watched", async () => {
    open(false);
    const { t, me } = await person();
    expect(await me.query(api.i485jReceipts.isOpen, {})).toBe(false);

    await expect(me.mutation(api.cases.create, { ...CASE, i485jReceiptNumber: I485J })).rejects.toThrow(/V-I485J-01.*can't be kept yet/);
    const id = await me.mutation(api.cases.create, CASE);
    await expect(me.mutation(api.cases.update, { id, i485jReceiptNumber: I485J })).rejects.toThrow(/V-I485J-01/);
    await me.mutation(api.cases.update, { id, i485jReceiptNumber: null });
    await expect(
      me.mutation(api.cases.importCases, { cases: [{ ...CASE, beneficiaryIdentifier: "B-1", i485jReceiptNumber: I485J }] }),
    ).rejects.toThrow(/can't be kept yet/);

    expect(await me.mutation(api.myRoad.add, { number: I485J, form: "I-485J" })).toMatchObject({ ok: false, message: I485J_RECEIPTS_CLOSED });

    for (const c of await ownCases(t)) expect(c.i485jReceiptNumber).toBeUndefined();
    expect(await watches(t)).toEqual([]);
    await finishScheduledFunctions(t);
  });

  it("takes a save that sends back the receipt its case kept while the switch was on, and still refuses a new one", async () => {
    open(true);
    const { t, me } = await person();
    const id = await me.mutation(api.cases.create, { ...CASE, i485jReceiptNumber: I485J });
    open(false);
    // The case form sends every field it loaded back with each save, the kept receipt among them.
    await me.mutation(api.cases.update, { id, i485jReceiptNumber: I485J, positionTitle: "Senior Engineer" });
    expect(await t.run((ctx) => ctx.db.get(id))).toMatchObject({ i485jReceiptNumber: I485J, positionTitle: "Senior Engineer" });
    await expect(me.mutation(api.cases.update, { id, i485jReceiptNumber: "IOE0000000023" })).rejects.toThrow(/V-I485J-01/);
    await finishScheduledFunctions(t);
  });

  it("is never put back into its own field by keep-mine while the switch is off", async () => {
    open(false);
    const { t, me } = await person();
    const id = await me.mutation(api.cases.create, CASE);
    // Moved out of the Supplement J slot while the switch was on, then the switch went off.
    await t.run((ctx) =>
      ctx.db.patch(id, {
        i485ReceiptNumber: I485J,
        receiptChecks: { i485ReceiptNumber: { receipt: I485J, form: "I-485J", movedFrom: "I-485J", checkedAt: 1 } },
      } as never),
    );
    await me.mutation(api.receiptChecks.keepMine, { caseId: id, field: "i485ReceiptNumber", what: "form" });
    const c = await t.run((ctx) => ctx.db.get(id));
    expect(c?.i485jReceiptNumber).toBeUndefined();
    await finishScheduledFunctions(t);
  });

  it("is flagged where it was typed when USCIS files it as an I-485J, never moved into its own field", () => {
    const fact = { receipt: I485J, form: "I-485J", status: "Case Was Received", receivedOn: "2026-11-02", checkedAt: 1 };
    const road = { ownRoad: true, i485ReceiptNumber: I485J };

    const closed = reconcileCase(road, fact, { correct: true, i485jOpen: false });
    expect(closed.patch).not.toHaveProperty("i485jReceiptNumber");
    expect(closed.patch).not.toHaveProperty("i485ReceiptNumber");
    expect(closed.patch.receiptChecks).toMatchObject({ i485ReceiptNumber: { wrongForm: "I-485J" } });

    // Open, it moves to its own field, and its day never dates the I-485 (a Supplement J can be filed later).
    const opened = reconcileCase(road, fact, { correct: true, i485jOpen: true });
    expect(opened.patch).toMatchObject({ i485jReceiptNumber: I485J, i485ReceiptNumber: undefined });
    expect(opened.patch).not.toHaveProperty("i485FilingDate");
    expect(opened.patch).not.toHaveProperty("i485ReceiptDate");
  });
});

describe("an I-485J receipt while the switch is on", () => {
  it("goes on the person's I-485 case from the road's number box, and its alert starts like the I-485's", async () => {
    open(true);
    const { t, me } = await person();
    expect(await me.query(api.i485jReceipts.isOpen, {})).toBe(true);

    expect((await me.mutation(api.myRoad.add, { number: I485, form: "I-485" })).ok).toBe(true);
    const added = await me.mutation(api.myRoad.add, { number: I485J, form: "I-485J" });
    expect(added).toMatchObject({ ok: true });
    expect(added.message).toMatch(/I-485J receipt/);

    const cases = await ownCases(t);
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ i485ReceiptNumber: I485, i485jReceiptNumber: I485J, caseStatus: "i485" });
    expect(await watches(t)).toEqual(expect.arrayContaining([{ receipt: I485, on: true }, { receipt: I485J, on: true }]));
    await finishScheduledFunctions(t);
  });

  it("typed into the person's own case, starts its alert on the save", async () => {
    open(true);
    const { t, me } = await person();
    await me.mutation(api.myRoad.add, { number: I485, form: "I-485" });
    const [road] = await ownCases(t);
    await me.mutation(api.cases.update, { id: road!._id, i485jReceiptNumber: I485J });
    expect((await ownCases(t))[0]!.i485jReceiptNumber).toBe(I485J);
    expect(await watches(t)).toContainEqual({ receipt: I485J, on: true });
    await finishScheduledFunctions(t);
  });
});
