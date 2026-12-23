/**
 * A visa refused at the consulate (lib/visaRefusal.ts): refused while VISA_REFUSAL_OPEN is off and on a case with no green
 * card, held to its list, cleared at any time, and the year 22 CFR 42.81(e) gives to answer it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { NO_GREEN_CARD_BASES } from "../lib/perm/greenCard";
import { greenCardStepStatesOf } from "../lib/road/caseRoadView";
import { reconsiderBy, standingVisaRefusal } from "../lib/visaRefusal";

setupSchedulerTests();
const turn = (on: boolean) => vi.stubEnv("VISA_REFUSAL_OPEN", on ? "on" : "");
afterEach(() => vi.unstubAllEnvs());

const CASE = { employerName: "Acme", positionTitle: "Engineer", greenCardPath: "consular" as const, consularInterviewDate: "2026-03-02" };

describe("a visa refusal on a case", () => {
  it("isn't kept while the switch is off", async () => {
    turn(false);
    const me = await createAuthenticatedContext(createTestContext(), "Owner");
    expect(await me.query(api.myRoad.visaRefusalOpen, {})).toBe(false);
    await expect(me.mutation(api.cases.create, { ...CASE, visaRefusalDate: "2026-03-02" })).rejects.toThrow(/V-VR-01/);
    const id = await me.mutation(api.cases.create, CASE);
    await expect(me.mutation(api.cases.update, { id, visaRefusalDate: "2026-03-02" })).rejects.toThrow(/V-VR-01/);
  });

  it("is kept, held to its list and its day, and cleared once it's on", async () => {
    turn(true);
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, { ...CASE, visaRefusalDate: "2026-03-02", visaRefusalGround: "public-charge" });
    const read = () => t.run(async (ctx) => (await ctx.db.get(id)) as Record<string, unknown>);
    expect(await read()).toMatchObject({ visaRefusalDate: "2026-03-02", visaRefusalGround: "public-charge" });
    const refused = (sent: Record<string, unknown>, why: RegExp) => expect(me.mutation(api.cases.update, { id, ...sent } as never)).rejects.toThrow(why);
    await refused({ visaRefusalGround: "214b" }, /visa_refusal_ground/);
    await refused({ visaRefusalDate: "2999-01-01" }, /hasn't come yet/);
    await refused({ visaRefusalDate: null }, /Add the day the visa was refused/);
    turn(false);
    await me.mutation(api.cases.update, { id, visaRefusalDate: null, visaRefusalGround: null });
    for (const f of ["visaRefusalDate", "visaRefusalGround"]) expect(await read()).not.toHaveProperty(f);
  });

  it("belongs to no road without a green card", async () => {
    turn(true);
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, CASE);
    for (const caseBasis of NO_GREEN_CARD_BASES) {
      await t.run((ctx) => ctx.db.patch(id, { caseBasis }));
      await expect(me.mutation(api.cases.update, { id, visaRefusalDate: "2026-03-02" })).rejects.toThrow(/V-VR-01/);
    }
  });

  it("stands until a visa follows it, and leaves the case at the consulate", () => {
    expect(standingVisaRefusal({ visaRefusalDate: "2026-03-02" })).toBe("2026-03-02");
    expect(standingVisaRefusal({ visaRefusalDate: "2026-03-02", visaIssuedDate: "2026-06-01" })).toBeNull();
    const at = (more: object) => greenCardStepStatesOf({ caseStatus: "i140", greenCardPath: "consular", visaRefusalDate: "2026-03-02", ...more } as never, ["i140", "consular", "card"]);
    expect(at({})).toMatchObject({ consular: "now", card: "ahead" });
    expect(at({ visaIssuedDate: "2026-06-01" })).toMatchObject({ consular: "done" });
  });

  it("gives a year from the refusal, the earlier day for a February 29", () => {
    expect(reconsiderBy("2026-03-02")).toBe("2027-03-02");
    expect(reconsiderBy("2028-02-29")).toBe("2029-02-28");
    expect(reconsiderBy("2027-02-28")).toBe("2028-02-28");
  });
});
