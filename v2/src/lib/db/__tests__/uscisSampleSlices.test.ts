import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A receipt slice's reads (Dec 16 2026) are key-range reads only: inside a block, its cases over the receipt range
 * (the sample table's primary key, never a LIKE); wider than a block, its blocks' stored rows over the rows table's key,
 * never its cases one by one. No read groups by a whole receipt number.
 */
vi.mock("server-only", () => ({}));
const one = vi.fn();
const rows = vi.fn();
vi.mock("../client", () => ({ one: (...a: unknown[]) => one(...a), rows: (...a: unknown[]) => rows(...a) }));

beforeEach(() => {
  one.mockReset();
  rows.mockReset();
  vi.resetModules();
});

const calls = () => rows.mock.calls.map(([sql, args]) => ({ sql: String(sql), args: args as unknown[] }));

describe("a slice inside a block", () => {
  it("reads its own cases over its receipt range, grouped by the next character", async () => {
    rows.mockResolvedValue([
      { piece: "IOE0000012", form_of: "I-485", grp: "approved", step: "", n: 3 },
      { piece: "IOE0000013", form_of: null, grp: "waiting", step: "Case Was Received", n: "2" },
    ]);
    const { getSliceCases } = await import("../uscisSample");
    const f = await getSliceCases("IOE000001");
    const [read] = calls();
    expect(read?.args).toEqual(["IOE000001", "IOE000001~"]);
    expect(read?.sql).toContain("FROM uscis_sample_cases WHERE receipt >= ? AND receipt < ?");
    expect(read?.sql).toContain("substr(receipt, 1, 10)");
    expect(read?.sql).not.toMatch(/LIKE/i);
    expect(f?.total).toBe(5);
    expect(f?.pieces).toEqual({ IOE0000012: 3, IOE0000013: 2 });
    expect(f?.byForm[""]).toEqual([{ grp: "waiting", status: "Case Was Received", n: 2 }]);
  });

  it("never groups a 12-character slice by its next character, a whole receipt number", async () => {
    rows.mockResolvedValue([]);
    const { getSliceCases } = await import("../uscisSample");
    await getSliceCases("IOE000001234");
    expect(calls()[0]?.sql).not.toContain("substr(receipt");
  });

  it("lists and counts its numbers over the same range", async () => {
    rows.mockResolvedValue([]);
    const { getBlockCaseCounts, getBlockCases } = await import("../uscisSample");
    await getBlockCaseCounts("IOE000001");
    await getBlockCases("IOE000001", { group: null, form: null, sort: "receipt", desc: false, page: 1, per: 25 });
    for (const c of calls()) expect(c.args.slice(0, 2)).toEqual(["IOE000001", "IOE000001~"]);
  });
});

describe("a slice wider than a block", () => {
  it("reads its blocks' stored counts as a range of the rows table, keeping only the blocks it holds", async () => {
    rows.mockResolvedValue([
      { block: "IOE00002", as_of: "2026-12-15", json: JSON.stringify({ "I-485": [["approved", "", 4]] }) },
      { block: "IOE00007", as_of: "2026-12-16", json: JSON.stringify({ "I-765": [["waiting", "Case Was Received", 2]] }) },
      { block: "IOE0000X", as_of: "2026-12-16", json: JSON.stringify({ "I-765": [["approved", "", 50]] }) },
    ]);
    const { getSliceBlockMixes } = await import("../uscisSample");
    const got = await getSliceBlockMixes("IOE0000");
    const [read] = calls();
    expect(read?.sql).toContain("FROM uscis_sample_block_rows WHERE kind = ? AND block >= ? AND block < ?");
    expect(read?.args).toEqual(["mix", "IOE0000", "IOE0000~"]);
    expect(Object.keys(got.byBlock)).toEqual(["IOE00002", "IOE00007"]);
    expect(got.as_of).toBe("2026-12-16");
  });

  it("counts its numbers list from those stored counts, never its cases row by row", async () => {
    rows.mockResolvedValue([{ block: "IOE00002", as_of: "2026-12-15", json: JSON.stringify({ "I-485": [["approved", "", 4], ["waiting", "Case Was Received", 1]] }) }]);
    const { getBlockCaseCounts } = await import("../uscisSample");
    const counts = await getBlockCaseCounts("IOE0000");
    expect(calls().some((c) => c.sql.includes("uscis_sample_cases"))).toBe(false);
    expect(counts).toEqual(expect.arrayContaining([{ grp: "approved", form: "I-485", n: 4 }, { grp: "waiting", form: "I-485", n: 1 }]));
  });

  it("reads its moves over its receipt range", async () => {
    rows.mockResolvedValue([]);
    const { getBlockMoves } = await import("../uscisSample");
    await getBlockMoves("IOE0000");
    expect(calls()[0]?.args.slice(0, 2)).toEqual(["IOE0000", "IOE0000~"]);
  });
});

it("totals a block's approvals by the decision day, newest first, without a repeat notice", async () => {
  rows.mockResolvedValue([
    { d: "2026-12-04", form: "I-485", n: "3", held: "2" },
    { d: "2026-12-04", form: "I-765", n: "1", held: "1" },
    { d: "2026-12-01", form: "I-485", n: "2", held: "2" },
  ]);
  const { getBlockApprovalDays } = await import("../uscisSample");
  expect((await getBlockApprovalDays("IOE0000", 1, "2026-12-06"))).toEqual([
    { day: "2026-12-04", n: 4, held: 3, forms: [{ form: "I-485", n: 3, held: 2 }, { form: "I-765", n: 1, held: 1 }] },
  ]);
  // A change whose notice has not been read yet is on no day.
  expect(calls()[0]?.sql).toContain("decided_on IS NOT NULL");
  expect(calls()[0]?.sql).toContain("from_grp IS NOT 'approved'");
  expect(calls()[0]?.args).toEqual(["2026-12-06", "IOE0000", "IOE0000~"]);
});

it("reads nothing for a name that isn't a slice", async () => {
  const { getBlockCaseCounts, getBlockCases, getBlockMoves, getSliceCases } = await import("../uscisSample");
  expect(await getSliceCases("IOE000")).toBeNull();
  expect(await getBlockCaseCounts("ZZZ0000")).toEqual([]);
  expect(await getBlockCases("IOE0000000000", { group: null, form: null, sort: "receipt", desc: false, page: 1, per: 25 })).toEqual([]);
  expect(await getBlockMoves("IOE00X0")).toEqual([]);
  expect(rows).not.toHaveBeenCalled();
});
