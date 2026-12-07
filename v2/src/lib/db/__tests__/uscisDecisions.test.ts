import { describe, expect, it, vi } from "vitest";

/**
 * A decision's day is the one USCIS's own notice gives (decided_on). Rows loaded before that column was filled have
 * none yet, and the nightly redate fills them; until it does, those rows keep the day the sample saw them, so the page
 * is right before, during and after the fill (Dec 7 2026: 16,072 of Dec 5's rows were still unfilled at 2 PM).
 */
vi.mock("server-only", () => ({}));
vi.mock("react", async (orig) => ({ ...(await orig<object>()), cache: <T>(f: T) => f }));
const rows = vi.fn();
vi.mock("../client", () => ({ rows }));

const { getDayDecisions, getDecisionDays } = await import("../uscisDecisions");

describe("getDayDecisions", () => {
  it("reads a day's decisions by USCIS's own date, and by the day seen where no date is stored yet", async () => {
    // Arrange
    rows.mockResolvedValueOnce([{ receipt: "R1", from_grp: "waiting", grp: "approved", status: "Case Was Approved", form: "I-140" }]);
    // Act
    const got = await getDayDecisions("2026-12-05");
    // Assert
    const [sql, args] = rows.mock.calls.at(-1)!;
    expect(sql).toMatch(/\(decided_on = \? OR \(decided_on IS NULL AND on_day = \?\)\)/);
    expect(args.slice(0, 2)).toEqual(["2026-12-05", "2026-12-05"]);
    expect(got).toEqual([{ receipt: "R1", grp: "approved", status: "Case Was Approved", form: "I-140" }]);
  });
});

describe("getDecisionDays", () => {
  it("lists the days from both: USCIS's dates, and the days seen of rows not yet dated", async () => {
    rows.mockResolvedValueOnce([{ d: "2026-12-06" }, { d: "2026-12-05" }]);
    const got = await getDecisionDays();
    const [sql] = rows.mock.calls.at(-1)!;
    expect(sql).toMatch(/UNION/);
    expect(sql).toMatch(/on_day >= \? AND decided_on IS NULL/);
    expect(got).toEqual(["2026-12-06", "2026-12-05"]);
  });
});
