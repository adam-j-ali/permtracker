/**
 * The person's country of citizenship (lib/citizenship.ts), saved through the app behind CITIZENSHIP_OPEN: refused
 * while it's off, kept as a two-letter country code while it's on. Where it never goes (the assistant, a firm's client
 * view, a public figure) is held by chatCaseData.test.ts, clientCaseLinks.test.ts and caseFigures.test.ts.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

const CASE = { employerName: "Acme", positionTitle: "Engineer", countryOfBirth: "IN" };
const open = (on: boolean) => vi.stubEnv("CITIZENSHIP_OPEN", on ? "on" : "");

describe("the country of citizenship", () => {
  it("is refused on every save while the switch is off, a clear is taken, and the page is told it's closed", async () => {
    open(false);
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    expect(await me.query(api.citizenship.isOpen, {})).toBe(false);
    await expect(me.mutation(api.cases.create, { ...CASE, citizenshipCountry: "IR" })).rejects.toThrow(
      /V-CIT-01.*Your country of citizenship can't be kept yet/,
    );
    const id = await me.mutation(api.cases.create, CASE);
    await expect(me.mutation(api.cases.update, { id, citizenshipCountry: "IR" })).rejects.toThrow(/V-CIT-01/);
    await me.mutation(api.cases.update, { id, citizenshipCountry: null });
    expect((await t.run(async (c) => (await c.db.get(id))!)).citizenshipCountry).toBeUndefined();
    // A case that kept one from before: the case form sends it back with every save, and that save is taken.
    await t.run(async (c) => c.db.patch(id, { citizenshipCountry: "IR" }));
    await me.mutation(api.cases.update, { id, citizenshipCountry: "IR", positionTitle: "Lead engineer" });
    await expect(me.mutation(api.cases.update, { id, citizenshipCountry: "SY" })).rejects.toThrow(/V-CIT-01/);
    await finishScheduledFunctions(t);
  });

  it("is kept as a country code while the switch is on, and anything else is refused", async () => {
    open(true);
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    expect(await me.query(api.citizenship.isOpen, {})).toBe(true);
    const id = await me.mutation(api.cases.create, { ...CASE, citizenshipCountry: "IR" });
    expect(await t.run(async (c) => (await c.db.get(id))!)).toMatchObject({ countryOfBirth: "IN", citizenshipCountry: "IR" });
    await expect(me.mutation(api.cases.update, { id, citizenshipCountry: "Iran" })).rejects.toThrow(/V-GC-07/);
    await me.mutation(api.cases.update, { id, citizenshipCountry: null });
    expect((await t.run(async (c) => (await c.db.get(id))!)).citizenshipCountry).toBeUndefined();
    await finishScheduledFunctions(t);
  });
});
