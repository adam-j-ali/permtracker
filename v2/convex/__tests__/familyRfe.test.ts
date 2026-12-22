/**
 * A request for evidence on a family-based case's petition (the I-130, or the I-129F a fiancé(e) came on), saved through
 * the app: due the day its notice prints, named for its form, and never a deadline of an employment case.
 */
import { describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { extractActiveDeadlines, isDeadlineActive } from "../lib/perm/deadlines";
import { calculateAutoStatus } from "../lib/perm/statusCalculation";

setupSchedulerTests();

const NOW = new Date("2026-12-14T17:00:00Z");
const today = "2026-12-14";
const RFE = { id: "rfe_1", form: "I-130" as const, receivedDate: "2026-11-02", responseDueDate: "2026-12-21", createdAt: 1 };
const FIANCE = { ...RFE, id: "rfe_2", form: "I-129F" as const, receivedDate: "2024-03-01", responseDueDate: "2026-12-18" };
const FAMILY = { employerName: "Family petition", positionTitle: "", caseBasis: "family" as const, familyCategory: "IR" as const, i130FilingDate: "2026-06-01" };

describe("a family petition's request for evidence", () => {
  it("is a deadline named for its form, and refused before the I-130 was filed", async () => {
    vi.setSystemTime(NOW);
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    await expect(me.mutation(api.cases.create, { ...FAMILY, rfeEntries: [{ ...RFE, receivedDate: "2026-05-30" }] })).rejects.toThrow(/V-RFE-01/);
    // The I-129F's own days aren't kept, so a request on it is never judged by the I-130's.
    await me.mutation(api.cases.create, { ...FAMILY, rfeEntries: [RFE, FIANCE] });
    await finishScheduledFunctions(t);
    const groups = await me.query(api.dashboard.getDeadlines, {});
    expect(groups.thisWeek.map((d) => [d.label, d.dueDate])).toEqual([
      ["I-129F RFE response due", "2026-12-18"],
      ["I-130 RFE response due", "2026-12-21"],
    ]);
  });

  it("moves the case to answering on the I-130 alone", () => {
    const at = (entries: { form: string; receivedDate: string }[]) => calculateAutoStatus({ caseBasis: "family", i130FilingDate: "2026-06-01", rfeEntries: entries });
    expect(at([RFE])).toEqual({ caseStatus: "i130", progressStatus: "rfi_rfe" });
    expect(at([FIANCE])).toEqual({ caseStatus: "i130", progressStatus: "filed" });
  });

  it("is no deadline of an employment case that holds one by mistake", () => {
    expect(isDeadlineActive("rfe_due", { rfeEntries: [RFE] }).isActive).toBe(false);
    expect(extractActiveDeadlines({ rfeEntries: [RFE] }, today)).toEqual([]);
    expect(extractActiveDeadlines({ caseBasis: "family", rfeEntries: [{ ...RFE, responseSubmittedDate: "2026-12-01" }] }, today)).toEqual([]);
  });
});
