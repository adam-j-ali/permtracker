import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The employer page's H-2A, H-2B and CW-1 line: read over the employer's
 * spellings (here a prefix-shaped match) on seasonal_cases and the live table, with the median taken over
 * hourly wages only, and absent for an employer that files none. Once `seasonal_cases_profile` is built, the
 * figures come from each spelling's stored row whenever the employer index shows the same spellings and counts.
 */

vi.mock("server-only", () => ({}));
const one = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown>>();
// The stored table answers "no such table" unless a test builds it; the spelling counts come from the employer index.
const stored = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown[]>>();
const spellings = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown[]>>();
vi.mock("../client", () => ({
  one,
  rows: (sql: string, args?: unknown[]) => (sql.includes("seasonal_cases_profile") ? stored(sql, args) : spellings(sql, args)),
  exec: vi.fn(),
}));
// Every record holds something here: what a part with nothing skips is employerHeld.test.ts's.
vi.mock("../employerHeld", () => ({ employerHeld: vi.fn(async () => () => true) }));
vi.mock("../employerSlugs", () => ({
  employerMatch: vi.fn(async () => ({
    where: "employer_slug >= ? AND employer_slug < ?",
    args: ["mcrp-farms", "mcrp-farmt"],
    basis: "prefix",
    spellings: null,
  })),
}));

const { getEmployerPrograms } = await import("../employerPrograms");
const { seasonalCountsSql, HOURLY_SQL, SEASONAL_COUNTS } = await import("../seasonalProfile");
const COLUMNS = (await import("../../../../scripts/data/seasonal_profile_columns.json")).default;
const { forgetSoftReads } = await import("@/lib/softRead");

const W = "employer_slug >= ? AND employer_slug < ?";

const answer = (seasonal: { applications: number; wage_n: number; certified: number | null }, pending: number, median: number) =>
  one.mockImplementation(async (sql: string) => {
    if (sql.includes("FROM seasonal_case_status")) return { n: pending };
    if (sql.includes("AS applications") && sql.includes("FROM seasonal_cases")) return seasonal;
    if (sql.includes("FROM seasonal_cases")) return { wage: median };
    if (sql.includes("COUNT(*)")) return { n: 0, wage_n: 0 };
    return null;
  });

const seasonalReads = () => one.mock.calls.map((c) => String(c[0])).filter((s) => s.includes("FROM seasonal_cases "));

// Braces: a beforeEach that returns the mock has it called as a cleanup hook.
beforeEach(() => {
  one.mockReset();
  stored.mockReset();
  stored.mockRejectedValue(new Error("SQLITE_ERROR: no such table: seasonal_cases_profile"));
  spellings.mockReset();
  spellings.mockResolvedValue([{ employer_slug: "mcrp-farms", applications: "12" }]);
  // A failed read is recorded once per ten minutes, so each test starts with nothing recorded.
  forgetSoftReads();
});

describe("the seasonal line on an employer page", () => {
  it("counts the published applications, the open ones and the certified workers, with the hourly median", async () => {
    answer({ applications: 12, wage_n: 11, certified: 340 }, 2, 16.08);
    const out = await getEmployerPrograms("mcrp-farms");
    expect(out?.seasonal).toEqual({
      program: "seasonal",
      published: 12,
      pending: 2,
      medianAnnualWage: null,
      wageN: 11,
      medianHourlyWage: 16.08,
      workersCertified: 340,
    });
    const sqls = one.mock.calls.map((c) => String(c[0]));
    expect(sqls.some((s) => /FROM seasonal_cases INDEXED BY seasonal_cases_emp/.test(s))).toBe(true);
    expect(sqls.some((s) => /FROM seasonal_case_status INDEXED BY seasonal_case_status_emp_open .*is_final = 0/.test(s))).toBe(
      true,
    );
    // The median is the middle hourly wage: offset 5 of 11.
    const median = one.mock.calls.find((c) => String(c[0]).includes("ORDER BY wage"));
    expect(median?.[0]).toContain("wage_unit IN ('HOUR', 'HOURLY') AND wage BETWEEN 5 AND 200");
    expect(median?.[1]).toEqual(["mcrp-farms", "mcrp-farmt", 5]);
  });

  it("counts one kind of case a line: applications pending beside applications decided, PERM wage requests both ways", async () => {
    answer({ applications: 12, wage_n: 11, certified: 340 }, 2, 16.08);
    await getEmployerPrograms("mcrp-farms");
    const sqls = one.mock.calls.map((c) => String(c[0]));
    // The seasonal pending count leaves out the H-2B and CW-1 wage requests the decided file never holds.
    expect(sqls.find((s) => s.includes("FROM seasonal_case_status"))).toContain("AND case_number < 'P-400-'");
    // Decided wage requests are PERM's, as the pending count is; the live table's column is visa_type.
    expect(sqls.find((s) => s.includes("FROM pwd_cases") && s.includes("COUNT(*)"))).toContain("visa_class = 'PERM'");
    expect(sqls.find((s) => s.includes("FROM pwd_case_status"))).not.toContain("visa_class");
  });

  it("is null for an employer that files none, so the page shows no empty line, and adds nothing up to say so", async () => {
    answer({ applications: 0, wage_n: 0, certified: null }, 0, 0);
    spellings.mockResolvedValue([]);
    const out = await getEmployerPrograms("mcrp-farms");
    expect(out?.seasonal).toBeNull();
    expect(out?.perm).toBeTruthy();
    expect(seasonalReads()).toEqual([]);
  });

  it("keeps the other lines when the seasonal table can't be read", async () => {
    one.mockImplementation(async () => ({ n: 3, wage_n: 0 }));
    spellings.mockRejectedValue(new Error("no such table: seasonal_cases"));
    const out = await getEmployerPrograms("mcrp-farms");
    expect(out?.seasonal).toBeNull();
    expect(out?.lca.published).toBe(3);
  });

  it("counts each spelling on the employer index alone, the read that decides whether the stored rows are current", async () => {
    answer({ applications: 12, wage_n: 11, certified: 340 }, 2, 16.08);
    await getEmployerPrograms("mcrp-farms");
    expect(spellings.mock.calls[0]![0]).toBe(
      `SELECT employer_slug, COUNT(*) AS applications FROM seasonal_cases INDEXED BY seasonal_cases_emp WHERE ${W} GROUP BY employer_slug`,
    );
    expect(spellings.mock.calls[0]![1]).toEqual(["mcrp-farms", "mcrp-farmt"]);
  });
});

describe("the seasonal line from the precomputed table", () => {
  const twoSpellings = [
    { employer_slug: "mcrp-farms", applications: "8" },
    { employer_slug: "mcrp-farms-llc", applications: "4" },
  ];
  const storedRows = [
    { employer_slug: "mcrp-farms", applications: "8", wage_n: "7", certified: "300", wages: "[[15.5,3],[16.08,4]]" },
    { employer_slug: "mcrp-farms-llc", applications: "4", wage_n: "4", certified: "40", wages: "[[16.08,1],[17.2,3]]" },
  ];

  it("sums the spellings' stored rows, takes the median from their wage counts and never adds up the rows live", async () => {
    answer({ applications: 99, wage_n: 99, certified: 99 }, 2, 99);
    spellings.mockResolvedValue(twoSpellings);
    stored.mockResolvedValue(storedRows);
    const out = await getEmployerPrograms("mcrp-farms");
    // Eleven wages: 15.5 x3, 16.08 x5, 17.2 x3; the middle (offset 5) is 16.08.
    expect(out?.seasonal).toEqual({
      program: "seasonal",
      published: 12,
      pending: 2,
      medianAnnualWage: null,
      wageN: 11,
      medianHourlyWage: 16.08,
      workersCertified: 340,
    });
    expect(seasonalReads()).toEqual([]);
    expect(stored.mock.calls[0]![0]).toBe(
      `SELECT employer_slug, applications, wage_n, certified, wages FROM seasonal_cases_profile WHERE ${W}`,
    );
    expect(stored.mock.calls[0]![1]).toEqual(["mcrp-farms", "mcrp-farmt"]);
  });

  it("adds the rows up live when a spelling has applications the table doesn't hold yet", async () => {
    answer({ applications: 13, wage_n: 12, certified: 341 }, 0, 16.08);
    spellings.mockResolvedValue([...twoSpellings, { employer_slug: "mcrp-farms-new", applications: "1" }]);
    stored.mockResolvedValue(storedRows);
    const out = await getEmployerPrograms("mcrp-farms");
    expect(out?.seasonal?.published).toBe(13);
    expect(seasonalReads().length).toBe(2);
  });

  it("adds the rows up live when a spelling's count moved since the build", async () => {
    answer({ applications: 13, wage_n: 12, certified: 341 }, 0, 16.08);
    spellings.mockResolvedValue([twoSpellings[0], { employer_slug: "mcrp-farms-llc", applications: "5" }]);
    stored.mockResolvedValue(storedRows);
    const out = await getEmployerPrograms("mcrp-farms");
    expect(out?.seasonal?.published).toBe(13);
  });

  it("drops the line, never shows a half-read one, when the built table can't be read", async () => {
    answer({ applications: 12, wage_n: 11, certified: 340 }, 2, 16.08);
    spellings.mockResolvedValue(twoSpellings);
    stored.mockRejectedValue(new Error("database query deadline (20000ms, local read)"));
    const out = await getEmployerPrograms("mcrp-farms");
    expect(out?.seasonal).toBeNull();
    expect(seasonalReads()).toEqual([]);
  });

  it("holds the live read and the precomputed table to one column list", () => {
    const hourly = `wage_unit IN (${COLUMNS.hourly.units.map((u) => `'${u}'`).join(", ")}) AND wage BETWEEN ${COLUMNS.hourly.min} AND ${COLUMNS.hourly.max}`;
    expect(HOURLY_SQL).toBe(hourly);
    expect(HOURLY_SQL).toBe("wage_unit IN ('HOUR', 'HOURLY') AND wage BETWEEN 5 AND 200");
    const fromList = COLUMNS.counts.map(([a, e]) => `${e!.replace("{hourly}", hourly)} AS ${a}`).join(", ");
    expect(seasonalCountsSql(W)).toBe(`SELECT ${fromList} FROM seasonal_cases INDEXED BY seasonal_cases_emp WHERE ${W}`);
    expect(SEASONAL_COUNTS.map(([a]) => a)).toEqual(["applications", "wage_n", "certified"]);
  });
});
