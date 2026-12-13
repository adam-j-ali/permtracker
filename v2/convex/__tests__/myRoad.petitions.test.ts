/**
 * An I-360 (a special immigrant: religious worker, SIJ, VAWA, widow(er)) or an I-526 (an investor) receipt is the
 * road's petition, kept in the petition's slot like an I-140 (Adam's test Dec 12 2026: "we don't follow I-360" was the
 * answer). An empty road takes EB-4 or EB-5 from it, so its steps name the right form.
 */
import { describe, expect, it } from "vitest";
import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { classifyRoadNumber } from "../lib/roadNumbers";
import { petitionFormOf } from "../lib/perm/greenCard";

setupSchedulerTests();

const live = (t: ReturnType<typeof createTestContext>) =>
  t.run(async (ctx) => (await ctx.db.query("cases").collect()).filter((c) => c.deletedAt === undefined));

describe("an I-360 or I-526 receipt on the road", () => {
  it("places both in the petition's slot", () => {
    expect(classifyRoadNumber("IOE0000000201", "I-360")).toMatchObject({ kind: "receipt", field: "i140ReceiptNumber", form: "I-360" });
    expect(classifyRoadNumber("IOE0000000202", "I-526")).toMatchObject({ kind: "receipt", field: "i140ReceiptNumber", form: "I-526" });
  });

  it("makes an empty road an EB-4 road whose petition reads I-360", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Special");
    const r = await user.mutation(api.myRoad.add, { number: "IOE0000000201", form: "I-360" });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("I-360");
    const [road] = await live(t);
    expect(road!.i140ReceiptNumber).toBe("IOE0000000201");
    expect(road!.ebCategory).toBe("EB-4");
    expect(petitionFormOf(road!)).toBe("I-360");
  });

  it("makes an empty road an EB-5 road whose petition reads I-526", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Investor");
    await user.mutation(api.myRoad.add, { number: "IOE0000000202", form: "I-526" });
    const [road] = await live(t);
    expect(road!.ebCategory).toBe("EB-5");
    expect(petitionFormOf(road!)).toBe("I-526");
  });
});
