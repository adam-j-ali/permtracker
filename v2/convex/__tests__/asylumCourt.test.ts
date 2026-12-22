/**
 * How each court hearing of an asylum case ended, the judge's decision and a remand (lib/asylumCourt.ts), saved
 * through the app behind ASYLUM_COURT_CLOCK_OPEN: refused while it's off and on any other kind of case, held to an
 * order that can be, cleared at any time, and never carried to the calendar.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { buildDefaultProfile } from "../lib/userDefaults";
import { OWN_CASE_ROLE } from "../lib/audience";
import { api } from "../_generated/api";
import { calendarSyncCase } from "../lib/caseDates";
import type { CourtHearing } from "../lib/courtHearings";

setupSchedulerTests();
const turn = (on: boolean) => vi.stubEnv("ASYLUM_COURT_CLOCK_OPEN", on ? "on" : "");
afterEach(() => vi.unstubAllEnvs());

const CASE = { employerName: "None", positionTitle: "None", caseBasis: "asylum" as const };
const hearing = (adjournment?: string, date = "2025-06-02", n = "a1"): CourtHearing => ({
  id: `hearing-1765000000000-${n}`,
  date,
  kind: "master",
  ...(adjournment ? { adjournment } : {}),
});

async function signedIn() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  // An asylum case is a person's own: a firm adds none.
  await t.run((ctx) => ctx.db.insert("userProfiles", { ...buildDefaultProfile(me.userId), jobTitle: OWN_CASE_ROLE }));
  const read = (id: string) => t.run(async (ctx) => (await ctx.db.get("cases", id as never)) as never as Record<string, unknown>);
  return { t, me, read };
}

describe("an asylum case in immigration court", () => {
  it("keeps none of it while the switch is off, and still saves the hearing itself", async () => {
    turn(false);
    const { t, me, read } = await signedIn();
    await expect(me.mutation(api.cases.create, { ...CASE, asylumJudgeDecisionDate: "2025-09-01" })).rejects.toThrow(/V-CT-02/);
    await expect(me.mutation(api.cases.create, { ...CASE, courtHearings: [hearing("01")] })).rejects.toThrow(/V-CT-02/);
    const id = await me.mutation(api.cases.create, { ...CASE, courtHearings: [hearing()] });
    await expect(me.mutation(api.cases.update, { id, courtHearings: [hearing("01")] })).rejects.toThrow(/V-CT-02/);
    await expect(me.mutation(api.cases.update, { id, asylumRemandDate: "2025-10-01" })).rejects.toThrow(/V-CT-02/);
    await finishScheduledFunctions(t);
    expect((await read(id)).courtHearings).toEqual([hearing()]);
  });

  it("keeps the codes and the two days while it's on, takes them back unchanged once it's off, and clears them", async () => {
    turn(true);
    const { t, me, read } = await signedIn();
    const kept = { courtHearings: [hearing("8A-venue")], asylumJudgeDecisionDate: "2025-09-01", asylumRemandDate: "2026-02-01" };
    const id = await me.mutation(api.cases.create, { ...CASE, ...kept });
    expect(await read(id)).toMatchObject(kept);
    turn(false);
    await me.mutation(api.cases.update, { id, ...kept, positionTitle: "Still none" });
    await expect(me.mutation(api.cases.update, { id, courtHearings: [hearing("02")] })).rejects.toThrow(/V-CT-02/);
    await me.mutation(api.cases.update, { id, asylumJudgeDecisionDate: null, asylumRemandDate: null, courtHearings: [hearing()] });
    await finishScheduledFunctions(t);
    const after = await read(id);
    expect(after).not.toHaveProperty("asylumJudgeDecisionDate");
    expect(after).not.toHaveProperty("asylumRemandDate");
    expect(after.courtHearings).toEqual([hearing()]);
  });

  it("is for an asylum case alone", async () => {
    turn(true);
    const { me } = await signedIn();
    await expect(me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", courtHearings: [hearing("01")] })).rejects.toThrow(/Only an asylum case/);
  });

  it("refuses a code that isn't EOIR's, a day ahead and an order that can't be, on the merged case", async () => {
    turn(true);
    const { me } = await signedIn();
    const id = await me.mutation(api.cases.create, CASE);
    // The filing day is filled in on the case's page, after it's made.
    await me.mutation(api.cases.update, { id, i589FilingDate: "2025-01-10" });
    const refused = (sent: object, why: RegExp) => expect(me.mutation(api.cases.update, { id, ...sent })).rejects.toThrow(why);
    await refused({ courtHearings: [hearing("ZZ")] }, /court_hearings: Pick the adjournment code/);
    await refused({ asylumJudgeDecisionDate: "2999-01-01" }, /hasn't come yet/);
    await refused({ asylumJudgeDecisionDate: "2025-01-09" }, /asylum_judge_decision_date: The judge can't decide/);
    await refused({ asylumRemandDate: "2025-10-01" }, /Add the day the judge decided/);
    await me.mutation(api.cases.update, { id, asylumJudgeDecisionDate: "2025-09-01" });
    await refused({ asylumRemandDate: "2025-08-31" }, /asylum_remand_date: The case can't be sent back/);
    await refused({ i589FilingDate: "2025-09-02" }, /The judge can't decide/);
    await me.mutation(api.cases.update, { id, asylumRemandDate: "2025-10-01" });
    await refused({ asylumJudgeDecisionDate: null }, /Add the day the judge decided/);
  });

  it("gives the calendar a hearing's day and kind, never how it ended", () => {
    const dates = calendarSyncCase({ _id: "c", ...CASE, courtHearings: [hearing("01")] } as never);
    expect(dates.courtHearings).toEqual([hearing()]);
  });
});
