/** The daily count of the shown estimates (estimateRecords.tallyShown) and what the public query gives away. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { MIN_GRADED } from "../lib/estimateTotals";

setupSchedulerTests();
beforeEach(() => vi.setSystemTime(new Date("2027-03-01T15:00:00Z")));
afterEach(() => vi.unstubAllEnvs());

const seed = async (n: number) => {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const first = await me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
  await t.run(async (ctx) => {
    const { _id, _creationTime, ...one } = (await ctx.db.get(first))!;
    const ids = [first];
    for (let i = 1; i < n; i++) ids.push(await ctx.db.insert("cases", one));
    for (const caseId of ids) {
      await ctx.db.patch(caseId, { i140ApprovalDate: "2027-01-10" });
      // Two weeks' ranges for one case: the first held the decision, the second didn't, and only the first counts.
      await ctx.db.insert("estimateRecords", { userId: one.userId, caseId, step: "i140", basis: "reported", from: "2027-01-01", to: "2027-02-01", week: "2026-12-07" });
      await ctx.db.insert("estimateRecords", { userId: one.userId, caseId, step: "i140", basis: "reported", from: "2027-01-15", to: "2027-02-01", week: "2026-12-14" });
    }
  });
  return t;
};
const tally = async (t: Awaited<ReturnType<typeof seed>>) => {
  await t.mutation(internal.estimateRecords.tallyShown, {});
  await finishScheduledFunctions(t);
};

describe("the shown estimates, counted", () => {
  it("counts each case and step once across pages, and replaces the one row", async () => {
    vi.stubEnv("ESTIMATE_SCORING", "on");
    const t = await seed(60);
    await tally(t);
    await tally(t);
    expect(await t.run(async (c) => c.db.query("estimateTotals").collect())).toHaveLength(1);
    expect(await t.query(api.estimateRecords.uscisTotals, {})).toEqual({
      on: "2027-03-01",
      rows: [{ group: "i140", recorded: 60, graded: 60, exceptions: 0, grade: { inside: 60, early: 0, late: 0, undecided: 0 }, readableOn: null }],
    });
  });

  it("gives no grade and no small count, and nothing at all with scoring off", async () => {
    vi.stubEnv("ESTIMATE_SCORING", "on");
    const t = await seed(3);
    expect(await t.query(api.estimateRecords.uscisTotals, {})).toBeNull();
    await tally(t);
    expect(3).toBeLessThan(MIN_GRADED);
    expect((await t.query(api.estimateRecords.uscisTotals, {}))!.rows).toEqual([{ group: "i140", recorded: null, graded: null, exceptions: 0, grade: null, readableOn: null }]);
    vi.stubEnv("ESTIMATE_SCORING", "");
    expect(await t.query(api.estimateRecords.uscisTotals, {})).toBeNull();
  });
});
