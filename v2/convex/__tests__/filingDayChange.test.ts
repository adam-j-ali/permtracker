/**
 * Taking DOL's filing day on a saved case (src/components/cases/detail/FilingDayOffer.tsx) sends that one date through
 * the case's own update: everything that hangs off it follows, everything that doesn't stays, and a day another date
 * on the case rules out is refused.
 */
import { describe, expect, it } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { calculateI140FilingDeadline } from "../lib/perm";
import { ac21Reading } from "../lib/perm/ac21";
import { casePriorityDate } from "../lib/perm/calculators/priorityDate";
import { daysBetween } from "../lib/time";

setupSchedulerTests();

const CASE = {
  employerName: "Acme Robotics",
  positionTitle: "Engineer",
  eta9089CaseNumber: "G-100-24275-000001",
  eta9089FilingDate: "2024-10-01",
  ebCategory: "EB-2" as const,
  countryOfBirth: "IN",
};

async function saved(extra: Record<string, unknown> = {}) {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t, "Owner");
  const id = await user.mutation(api.cases.create, { ...CASE, ...extra });
  await finishScheduledFunctions(t);
  return { t, user, id };
}

describe("a saved case whose filing day becomes DOL's", () => {
  it("moves the priority date and the H-1B's seventh-year day, and keeps the stage and the certification's own dates", async () => {
    const { t, user, id } = await saved({ eta9089CertificationDate: "2026-02-02" });
    const before = (await t.run((ctx) => ctx.db.get(id)))!;
    await user.mutation(api.cases.update, { id, eta9089FilingDate: "2024-09-30" });
    await finishScheduledFunctions(t);
    const after = (await t.run((ctx) => ctx.db.get(id)))!;
    expect(casePriorityDate(before)?.date).toBe("2024-10-01");
    expect(casePriorityDate(after)?.date).toBe("2024-09-30");
    const seventhYear = (c: typeof after) => (ac21Reading(c, "2024-12-01", null).oneYear as { from: string }).from;
    expect(daysBetween(seventhYear(after), seventhYear(before))).toBe(1);
    expect(after.eta9089CertificationDate).toBe("2026-02-02");
    expect(after.eta9089ExpirationDate).toBe(calculateI140FilingDeadline("2026-02-02"));
    expect([after.caseStatus, after.progressStatus]).toEqual([before.caseStatus, before.progressStatus]);
  });

  it("is refused, with nothing written, when the recruitment on the case rules the day out", async () => {
    // 30 quiet days after the job order's last day end on October 1.
    const { t, user, id } = await saved({ jobOrderStartDate: "2024-08-01", jobOrderEndDate: "2024-09-01" });
    await expect(user.mutation(api.cases.update, { id, eta9089FilingDate: "2024-09-30" })).rejects.toThrow(/eta9089_filing_date/);
    expect((await t.run((ctx) => ctx.db.get(id)))!.eta9089FilingDate).toBe("2024-10-01");
  });
});
