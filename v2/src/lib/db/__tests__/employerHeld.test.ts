import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeMasker, parseWithheld } from "@convex/lib/withheldNames";

vi.mock("server-only", () => ({}));
const rows = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown[]>>();
vi.mock("../client", () => ({ rows, one: vi.fn(), exec: vi.fn() }));
const absent = new Set<string>();
vi.mock("../tableColumns", () => ({
  tableColumns: vi.fn(async (t: string) => (absent.has(t) ? new Set() : new Set(["employer_slug"]))),
}));
vi.mock("../employerSlugs", () => ({
  employerMatch: vi.fn(async () => ({ where: "employer_slug IN (?)", args: ["acme"], basis: "map", spellings: 1 })),
}));

const { employerHeld } = await import("../employerHeld");

/**
 * A part the presence read answers "no" for is never read, so a "no" must only come from a real "no": a missing table
 * or a failed read is never "no record", and a withheld page's slug must still reach the real record.
 */
describe("employerHeld", () => {
  beforeEach(() => {
    rows.mockReset();
    absent.clear();
  });

  it("says yes for what holds rows and for a table that isn't there, no for the rest", async () => {
    absent.add("osha_inspections");
    rows.mockImplementation(async (sql: string) => (sql.includes("AS whd") ? [{ whd: 1, warn: 0 }] : [{ lcaFile: "1" }]));
    const has = await employerHeld("acme");
    expect([has("whd"), has("warn"), has("lcaFile"), has("lcaYears"), has("osha")]).toEqual([true, false, true, false, true]);
  });

  it("throws when the read fails, rather than saying there is nothing", async () => {
    rows.mockRejectedValue(new Error("database query deadline"));
    await expect(employerHeld("acme")).rejects.toThrow("deadline");
  });

  it("is rewritten to the real record for a withheld page, at every slug it names", async () => {
    rows.mockResolvedValue([{}]);
    await employerHeld("employer-1");
    const masker = makeMasker(parseWithheld("acme-holdings|Acme Holdings|Employer||1"));
    const [sql, args] = rows.mock.calls.find(([q]) => q.includes("AS whd"))!;
    expect(args).toContain("employer-1");
    const read = masker.prepare(sql, args).args;
    // The debarment stem's range is left as it is by the masker, here as in the debarment read itself.
    expect(read.filter((a) => String(a).startsWith("employer-"))).toEqual(["employer-1", "employer-2"]);
  });
});
