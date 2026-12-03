import { describe, expect, it, vi } from "vitest";

/**
 * The seasonal step's whole record of decisions: every move out of DOL's line, grouped by the hour it was seen (1,627
 * rows for two months, 0.04 s on Dec 2 2026), so the page dates each by the board's own rule (seasonalDayOf turns on an
 * Eastern hour, and an Eastern hour is a UTC hour). The board's 36-day read stays for its own sections.
 */
vi.mock("server-only", () => ({}));
vi.mock("react", async (orig) => ({ ...(await orig<object>()), cache: <T>(f: T) => f }));
const rows = vi.fn();
vi.mock("../client", () => ({ rows }));
vi.mock("@/lib/db/publicData", () => ({ getFreshness: vi.fn(async () => ({})) }));

const { getSeasonalDecisionHours } = await import("../seasonalBoard");

describe("getSeasonalDecisionHours", () => {
  it("hands back each hour's moves as the board's rows, opening at the first one, integers as strings read", async () => {
    rows.mockResolvedValueOnce([
      { h: "491389", p: "H-300", f: "IN PROCESS", s: "CERTIFICATION", n: "4" },
      { h: 491388, p: "H-400", f: null, s: "DENIED", n: 1 },
    ]);
    const got = await getSeasonalDecisionHours();
    expect(got?.from).toBe(491388 * 3_600_000);
    expect(got?.moves).toEqual([
      { t: 491389 * 3_600_000, code: "H-300", from: "IN PROCESS", to: "CERTIFICATION", filed: null, n: 4 },
      { t: 491388 * 3_600_000, code: "H-400", from: null, to: "DENIED", filed: null, n: 1 },
    ]);
    const [sql] = rows.mock.calls[0]!;
    expect(sql).toMatch(/changed_at \/ 3600000 AS h/);
    expect(sql).toMatch(/to_status IN \(/);
  });

  it("is null with no moves, so the board's own read stands", async () => {
    rows.mockResolvedValueOnce([]);
    expect(await getSeasonalDecisionHours()).toBeNull();
  });
});
