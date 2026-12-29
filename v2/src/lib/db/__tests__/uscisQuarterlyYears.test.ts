import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const one = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown>>(async () => null);
const rows = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown[]>>(async () => []);
vi.mock("../client", () => ({ one, rows, exec: vi.fn() }));

const q = await import("../uscisQuarterly");

/**
 * The tables hold USCIS's older printings too, under other line names and office lists. A form's or an office's page
 * draws from PAGES_FROM_FY: without the bound, a retired line or a years-old median would read as today's.
 */
describe("the USCIS quarterly page readers", () => {
  it("never reach back past the first year the pages draw", async () => {
    await q.getEbAwaitingHistory();
    expect(rows.mock.calls.pop()?.[1]).toEqual([`${q.PAGES_FROM_FY - 1}-10`]);
    await q.getUscisFormHistory("I-485");
    await q.getUscisFormRows("I-485");
    await q.getUscisFormMedianSeries("I-485");
    await q.getUscisFormMedian("I-485", "Employment");
    for (const [sql, args] of [...rows.mock.calls, ...one.mock.calls]) {
      expect(sql).toContain("fy >= ?");
      expect(args).toContain(q.PAGES_FROM_FY);
    }
    expect(rows.mock.calls.length + one.mock.calls.length).toBe(4);
  });
});

describe("the yearly reader", () => {
  it("reads one office's own rows, so the file's national total is never added to it", async () => {
    rows.mockClear();
    await q.getOfficeCaseYears("N-400", "HOU");
    const [sql, args] = rows.mock.calls[0]!;
    expect(sql).toContain("WHERE code = ?");
    expect(args).toEqual(["HOU"]);
  });
});
