import { describe, expect, it } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";

describe("an I-485 day the site filled in wrongly", () => {
  setupSchedulerTests();

  it("becomes USCIS's own day only where the box still holds the wrong one, and never on a trial run", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User");
    const make = (more: Record<string, string>) =>
      user.mutation(api.cases.create, { employerName: "Acme", beneficiaryIdentifier: "Person", positionTitle: "Engineer", ...more });
    const wrong = "2026-11-23";
    const right = "2026-11-09";
    const both = await make({ i485FilingDate: wrong, i485ReceiptDate: wrong });
    const typed = await make({ i485FilingDate: "2026-11-05", i485ReceiptDate: wrong });
    const rows = [both, typed].flatMap((caseId) => (["i485ReceiptDate", "i485FilingDate"] as const).map((field) => ({ caseId, field, wrong, right })));

    const said = { cases: 2, changed: 3, moved: 1, refused: 0 };
    expect(await t.mutation(internal.caseDataBackfills.receiptDays, { rows, dryRun: true })).toEqual(said);
    expect((await user.query(api.cases.get, { id: both }))?.i485ReceiptDate).toBe(wrong);
    expect(await t.mutation(internal.caseDataBackfills.receiptDays, { rows })).toEqual(said);
    expect(await user.query(api.cases.get, { id: both })).toMatchObject({ i485FilingDate: right, i485ReceiptDate: right });
    // The day the person typed themselves stays.
    expect(await user.query(api.cases.get, { id: typed })).toMatchObject({ i485FilingDate: "2026-11-05", i485ReceiptDate: right });
    expect(await t.mutation(internal.caseDataBackfills.receiptDays, { rows })).toEqual({ cases: 0, changed: 0, moved: 4, refused: 0 });
    await finishScheduledFunctions(t);
  });
});
