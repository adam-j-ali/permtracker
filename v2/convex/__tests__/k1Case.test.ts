/**
 * A K-1 case saved through the app: refused while K1_ROAD is off, kept on its own fields while it's on, never in a
 * firm's client view, and a K-2 child linked to it as a member of the household.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { clientCaseView } from "../lib/clientCaseLinks";

setupSchedulerTests();
afterEach(() => vi.unstubAllEnvs());

const FACTS = {
  k1ReceiptNumber: "IOE0000000004",
  k1FilingDate: "2025-06-01",
  k1ApprovalDate: "2026-02-01",
  k1NvcReceivedDate: "2026-03-01",
  k1InterviewDate: "2026-05-01",
  k1VisaIssuedDate: "2026-05-10",
  k1EntryDate: "2026-06-01",
  k1MarriageDate: "2026-07-01",
};

describe("a K-1 case", () => {
  it("can't be made, picked or added by its receipt while its switch is off", async () => {
    vi.stubEnv("K1_ROAD", "");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    expect((await me.query(api.myRoad.openRoads, {})).k1).toBe(false);
    await expect(me.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: "k1" })).rejects.toThrow();
    expect((await me.mutation(api.myRoad.setGoal, { goal: "k1" })).ok).toBe(false);
    expect((await me.mutation(api.myRoad.add, { number: "IOE0000000004", form: "I-129F" })).ok).toBe(false);
    await expect(me.mutation(api.myRoad.start, { basis: "k1" })).rejects.toThrow();
  });

  it("keeps its facts and clears them while it's on, and shows a firm's client none of them", async () => {
    vi.stubEnv("K1_ROAD", "on");
    vi.stubEnv("FIRM_ROADS_OPEN", "on");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, { employerName: "", positionTitle: "", caseBasis: "k1" });
    await me.mutation(api.cases.update, { id, ...FACTS });
    const saved = (await t.run((ctx) => ctx.db.get(id)))!;
    expect(saved).toMatchObject({ caseBasis: "k1", ...FACTS });
    expect(JSON.stringify(clientCaseView(saved as never))).not.toMatch(/k1|K-1|IOE0000000004/);
    await me.mutation(api.cases.update, { id, k1MarriageDate: null });
    expect((await t.run((ctx) => ctx.db.get(id)))!.k1MarriageDate).toBeUndefined();
    await finishScheduledFunctions(t);
  });

  it("keeps the I-485's receipt on the K-1's own road", async () => {
    vi.stubEnv("K1_ROAD", "on");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const first = await me.mutation(api.myRoad.add, { number: "IOE0000000004", form: "I-129F" });
    const second = await me.mutation(api.myRoad.add, { number: "IOE0000000005", form: "I-485" });
    expect(second).toMatchObject({ ok: true, caseId: first.caseId });
    expect(await t.run((ctx) => ctx.db.get(first.caseId!))).toMatchObject({ caseBasis: "k1", k1ReceiptNumber: "IOE0000000004", i485ReceiptNumber: "IOE0000000005" });
    await finishScheduledFunctions(t);
  });

  it("adds a K-2 child to the household on the K-1's petition, never a spouse, and not once the switch is off", async () => {
    vi.stubEnv("K1_ROAD", "on");
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const { caseId: main } = await me.mutation(api.myRoad.start, { basis: "k1" });
    await expect(me.mutation(api.myRoad.start, { whose: "spouse", mainCaseId: main })).rejects.toThrow();
    const { caseId: kid } = await me.mutation(api.myRoad.start, { whose: "child", mainCaseId: main });
    expect(await t.run((ctx) => ctx.db.get(kid))).toMatchObject({ caseBasis: "k1", derivative: true, householdOf: main, householdRole: "child" });
    const home = await me.query(api.households.forCase, { caseId: main });
    expect(home?.members).toHaveLength(1);
    expect(home?.members[0]?.step).toBe("Now: Interview and visa");
    vi.stubEnv("K1_ROAD", "");
    await expect(me.mutation(api.myRoad.start, { whose: "child", mainCaseId: main })).rejects.toThrow();
    await finishScheduledFunctions(t);
  });
});
