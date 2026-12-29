import { describe, expect, it } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

const ETA = "G-100-25318-409609";
const PWD = "P-100-25210-123456";

describe("a DOL number typed in any box is the one the watch follows", () => {
  setupSchedulerTests();

  it("carries a step's number into the case's DOL number on create and as the case moves on", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "User");
    const id = await user.mutation(api.cases.create, {
      employerName: "FMR LLC",
      beneficiaryIdentifier: "Person",
      positionTitle: "Engineer",
      pwdCaseNumber: PWD,
    });
    await finishScheduledFunctions(t);
    expect((await user.query(api.cases.get, { id }))?.caseNumber).toBe(PWD);

    await user.mutation(api.cases.update, { id, eta9089CaseNumber: ETA });
    await finishScheduledFunctions(t);
    expect((await user.query(api.cases.get, { id }))?.caseNumber).toBe(ETA);

    // A number the person types in the DOL case number box is theirs and stays.
    await user.mutation(api.cases.update, { id, caseNumber: "G-200-24001-000001" });
    await user.mutation(api.cases.update, { id, eta9089CaseNumber: "G-100-25318-409601" });
    await finishScheduledFunctions(t);
    expect((await user.query(api.cases.get, { id }))?.caseNumber).toBe("G-200-24001-000001");
  });
});
