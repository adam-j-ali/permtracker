/**
 * A worker adds the number of the labor certification they're on: an H-2A, H-2B or CW-1 case of its own, never a green
 * card step. CW-1 waits for its switch, on every way in.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";

const mine = (t: ReturnType<typeof createTestContext>) => t.run((ctx) => ctx.db.query("cases").collect());
async function person() {
  const t = createTestContext();
  return { t, user: await createAuthenticatedContext(t, "On A Season") };
}
afterEach(() => void vi.unstubAllEnvs());

describe("a worker's own H-2 or CW-1 number", () => {
  it("makes a case of its own for each season, once per number, beside the road", async () => {
    const { t, user } = await person();
    await user.mutation(api.myRoad.add, { number: "G-100-26212-140019" });
    expect((await user.mutation(api.myRoad.add, { number: "h40026212123456" })).ok).toBe(true);
    await user.mutation(api.myRoad.add, { number: "H-400-26212-123456" });
    await user.mutation(api.myRoad.add, { number: "H-300-26212-123457" });
    const cases = await mine(t);
    expect(cases).toHaveLength(3);
    expect(cases.find((c) => c.caseType === "h2b")).toMatchObject({ ownCase: true, h2CaseNumber: "H-400-26212-123456" });
    expect(cases.find((c) => c.caseType === "h2a")).toMatchObject({ ownCase: true, h2CaseNumber: "H-300-26212-123457" });
    expect(cases.find((c) => c.ownRoad === true)).toMatchObject({ caseNumber: "G-100-26212-140019" });
  });

  it("doesn't take the employer's own job order or wage request", async () => {
    const { t, user } = await person();
    for (const number of ["JO-A-300-26212-123456", "P-400-26212-123456"]) expect((await user.mutation(api.myRoad.add, { number })).ok).toBe(false);
    expect(await mine(t)).toHaveLength(0);
  });

  it("refuses a CW-1 case while its switch is off, and keeps one once it's on", async () => {
    const { t, user } = await person();
    const add = () => user.mutation(api.myRoad.add, { number: "C-500-26212-123456" });
    const create = () => user.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Cook", caseType: "cw1" } as never);
    expect(await add()).toMatchObject({ ok: false, message: expect.stringContaining("aren't open") });
    await expect(create()).rejects.toThrow(/CW-1 cases aren't open/);
    expect(await mine(t)).toHaveLength(0);
    vi.stubEnv("CW1_CASES_OPEN", "on");
    expect((await add()).ok).toBe(true);
    await create();
    expect((await mine(t)).map((c) => c.caseType)).toEqual(["cw1", "cw1"]);
  });
});
