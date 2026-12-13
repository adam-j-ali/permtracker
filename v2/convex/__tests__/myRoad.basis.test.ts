/**
 * Picking a road's kind saves it, an empty one included: picking Employment on a new road stores it, so the goal
 * question is answered (Codex review Dec 12 2026: it said "Saved." and stored nothing). The kind is picked for the
 * case on screen: a side case's kind never changes the person's road.
 */
import { describe, expect, it } from "vitest";
import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

setupSchedulerTests();

const live = (t: ReturnType<typeof createTestContext>) =>
  t.run(async (ctx) => (await ctx.db.query("cases").collect()).filter((c) => c.deletedAt === undefined));

describe("picking a road's kind", () => {
  it("stores Employment on an empty road, where nothing was stored before", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Kind");
    const { caseId } = await user.mutation(api.myRoad.start, {});
    const r = await user.mutation(api.myRoad.setBasis, { basis: "employment", caseId });
    expect(r.ok).toBe(true);
    const [road] = await live(t);
    expect(road!.caseBasis).toBe("employment");
  });

  it("changes the case on screen, never the road, when it's a side case", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Side");
    const road = await user.mutation(api.myRoad.start, {});
    const side = await t.run(async (ctx) => {
      const { _id, _creationTime, ...fields } = (await ctx.db.get(road.caseId))!;
      void _id; void _creationTime;
      return ctx.db.insert("cases", { ...fields, ownRoad: undefined, ownCase: true });
    });
    const r = await user.mutation(api.myRoad.setBasis, { basis: "family", caseId: side });
    expect(r.ok).toBe(true);
    const cases = await live(t);
    expect(cases.find((c) => c._id === side)!.caseBasis).toBe("family");
    expect(cases.find((c) => c._id === road.caseId)!.caseBasis).toBeUndefined();
  });

  it("refuses a case that isn't the person's own", async () => {
    const t = createTestContext();
    const a = await createAuthenticatedContext(t, "Owner A");
    const b = await createAuthenticatedContext(t, "Owner B");
    const theirs = await a.mutation(api.myRoad.start, {});
    await expect(b.mutation(api.myRoad.setBasis, { basis: "family", caseId: theirs.caseId })).rejects.toThrow();
    const [road] = await live(t);
    expect(road!.caseBasis).toBeUndefined();
  });
});
