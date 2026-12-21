/**
 * The chat assistant reads and changes cases only through the signed-in person's own token (src/app/api/chat
 * create-tools.ts and src/lib/ai/caseActions.ts call these functions with it). This proves, through those same
 * functions, that a second person signed in can never read, list or change the first person's case.
 */
import { describe, expect, it } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

setupSchedulerTests();

const CASE = { employerName: "Acme Robotics", positionTitle: "Engineer", eta9089FilingDate: "2026-05-28" };

describe("the chat can't reach another person's cases", () => {
  it("reads, lists and changes only the signed-in person's own", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const other = await createAuthenticatedContext(t, "Someone Else");
    const caseId = await owner.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);

    // The owner sees it, through the chat's own reads.
    expect(await owner.query(api.cases.get, { id: caseId })).not.toBeNull();

    // Someone else: the read answers nothing, the chat's case search lists none of it.
    expect(await other.query(api.cases.get, { id: caseId })).toBeNull();
    const listed = await other.query(api.chatCaseData.queryCases, {});
    expect(JSON.stringify(listed ?? {})).not.toContain("Acme Robotics");

    // And every change the chat can make on a case is refused.
    await expect(other.mutation(api.cases.update, { id: caseId, employerName: "Changed" } as never)).rejects.toThrow(/do not own/);
    await expect(other.mutation(api.cases.remove, { id: caseId } as never)).rejects.toThrow(/do not own/);
    const after = await owner.query(api.cases.get, { id: caseId });
    expect(after?.employerName).toBe("Acme Robotics");
  });
});
