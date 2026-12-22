/**
 * The offered wage (lib/offeredWage.ts), saved through the app behind OFFERED_WAGE_OPEN. 20 CFR 656.10(c)(1): "The
 * offered wage equals or exceeds the prevailing wage".
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { offeredWageShort, offeredWageWarning } from "../lib/offeredWage";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

const CASE = { employerName: "Acme", positionTitle: "Engineer", pwdWageAmount: 120000 };
const setup = async (on: boolean) => {
  vi.stubEnv("OFFERED_WAGE_OPEN", on ? "on" : "");
  const t = createTestContext();
  return { t, me: await createAuthenticatedContext(t, "Owner") };
};

describe("the offered wage", () => {
  it("is refused on every save while the switch is off, a clear and the held value are taken, and the page is told", async () => {
    const { t, me } = await setup(false);
    expect(await me.query(api.myRoad.offeredWageOpen, {})).toBe(false);
    await expect(me.mutation(api.cases.create, { ...CASE, offeredWageAmount: 130000 })).rejects.toThrow(/V-OFW-01/);
    const id = await me.mutation(api.cases.create, CASE);
    await expect(me.mutation(api.cases.update, { id, offeredWageAmount: 130000 })).rejects.toThrow(/V-OFW-01/);
    await t.run(async (c) => c.db.patch(id, { offeredWageAmount: 130000 }));
    await me.mutation(api.cases.update, { id, offeredWageAmount: 130000, positionTitle: "Lead" });
    await me.mutation(api.cases.update, { id, offeredWageAmount: null });
    expect((await t.run(async (c) => c.db.get(id)))!.offeredWageAmount).toBeUndefined();
    await finishScheduledFunctions(t);
  });

  it("is kept while it's on, refused when it isn't an amount, and never read by the assistant", async () => {
    const { t, me } = await setup(true);
    const id = await me.mutation(api.cases.create, { ...CASE, offeredWageAmount: 119000.5 });
    expect((await t.run(async (c) => c.db.get(id)))!.offeredWageAmount).toBe(119000.5);
    await expect(me.mutation(api.cases.update, { id, offeredWageAmount: -5 })).rejects.toThrow(/V-OFW-01/);
    const asked = JSON.stringify(await me.query(api.chatCaseData.queryCases, { returnAllFields: true }));
    expect(asked).toContain("120000");
    expect(asked).not.toContain("119000");
    await finishScheduledFunctions(t);
  });

  it("warns only when it's under the prevailing wage", () => {
    expect(offeredWageShort({ offeredWageAmount: 119999.99, pwdWageAmount: 120000 })).toBe(0.01);
    expect(offeredWageShort({ offeredWageAmount: 120000, pwdWageAmount: 120000 })).toBeNull();
    expect(offeredWageShort({ offeredWageAmount: 90000 })).toBeNull();
    expect(offeredWageWarning({ offeredWageAmount: 115000, pwdWageAmount: 120000 })).toBe("$5,000 a year under the prevailing wage. A PERM's offered wage has to equal or exceed it.");
  });
});
