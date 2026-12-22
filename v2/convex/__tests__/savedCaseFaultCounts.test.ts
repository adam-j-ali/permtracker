/** The counts of saved cases two fixed faults may have left wrong: numbers only, and each case in the right one. */
import { describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { CSV_IMPORT_FROM } from "../savedCaseFaultCounts";

setupSchedulerTests();

describe("the counts of saved cases the two faults may have touched", () => {
  it("sorts each case by what DOL says of its own LCA and by its wage request, and prints nothing of any case", async () => {
    vi.setSystemTime(CSV_IMPORT_FROM + 86_400_000);
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const add = (over: Record<string, unknown>) =>
      t.run((ctx) => ctx.db.insert("cases", {
        userId: me.userId, employerName: "Acme", beneficiaryIdentifier: "", positionTitle: "Engineer", caseStatus: "pwd", progressStatus: "working",
        priorityLevel: "normal", isFavorite: false, isProfessionalOccupation: false, recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [],
        tags: [], documents: [], notes: [], rfiEntries: [], rfeEntries: [], calendarSyncEnabled: false, createdAt: 1, updatedAt: 1, ...over,
      } as never));
    const lca = { lcaCaseNumber: "I-200-26001-123456", lcaFilingDate: "2026-01-02" };
    const withdrawn = { ...lca, liveStatus: "CERTIFIED - WITHDRAWN" };
    await add({ ...withdrawn, lcaCertificationDate: "2026-06-01" });
    await add({ ...withdrawn, lcaCertificationDate: "2026-01-09" });
    await add({ ...lca, liveStatus: "CERTIFIED", lcaCertificationDate: "2026-01-09" });
    // Its status is its PERM number's, so it says nothing of the LCA.
    await add({ ...withdrawn, caseNumber: "G-100-25324-425560", lcaCertificationDate: "2026-06-01" });
    await add({ ...withdrawn, deletedAt: 5, lcaCertificationDate: "2026-06-01" });
    await add({ ...withdrawn, isSample: true, lcaCertificationDate: "2026-06-01" });

    const csv = [{ id: "imported-note-2", content: "x", createdAt: 1, status: "pending" }];
    await add({ pwdWageAmount: 130000, notes: csv });
    await add({ pwdWageAmount: 120000 });
    await add({ pwdWageAmount: 120000, pwdCaseNumber: "P-100-26125-868956", notes: csv });
    await add({ pwdWageAmount: 120000, pwdDeterminationDate: "2026-06-01" });

    const r = await t.query(internal.savedCaseFaultCounts.count, {});
    expect(r).toEqual({
      lca: { withCertifiedDay: 4, nowWithdrawnUpperBound: 2, nowWithdrawnAndLateDay: 1, statusUnknown: 1, statusUnknownAndLateDay: 1, capped: false },
      wage: { noWageRequestRecordUpperBound: 2, noWageRequestRecordMarkedCsv: 1, withWageRequestRecord: 2, withWageRequestRecordMarkedCsv: 1, nextWagesAfter: null },
    });
  });
});
