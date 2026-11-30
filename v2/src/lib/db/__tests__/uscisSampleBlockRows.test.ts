import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A block page reads its block's row (uscis_sample_block_rows, written by the sample's load) by its key, Nov 30 2026:
 * its part of a 2.5 to 4.7 MB document cost SQLite a parse of the whole of it, about 600 times an hour each. Before
 * the table exists, or when it holds no row for the block, the document is read as before; any other failure throws.
 */
vi.mock("server-only", () => ({}));
const one = vi.fn();
const rows = vi.fn();
vi.mock("../client", () => ({ one: (...a: unknown[]) => one(...a), rows: (...a: unknown[]) => rows(...a) }));

const mixJson = JSON.stringify({ "I-485": [["approved", "Case Approved", 3]] });

beforeEach(() => {
  one.mockReset();
  rows.mockReset();
  vi.resetModules();
});

describe("the block rows", () => {
  it("reads a paper block's figures from its row, never the document", async () => {
    rows.mockImplementation(async (sql: string) =>
      sql.includes("uscis_sample_block_rows") ? [{ block: "EAC359021", as_of: "2026-11-30", json: '{"_draws":40}' }] : [],
    );
    const { getPaperBlockFigures } = await import("../uscisSample");
    expect(await getPaperBlockFigures("EAC359021")).toEqual({ _draws: 40 });
    expect(one).not.toHaveBeenCalled();
  });

  it("reads a block's counts and their day from its row", async () => {
    rows.mockImplementation(async (sql: string) =>
      sql.includes("uscis_sample_block_rows") ? [{ block: "IOE09366", as_of: "2026-11-30", json: mixJson }] : [],
    );
    const { getBlockMix } = await import("../uscisSample");
    const got = await getBlockMix("IOE09366");
    expect(got?.as_of).toBe("2026-11-30");
    expect(Object.keys(got?.byForm ?? {})).toEqual(["I-485"]);
    expect(one).not.toHaveBeenCalled();
  });

  it("reads several blocks' counts and figures from their rows", async () => {
    rows.mockImplementation(async (sql: string, args: unknown[]) => {
      if (!sql.includes("uscis_sample_block_rows")) return [];
      return args[0] === "mix"
        ? [{ block: "IOE09366", as_of: "2026-11-30", json: mixJson }]
        : [{ block: "IOE09366", as_of: "2026-11-30", json: '{"_draws":5}' }];
    });
    const { getBlockMixes, getBlockFiguresFor, getMixBlockTotals } = await import("../uscisSample");
    expect(Object.keys(await getBlockMixes(["IOE09366", "IOE09367"]))).toEqual(["IOE09366"]);
    expect(await getBlockFiguresFor(["IOE09366"])).toEqual({ IOE09366: { _draws: 5 } });
    expect(await getMixBlockTotals("IOE093")).toEqual({ IOE09366: 3 });
    expect(rows.mock.calls.every((c) => String(c[0]).includes("uscis_sample_block_rows"))).toBe(true);
  });

  it("reads the document before the table exists, and when the table holds no row for the block", async () => {
    rows.mockImplementation(async (sql: string) => {
      if (sql.includes("uscis_sample_block_rows")) throw new Error("SQLite error: no such table: uscis_sample_block_rows");
      return [];
    });
    one.mockResolvedValue({ figures: '{"_draws":7}' });
    const { getPaperBlockFigures } = await import("../uscisSample");
    expect(await getPaperBlockFigures("EAC359021")).toEqual({ _draws: 7 });
    expect(String(one.mock.calls[0]?.[0])).toContain("uscis_sample_paper_blocks");

    vi.resetModules();
    one.mockReset();
    rows.mockImplementation(async () => []);
    one.mockResolvedValue({ as_of: "2026-11-30", mix: mixJson });
    const again = await import("../uscisSample");
    expect((await again.getBlockMix("IOE09366"))?.as_of).toBe("2026-11-30");
    expect(String(one.mock.calls[0]?.[0])).toContain("uscis_sample_block_mix");
  });

  it("throws on any other failure, so a page keeps its last good render", async () => {
    rows.mockRejectedValue(new Error("fetch failed"));
    const { getPaperBlockFigures } = await import("../uscisSample");
    await expect(getPaperBlockFigures("EAC359021")).rejects.toThrow("fetch failed");
  });
});
