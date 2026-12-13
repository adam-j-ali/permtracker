/**
 * A number already saved is never saved twice. The same I-140 added again beside a family road returns the case that
 * holds it (Codex review Dec 12 2026: a repeat made a second side case), and a second job petition goes to the job
 * case already made beside the road when its slot is empty, never to a new one.
 */
import { describe, expect, it } from "vitest";
import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

setupSchedulerTests();

const live = (t: ReturnType<typeof createTestContext>) =>
  t.run(async (ctx) => (await ctx.db.query("cases").collect()).filter((c) => c.deletedAt === undefined));

describe("a number added again", () => {
  it("returns the side case that already holds the same I-140, and makes no second one", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Repeat");
    await user.mutation(api.myRoad.add, { number: "IOE0000000101", form: "I-130" });
    const first = await user.mutation(api.myRoad.add, { number: "IOE0000000102", form: "I-140" });
    const again = await user.mutation(api.myRoad.add, { number: "IOE0000000102", form: "I-140" });
    const cases = await live(t);
    expect(cases).toHaveLength(2);
    expect(again.ok).toBe(true);
    expect(again.caseId).toBe(first.caseId);
    expect(again.message).toContain("already");
  });

  it("returns the road that holds a number when it's typed again with no form, and makes nothing", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Again");
    const first = await user.mutation(api.myRoad.add, { number: "IOE0000000103", form: "I-485" });
    const again = await user.mutation(api.myRoad.add, { number: "IOE0000000103", form: "I-485" });
    expect(again.caseId).toBe(first.caseId);
    expect(await live(t)).toHaveLength(1);
  });

  it("puts a second job number on the job case already beside a family road, never a new case", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Beside");
    await user.mutation(api.myRoad.add, { number: "IOE0000000104", form: "I-130" });
    const job = await user.mutation(api.myRoad.add, { number: "IOE0000000105", form: "I-140" });
    const perm = await user.mutation(api.myRoad.add, { number: "G-100-26089-740589" });
    const cases = await live(t);
    expect(cases).toHaveLength(2);
    expect(perm.caseId).toBe(job.caseId);
    const side = cases.find((c) => c._id === job.caseId)!;
    expect(side.caseNumber).toBe("G-100-26089-740589");
    expect(side.i140ReceiptNumber).toBe("IOE0000000105");
  });
});

describe("a step every road has, with two green card cases", () => {
  it("asks which case an I-485 receipt is for, then puts it on the one picked", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Two");
    const family = await user.mutation(api.myRoad.add, { number: "IOE0000000106", form: "I-130" });
    const job = await user.mutation(api.myRoad.add, { number: "IOE0000000107", form: "I-140" });
    const asked = await user.mutation(api.myRoad.add, { number: "IOE0000000108", form: "I-485" });
    expect(asked.ok).toBe(false);
    expect(asked.needs).toBe("case");
    expect(asked.choices?.map((c) => c.caseId).sort()).toEqual([family.caseId, job.caseId].sort());
    expect(asked.choices?.find((c) => c.caseId === job.caseId)?.label).toContain("through a job");
    const placed = await user.mutation(api.myRoad.add, { number: "IOE0000000108", form: "I-485", caseId: job.caseId });
    expect(placed.ok).toBe(true);
    expect(placed.caseId).toBe(job.caseId);
    const cases = await live(t);
    expect(cases.find((c) => c._id === job.caseId)!.i485ReceiptNumber).toBe("IOE0000000108");
    expect(cases.find((c) => c._id === family.caseId)!.i485ReceiptNumber).toBeUndefined();
  });

  it("never asks with one green card case: the I-485 goes on the road", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "One");
    const road = await user.mutation(api.myRoad.add, { number: "IOE0000000109", form: "I-130" });
    const r = await user.mutation(api.myRoad.add, { number: "IOE0000000110", form: "I-485" });
    expect(r.ok).toBe(true);
    expect(r.caseId).toBe(road.caseId);
  });
});
