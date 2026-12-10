/**
 * A number lands where it belongs. An I-140, a PERM case or a wage request is a job-based petition; an I-130 is a
 * family one; an I-485, work permit or travel document receipt fits any road. A road under way of another kind never
 * takes a number that can't be part of it: the number becomes a green card case of its own. Every number that lands
 * restages its case, so a later step is where the person is even when the steps before it are empty.
 */
import { describe, expect, it } from "vitest";
import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { caseRoadShown } from "../lib/perm/greenCard";

setupSchedulerTests();

const all = (t: ReturnType<typeof createTestContext>) =>
  t.run(async (ctx) => (await ctx.db.query("cases").collect()).filter((c) => c.deletedAt === undefined));

describe("where a number lands", () => {
  it("stages the road at the I-140 when an I-140 receipt is its first number, never the wage request", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "A");
    await user.mutation(api.myRoad.add, { number: "IOE0000000086", form: "I-140" });
    const [road] = await all(t);
    expect(road!.i140ReceiptNumber).toBe("IOE0000000086");
    expect(road!.caseStatus).toBe("i140");
  });

  it("restages a road that started empty once a later step's number lands", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "B");
    await user.mutation(api.myRoad.start, {});
    await user.mutation(api.myRoad.add, { number: "IOE0000000087", form: "I-485" });
    const [road] = await all(t);
    expect(road!.caseStatus).toBe("i485");
  });

  it("makes an I-140 its own case beside a family road under way, never part of it", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "C");
    await user.mutation(api.myRoad.add, { number: "IOE0000000088", form: "I-130" });
    const r = await user.mutation(api.myRoad.add, { number: "IOE0000000089", form: "I-140" });
    const cases = await all(t);
    expect(cases).toHaveLength(2);
    const family = cases.find((c) => c.ownRoad === true)!;
    const job = cases.find((c) => c.ownRoad !== true)!;
    expect(family.caseBasis).toBe("family");
    expect(family.i140ReceiptNumber).toBeUndefined();
    expect(job.i140ReceiptNumber).toBe("IOE0000000089");
    // Undecided until a category says PERM: it starts at the I-140, the wage request and PERM never drawn as done.
    expect(job.caseBasis).toBeUndefined();
    expect(job.ownCase).toBe(true);
    expect(job.caseStatus).toBe("i140");
    expect(caseRoadShown(job)).toBe("petition");
    expect(r.message).toContain("its own");
  });

  it("makes an I-130 its own case beside a job road under way", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "D");
    await user.mutation(api.myRoad.add, { number: "G-100-26089-740589" });
    await user.mutation(api.myRoad.add, { number: "IOE0000000090", form: "I-130" });
    const cases = await all(t);
    expect(cases).toHaveLength(2);
    expect(cases.find((c) => c.ownRoad === true)!.i130ReceiptNumber).toBeUndefined();
    expect(cases.find((c) => c.ownRoad !== true)!.caseBasis).toBe("family");
  });

  it("puts an I-485 receipt on a family road under way, since every road has the I-485", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "E");
    await user.mutation(api.myRoad.add, { number: "IOE0000000091", form: "I-130" });
    await user.mutation(api.myRoad.add, { number: "IOE0000000092", form: "I-485" });
    const cases = await all(t);
    expect(cases).toHaveLength(1);
    expect(cases[0]!.i485ReceiptNumber).toBe("IOE0000000092");
  });

  it("lets an empty road picked as family take a job number instead, since nothing is on it yet", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "F");
    await user.mutation(api.myRoad.setGoal, { goal: "family" });
    await user.mutation(api.myRoad.add, { number: "IOE0000000093", form: "I-140" });
    const cases = await all(t);
    expect(cases).toHaveLength(1);
    expect(cases[0]!.caseBasis).toBe("employment");
    expect(cases[0]!.caseStatus).toBe("i140");
  });
});
