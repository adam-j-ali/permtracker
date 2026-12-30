import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A block page reads its block's row (uscis_sample_block_rows, written by the sample's load) by its key, Nov 30 2026:
 * its part of a 2.5 to 4.7 MB document cost SQLite a parse of the whole of it, about 600 times an hour each. Before
 * the table holds a kind's rows the document is read as before; once it does, a block with no row holds nothing, and
 * no document is read to learn it. Any other failure throws.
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

describe("every online block's figures", () => {
  it("come from each block's row, the day and groups from the document stored without its by_block", async () => {
    one.mockImplementation(async (sql: string, args: unknown[]) =>
      args?.[0] === "uscis_sample_blocks" ? { json: JSON.stringify({ as_of: "2026-12-01", groups: ["approved"], blocks: 2 }) } : null,
    );
    rows.mockImplementation(async (sql: string) =>
      sql.includes("uscis_sample_block_rows")
        ? [
            { block: "IOE09366", as_of: "2026-12-01", json: '{"_draws":5}' },
            { block: "IOE09367", as_of: "2026-12-01", json: '{"_draws":7}' },
          ]
        : [],
    );
    const { getSampleBlocks } = await import("../uscisSample");
    expect(await getSampleBlocks()).toEqual({
      as_of: "2026-12-01",
      groups: ["approved"],
      by_block: { IOE09366: { _draws: 5 }, IOE09367: { _draws: 7 } },
    });
  });

  it("come from the document's own by_block before the rows exist", async () => {
    one.mockImplementation(async (sql: string, args: unknown[]) =>
      args?.[0] === "uscis_sample_blocks"
        ? { json: JSON.stringify({ as_of: "2026-11-29", groups: [], by_block: { IOE09366: { _draws: 3 } } }) }
        : null,
    );
    rows.mockImplementation(async (sql: string) => {
      if (sql.includes("uscis_sample_block_rows")) throw new Error("SQLite error: no such table: uscis_sample_block_rows");
      return [];
    });
    const { getSampleBlocks } = await import("../uscisSample");
    expect((await getSampleBlocks())?.by_block).toEqual({ IOE09366: { _draws: 3 } });
  });
});

describe("every online block's figures, held between loads", () => {
  it("are read once per load, and again when a load writes", async () => {
    let load = 1;
    one.mockImplementation(async (sql: string) =>
      sql.includes("computed_at") ? { computed_at: load } : { json: JSON.stringify({ as_of: "2026-12-28", groups: [] }) },
    );
    rows.mockImplementation(async () => [{ block: "IOE09366", as_of: "2026-12-28", json: `{"_draws":${load}}` }]);
    const { getHeldSampleBlocks } = await import("../uscisSample");
    expect((await getHeldSampleBlocks())?.by_block).toEqual({ IOE09366: { _draws: 1 } });
    await getHeldSampleBlocks();
    expect(rows).toHaveBeenCalledTimes(1);
    load = 2;
    expect((await getHeldSampleBlocks())?.by_block).toEqual({ IOE09366: { _draws: 2 } });
  });
});

describe("every block's received days", () => {
  it("come from each block's row, and from the document only before the rows exist", async () => {
    rows.mockImplementation(async (sql: string) =>
      sql.includes("uscis_sample_block_rows")
        ? [
            { block: "IOE09366", from_day: "2026-03-02", to_day: "2026-03-09" },
            { block: "IOE09367", from_day: null, to_day: null },
          ]
        : [{ block: "IOE00001", from_day: "2020-01-01", to_day: "2020-01-02" }],
    );
    const { getBlockReceivedSpans } = await import("../uscisSample");
    expect(await getBlockReceivedSpans()).toEqual({ IOE09366: { _received_from: "2026-03-02", _received_to: "2026-03-09" } });
    expect(rows.mock.calls.every((c) => String(c[0]).includes("uscis_sample_block_rows"))).toBe(true);
  });

  it("read the document when the table isn't there yet", async () => {
    rows.mockImplementation(async (sql: string) => {
      if (sql.includes("uscis_sample_block_rows")) throw new Error("SQLite error: no such table: uscis_sample_block_rows");
      return [{ block: "IOE09366", from_day: "2026-03-02", to_day: "2026-03-09" }];
    });
    const { getBlockReceivedSpans } = await import("../uscisSample");
    expect(Object.keys(await getBlockReceivedSpans())).toEqual(["IOE09366"]);
  });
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

describe("a block the load counted nothing in", () => {
  it("is answered from the rows, never by parsing a document", async () => {
    rows.mockImplementation(async (sql: string) => (sql.includes("ORDER BY block LIMIT 1") ? [{ block: "IOE00000", as_of: "2026-12-29", json: "{}" }] : []));
    const { getBlockFiguresFor, getBlockMix, getBlockMixes, getMixBlockTotals, getPaperBlockFigures } = await import("../uscisSample");
    expect(await getBlockMix("IOE09990")).toEqual({ as_of: "2026-12-29", byForm: {} });
    expect(await getBlockMixes(["IOE09990"])).toEqual({});
    expect(await getBlockFiguresFor(["IOE09990"])).toEqual({});
    expect(await getPaperBlockFigures("EAC359999")).toBeNull();
    expect(await getMixBlockTotals("EAC999")).toEqual({});
    expect(one).not.toHaveBeenCalled();
  });
});
