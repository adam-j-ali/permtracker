/**
 * A request for evidence on a person's own H-1B petition, saved through the case's own update: theirs alone to write,
 * judged against that petition's filing, and a deadline on the day its notice prints.
 */
import { describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

setupSchedulerTests();

const RFE = { id: "rfe_1", form: "I-129" as const, receivedDate: "2026-11-02", responseDueDate: "2026-12-21", createdAt: 1 };

describe("an H-1B petition's request for evidence", () => {
  it("is added, answered and removed by the case's owner alone", async () => {
    vi.setSystemTime(new Date("2026-12-14T17:00:00Z"));
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Owner");
    const other = await createAuthenticatedContext(t, "Someone else");
    const id = await me.mutation(api.cases.create, { employerName: "Example Co", positionTitle: "", caseType: "h1b", h1bFilingDate: "2026-06-01" });
    const due = async () => (await me.query(api.dashboard.getDeadlines, {})).thisWeek.map((d) => [d.label, d.dueDate]);

    await expect(other.mutation(api.cases.update, { id, rfeEntries: [RFE] })).rejects.toThrow();
    await expect(me.mutation(api.cases.update, { id, rfeEntries: [{ ...RFE, receivedDate: "2026-06-01" }] })).rejects.toThrow(/V-RFE-01/);
    await expect(me.mutation(api.cases.update, { id, rfeEntries: [{ ...RFE, responseDueDate: "2026-11-01" }] })).rejects.toThrow(/V-RFE-02/);

    await me.mutation(api.cases.update, { id, rfeEntries: [RFE] });
    expect(await due()).toEqual([["I-129 RFE response due", "2026-12-21"]]);
    await me.mutation(api.cases.update, { id, rfeEntries: [{ ...RFE, responseSubmittedDate: "2026-12-10" }] });
    expect(await due()).toEqual([]);
    await me.mutation(api.cases.update, { id, rfeEntries: [] });
    expect((await me.query(api.cases.get, { id }))?.rfeEntries).toEqual([]);
    await finishScheduledFunctions(t);
  });
});
