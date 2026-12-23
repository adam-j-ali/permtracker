/**
 * An asylee's I-730 on their asylum case (lib/asyleeRelative.ts): refused while ASYLEE_RELATIVE_OPEN is off and on any other
 * kind of case, its days held in order, cleared at any time, and the two years 8 CFR 208.21 gives to file it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { OWN_CASE_ROLE } from "../lib/audience";
import { buildDefaultProfile } from "../lib/userDefaults";
import { api } from "../_generated/api";
import { asyleeRelativeWindow, holdsAsyleeRelative } from "../lib/asyleeRelative";
import { NO_GREEN_CARD_BASES } from "../lib/perm/greenCard";
import { caseRoadView, greenCardStepStatesOf } from "../lib/road/caseRoadView";

setupSchedulerTests();
const turn = (on: boolean) => vi.stubEnv("ASYLEE_RELATIVE_OPEN", on ? "on" : "");
afterEach(() => vi.unstubAllEnvs());

const CASE = { employerName: "None", positionTitle: "None", caseBasis: "asylum" as const, i589FilingDate: "2023-03-01", asylumDecisionDate: "2025-01-10" };

async function signedIn() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  await t.run((ctx) => ctx.db.insert("userProfiles", { ...buildDefaultProfile(me.userId), jobTitle: OWN_CASE_ROLE }));
  return { t, me };
}

describe("an I-730 on an asylum case", () => {
  it("isn't kept while the switch is off", async () => {
    turn(false);
    const { me } = await signedIn();
    expect(await me.query(api.myRoad.asyleeRelativeOpen, {})).toBe(false);
    await expect(me.mutation(api.cases.create, { ...CASE, i730FilingDate: "2025-06-01" })).rejects.toThrow(/V-I730-01/);
    const id = await me.mutation(api.cases.create, CASE);
    await expect(me.mutation(api.cases.update, { id, i730ReceiptNumber: "IOE0000000078" })).rejects.toThrow(/V-I730-01/);
  });

  it("is kept with its days in order, and cleared once it's on", async () => {
    turn(true);
    const { t, me } = await signedIn();
    const id = await me.mutation(api.cases.create, { ...CASE, i730ReceiptNumber: "IOE0000000078", i730FilingDate: "2025-06-01" });
    const read = () => t.run(async (ctx) => (await ctx.db.get(id)) as Record<string, unknown>);
    expect(await read()).toMatchObject({ i730ReceiptNumber: "IOE0000000078", i730FilingDate: "2025-06-01" });
    const refused = (sent: Record<string, unknown>, why: RegExp) => expect(me.mutation(api.cases.update, { id, ...sent } as never)).rejects.toThrow(why);
    await refused({ i730ApprovalDate: "2025-05-31" }, /before the I-730 was filed/);
    await refused({ i730ApprovalDate: "2999-01-01" }, /hasn't come yet/);
    await refused({ i730ApprovalDate: "2026-02-01", i730DenialDate: "2026-02-01" }, /never both/);
    turn(false);
    await me.mutation(api.cases.update, { id, i730ReceiptNumber: null, i730FilingDate: null });
    for (const f of ["i730ReceiptNumber", "i730FilingDate"]) expect(await read()).not.toHaveProperty(f);
  });

  it("belongs to the main applicant's asylum case alone", async () => {
    turn(true);
    const { t, me } = await signedIn();
    const id = await me.mutation(api.cases.create, CASE);
    for (const caseBasis of ["employment", "family", ...NO_GREEN_CARD_BASES] as const) {
      await t.run((ctx) => ctx.db.patch(id, { caseBasis }));
      await expect(me.mutation(api.cases.update, { id, i730FilingDate: "2025-06-01" })).rejects.toThrow(/V-I730-01/);
    }
    expect(holdsAsyleeRelative({ caseBasis: "asylum" })).toBe(true);
    expect(holdsAsyleeRelative({ caseBasis: "asylum", derivative: true, householdOf: "abc" })).toBe(false);
  });

  it("shows its days on the asylum step and moves no other", () => {
    const relative = { i730FilingDate: "2025-06-01", i730ApprovalDate: "2026-02-01" };
    const states = (more: object) => greenCardStepStatesOf({ caseStatus: "i485", ...CASE, ...more } as never, ["asylum", "i485", "card"]);
    expect(states(relative)).toEqual(states({}));
    expect(JSON.stringify(caseRoadView({ caseStatus: "i485", ...CASE, ...relative } as never))).toContain("I-730 approved");
  });
});

describe("the two years to file one", () => {
  const office = (asylumDecisionDate: string, more = {}) => asyleeRelativeWindow({ asylumDecisionDate, ...more });

  it("runs from the grant to the same day two years on, the earlier day for a February 29", () => {
    expect(office("2025-01-10", { asylumOfficeOutcome: "granted" })).toEqual({ granted: "2025-01-10", by: "2027-01-10", known: true });
    expect(office("2028-02-29", { asylumOfficeOutcome: "granted" })?.by).toBe("2030-02-28");
    expect(office("2025-01-10")).toMatchObject({ by: "2027-01-10", known: false });
  });

  it("runs from the judge's day on a judge's grant, and there's none on a denial, a referral or a case sent back", () => {
    const referred = { asylumOfficeOutcome: "referred", asylumJudgeDecisionDate: "2026-06-01" };
    expect(office("2025-01-10", { ...referred, judgeOutcome: "asylum" })).toEqual({ granted: "2026-06-01", by: "2028-06-01", known: true });
    expect(office("2025-01-10", { asylumOfficeOutcome: "denied" })).toBeNull();
    expect(office("2025-01-10", { asylumOfficeOutcome: "referred" })).toBeNull();
    expect(office("2025-01-10", { ...referred, judgeOutcome: "removal" })).toBeNull();
    expect(office("2025-01-10", { ...referred, judgeOutcome: "asylum", asylumRemandDate: "2026-09-01" })).toBeNull();
  });
});
