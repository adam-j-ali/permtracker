/**
 * An asylum case's fingerprints, an I-130's interview and an I-907's receipt (lib/stepDetails.ts): refused while
 * STEP_DETAILS_OPEN is off and on a case with no such step, held to their order, cleared at any time, and on a connected
 * calendar only while it's on.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { calendarCaseRow, calendarSyncCase } from "../lib/caseDates";
import { NO_GREEN_CARD_BASES, withoutPersonalOnlyDetails } from "../lib/perm/greenCard";
import { STEP_DETAIL_FIELDS } from "../lib/stepDetails";

setupSchedulerTests();
const turn = (on: boolean) => vi.stubEnv("STEP_DETAILS_OPEN", on ? "on" : "");
afterEach(() => vi.unstubAllEnvs());

const CASE = { employerName: "Acme", positionTitle: "Engineer" };
const RECEIPT = "IOE0000000079";

async function setUp() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  const id = await me.mutation(api.cases.create, CASE);
  const set = (fields: Partial<Doc<"cases">>) => t.run((ctx) => ctx.db.patch(id, fields));
  const read = () => t.run(async (ctx) => (await ctx.db.get(id)) as Record<string, unknown>);
  return { me, id, set, read };
}

describe("an asylum case's fingerprints, an I-130's interview and an I-907's receipt", () => {
  it("aren't kept while the switch is off, on a new case or a saved one", async () => {
    turn(false);
    const { me, id, set } = await setUp();
    expect(await me.query(api.myRoad.stepDetailsOpen, {})).toBe(false);
    await expect(me.mutation(api.cases.create, { ...CASE, i907ReceiptNumber: RECEIPT })).rejects.toThrow(/V-STD-01/);
    await expect(me.mutation(api.cases.update, { id, i907ReceiptNumber: RECEIPT })).rejects.toThrow(/V-STD-01/);
    await set({ caseBasis: "asylum" });
    await expect(me.mutation(api.cases.update, { id, asylumBiometricsDate: "2027-02-01" })).rejects.toThrow(/V-STD-01/);
    await set({ caseBasis: "family" });
    await expect(me.mutation(api.cases.update, { id, i130InterviewDate: "2027-02-01" })).rejects.toThrow(/V-STD-01/);
  });

  it("are kept once it's on, a day ahead too, never before the filing, and cleared after it goes off", async () => {
    turn(true);
    const { me, id, set, read } = await setUp();
    await set({ caseBasis: "asylum", i589FilingDate: "2026-03-01" });
    await expect(me.mutation(api.cases.update, { id, asylumBiometricsDate: "2026-02-28" })).rejects.toThrow(/can't come before the I-589/);
    await me.mutation(api.cases.update, { id, asylumBiometricsDate: "2099-02-01" });
    expect(await read()).toMatchObject({ asylumBiometricsDate: "2099-02-01" });
    turn(false);
    await me.mutation(api.cases.update, { id, asylumBiometricsDate: null });
    expect(await read()).not.toHaveProperty("asylumBiometricsDate");
    turn(true);
    await set({ caseBasis: "family", i589FilingDate: undefined, i130FilingDate: "2026-03-01" });
    await expect(me.mutation(api.cases.update, { id, i130InterviewDate: "2026-02-28" })).rejects.toThrow(/can't come before the I-130/);
    await me.mutation(api.cases.update, { id, i130InterviewDate: "2099-02-01" });
    expect(await read()).toMatchObject({ i130InterviewDate: "2099-02-01" });
  });

  it("keeps an I-907's receipt only as a receipt number", async () => {
    turn(true);
    const { me } = await setUp();
    await expect(me.mutation(api.cases.create, { ...CASE, i907ReceiptNumber: "asked twice" })).rejects.toThrow(/three letters and ten digits/);
    const id = await me.mutation(api.cases.create, { ...CASE, i907ReceiptNumber: RECEIPT });
    await me.mutation(api.cases.update, { id, i907ReceiptNumber: null });
  });

  it("belong to the kinds of case that have the step", async () => {
    turn(true);
    const { me, id, set } = await setUp();
    const takes = async (field: (typeof STEP_DETAIL_FIELDS)[number], value: string) => {
      const kept = await me.mutation(api.cases.update, { id, [field]: value }).then(() => true, (e: Error) => {
        if (!/V-STD-01/.test(e.message)) throw e;
        return false;
      });
      if (kept) await set({ [field]: undefined });
      return kept;
    };
    for (const caseBasis of ["employment", "family", "asylum", ...NO_GREEN_CARD_BASES] as const) {
      await set({ caseBasis });
      expect(await takes("asylumBiometricsDate", "2027-02-01"), caseBasis).toBe(caseBasis === "asylum");
      expect(await takes("i130InterviewDate", "2027-02-01"), caseBasis).toBe(caseBasis === "family");
      expect(await takes("i907ReceiptNumber", RECEIPT), caseBasis).toBe(["employment", "o1", "opt"].includes(caseBasis));
    }
    // An EB-4's I-360 and an EB-5's I-526 can't have premium processing (8 CFR 106.4(c)).
    for (const ebCategory of ["EB-4", "EB-5"] as const) {
      await set({ caseBasis: "employment", ebCategory });
      expect(await takes("i907ReceiptNumber", RECEIPT), ebCategory).toBe(false);
    }
  });

  it("reach a connected calendar only while it's on, the asylum interview with them, and never the assistant", () => {
    const days = { asylumBiometricsDate: "2027-01-01", asylumInterviewDate: "2027-02-01", i130InterviewDate: "2027-03-01" };
    const doc = { _id: "c1", employerName: "Acme", ...days, i907ReceiptNumber: RECEIPT } as unknown as Doc<"cases">;
    turn(true);
    expect(calendarSyncCase(doc)).toMatchObject(days);
    expect(calendarSyncCase(doc)).not.toHaveProperty("i907ReceiptNumber");
    turn(false);
    for (const f of Object.keys(days)) expect(calendarSyncCase(doc), f).not.toHaveProperty(f);
    // The app's own calendar shows the day the case already holds.
    expect(calendarCaseRow(doc)).toMatchObject({ i130InterviewDate: "2027-03-01" });
    for (const f of STEP_DETAIL_FIELDS) expect(withoutPersonalOnlyDetails(doc), f).not.toHaveProperty(f);
  });
});
