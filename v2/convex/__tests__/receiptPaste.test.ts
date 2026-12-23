/**
 * Pasting many receipt numbers at once (convex/receiptPaste.ts): each followed by email at the account's own proved
 * address, held to its limits, and nothing at all while RECEIPT_PASTE_OPEN is off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { MAX_PASTED_RECEIPTS, MAX_RECEIPTS_A_PASTE } from "../lib/receiptPaste";
import { MAX_RECEIPTS_ON_SAVED_CASES, WATCHED_RECEIPTS_CAP } from "../lib/uscisWatch";

setupSchedulerTests();
beforeEach(() => vi.stubEnv("RECEIPT_PASTE_OPEN", "on"));
afterEach(() => vi.unstubAllEnvs());

/** Never-issued numbers: fiscal year 59. */
const n = (i: number) => `LIN59${String(i).padStart(8, "0")}`;
const some = (count: number, from = 1) => Array.from({ length: count }, (_, i) => n(from + i));

async function owner(verified = true) {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, "Owner");
  const email = await t.run(async (ctx) => {
    const u = (await ctx.db.get(user.userId))!;
    if (verified) await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: u.email! });
    return u.email!.toLowerCase();
  });
  return { t, user, email };
}
type T = ReturnType<typeof createTestContext>;
const watches = (t: T) => t.run((ctx) => ctx.db.query("uscisWatches").collect());
const held = (t: T) => t.run((ctx) => ctx.db.query("uscisReceipts").collect());
const outgoing = (t: T) => t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());

const caseOf = (userId: string, over: Record<string, unknown>) => ({
  userId,
  employerName: "Acme",
  positionTitle: "Engineer",
  caseStatus: "i140",
  progressStatus: "filed",
  priorityLevel: "normal",
  isProfessionalOccupation: false,
  isFavorite: false,
  additionalRecruitmentMethods: [],
  recruitmentApplicantsCount: 0,
  tags: [],
  documents: [],
  calendarSyncEnabled: false,
  showOnTimeline: true,
  rfiEntries: [],
  rfeEntries: [],
  createdAt: 1,
  updatedAt: 1,
  ...over,
});

describe("pasting receipt numbers", () => {
  it("does nothing while its switch is off", async () => {
    vi.stubEnv("RECEIPT_PASTE_OPEN", "");
    const { t, user } = await owner();
    expect(await user.query(api.receiptPaste.room, {})).toBeNull();
    await expect(user.mutation(api.receiptPaste.add, { receipts: some(2) })).rejects.toThrow();
    expect(await watches(t)).toEqual([]);
    expect(await held(t)).toEqual([]);
  });

  it("asks for a signed-in account", async () => {
    const t = createTestContext();
    expect(await t.query(api.receiptPaste.room, {})).toBeNull();
    await expect(t.mutation(api.receiptPaste.add, { receipts: some(1) })).rejects.toThrow();
  });

  it("follows each number once at the account's own address, with no confirmation email", async () => {
    const { t, user, email } = await owner();
    const reply = await user.mutation(api.receiptPaste.add, { receipts: [n(1), "lin 59 0000 0002", n(1), "12345"] });
    expect(reply).toEqual({ added: 2, already: 0, unreadable: 1, overLimit: 0, full: 0 });
    const rows = await watches(t);
    expect(rows.map((r) => [r.email, r.receipt, r.source])).toEqual([[email, n(1), "paste"], [email, n(2), "paste"]]);
    for (const r of rows) expect(r.confirmedAt).toBeTypeOf("number");
    expect((await held(t)).map((r) => r.watchers)).toEqual([1, 1]);
    expect(await outgoing(t)).toEqual([]);
    expect(await user.query(api.receiptPaste.room, {})).toEqual({ email, verified: true, left: MAX_PASTED_RECEIPTS - 2 });
    const mine = await user.query(api.caseReceipts.mine, {});
    expect(mine!.followed.map((f) => f.receipt)).toEqual([n(1), n(2)]);
  });

  it("counts a number already followed and changes nothing about it", async () => {
    const { t, user } = await owner();
    await user.mutation(api.receiptPaste.add, { receipts: some(1) });
    const [before] = await watches(t);
    expect(await user.mutation(api.receiptPaste.add, { receipts: some(2) })).toMatchObject({ added: 1, already: 1 });
    expect((await watches(t))[0]).toEqual(before);
    expect((await held(t)).map((r) => r.watchers)).toEqual([1, 1]);
  });

  it("follows nothing for an address nobody has proved", async () => {
    const { t, user } = await owner(false);
    expect(await user.query(api.receiptPaste.room, {})).toMatchObject({ verified: false });
    await expect(user.mutation(api.receiptPaste.add, { receipts: some(1) })).rejects.toThrow(/confirm/i);
    expect(await watches(t)).toEqual([]);
    expect(await outgoing(t)).toEqual([]);
  });

  it("refuses a paste over its limit whole", async () => {
    const { t, user } = await owner();
    await expect(user.mutation(api.receiptPaste.add, { receipts: some(MAX_RECEIPTS_A_PASTE + 1) })).rejects.toThrow(/50/);
    expect(await watches(t)).toEqual([]);
  });

  it("stops at the account's limit of pasted numbers", async () => {
    const { t, user, email } = await owner();
    await t.run(async (ctx) => {
      for (const receipt of some(MAX_PASTED_RECEIPTS - 1, 1000)) {
        await ctx.db.insert("uscisWatches", { email, receipt, createdAt: 1, confirmedAt: 1, source: "paste" });
      }
    });
    expect(await user.mutation(api.receiptPaste.add, { receipts: some(3) })).toMatchObject({ added: 1, overLimit: 2 });
    expect(await user.query(api.receiptPaste.room, {})).toMatchObject({ left: 0 });
  });

  it("stops counting a pasted number once it's saved on a case, while the total still holds it", async () => {
    const { t, user, email } = await owner();
    await user.mutation(api.receiptPaste.add, { receipts: some(3) });
    expect(await user.query(api.receiptPaste.room, {})).toMatchObject({ left: MAX_PASTED_RECEIPTS - 3 });
    await t.run(async (ctx) => {
      await ctx.db.insert("cases", caseOf(user.userId, { i140ReceiptNumber: n(1) }) as never);
      // Someone else's case holding the same number frees nothing here.
      const other = await ctx.db.insert("users", { email: "other@example.com" });
      await ctx.db.insert("cases", caseOf(other, { i140ReceiptNumber: n(2) }) as never);
    });
    expect(await user.query(api.receiptPaste.room, {})).toMatchObject({ left: MAX_PASTED_RECEIPTS - 2 });
    await t.run(async (ctx) => {
      for (const receipt of some(MAX_RECEIPTS_ON_SAVED_CASES - 3, 1000)) {
        await ctx.db.insert("uscisWatches", { email, receipt, createdAt: 1, confirmedAt: 1, source: "case" });
      }
    });
    expect(await user.query(api.receiptPaste.room, {})).toMatchObject({ left: 0 });
  });

  it("counts inside the account's total, whatever the other numbers came from", async () => {
    const { t, user, email } = await owner();
    await t.run(async (ctx) => {
      for (const receipt of some(MAX_RECEIPTS_ON_SAVED_CASES - 1, 1000)) {
        await ctx.db.insert("uscisWatches", { email, receipt, createdAt: 1, confirmedAt: 1, source: "case" });
      }
    });
    expect(await user.query(api.receiptPaste.room, {})).toMatchObject({ left: 1 });
    expect(await user.mutation(api.receiptPaste.add, { receipts: some(2) })).toMatchObject({ added: 1, overLimit: 1 });
  });

  it("writes nothing for a new number when the site watches as many as it can", async () => {
    const { t, user } = await owner();
    await t.run((ctx) => ctx.db.insert("uscisWatchMeta", { key: "main", receipts: WATCHED_RECEIPTS_CAP }));
    expect(await user.mutation(api.receiptPaste.add, { receipts: some(2) })).toMatchObject({ added: 0, full: 2 });
    expect(await watches(t)).toEqual([]);
  });

  it("turns on a sign-up still waiting for its confirmation, and leaves the paste stoppable", async () => {
    const { t, user, email } = await owner();
    await t.run((ctx) => ctx.db.insert("uscisWatches", { email, receipt: n(1), createdAt: 1, source: "lookup" }));
    expect(await user.mutation(api.receiptPaste.add, { receipts: some(1) })).toMatchObject({ added: 1 });
    expect((await watches(t))[0]!.confirmedAt).toBeTypeOf("number");
    await user.mutation(api.caseReceipts.stop, { receipt: n(1) });
    await finishScheduledFunctions(t);
    expect(await watches(t)).toEqual([]);
    expect(await held(t)).toEqual([]);
  });
});
