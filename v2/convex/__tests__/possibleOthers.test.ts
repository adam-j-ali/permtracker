/** A firm's look for one person's other cases reads that account's cases alone. */
import { describe, expect, it } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

setupSchedulerTests();

describe("possibleOthers", () => {
  it("finds the account's own matching case, never another account's, and nothing for a case that isn't theirs", async () => {
    const t = createTestContext();
    const firm = await createAuthenticatedContext(t, "Firm");
    const other = await createAuthenticatedContext(t, "Other firm");
    const who = { positionTitle: "Engineer", beneficiaryIdentifier: "Ana Lima" };
    const a = await firm.mutation(api.cases.create, { employerName: "Acme", ...who });
    const b = await firm.mutation(api.cases.create, { employerName: "Beta", ...who, caseType: "h1b" });
    await other.mutation(api.cases.create, { employerName: "Acme", ...who });
    const r = await firm.query(api.households.possibleOthers, { caseId: a });
    expect(r.matches.map((m) => [m.caseId, m.kind])).toEqual([[b, "H-1B"]]);
    expect((await other.query(api.households.possibleOthers, { caseId: a })).matches).toEqual([]);
    await finishScheduledFunctions(t);
  });
});
