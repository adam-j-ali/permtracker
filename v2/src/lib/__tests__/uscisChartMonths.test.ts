import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T,>(f: T) => f }));
vi.mock("@/lib/db/client", () => ({ rows: (...a: unknown[]) => rows(...a) }));
const { getUscisChartMonths, getUscisChartsFor } = await import("../uscisChartsFetch");

const page = vi.fn();
beforeEach(() => {
  rows.mockReset();
  page.mockReset().mockResolvedValue(new Response("<p>nothing</p>"));
  vi.stubGlobal("fetch", page);
});

describe("which chart USCIS accepts, by month", () => {
  it("answers each month held with its own two charts, and no month it doesn't hold", async () => {
    rows.mockResolvedValue([
      { month: "2026-12", filing: "employment", chart: "final" },
      { month: "2026-12", filing: "family", chart: "filing" },
      { month: "2026-10", filing: "family", chart: "filing" },
    ]);
    expect(await getUscisChartMonths()).toEqual([
      { month: "2026-12", employment: "Final Action Dates", family: "Dates for Filing" },
      { month: "2026-10", employment: null, family: "Dates for Filing" },
    ]);
    expect(await getUscisChartsFor("2026-11")).toBeNull();
    expect(page).not.toHaveBeenCalled();
  });

  it("reads USCIS's page only before the first load, and answers null when the table can't be read", async () => {
    rows.mockRejectedValue(new Error("SQLITE_ERROR: no such table: uscis_chart_months"));
    expect(await getUscisChartMonths()).toBeNull();
    expect(page).toHaveBeenCalledTimes(1);
    rows.mockRejectedValue(new Error("sqld down"));
    expect(await getUscisChartMonths()).toBeNull();
    expect(page).toHaveBeenCalledTimes(1);
  });
});
