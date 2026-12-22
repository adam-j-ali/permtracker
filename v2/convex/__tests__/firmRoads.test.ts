/**
 * A client's asylum, TPS, DACA or other personal kind of case on the managing side (lib/firmRoads.ts), saved through
 * the app behind FIRM_ROADS_OPEN: refused while it's off, kept while it's on. What it never reaches is held by
 * chatCaseData.test.ts, clientCaseLinks.test.ts and caseFigures.test.ts, which read the same two lists.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

const ASYLUM = { employerName: "", positionTitle: "", caseBasis: "asylum" as const };

describe("a client's asylum case on the managing side", () => {
  it("is refused by the form's save while the switch is off, and offered nowhere", async () => {
    vi.stubEnv("FIRM_ROADS_OPEN", "");
    const t = createTestContext();
    const firm = await createAuthenticatedContext(t, "Firm");
    expect(await firm.query(api.myRoad.firmRoads, {})).toEqual([]);
    await expect(firm.mutation(api.cases.create, ASYLUM)).rejects.toThrow(/can't be added for a client yet/);
    await finishScheduledFunctions(t);
  });

  it("is kept while the switch is on, each kind only once its own switch is", async () => {
    vi.stubEnv("FIRM_ROADS_OPEN", "on");
    vi.stubEnv("N400_ROAD", "");
    const t = createTestContext();
    const firm = await createAuthenticatedContext(t, "Firm");
    expect(await firm.query(api.myRoad.firmRoads, {})).toContain("asylum");
    const id = await firm.mutation(api.cases.create, ASYLUM);
    await firm.mutation(api.cases.update, { id, i589FilingDate: "2026-03-02" });
    expect(await t.run(async (c) => c.db.get(id))).toMatchObject({ caseBasis: "asylum", i589FilingDate: "2026-03-02" });
    await expect(firm.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: "n400" })).rejects.toThrow(/Naturalization cases aren't open yet/);
    await finishScheduledFunctions(t);
  });
});
