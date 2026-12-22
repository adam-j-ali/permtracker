/** The person's own next number after an I-130: an NVC case number or an I-485 receipt lands on the same road. */
import { describe, expect, it } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { classifyRoadNumber } from "../lib/roadNumbers";

setupSchedulerTests();

describe("an NVC case number", () => {
  it("is told apart from a USCIS receipt by its letters", () => {
    expect(classifyRoadNumber("BMB 2026 123 001")).toEqual({ kind: "nvc", field: "nvcCaseNumber", value: "BMB2026123001" });
    expect(classifyRoadNumber("IOE0000000085")).toMatchObject({ kind: "needsForm" });
    expect(classifyRoadNumber("BMB2026123001", "I-485")).toMatchObject({ kind: "receipt" });
  });

  it("goes on the family road beside its I-130, and says the card comes from a consulate", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Owner");
    await user.mutation(api.myRoad.add, { number: "IOE0000000085", form: "I-130" });
    const r = await user.mutation(api.myRoad.add, { number: "BMB2026123001" });
    expect(r).toMatchObject({ ok: true, message: "Added your NVC case number to your road." });
    await finishScheduledFunctions(t);
    const cases = await t.run((ctx) => ctx.db.query("cases").collect());
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ i130ReceiptNumber: "IOE0000000085", nvcCaseNumber: "BMB2026123001", greenCardPath: "consular" });
  });

  it("leaves the path alone once an I-485 is on the road", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Owner");
    await user.mutation(api.myRoad.add, { number: "IOE0000000085", form: "I-130" });
    await user.mutation(api.myRoad.add, { number: "IOE0000000084", form: "I-485" });
    await user.mutation(api.myRoad.add, { number: "BMB2026123001" });
    await finishScheduledFunctions(t);
    const cases = await t.run((ctx) => ctx.db.query("cases").collect());
    expect(cases.map((c) => [c.i485ReceiptNumber, c.nvcCaseNumber, c.greenCardPath])).toEqual([["IOE0000000084", "BMB2026123001", undefined]]);
  });
});
