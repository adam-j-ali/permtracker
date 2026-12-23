/**
 * A signed-in person's own numbers for the public lookup boxes: only the caller's own cases, never the sample case,
 * never another account's, and nothing at all signed out.
 */
import { describe, expect, it } from "vitest";
import {
  createAuthenticatedContext,
  createTestContext,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";

setupSchedulerTests();

const OWN = {
  employerName: "Acme Robotics",
  positionTitle: "Engineer",
  eta9089FilingDate: "2023-08-01",
  eta9089CertificationDate: "2024-05-01",
  eta9089CaseNumber: "G-100-23213-123456",
  pwdCaseNumber: "P-100-23001-654321",
  i140FilingDate: "2024-06-01",
  i140ReceiptNumber: "LIN7490000001",
  ebCategory: "EB-2" as const,
  countryOfBirth: "IN",
};

const OTHER = {
  employerName: "Globex",
  positionTitle: "Analyst",
  eta9089CaseNumber: "G-100-24001-999999",
  i140ReceiptNumber: "SRC7490000009",
  ebCategory: "EB-3-professional" as const,
  countryOfBirth: "CN",
};

/** A case marked as the sample, holding numbers of every kind, the way a real one would. */
async function sampleCaseFor(user: Awaited<ReturnType<typeof createAuthenticatedContext>>, t: ReturnType<typeof createTestContext>) {
  const caseId: Id<"cases"> = await user.mutation(api.cases.create, {
    employerName: "Sample Employer Inc.",
    positionTitle: "Sample job",
    caseNumber: "G-100-25001-000001",
    pwdCaseNumber: "P-100-00000-000000",
    i140ReceiptNumber: "IOE0000000077",
    ebCategory: "EB-1A",
    countryOfBirth: "MX",
    eta9089FilingDate: "2022-01-01",
  });
  await finishScheduledFunctions(t);
  await t.run((ctx) => ctx.db.patch(caseId, { isSample: true }));
}

describe("a person's own numbers for the lookup boxes", () => {
  it("answers null signed out", async () => {
    const t = createTestContext();
    expect(await t.query(api.lookupNumbers.mine, {})).toBeNull();
  });

  it("lists the caller's own case numbers, receipts and line, each once with its label", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Owner");
    const caseId = await user.mutation(api.cases.create, OWN);
    await finishScheduledFunctions(t);

    const got = await user.query(api.lookupNumbers.mine, {});
    expect(got!.cases).toEqual([
      { number: "G-100-23213-123456", label: "PERM, Acme Robotics", caseId },
      { number: "P-100-23001-654321", label: "Wage request, Acme Robotics", caseId },
    ]);
    expect(got!.receipts).toEqual([{ number: "LIN7490000001", label: "I-140, Acme Robotics", caseId }]);
    expect(got!.lines).toEqual([{ category: "EB2", country: "india", priorityDate: "2023-08-01", label: "Acme Robotics" }]);
  });

  it("never lists the sample case's numbers", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Owner");
    await sampleCaseFor(user, t);

    expect(await user.query(api.lookupNumbers.mine, {})).toEqual({ cases: [], receipts: [], lines: [] });
  });

  it("never lists another account's numbers", async () => {
    const t = createTestContext();
    const owner = await createAuthenticatedContext(t, "Owner");
    const stranger = await createAuthenticatedContext(t, "Stranger");
    await owner.mutation(api.cases.create, OWN);
    await stranger.mutation(api.cases.create, OTHER);
    await finishScheduledFunctions(t);

    const mine = await owner.query(api.lookupNumbers.mine, {});
    const everything = JSON.stringify(mine);
    for (const theirs of ["G-100-24001-999999", "SRC7490000009", "Globex", "EB3", "china"]) {
      expect(everything).not.toContain(theirs);
    }
    expect(mine!.cases.map((c) => c.number)).toEqual(["G-100-23213-123456", "P-100-23001-654321"]);
  });
});
