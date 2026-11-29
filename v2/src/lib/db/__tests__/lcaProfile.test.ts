import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const one = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown>>();
// The precomputed table's reads go to `stored`, which answers "no such table" unless a test builds it, so the live
// read's tests below see only the live read.
const stored = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown>>();
vi.mock("../client", () => ({
  one: (sql: string, args?: unknown[]) => (sql.includes("lca_cases_profile") ? stored(sql, args) : one(sql, args)),
  rows: vi.fn(),
  exec: vi.fn(),
}));
const tableColumns = vi.fn<(t: string) => Promise<Set<string>>>();
vi.mock("../tableColumns", () => ({ tableColumns }));
const W = "employer_slug IN (?, ?)";
vi.mock("../employerSlugs", () => ({
  employerMatch: vi.fn(async (slug: string) =>
    slug === "none" ? null : { where: W, args: ["acme", "acme-inc"], basis: "map", spellings: 2 },
  ),
}));
// DOL's older files, counted at their load (olderFiles.ts has its own test): none unless a test says so.
const employerOlderFiles = vi.fn<(slug: string) => Promise<unknown>>(async () => null);
vi.mock("../olderFiles", () => ({ employerOlderFiles }));

const { getLcaProfile, lcaProfileSql, lcaNewestFlagsSql, lcaStoredProfileSql, PROFILE_ALIASES } = await import("../lcaProfile");
const COLUMNS = (await import("../../../../scripts/data/lca_profile_columns.json")).default;
const { shapeLcaProfile } = await import("../../lcaProfile");
const { forgetSoftReads } = await import("@/lib/softRead");

/**
 * The LCA panel's read. Two things it must get right that a type can't see:
 * it must not name the detail columns before the backfill adds them (that
 * throws, and the page would lose the visa line too), and every column it
 * names must be one the pure half reads, or a figure silently stays zero.
 */
describe("getLcaProfile", () => {
  beforeEach(() => {
    one.mockReset();
    stored.mockReset();
    stored.mockRejectedValue(new Error("SQLITE_ERROR: no such table: lca_cases_profile"));
    tableColumns.mockReset();
    // A failed read is recorded once per ten minutes, so each test starts with nothing recorded.
    forgetSoftReads();
  });

  it("asks only for the visa line, and skips the declarations read, until the detail columns exist", async () => {
    tableColumns.mockResolvedValue(new Set(["case_number", "visa_class"]));
    one.mockResolvedValue({ filings: 4, visa_h1b: 3, visa_e3: 1 });
    const p = await getLcaProfile("acme");
    expect(one).toHaveBeenCalledTimes(1);
    const sql = one.mock.calls[0]![0];
    expect(sql).not.toMatch(/workers|wage_level|h1b_dependent/);
    expect(sql).toContain(`INDEXED BY lca_cases_emp WHERE ${W}`);
    expect(one.mock.calls[0]![1]).toEqual(["acme", "acme-inc"]);
    expect(p?.visas.find((v) => v.key === "e3")?.n).toBe(1);
  });

  it("reads the breakdown and the newest declaration once the columns exist", async () => {
    tableColumns.mockResolvedValue(new Set(["case_number", "workers"]));
    one.mockImplementation(async (sql: string) =>
      sql === lcaNewestFlagsSql(W)
        ? { h1b_dependent: 1, willful_violator: 0, filed: "2026-05-01" }
        : { filings: 2, detail_rows: 2, positions: 3, new_employment: 1, change_employer: 2, visa_h1b: 2 },
    );
    const p = await getLcaProfile("acme");
    expect(one).toHaveBeenCalledTimes(2);
    expect(p?.newest).toEqual({ dependent: true, violator: false, filed: "2026-05-01" });
    expect(p?.kinds.find((k) => k.kind.key === "changeEmployer")?.n).toBe(2);
  });

  it("returns null for an employer with no spellings to read", async () => {
    expect(await getLcaProfile("none")).toBeNull();
    expect(one).not.toHaveBeenCalled();
  });

  it("keeps the panel when the declarations read fails, and records the failure", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    tableColumns.mockResolvedValue(new Set(["case_number", "workers"]));
    one.mockImplementation(async (sql: string) => {
      if (sql === lcaNewestFlagsSql(W)) throw new Error("database query deadline");
      return { filings: 2, detail_rows: 2, positions: 3, new_employment: 1, change_employer: 2, visa_h1b: 2 };
    });
    const p = await getLcaProfile("acme");
    expect(p?.newest).toBeNull();
    expect(p?.kinds.find((k) => k.kind.key === "changeEmployer")?.n).toBe(2);
    expect(warn.mock.calls.some((c) => String(c[0]).includes("[soft-read] lcaProfile.newestFlags failed"))).toBe(true);
    warn.mockRestore();
  });

  it("throws when the counts themselves can't be read", async () => {
    tableColumns.mockResolvedValue(new Set(["case_number", "workers"]));
    // Only the counts fail: the declarations read answers, so the throw can only be the counts' own.
    one.mockImplementation(async (sql: string) => {
      if (sql === lcaNewestFlagsSql(W)) return { h1b_dependent: 0, willful_violator: 0, filed: "2026-05-01" };
      throw new Error("database query deadline");
    });
    await expect(getLcaProfile("acme")).rejects.toThrow("database query deadline");
  });

  it("reads the precomputed table once it's built, summed over the spellings, and never adds up the LCAs live", async () => {
    stored.mockImplementation(async (sql: string) =>
      sql.includes("ORDER BY newest_filed") ? { h1b_dependent: 1, willful_violator: 0, filed: "2026-05-01" } : { filings: 7, visa_h1b: 7, fy_from: 2020 },
    );
    const p = await getLcaProfile("acme");
    expect(one).not.toHaveBeenCalled();
    expect(stored.mock.calls[0]![0]).toContain(`FROM lca_cases_profile WHERE ${W}`);
    expect(stored.mock.calls[0]![1]).toEqual(["acme", "acme-inc"]);
    expect(p?.filings).toBe(7);
    expect(p?.newest).toEqual({ dependent: true, violator: false, filed: "2026-05-01" });
  });

  it("reads live when the table holds no row for these spellings, so a table part way through its build drops nothing", async () => {
    stored.mockResolvedValue({ filings: null, visa_h1b: null });
    tableColumns.mockResolvedValue(new Set(["case_number", "visa_class"]));
    one.mockResolvedValue({ filings: 4, visa_h1b: 4 });
    const p = await getLcaProfile("acme");
    expect(one).toHaveBeenCalledTimes(1);
    expect(p?.filings).toBe(4);
  });

  it("throws when the precomputed table exists but can't be read, so a page keeps its last good render", async () => {
    stored.mockRejectedValue(new Error("database query deadline (20000ms, local read)"));
    await expect(getLcaProfile("acme")).rejects.toThrow("database query deadline");
    expect(one).not.toHaveBeenCalled();
  });

  it("holds the live read and the precomputed table to one column list", () => {
    const pairs = [...COLUMNS.base, ...COLUMNS.detail, ...COLUMNS.visa];
    const fromList = "SELECT " + pairs.map(([a, e]) => `${e} AS ${a}`).join(", ") + ` FROM lca_cases INDEXED BY lca_cases_emp WHERE ${W}`;
    expect(lcaProfileSql(true, W).replace(/\s+/g, " ").replace(/, FROM/, " FROM")).toBe(fromList);
    expect(PROFILE_ALIASES).toEqual(pairs.map(([a]) => a));
    expect(lcaStoredProfileSql(W)).toContain("MIN(fy_from) AS fy_from");
  });

  it("names exactly the columns the pure half reads", () => {
    const aliases = [...lcaProfileSql(true, W).matchAll(/ AS ([a-z0-9_]+)/g)].map((m) => m[1]!).sort();
    // Shape a row carrying each alias as a distinct value and check every one lands somewhere.
    const fixture = Object.fromEntries(aliases.map((a, i) => [a, i + 1]));
    const p = shapeLcaProfile(fixture as never, null)!;
    const landed = new Set<number>([
      p.filings, p.detailRows, p.positions, p.levelBlank, p.fyFrom ?? 0,
      p.dependent.yes, p.dependent.of, p.violator.yes, p.violator.of,
      ...p.kinds.map((k) => k.n), ...p.levels.map((l) => l.n), ...p.visas.map((v) => v.n),
    ]);
    expect(aliases.filter((a) => !landed.has(fixture[a]!))).toEqual([]);
  });

  it("adds DOL's older files, read once with the ledger, and names the first fiscal year either reaches", async () => {
    tableColumns.mockResolvedValue(new Set(["case_number", "workers"]));
    one.mockImplementation(async (sql: string) =>
      sql === lcaNewestFlagsSql(W) ? null : { filings: 2, detail_rows: 2, positions: 3, new_employment: 1, visa_h1b: 2, fy_from: 2021 },
    );
    employerOlderFiles.mockResolvedValueOnce({
      perm: 0,
      lca: 30,
      lcaRow: { filings: 30, detail_rows: 4, positions: 5, new_employment: 2, level_2: 3, level_rows: 10, visa_h1b: 30, fy_from: 2009 },
    });
    const p = await getLcaProfile("acme");
    expect(employerOlderFiles).toHaveBeenCalledWith("acme");
    expect(p?.filings).toBe(32);
    expect(p?.kinds.find((k) => k.kind.key === "newEmployment")?.n).toBe(3);
    expect(p?.fyFrom).toBe(2009);
    expect(p?.olderFilings).toBe(30);
    // The current table's first fiscal year comes from the same aggregate, with no read of its own.
    expect(lcaProfileSql(false, W)).toContain("MIN(fiscal_year) AS fy_from");
    expect(one).toHaveBeenCalledTimes(2);
  });

  it("fails with the older files' read, so a page never prints the newer files alone as every year", async () => {
    tableColumns.mockResolvedValue(new Set(["case_number"]));
    one.mockResolvedValue({ filings: 2, visa_h1b: 2 });
    employerOlderFiles.mockRejectedValueOnce(new Error("database is locked"));
    await expect(getLcaProfile("acme")).rejects.toThrow("database is locked");
  });

  it("counts the breakdown over certified LCAs only, and the blank level only among rows the backfill reached", () => {
    const sql = lcaProfileSql(true, W);
    expect(sql).toMatch(/case_status = 'CERTIFIED' THEN workers END\) AS positions/);
    expect(sql).toMatch(/workers IS NOT NULL AND wage_level IS NULL THEN 1 ELSE 0 END\) AS level_blank/);
  });
});
