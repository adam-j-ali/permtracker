/**
 * A PERM's wage review and supervised recruitment (lib/dolReviewSteps.ts): refused while DOL_REVIEW_STEPS_OPEN is off and on
 * a case with no PERM, held to their order, and cleared at any time.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { calendarCaseRow, calendarSyncCase } from "../lib/caseDates";
import { NO_GREEN_CARD_BASES, withoutPersonalOnlyDetails } from "../lib/perm/greenCard";

setupSchedulerTests();
const turn = (on: boolean) => vi.stubEnv("DOL_REVIEW_STEPS_OPEN", on ? "on" : "");
afterEach(() => vi.unstubAllEnvs());

const CASE = { employerName: "Acme", positionTitle: "Engineer" };
const REVIEW = { pwdRedeterminationAskedDate: "2026-03-02", pwdRedeterminationAnsweredDate: "2026-04-01", pwdRedeterminationOutcome: "affirmed" };

describe("a wage review and supervised recruitment on a case", () => {
  it("aren't kept while the switch is off", async () => {
    turn(false);
    const me = await createAuthenticatedContext(createTestContext(), "Owner");
    expect(await me.query(api.myRoad.dolReviewStepsOpen, {})).toBe(false);
    await expect(me.mutation(api.cases.create, { ...CASE, ...REVIEW })).rejects.toThrow(/V-DRS-01/);
    const id = await me.mutation(api.cases.create, CASE);
    await expect(me.mutation(api.cases.update, { id, supervisedNoticeDate: "2026-03-02" })).rejects.toThrow(/V-DRS-01/);
  });

  it("are kept in their order once it's on, and cleared even after it goes off", async () => {
    turn(true);
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, { ...CASE, ...REVIEW });
    const read = () => t.run(async (ctx) => (await ctx.db.get(id)) as Record<string, unknown>);
    expect(await read()).toMatchObject(REVIEW);
    // Judged against what the case already holds, never the sent day alone.
    await expect(me.mutation(api.cases.update, { id, pwdDirectorAskedDate: "2026-03-31" })).rejects.toThrow(/pwdDirectorAskedDate/);
    await expect(me.mutation(api.cases.update, { id, pwdRedeterminationAnsweredDate: null })).rejects.toThrow(/Add the day DOL answered/);
    await me.mutation(api.cases.update, { id, supervisedNoticeDate: "2026-05-01" });
    turn(false);
    await me.mutation(api.cases.update, { id, pwdRedeterminationAskedDate: null, pwdRedeterminationAnsweredDate: null, pwdRedeterminationOutcome: null, supervisedNoticeDate: null });
    for (const f of [...Object.keys(REVIEW), "supervisedNoticeDate"]) expect(await read()).not.toHaveProperty(f);
  });

  it("belong to a case with a PERM alone", async () => {
    turn(true);
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const id = await me.mutation(api.cases.create, CASE);
    for (const caseBasis of ["family", "asylum", ...NO_GREEN_CARD_BASES] as const) {
      await t.run((ctx) => ctx.db.patch(id, { caseBasis }));
      await expect(me.mutation(api.cases.update, { id, supervisedNoticeDate: "2026-03-02" }), caseBasis).rejects.toThrow(/V-DRS-01/);
    }
    await t.run((ctx) => ctx.db.patch(id, { caseBasis: "employment", ebCategory: "EB-1A" }));
    await expect(me.mutation(api.cases.update, { id, supervisedNoticeDate: "2026-03-02" })).rejects.toThrow(/V-DRS-01/);
  });

  it("reach the calendars only while it's on, without the outcome, and never the assistant", () => {
    const doc = { _id: "c1", employerName: "Acme", ...REVIEW, supervisedNoticeDate: "2026-05-01" } as unknown as Doc<"cases">;
    for (const read of [calendarCaseRow, calendarSyncCase]) {
      turn(true);
      expect(read(doc)).toMatchObject({ pwdRedeterminationAnsweredDate: "2026-04-01", supervisedNoticeDate: "2026-05-01" });
      expect(read(doc)).not.toHaveProperty("pwdRedeterminationOutcome");
      turn(false);
      expect(read(doc)).not.toHaveProperty("pwdRedeterminationAnsweredDate");
      expect(read(doc)).not.toHaveProperty("supervisedNoticeDate");
    }
    expect(withoutPersonalOnlyDetails(doc)).toEqual({ _id: "c1", employerName: "Acme" });
  });
});
