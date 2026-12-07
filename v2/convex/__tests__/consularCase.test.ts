/**
 * A saved case on the consular path: the National Visa Center's steps, the interview letter and a 221(g) after the
 * interview are kept and checked in State's order. The consulate, the visa and the entry wait for the Privacy Policy
 * (CONSULAR_DETAILS_OPEN): while it's off, every save refuses them, the import included, and nothing is written.
 */
import { describe, expect, it, vi } from "vitest";
import {
  createAuthenticatedContext,
  createTestContext,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";
import { api } from "../_generated/api";

const flag = vi.hoisted(() => ({ open: false }));
vi.mock("../lib/perm/greenCard", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/perm/greenCard")>();
  return {
    ...real,
    get CONSULAR_DETAILS_OPEN() {
      return flag.open;
    },
  };
});

setupSchedulerTests();

const APPROVED = {
  employerName: "Acme",
  positionTitle: "Engineer",
  i140FilingDate: "2024-06-01",
  i140ApprovalDate: "2024-09-01",
  ebCategory: "EB-1A" as const,
  greenCardPath: "consular" as const,
};

const NVC_STEPS = {
  nvcReceivedDate: "2024-10-01",
  nvcWelcomeLetterDate: "2024-10-03",
  nvcFeesPaidDate: "2024-10-10",
  ds260SubmittedDate: "2024-11-01",
  nvcDocumentarilyCompleteDate: "2025-01-15",
  consularInterviewLetterDate: "2025-04-02",
};

async function owner() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  return { t, me };
}

describe("a consular case's steps", () => {
  it("keeps the National Visa Center's steps and the interview letter, and waits at the consulate", async () => {
    flag.open = false;
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, { ...APPROVED, ...NVC_STEPS });
    await finishScheduledFunctions(t);
    const c = await t.run(async (ctx) => (await ctx.db.get(id))!);
    expect(c).toMatchObject({ ...NVC_STEPS, caseStatus: "consular", progressStatus: "filed" });
  });

  it("keeps a 221(g) after the interview, under review", async () => {
    flag.open = false;
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, {
      ...APPROVED,
      ...NVC_STEPS,
      consularInterviewDate: "2025-05-06",
      consularAdminProcessingDate: "2025-05-06",
    });
    await finishScheduledFunctions(t);
    expect(await t.run(async (ctx) => (await ctx.db.get(id))!)).toMatchObject({
      consularAdminProcessingDate: "2025-05-06",
      progressStatus: "under_review",
    });
  });

  it("refuses a step dated before the one State puts first", async () => {
    flag.open = false;
    const { me } = await owner();
    await expect(
      me.mutation(api.cases.create, { ...APPROVED, nvcWelcomeLetterDate: "2024-10-03", nvcFeesPaidDate: "2024-10-01" }),
    ).rejects.toThrow(/V-GC-10/);
  });
});

describe("the consulate, the visa and the entry, while the policy doesn't name them", () => {
  it("are refused on a new case and on a save, and a clear is still taken", async () => {
    flag.open = false;
    const { t, me } = await owner();
    await expect(me.mutation(api.cases.create, { ...APPROVED, visaIssuedDate: "2025-05-09" })).rejects.toThrow(/can't keep/);
    const id = await me.mutation(api.cases.create, { ...APPROVED });
    await finishScheduledFunctions(t);
    await expect(me.mutation(api.cases.update, { id, consularPost: "mumbai" })).rejects.toThrow(/consulate/);
    await expect(me.mutation(api.cases.update, { id, usEntryDate: "2025-06-01" })).rejects.toThrow(/entered the US/);
    await me.mutation(api.cases.update, { id, consularPost: null, visaIssuedDate: null, nvcFeesPaidDate: "2024-10-10" });
    const c = await t.run(async (ctx) => (await ctx.db.get(id))!);
    expect(c.consularPost).toBeUndefined();
    expect(c.nvcFeesPaidDate).toBe("2024-10-10");
  });

  it("are refused in an import, and nothing in the file is written", async () => {
    flag.open = false;
    const { t, me } = await owner();
    await expect(
      me.mutation(api.cases.importCases, {
        cases: [
          { ...APPROVED, beneficiaryIdentifier: "B-1" },
          { ...APPROVED, beneficiaryIdentifier: "B-2", consularPost: "mumbai" },
        ],
      }),
    ).rejects.toThrow(/consulate/);
    expect(await t.run(async (ctx) => (await ctx.db.query("cases").collect()).length)).toBe(0);
  });

  it("are kept, and the visa approves the step, once the switch is on", async () => {
    flag.open = true;
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, {
      ...APPROVED,
      ...NVC_STEPS,
      consularPost: "mumbai",
      consularInterviewDate: "2025-05-06",
      visaIssuedDate: "2025-05-09",
      usEntryDate: "2025-06-01",
    });
    await finishScheduledFunctions(t);
    expect(await t.run(async (ctx) => (await ctx.db.get(id))!)).toMatchObject({
      consularPost: "mumbai",
      visaIssuedDate: "2025-05-09",
      usEntryDate: "2025-06-01",
      progressStatus: "approved",
    });
    await expect(me.mutation(api.cases.update, { id, consularPost: "Not a post!" })).rejects.toThrow(/V-GC-18/);
    flag.open = false;
  });
});
