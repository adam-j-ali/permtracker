/**
 * PERM by state for the API and the assistant: the figures are the documents' own, profiles of another window are left
 * out, and a withheld employer is never named.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const profile = (state: string, employers: string[]) => ({
  state,
  total: 3,
  denialRate: 4.2,
  topOccupationShare: 50,
  topEmployerShare: 25,
  topOccupations: [{ key: "15-1252", label: "Software Developers", count: 2 }],
  topEmployers: employers.map((label) => ({ key: label.toLowerCase().replace(/\W+/g, "-"), label, count: 1 })),
});

const held = vi.hoisted(() => {
  process.env.WITHHELD_EMPLOYERS = "jane-q-example|Jane Q Example|Employer||1||";
  return { files: ["a.xlsx"] };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/client", async () => {
  const { maskRowsIndexed, prepareStatement } = await import("@/lib/privacy/withheld");
  return {
    one: async (sql: string) => {
      const json = sql.includes("state_profiles")
        ? JSON.stringify({ sourceFiles: held.files, states: [profile("CA", ["Acme Corp", "Jane Q Example"])] })
        : JSON.stringify({ usual: { from: "2024-10", to: "2026-09" }, states: {} });
      return maskRowsIndexed([{ json }], prepareStatement(sql, []).ctx).rows[0] ?? null;
    },
  };
});
vi.mock("@/lib/db/publicData", () => ({
  getFreshness: async () => ({ "perm-cases": { asOf: "2026-09-30T00:00:00Z" } }),
  getDisclosureSummary: async () => ({
    sourceFiles: ["a.xlsx"],
    byState: [
      { state: "AL", total: 1, certified: 1, denied: 0, withdrawn: 0, medianDays: 400, medianAnnualWage: 40_000 },
      { state: "CA", total: 3, certified: 2, denied: 1, withdrawn: 0, medianDays: 500, medianAnnualWage: 150_000 },
    ],
  }),
}));

const { findStates, readState } = await import("../stateReads");

beforeEach(() => {
  held.files = ["a.xlsx"];
});

describe("PERM by state", () => {
  it("lists the states busiest first with the page's figures and day, and finds one by name or code", async () => {
    const all = await findStates("", 25);
    expect(all).toMatchObject({ ok: true, meta: { asOf: "2026-09-30" }, data: { results: [{ code: "CA", total: 3, decisionsFrom: "2024-10", decisionsTo: "2026-09" }, { code: "AL" }] } });
    for (const q of ["ca", "califor"]) expect(await findStates(q, 25)).toMatchObject({ data: { results: [{ slug: "california" }] } });
  });

  it("gives a state its biggest employers without naming a withheld one", async () => {
    const r = await readState("california");
    expect(r).toMatchObject({ ok: true, data: { certified: 2, denialRate: 4.2, employers: [{ name: "Acme Corp" }, { name: "Employer 1" }] } });
    expect(JSON.stringify(r)).not.toMatch(/jane/i);
  });

  it("leaves out profiles built from another set of files, and refuses a name that isn't a state", async () => {
    held.files = ["old.xlsx"];
    const r = await readState("CA");
    expect(r).toMatchObject({ ok: true, data: { total: 3 } });
    expect(r.ok && r.data).not.toHaveProperty("employers");
    expect(await readState("atlantis")).toMatchObject({ ok: false, status: 404 });
  });
});
