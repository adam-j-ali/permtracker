import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const rows = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown[]>>();
vi.mock("../client", () => ({ rows, one: vi.fn(), exec: vi.fn() }));
const tableColumns = vi.fn<(t: string) => Promise<Set<string>>>();
vi.mock("../tableColumns", () => ({ tableColumns }));
const W = "employer_slug IN (?, ?)";
vi.mock("../employerSlugs", () => ({
  employerMatch: vi.fn(async () => ({ where: W, args: ["acme", "acme-inc"], basis: "map", spellings: 2 })),
}));

const { getUscisH1bRecord } = await import("../uscisH1b");
const { hubSql } = await import("../uscisHubRecord");
const SQL = hubSql("uscis_h1b_employers", W);

/**
 * The USCIS H-1B read: it must answer null, not throw, before the first load
 * creates the table, and it must read the employer's spellings on the
 * table's employer index, the same spellings the LCA panel reads.
 */
describe("getUscisH1bRecord", () => {
  beforeEach(() => {
    rows.mockReset();
    tableColumns.mockReset();
  });

  it("answers null before the table exists, without querying it", async () => {
    tableColumns.mockResolvedValue(new Set());
    expect(await getUscisH1bRecord("acme")).toBeNull();
    expect(rows).not.toHaveBeenCalled();
  });

  it("reads the employer's spellings on the employer index, once, and adds the years and names up", async () => {
    tableColumns.mockResolvedValue(new Set(["fy", "employer"]));
    rows.mockResolvedValue([
      { name: "ACME CORP", emp: "1", fy: "2025", new_appr: "7", new_den: "1", chg_appr: "2" },
      { name: "ACME INC", emp: "2", fy: "2025", new_appr: "20", new_den: "0", chg_appr: "0" },
      { name: "ACME CORP", emp: "1", fy: "2024", new_appr: "1", new_den: "0", chg_appr: "0" },
    ]);
    const r = await getUscisH1bRecord("acme");
    expect(SQL).toContain(`INDEXED BY uscis_h1b_employers_emp WHERE ${W}`);
    expect(rows.mock.calls.map((c) => c[0])).toEqual([SQL]);
    expect(rows.mock.calls[0]![1]).toEqual(["acme", "acme-inc"]);
    expect(r?.years.map((y) => [y.fy, y.approved.new, y.approved.chg, y.denied.new])).toEqual([
      [2024, 1, 0, 0],
      [2025, 27, 2, 1],
    ]);
    expect(r?.names).toEqual([
      { name: "ACME INC", approved: 20 },
      { name: "ACME CORP", approved: 10 },
    ]);
    expect(r?.nameCount).toBe(2);
  });
});
