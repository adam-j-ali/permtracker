/**
 * A family-based case opens with its Privacy Policy line (FAMILY_CASES_OPEN, convex/lib/perm/greenCard.ts). The form
 * and the chat read that switch; a CSV or JSON import reaches cases.importCases directly, so the import reads it too:
 * with the switch off, a file holding a family case writes nothing at all, and an employment file imports as before.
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
    get FAMILY_CASES_OPEN() {
      return flag.open;
    },
  };
});

setupSchedulerTests();

const FAMILY = { employerName: "", beneficiaryIdentifier: "", caseBasis: "family" as const, familyCategory: "F2A" as const, i130FilingDate: "2025-03-04" };
const WORK = { employerName: "Acme", beneficiaryIdentifier: "B-1", positionTitle: "Engineer" };

async function owner() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  return { t, me };
}

describe("importing a family-based case", () => {
  it("is refused while family cases aren't open, and nothing in the file is written", async () => {
    flag.open = false;
    const { t, me } = await owner();
    await expect(me.mutation(api.cases.importCases, { cases: [WORK, FAMILY] })).rejects.toThrow(/family-based/i);
    await finishScheduledFunctions(t);
    expect(await t.run((ctx) => ctx.db.query("cases").take(5))).toEqual([]);
  });

  it("still imports an employment file while family cases aren't open", async () => {
    flag.open = false;
    const { t, me } = await owner();
    const r = await me.mutation(api.cases.importCases, { cases: [WORK, { ...WORK, beneficiaryIdentifier: "B-2", caseBasis: "employment" as const }] });
    await finishScheduledFunctions(t);
    expect(r.importedCount).toBe(2);
  });

  it("imports a family case once they're open", async () => {
    flag.open = true;
    const { t, me } = await owner();
    const r = await me.mutation(api.cases.importCases, { cases: [FAMILY] });
    await finishScheduledFunctions(t);
    expect(r.importedCount).toBe(1);
    const rows = await t.run((ctx) => ctx.db.query("cases").take(5));
    expect(rows.map((c) => [c.caseBasis, c.familyCategory])).toEqual([["family", "F2A"]]);
  });
});
