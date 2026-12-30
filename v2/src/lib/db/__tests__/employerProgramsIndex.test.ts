import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The program ledger's count and median read every one of an employer's rows. On the employer index each row was
 * opened for its wage, and the biggest filers' reads (Google's 68,417 LCAs, Microsoft's 59,628, Amazon's 97,924)
 * passed the 20 s deadline 168 times from Dec 10 to Dec 13 2026, so their pages kept the PERM line alone. Each read
 * names a covering index now (employer, then the wage columns), whose plan scripts/test_flag_disclosure_indexes.py
 * holds; until one is built on the live database the line is read the old way, slower, never dropped.
 */

vi.mock("server-only", () => ({}));
const one = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown>>();
vi.mock("../client", () => ({ one, rows: vi.fn(), exec: vi.fn() }));
// Every record holds something here: what a part with nothing skips is employerHeld.test.ts's.
vi.mock("../employerHeld", () => ({ employerHeld: vi.fn(async () => () => true) }));
vi.mock("../employerSlugs", () => ({
  employerMatch: vi.fn(async () => ({ where: "employer_slug IN (?)", args: ["acme"], basis: "map", spellings: 1 })),
}));
vi.mock("../olderFiles", () => ({ employerOlderFiles: vi.fn(async () => null) }));
vi.mock("../seasonalProfile", () => ({ getSeasonalTotals: vi.fn(async () => ({ published: 0, wageN: 0 })) }));

const { getEmployerPrograms } = await import("../employerPrograms");

/** The published tables' reads, whitespace collapsed: the live tables' pending counts are left out. */
const publishedReads = () =>
  one.mock.calls.map((c) => String(c[0]).replace(/\s+/g, " ")).filter((s) => /FROM (perm|pwd|lca)_cases /.test(s));

const answer = (sql: string) => {
  if (sql.includes("is_final = 0")) return { n: 2 };
  if (sql.includes("COUNT(*)")) return { n: 10, wage_n: 10 };
  if (sql.includes("ORDER BY")) return { annual: 100_000 };
  return null;
};

beforeEach(() => {
  one.mockReset();
});

describe("the program ledger's reads", () => {
  it("count and take the median on each table's covering index, never opening a row for its wage", async () => {
    one.mockImplementation(async (sql: string) => answer(sql));
    const out = await getEmployerPrograms("acme");
    const reads = publishedReads();
    for (const [table, index] of [
      ["perm_cases", "idx_pc_emp_wage"],
      ["pwd_cases", "pwd_cases_emp_wage"],
      ["lca_cases", "lca_cases_emp_wage"],
    ] as const) {
      const mine = reads.filter((s) => s.includes(`FROM ${table} `));
      expect(mine, table).toHaveLength(2);
      for (const sql of mine) expect(sql, table).toContain(`FROM ${table} INDEXED BY ${index} WHERE`);
    }
    expect(out?.lca).toMatchObject({ published: 10, wageN: 10, medianAnnualWage: 100_000, pending: 2 });
  });

  it("reads a line on the employer index while its covering index isn't built, and keeps the line", async () => {
    one.mockImplementation(async (sql: string) => {
      if (sql.includes("INDEXED BY lca_cases_emp_wage")) throw new Error("SQLite error: no such index: lca_cases_emp_wage");
      return answer(sql);
    });
    const out = await getEmployerPrograms("acme");
    const lca = publishedReads().filter((s) => s.includes("FROM lca_cases "));
    expect(lca.filter((s) => s.includes("INDEXED BY lca_cases_emp WHERE"))).toHaveLength(2);
    expect(out?.lca).toMatchObject({ published: 10, wageN: 10, medianAnnualWage: 100_000 });
    // The other lines keep their own covering index.
    expect(publishedReads().filter((s) => s.includes("INDEXED BY pwd_cases_emp_wage"))).toHaveLength(2);
  });

  it("never reads again after any other failure: a deadline is the read's answer", async () => {
    one.mockImplementation(async (sql: string) => {
      if (sql.includes("FROM lca_cases ")) throw new Error("database query deadline (20000ms, local read ran 20.1 s)");
      return answer(sql);
    });
    await expect(getEmployerPrograms("acme")).rejects.toThrow("deadline");
    expect(publishedReads().filter((s) => s.includes("FROM lca_cases "))).toHaveLength(1);
  });
});
