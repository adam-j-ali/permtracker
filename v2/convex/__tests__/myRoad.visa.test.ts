/**
 * A person on an H-1B adds its numbers the way they add a green card's: an LCA number (I-200-...) and the I-129
 * petition's receipt land on their own H-1B, a case of its own beside the green card road, never on the road and never
 * read as a wage request. And what the person is working toward, asked first, sets the road's kind.
 */
import { describe, expect, it } from "vitest";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";

async function person() {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, "On An H1B");
  return { t, user };
}
const mine = (t: ReturnType<typeof createTestContext>) => t.run((ctx) => ctx.db.query("cases").collect());

describe("an H-1B's numbers on the person's own H-1B", () => {
  it("puts an LCA number on their own H-1B, and makes no green card road", async () => {
    const { t, user } = await person();
    const r = await user.mutation(api.myRoad.add, { number: "I-200-26212-123456" });
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/H-1B/);
    const cases = await mine(t);
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ caseType: "h1b", ownVisa: true, lcaCaseNumber: "I-200-26212-123456" });
    expect(cases[0]!.ownRoad).toBeUndefined();
  });

  it("puts an I-129 receipt on the same H-1B", async () => {
    const { t, user } = await person();
    await user.mutation(api.myRoad.add, { number: "I-200-26212-123456" });
    await user.mutation(api.myRoad.add, { number: "EAC5590000001", form: "I-129" });
    const cases = await mine(t);
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ caseType: "h1b", h1bReceiptNumber: "EAC5590000001" });
  });

  it("keeps the H-1B and the green card road apart", async () => {
    const { t, user } = await person();
    await user.mutation(api.myRoad.add, { number: "I-200-26212-123456" });
    await user.mutation(api.myRoad.add, { number: "G-100-26212-140019" });
    const cases = await mine(t);
    expect(cases).toHaveLength(2);
    expect(cases.find((c) => c.ownRoad === true)).toMatchObject({ caseNumber: "G-100-26212-140019" });
    expect(cases.find((c) => c.ownVisa === true)).toMatchObject({ caseType: "h1b", lcaCaseNumber: "I-200-26212-123456" });
  });
});


describe("what the person is working toward, asked first", () => {
  it("makes an NIW road with no PERM steps, a family road, or an asylum road", async () => {
    const { t, user } = await person();
    expect((await user.mutation(api.myRoad.setGoal, { goal: "niw" })).ok).toBe(true);
    const road = (await mine(t)).find((c) => c.ownRoad === true)!;
    expect(road).toMatchObject({ caseBasis: "employment", ebCategory: "EB-2-NIW", caseStatus: "i140" });
    await user.mutation(api.myRoad.setGoal, { goal: "family" });
    expect((await mine(t)).find((c) => c.ownRoad === true)).toMatchObject({ caseBasis: "family", caseStatus: "i130" });
  });

  it("asks nothing of the road for an H-1B: its numbers make the person's own H-1B", async () => {
    const { t, user } = await person();
    expect((await user.mutation(api.myRoad.setGoal, { goal: "h1b" })).ok).toBe(true);
    expect(await mine(t)).toHaveLength(0);
  });

  it("never changes a road already under way", async () => {
    const { t, user } = await person();
    await user.mutation(api.myRoad.add, { number: "G-100-26212-140019" });
    const r = await user.mutation(api.myRoad.setGoal, { goal: "family" });
    expect(r.ok).toBe(false);
    expect((await mine(t)).find((c) => c.ownRoad === true)?.caseBasis).not.toBe("family");
  });
});
