/**
 * How a case was decided and its Notice to Appear (lib/caseOutcomes.ts): refused while CASE_OUTCOMES_OPEN is off, held to
 * their lists, cleared at any time; where an asylum claim stands by them; and the 180 days after an order entered in absentia.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { OWN_CASE_ROLE } from "../lib/audience";
import { absentiaReopenBy, asylumStanding } from "../lib/caseOutcomes";
import { asylumDays } from "../lib/roadDays";
import { greenCardStepStatesOf } from "../lib/road/caseRoadView";
import { buildDefaultProfile } from "../lib/userDefaults";

setupSchedulerTests();
const turn = (on: boolean) => vi.stubEnv("CASE_OUTCOMES_OPEN", on ? "on" : "");
afterEach(() => vi.unstubAllEnvs());

const CASE = { employerName: "None", positionTitle: "None", caseBasis: "asylum" as const, i589FilingDate: "2024-03-01" };

async function signedIn() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  await t.run((ctx) => ctx.db.insert("userProfiles", { ...buildDefaultProfile(me.userId), jobTitle: OWN_CASE_ROLE }));
  const read = (id: string) => t.run(async (ctx) => (await ctx.db.get("cases", id as never)) as never as Record<string, unknown>);
  return { me, read };
}

describe("how a case was decided", () => {
  it("keeps none of it while the switch is off", async () => {
    turn(false);
    const { me } = await signedIn();
    expect(await me.query(api.myRoad.caseOutcomesOpen, {})).toBe(false);
    await expect(me.mutation(api.cases.create, { ...CASE, asylumOfficeOutcome: "granted" })).rejects.toThrow(/V-OUT-01/);
    const id = await me.mutation(api.cases.create, CASE);
    for (const sent of [{ asylumOfficeOutcome: "referred" }, { noticeToAppearDate: "2025-01-02" }, { judgeOutcome: "removal" }]) {
      await expect(me.mutation(api.cases.update, { id, ...sent })).rejects.toThrow(/V-OUT-01/);
    }
  });

  it("keeps and clears them while it's on, each held to its list and to an order that can be", async () => {
    turn(true);
    const { me, read } = await signedIn();
    const id = await me.mutation(api.cases.create, { ...CASE, asylumDecisionDate: "2025-05-01", asylumOfficeOutcome: "referred" });
    const refused = (sent: Record<string, unknown>, why: RegExp) => expect(me.mutation(api.cases.update, { id, ...sent } as never)).rejects.toThrow(why);
    await refused({ asylumOfficeOutcome: "maybe" }, /asylum_office_outcome/);
    await refused({ judgeOutcome: "removal" }, /Add the day the judge decided/);
    await refused({ noticeToAppearDate: "2999-01-01" }, /hasn't come yet/);
    await me.mutation(api.cases.update, { id, noticeToAppearDate: "2025-05-10", asylumJudgeDecisionDate: "2026-06-01", judgeOutcome: "asylum" });
    await refused({ noticeToAppearDate: "2026-06-02" }, /can't come after/);
    expect(await read(id)).toMatchObject({ asylumOfficeOutcome: "referred", noticeToAppearDate: "2025-05-10", asylumJudgeDecisionDate: "2026-06-01", judgeOutcome: "asylum" });
    turn(false);
    await me.mutation(api.cases.update, { id, asylumOfficeOutcome: null, noticeToAppearDate: null, judgeOutcome: null });
    for (const f of ["asylumOfficeOutcome", "noticeToAppearDate", "judgeOutcome"]) expect(await read(id)).not.toHaveProperty(f);
  });

  it("takes a judge's decision on any kind of case, and an asylum office's only on an asylum case", async () => {
    turn(true);
    const { me, read } = await signedIn();
    const id = await me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
    await me.mutation(api.cases.update, { id, asylumJudgeDecisionDate: "2026-06-01", judgeOutcome: "terminated" });
    expect(await read(id)).toMatchObject({ judgeOutcome: "terminated" });
    await expect(me.mutation(api.cases.update, { id, asylumOfficeOutcome: "granted" })).rejects.toThrow(/V-OUT-01/);
    await expect(me.mutation(api.cases.update, { id, asylumRemandDate: "2026-07-01" })).rejects.toThrow(/V-CT-02/);
  });
});

describe("where an asylum claim stands", () => {
  const referred = { asylumDecisionDate: "2025-05-01", asylumOfficeOutcome: "referred" };
  const judged = (judgeOutcome: string, more = {}) => ({ ...referred, asylumJudgeDecisionDate: "2026-06-01", judgeOutcome, ...more });

  it("reads the judge first, then the office, and a remand opens it again", () => {
    expect(asylumStanding({})).toBe("open");
    expect(asylumStanding({ asylumDecisionDate: "2025-05-01" })).toBe("decided");
    expect(asylumStanding(referred)).toBe("open");
    expect(asylumStanding({ asylumOfficeOutcome: "denied" })).toBe("denied");
    expect(asylumStanding(judged("asylum"))).toBe("granted");
    expect(asylumStanding(judged("absentia"))).toBe("denied");
    expect(asylumStanding(judged("terminated"))).toBe("open");
    expect(asylumStanding(judged("removal", { asylumRemandDate: "2026-09-01" }))).toBe("open");
  });

  it("moves the road: on to the I-485 once granted, stopped once denied, still at asylum while a judge has it", () => {
    const at = (more: object) => greenCardStepStatesOf({ caseBasis: "asylum", i589FilingDate: "2024-03-01", ...more } as never, ["asylum", "i485", "card"]);
    expect(at({ asylumDecisionDate: "2025-05-01" })).toMatchObject({ asylum: "done", i485: "now" });
    expect(at(referred)).toMatchObject({ asylum: "now", i485: "ahead" });
    expect(at(judged("asylum"))).toMatchObject({ asylum: "done", i485: "now" });
    expect(at(judged("removal"))).toMatchObject({ asylum: "stopped", i485: "ahead" });
  });

  it("keeps the work permit clock counting after a referral, and not after a grant", () => {
    const c = { caseBasis: "asylum", i589FilingDate: "2026-10-01", asylumDecisionDate: "2026-12-01" };
    expect(asylumDays({ ...c, asylumOfficeOutcome: "referred" }, "2026-12-23", false)).toEqual({ applyOn: "2027-02-28", cardOn: "2027-03-30" });
    expect(asylumDays({ ...c, asylumOfficeOutcome: "granted" }, "2026-12-23", false)).toBeNull();
    expect(asylumDays(c, "2026-12-23", false)).toBeNull();
  });
});

describe("the last day to reopen an order entered in absentia (INA 240(b)(5)(C)(i))", () => {
  it("is 180 days after the order, on that order alone", () => {
    const c = { asylumJudgeDecisionDate: "2026-03-02", judgeOutcome: "absentia" };
    expect(absentiaReopenBy(c)).toBe("2026-08-29");
    expect(absentiaReopenBy({ asylumJudgeDecisionDate: "2027-09-04", judgeOutcome: "absentia" })).toBe("2028-03-02");
    expect(absentiaReopenBy({ ...c, judgeOutcome: "removal" })).toBeNull();
    expect(absentiaReopenBy({ ...c, asylumRemandDate: "2026-05-01" })).toBeNull();
  });
});
