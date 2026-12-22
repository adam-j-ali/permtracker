/**
 * An H-4 work permit case saved through the app: refused while H4_ROAD is off, kept on its own fields while it's on, and
 * never in a firm's client view.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { clientCaseView } from "../lib/clientCaseLinks";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

const FACTS = { h4Basis: "i140", h4ReceiptNumber: "IOE0000000003", h4FilingDate: "2026-03-01", h4ApprovalDate: "2026-08-01", h4CardEndDate: "2027-09-30" };

describe("an H-4 work permit case", () => {
  it("can't be made, picked or added by its receipt while its switch is off", async () => {
    vi.stubEnv("H4_ROAD", "");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    expect((await me.query(api.myRoad.openRoads, {})).h4).toBe(false);
    await expect(me.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: "h4" })).rejects.toThrow();
    expect((await me.mutation(api.myRoad.setGoal, { goal: "h4" })).ok).toBe(false);
    expect((await me.mutation(api.myRoad.add, { number: "IOE0000000003", form: "I-765 H-4" })).ok).toBe(false);
  });

  it("keeps its facts and clears them while it's on, and shows a firm's client none of them", async () => {
    vi.stubEnv("H4_ROAD", "on");
    vi.stubEnv("FIRM_ROADS_OPEN", "on");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: "h4" });
    await me.mutation(api.cases.update, { id, ...FACTS });
    const saved = (await t.run((ctx) => ctx.db.get(id)))!;
    expect(saved).toMatchObject({ caseBasis: "h4", ...FACTS });
    expect(JSON.stringify(clientCaseView(saved as never))).not.toMatch(/h4|H-4|IOE0000000003/);
    await me.mutation(api.cases.update, { id, h4CardEndDate: null });
    expect((await t.run((ctx) => ctx.db.get(id)))!.h4CardEndDate).toBeUndefined();
    await finishScheduledFunctions(t);
  });
});
