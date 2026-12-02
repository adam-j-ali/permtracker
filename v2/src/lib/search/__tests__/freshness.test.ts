import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const rows = vi.fn();
vi.mock("@/lib/db/client", () => ({ rows: (...a: unknown[]) => rows(...a) }));

/**
 * When the case index was last brought up to date (Dec 2 2026): the full search shows it beside its answer, so a
 * status is never presented as fresher than the index that holds it.
 */
describe("the case index's last update", () => {
  beforeEach(() => {
    vi.resetModules();
    rows.mockReset();
  });

  it("reads the newest clean run of either the catch-up or the nightly build", async () => {
    rows.mockResolvedValue([{ at: "1796225520000" }]);
    const { indexUpdatedAt } = await import("../freshness");
    expect(await indexUpdatedAt(1796225600000)).toBe(1796225520000);
    const [sql, args] = rows.mock.calls[0] as [string, string[]];
    expect(sql).toMatch(/MAX\(finished_at\)/);
    expect(sql).toMatch(/status = 'ok'/);
    expect(args).toEqual(["build_case_index.py", "build_case_index.py --changed-since-hours"]);
  });

  it("asks once a minute, not once a search", async () => {
    rows.mockResolvedValue([{ at: 100 }]);
    const { indexUpdatedAt } = await import("../freshness");
    await indexUpdatedAt(1_000_000);
    await indexUpdatedAt(1_030_000);
    expect(rows).toHaveBeenCalledTimes(1);
    await indexUpdatedAt(1_061_000);
    expect(rows).toHaveBeenCalledTimes(2);
  });

  it("is null with no run on record, and never a made-up time", async () => {
    rows.mockResolvedValue([{ at: null }]);
    const { indexUpdatedAt } = await import("../freshness");
    expect(await indexUpdatedAt(1)).toBeNull();
  });

  it("is null when the record can't be read, so a search still answers, and tries again next time", async () => {
    rows.mockRejectedValueOnce(new Error("database is locked"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { indexUpdatedAt } = await import("../freshness");
    expect(await indexUpdatedAt(1)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    rows.mockResolvedValue([{ at: 5 }]);
    expect(await indexUpdatedAt(2)).toBe(5);
    warn.mockRestore();
  });
});
