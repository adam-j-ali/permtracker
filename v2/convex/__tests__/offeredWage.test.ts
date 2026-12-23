/**
 * The offered wage (lib/offeredWage.ts), saved through the app behind OFFERED_WAGE_OPEN. 20 CFR 656.10(c)(1): "The
 * offered wage equals or exceeds the prevailing wage".
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { offeredWageShort, offeredWageWarning, wagesBeside } from "../lib/offeredWage";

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

  it("comes in from a file while it's on, and is left out and named while it's off or isn't an amount", async () => {
    const file = { cases: [{ ...CASE, beneficiaryIdentifier: "Worker A", offeredWageAmount: 130000 }] };
    const wage = async (t: Awaited<ReturnType<typeof setup>>["t"]) => (await t.run(async (c) => c.db.query("cases").collect())).map((c) => c.offeredWageAmount);
    const off = await setup(false);
    const said = await off.me.mutation(api.cases.importCases, file);
    expect(said.importedCount).toBe(1);
    expect(said.validationWarnings.flatMap((w) => w.errors.map((e) => e.message))).toContain("The offered wage can't be kept yet. It was left out.");
    expect(await wage(off.t)).toEqual([undefined]);
    await finishScheduledFunctions(off.t);
    const on = await setup(true);
    const kept = await on.me.mutation(api.cases.importCases, file);
    expect(kept.validationWarnings.flatMap((w) => w.errors.map((e) => e.ruleId))).not.toContain("V-OFW-01");
    expect(await wage(on.t)).toEqual([130000]);
    await on.me.mutation(api.cases.importCases, { cases: [{ ...file.cases[0]!, beneficiaryIdentifier: "Worker B", offeredWageAmount: -1 }] });
    expect(await wage(on.t)).toEqual([130000, undefined]);
    await finishScheduledFunctions(on.t);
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

  it("sets the offer beside the wage DOL's determination allows, and says nothing with either one missing", () => {
    const words = (offeredWageAmount?: number | null, pwdWageAmount?: number | null) => wagesBeside({ offeredWageAmount, pwdWageAmount });
    expect(words(130000, 120000)).toMatchObject({ under: false, verdict: "The offer is $10,000 a year above DOL's wage." });
    expect(words(120000, 120000)).toMatchObject({ under: false, verdict: "The offer equals DOL's wage." });
    expect(words(119999.99, 120000)).toMatchObject({ under: true, verdict: "The offer is $0.01 a year under DOL's wage." });
    expect(words(98500.5, 120000)).toEqual({ offered: "$98,500.50", prevailing: "$120,000", under: true, verdict: "The offer is $21,499.50 a year under DOL's wage." });
    for (const [a, b] of [[undefined, 120000], [130000, undefined], [null, 120000], [130000, null], [0, 120000], [130000, 0], [Number.NaN, 120000], [-1, 120000]] as const) expect(words(a, b)).toBeNull();
  });
});
