/**
 * An RFI or RFE answer recorded on the day the request arrived, or after its due date, is what happened, so the case
 * saves it as entered (owner, Dec 1 2026). The central rules warn about a late one (V-RFI-04, V-RFE-04) and refuse
 * only an answer dated before the request arrived (V-RFI-03, V-RFE-03).
 */
import { describe, it, expect } from "vitest";
import { createTestContext, createAuthenticatedContext, setupSchedulerTests, finishScheduledFunctions } from "../../test-utils/convex";
import { api } from "../_generated/api";

const RFI = { id: "rfi-1", receivedDate: "2026-02-02", responseDueDate: "2026-03-04", createdAt: 1 };
const RFE = { id: "rfe-1", receivedDate: "2026-05-01", responseDueDate: "2026-07-27", createdAt: 1 };

async function certifiedCase(authT: Awaited<ReturnType<typeof createAuthenticatedContext>>) {
  return authT.mutation(api.cases.create, {
    employerName: "Answer Co",
    beneficiaryIdentifier: "A. Person",
    positionTitle: "Engineer",
    eta9089FilingDate: "2026-01-05",
    eta9089CertificationDate: "2026-03-20",
    i140FilingDate: "2026-04-01",
    rfiEntries: [],
    rfeEntries: [],
  });
}

describe("RFI and RFE answers on the day they arrived, or late", () => {
  setupSchedulerTests();

  for (const [label, submitted] of [
    ["the day it arrived", "same"],
    ["after its due date", "late"],
  ] as const) {
    it(`saves an RFI answer sent ${label}`, async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "RFI Person");
      const id = await certifiedCase(authT);
      const responseSubmittedDate = submitted === "same" ? RFI.receivedDate : "2026-03-10";
      await authT.mutation(api.cases.update, { id, rfiEntries: [{ ...RFI, responseSubmittedDate }] });
      await finishScheduledFunctions(t);
      const saved = await t.run((ctx) => ctx.db.get(id));
      expect(saved?.rfiEntries?.[0]?.responseSubmittedDate).toBe(responseSubmittedDate);
    });

    it(`saves an RFE answer sent ${label}`, async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "RFE Person");
      const id = await certifiedCase(authT);
      const responseSubmittedDate = submitted === "same" ? RFE.receivedDate : "2026-08-03";
      await authT.mutation(api.cases.update, { id, rfeEntries: [{ ...RFE, responseSubmittedDate }] });
      await finishScheduledFunctions(t);
      const saved = await t.run((ctx) => ctx.db.get(id));
      expect(saved?.rfeEntries?.[0]?.responseSubmittedDate).toBe(responseSubmittedDate);
    });
  }

  it("still refuses an answer dated before the request arrived", async () => {
    const t = createTestContext();
    const authT = await createAuthenticatedContext(t, "Early Person");
    const id = await certifiedCase(authT);
    await expect(
      authT.mutation(api.cases.update, { id, rfeEntries: [{ ...RFE, responseSubmittedDate: "2026-04-20" }] }),
    ).rejects.toThrow(/on or after received date/);
  });

  it("judges an RFE on the I-485 against the I-485's filing, keeps its form, and puts the case at the I-485", async () => {
    const t = createTestContext();
    const authT = await createAuthenticatedContext(t, "I-485 Person");
    const id = await certifiedCase(authT);
    await authT.mutation(api.cases.update, { id, i140ApprovalDate: "2026-04-20", greenCardPath: "adjustment", i485FilingDate: "2026-06-01" });
    const onI485 = { ...RFE, form: "I-485" as const };
    // May 1 is after the I-140's filing but before the I-485's.
    await expect(authT.mutation(api.cases.update, { id, rfeEntries: [onI485] })).rejects.toThrow(/after I-485 filing date/);
    await authT.mutation(api.cases.update, { id, rfeEntries: [{ ...onI485, receivedDate: "2026-07-01", responseDueDate: "2026-09-25" }] });
    await finishScheduledFunctions(t);
    const saved = await t.run((ctx) => ctx.db.get(id));
    expect(saved?.rfeEntries?.[0]?.form).toBe("I-485");
    expect([saved?.caseStatus, saved?.progressStatus]).toEqual(["i485", "rfi_rfe"]);
  });
});
