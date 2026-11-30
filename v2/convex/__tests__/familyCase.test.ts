/**
 * A family-based case: a relative's I-130 starts it, with no PERM and no I-140. The basis is chosen once, when the
 * case is made, and every case saved before the choice existed reads as employment-based.
 */
import { describe, expect, it } from "vitest";
import {
  createAuthenticatedContext,
  createTestContext,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api } from "../_generated/api";
import { determineReopenStatus } from "../lib/caseListHelpers";

setupSchedulerTests();

const FAMILY = {
  caseBasis: "family" as const,
  familyCategory: "F2A" as const,
  beneficiaryIdentifier: "M.R.",
  countryOfBirth: "MX",
};

async function seed(extra: Record<string, unknown> = {}) {
  const t = createTestContext();
  const owner = await createAuthenticatedContext(t, "Owner");
  const caseId = await owner.mutation(api.cases.create, { ...FAMILY, ...extra });
  await finishScheduledFunctions(t);
  const read = () => t.run(async (ctx) => (await ctx.db.get(caseId))!);
  return { t, owner, caseId, read };
}

describe("a family-based case", () => {
  it("is saved with no employer or job, at the I-130, and works its stage out from the I-130's dates", async () => {
    const { read } = await seed({ i130FilingDate: "2024-03-01", i130ReceiptNumber: "IOE0000000061" });
    const c = await read();
    expect(c).toMatchObject({
      caseBasis: "family",
      familyCategory: "F2A",
      caseStatus: "i130",
      progressStatus: "filed",
      i130FilingDate: "2024-03-01",
      i130ReceiptNumber: "IOE0000000061",
      employerName: "",
      positionTitle: "",
    });
    expect(c.i140Category).toBeUndefined();
  });

  it("moves to the consulate once the I-130 is approved and that path is chosen, and is complete with the card", async () => {
    const { t, owner, caseId, read } = await seed({ i130FilingDate: "2024-03-01" });
    await owner.mutation(api.cases.update, { id: caseId, i130ApprovalDate: "2025-02-01", greenCardPath: "consular" });
    await finishScheduledFunctions(t);
    expect(await read()).toMatchObject({ caseStatus: "consular", progressStatus: "working" });

    await owner.mutation(api.cases.update, { id: caseId, cardReceivedDate: "2026-01-10" });
    await finishScheduledFunctions(t);
    expect(await read()).toMatchObject({ caseStatus: "complete", progressStatus: "approved" });
  });

  it("closes as denied on an I-130 denial, and reopens at the I-130 with the denial set aside", async () => {
    const { t, owner, caseId, read } = await seed({ i130FilingDate: "2024-03-01" });
    await owner.mutation(api.cases.update, { id: caseId, i130DenialDate: "2025-01-10" });
    await finishScheduledFunctions(t);
    expect(await read()).toMatchObject({ caseStatus: "closed", closureReason: "denied" });

    const r = await owner.mutation(api.cases.reopenCase, { id: caseId });
    expect(r).toMatchObject({ newCaseStatus: "i130", newProgressStatus: "filed" });
  });

  it("refuses a change of basis, and lets a save resend the same one", async () => {
    const { t, owner, caseId, read } = await seed();
    await expect(owner.mutation(api.cases.update, { id: caseId, caseBasis: "employment" })).rejects.toThrow(/can't be changed/);
    await owner.mutation(api.cases.update, { id: caseId, caseBasis: "family", i130FilingDate: "2024-03-01" });
    await finishScheduledFunctions(t);
    expect(await read()).toMatchObject({ caseBasis: "family", caseStatus: "i130" });

    const p = await owner.query(api.cases.previewUpdate, { id: caseId, caseBasis: "employment" });
    expect(p.valid).toBe(false);
  });

  it("refuses a PERM date on a family case and an I-130 on an employment one", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    await expect(owner.mutation(api.cases.create, { ...FAMILY, pwdFilingDate: "2024-01-01" })).rejects.toThrow(/V-FAM-05/);
    await expect(
      owner.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", i130FilingDate: "2024-01-01" }),
    ).rejects.toThrow(/V-FAM-04/);
    await expect(
      owner.mutation(api.cases.create, { ...FAMILY, i130FilingDate: "2024-03-01", i130ApprovalDate: "2024-02-01" }),
    ).rejects.toThrow(/V-FAM-01/);
  });

  it("clears the family category and an I-130 date with null", async () => {
    const { t, owner, caseId, read } = await seed({ i130FilingDate: "2024-03-01" });
    await owner.mutation(api.cases.update, { id: caseId, familyCategory: null, i130FilingDate: null });
    await finishScheduledFunctions(t);
    const c = await read();
    expect(c.familyCategory).toBeUndefined();
    expect(c.i130FilingDate).toBeUndefined();
    expect(c).toMatchObject({ caseStatus: "i130", progressStatus: "working" });
  });

  it("leaves an employment case saved before the basis existed as it was", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const caseId = await owner.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", pwdFilingDate: "2024-01-10" });
    await finishScheduledFunctions(t);
    const c = await t.run(async (ctx) => (await ctx.db.get(caseId))!);
    expect(c.caseBasis).toBeUndefined();
    expect(c).toMatchObject({ caseStatus: "pwd", progressStatus: "filed" });
    // Resending "employment" for it is no change, and nothing is stored for it.
    await owner.mutation(api.cases.update, { id: caseId, caseBasis: "employment" });
    expect((await t.run(async (ctx) => (await ctx.db.get(caseId))!)).caseBasis).toBeUndefined();
  });
});

describe("reopening a family case", () => {
  it("reopens at the green card step its dates reach", () => {
    expect(
      determineReopenStatus({ caseBasis: "family", i130FilingDate: "2024-03-01", i130ApprovalDate: "2025-01-01", i485FilingDate: "2025-02-01" }),
    ).toEqual({ caseStatus: "i485", progressStatus: "filed" });
    expect(determineReopenStatus({ caseBasis: "family" })).toEqual({ caseStatus: "i130", progressStatus: "working" });
  });
});
