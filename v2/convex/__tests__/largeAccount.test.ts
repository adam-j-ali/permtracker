/**
 * A large account, measured under Convex's own per-transaction limits: 500 conversations and 2,000 cases, over the
 * list, one opened, a search, select all and the bulk changes. Nothing a person has may be cut off without a way to it.
 */
import { describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { orderAfterDrag } from "../lib/customOrder";
import { CHAT_LIMITS } from "../lib/chatLimits";
import { BULK_CHANGE_BATCH, BULK_DELETE_BATCH, inBatches } from "../../src/lib/cases/bulkBatches";

const CHATS = 500;
const CASES = 2_000;

async function largeAccount() {
  const t = createTestContext({ convexLimits: true });
  const me = await createAuthenticatedContext(t, "Firm");
  await me.mutation(api.cases.create, { employerName: "Seed Works", positionTitle: "Engineer", pwdFilingDate: "2026-01-05" });
  await finishScheduledFunctions(t);
  const seed = await t.run(async (ctx) => (await ctx.db.query("cases").first())!);
  const { _id, _creationTime, ...row } = seed;
  for (let from = 1; from < CASES; from += 500) {
    await t.run(async (ctx) => {
      for (let i = from; i < Math.min(CASES, from + 500); i++) {
        await ctx.db.insert("cases", { ...row, employerName: `Employer ${i}`, beneficiaryIdentifier: `W${i}` });
      }
    });
  }
  await t.run(async (ctx) => {
    for (let i = 0; i < CHATS; i++) {
      await ctx.db.insert("conversations", { userId: row.userId, title: `Chat ${i}`, isArchived: false, createdAt: i, updatedAt: i });
    }
  });
  return { t, me };
}

describe("an account with 500 conversations and 2,000 cases", () => {
  setupSchedulerTests();

  it("lists, opens and searches every case, and every conversation can be reached", async () => {
    const { me } = await largeAccount();
    const first = await me.query(api.conversations.list, {});
    expect(first).toHaveLength(CHAT_LIMITS.conversationsListed);
    expect(first[0]!.title).toBe("Chat 499");
    expect((await me.query(api.conversations.list, { most: 600 }))[CHATS - 1]!.title).toBe("Chat 0");

    const page = await me.query(api.cases.listFiltered, { page: 1, pageSize: 12 });
    expect(page.pagination).toMatchObject({ totalCount: CASES, truncated: false });
    const found = await me.query(api.cases.listFiltered, { searchQuery: "Employer 1234", page: 1, pageSize: 12 });
    expect(found.cases[0]!.employerName).toBe("Employer 1234");
    expect((await me.query(api.cases.get, { id: found.cases[0]!._id }))?.employerName).toBe("Employer 1234");
    expect(await me.query(api.cases.listFilteredIds, {})).toHaveLength(CASES);
    expect(await me.query(api.chatCaseData.queryCases, { countOnly: true })).toMatchObject({ count: CASES });
  });

  it("keeps a dragged order across pages: the case placed first opens page 1, and a new case joins by the sort it was dragged over", async () => {
    const { me } = await largeAccount();
    const byName = { sortBy: "employer", sortOrder: "asc" };
    const all = (await me.query(api.cases.listFiltered, { ...byName, pageSize: 0 })).cases.map((c) => c._id);
    // The last case of page 2 dragged to that page's top.
    const page2 = all.slice(12, 24);
    const dragged = [page2[11]!, ...page2.slice(0, 11)];
    const order = orderAfterDrag(all, dragged) as typeof all;
    const { saveCaseOrder } = api.userCaseOrder;
    await me.mutation(saveCaseOrder, { caseIds: order.slice(0, -1), filters: {}, baseSortMethod: "employer", baseSortOrder: "asc" });
    const ids = async (page: number) =>
      (await me.query(api.cases.listFiltered, { sortBy: "custom", page, pageSize: 12 })).cases.map((c) => c._id);
    expect(await ids(1)).toEqual(all.slice(0, 12));
    expect(await ids(2)).toEqual(dragged);
    expect((await ids(Math.ceil(CASES / 12))).slice(-1)).toEqual(order.slice(-1));
  });

  it("closes, reopens and deletes a whole selection", async () => {
    const { t, me } = await largeAccount();
    const ids = await me.query(api.cases.listFilteredIds, {});
    const failures = vi.spyOn(console, "error");
    for (const status of ["closed", "pwd"] as const) {
      const r = await inBatches(ids, BULK_CHANGE_BATCH, (batch) => me.mutation(api.cases.bulkUpdateStatus, { ids: batch, status }));
      expect(r).toMatchObject({ successCount: CASES, failedCount: 0 });
    }
    const gone = await inBatches(ids, BULK_DELETE_BATCH, (batch) => me.mutation(api.cases.bulkRemove, { ids: batch }));
    expect(gone).toMatchObject({ successCount: CASES, failedCount: 0 });
    // A batch past Convex's limits still answers "done": what it couldn't clear is only in the log.
    expect(failures.mock.calls.map((c) => String(c[0]))).toEqual([]);
    failures.mockRestore();
    expect(await me.query(api.cases.listFilteredIds, {})).toEqual([]);
    await finishScheduledFunctions(t);
  }, 60_000);
});
