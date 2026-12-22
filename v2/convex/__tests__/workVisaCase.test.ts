/**
 * The H-1B and H-2 kinds and fields wait for the Privacy Policy (WORK_VISA_CASES_OPEN): while it's off, a new case, a
 * save and an import that send one are refused and nothing is written; a clear is still taken. Once it's on, they keep.
 */
import { describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

const flag = vi.hoisted(() => ({ open: false }));
vi.mock("../lib/perm/workVisa", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/perm/workVisa")>();
  return {
    ...real,
    get WORK_VISA_CASES_OPEN() {
      return flag.open;
    },
  };
});

setupSchedulerTests();

const BASE = { employerName: "Acme", positionTitle: "Engineer" };

async function owner() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  return { t, me };
}

describe("the H-1B and H-2 kinds and fields, while the policy doesn't name them", () => {
  it("are refused on a new case and on a save, and a clear is still taken", async () => {
    flag.open = false;
    const { t, me } = await owner();
    await expect(me.mutation(api.cases.create, { ...BASE, caseType: "h1b" })).rejects.toThrow(/H-1B case yet/);
    await expect(me.mutation(api.cases.create, { ...BASE, lcaCaseNumber: "I-200-26001-123456" })).rejects.toThrow(/LCA's case number/);
    const id = await me.mutation(api.cases.create, { ...BASE });
    await finishScheduledFunctions(t);
    await expect(me.mutation(api.cases.update, { id, h2DateOfNeed: "2027-04-01" })).rejects.toThrow(/date of need/);
    await expect(me.mutation(api.cases.update, { id, h1bRecapturedDays: 10 })).rejects.toThrow(/recaptured/);
    await me.mutation(api.cases.update, { id, lcaCaseNumber: null, h1bRecapturedDays: null, caseType: null });
    const c = await t.run(async (ctx) => (await ctx.db.get(id))!);
    expect(c.lcaCaseNumber).toBeUndefined();
    expect(c.caseType).toBeUndefined();
  });

  it("are refused in an import, and nothing in the file is written", async () => {
    flag.open = false;
    const { t, me } = await owner();
    await expect(
      me.mutation(api.cases.importCases, {
        cases: [
          { ...BASE, beneficiaryIdentifier: "B-1" },
          { ...BASE, beneficiaryIdentifier: "B-2", caseType: "h2b", h2DateOfNeed: "2027-04-01" },
        ],
      }),
    ).rejects.toThrow(/H-2B case yet/);
    const all = await t.run(async (ctx) => await ctx.db.query("cases").collect());
    expect(all).toHaveLength(0);
  });
});

describe("once the policy names them", () => {
  it("keeps an H-1B case's kind and fields", async () => {
    flag.open = true;
    const { t, me } = await owner();
    const id = await me.mutation(api.cases.create, {
      ...BASE,
      caseType: "h1b",
      lcaCaseNumber: "I-200-26001-123456",
      h1bStartDate: "2027-10-01",
      h1bRecapturedDays: 12,
    });
    await finishScheduledFunctions(t);
    const c = await t.run(async (ctx) => (await ctx.db.get(id))!);
    expect(c.caseType).toBe("h1b");
    expect(c.lcaCaseNumber).toBe("I-200-26001-123456");
    expect(c.h1bRecapturedDays).toBe(12);
    flag.open = false;
  });
});

describe("a case added by its DOL number", () => {
  it("saves an H-1B case from its LCA and an H-2A case from its application, and says both numbers are held", async () => {
    flag.open = true;
    const { t, me } = await owner();
    const base = { employerName: "Acme", positionTitle: "Engineer" };
    await me.mutation(api.cases.create, { ...base, caseType: "h1b", lcaCaseNumber: "I-200-26001-123456", lcaFilingDate: "2026-01-02", lcaCertificationDate: "2026-01-09" });
    await me.mutation(api.cases.create, { ...base, caseType: "h2a", h2CaseNumber: "H-300-26001-123456", h2ApplicationDate: "2026-01-02" });
    expect((await me.query(api.cases.numbersHeld, {})).sort()).toEqual(["H-300-26001-123456", "I-200-26001-123456"]);
    await finishScheduledFunctions(t);
  });
});
