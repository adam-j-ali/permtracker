import { describe, expect, it, vi } from "vitest";

import { inBatches } from "../bulkBatches";

const ids = Array.from({ length: 250 }, (_, i) => i);

describe("a bulk change over many cases", () => {
  it("covers every case once and adds the answers up", async () => {
    const seen: number[] = [];
    const r = await inBatches(ids, 100, async (b) => (seen.push(...b), { successCount: b.length - 1, failedCount: 1 }));
    expect(seen).toEqual(ids);
    expect(r).toMatchObject({ successCount: 247, failedCount: 3 });
  });

  it("counts what it never reached as failed, and throws when nothing was done", async () => {
    const run = vi.fn(async (b: number[]) => {
      if (b[0] === 100) throw new Error("slow down");
      return { successCount: b.length, failedCount: 0 };
    });
    expect(await inBatches(ids, 100, run)).toMatchObject({ successCount: 100, failedCount: 150, errors: ["slow down"] });
    await expect(inBatches(ids, 100, async () => { throw new Error("no"); })).rejects.toThrow("no");
  });
});
