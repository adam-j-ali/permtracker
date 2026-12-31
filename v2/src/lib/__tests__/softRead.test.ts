import { afterEach, describe, expect, it, vi } from "vitest";

const named = vi.hoisted(() => [] as { revalidate?: number }[]);
vi.mock("next/cache", () => ({
  unstable_cache: (_read: unknown, _key: string[], options: { revalidate?: number }) => {
    named.push(options);
    // What Next does outside a page being drawn.
    return () => Promise.reject(new Error("incrementalCache missing"));
  },
}));

import { forgetSoftReads, softFail } from "../softRead";

describe("softFail", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns the page's fallback and records the failure", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const out = await Promise.reject(new Error("database is busy")).catch(softFail("testRead-a", null));
    expect(out).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain("testRead-a failed");
    expect(String(warn.mock.calls[0]![0])).toContain("database is busy");
  });

  it("records one read's failures once per ten minutes, and each read on its own", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (let i = 0; i < 5; i++) await Promise.reject(new Error("x")).catch(softFail("testRead-b", []));
    await Promise.reject(new Error("y")).catch(softFail("testRead-c", 0));
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("records a read again once what was recorded is forgotten", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await Promise.reject(new Error("x")).catch(softFail("testRead-e", null));
    await Promise.reject(new Error("x")).catch(softFail("testRead-e", null));
    expect(warn).toHaveBeenCalledTimes(1);
    forgetSoftReads();
    await Promise.reject(new Error("x")).catch(softFail("testRead-e", null));
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("passes a successful read through untouched", async () => {
    named.length = 0;
    expect(await Promise.resolve(7).catch(softFail("testRead-d", 0))).toBe(7);
    expect(named).toEqual([]);
  });

  it("asks for a page drawn with a fallback to be drawn again within minutes, each time it happens", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    named.length = 0;
    for (let i = 0; i < 2; i++) await Promise.reject(new Error("x")).catch(softFail("testRead-f", null));
    expect(named.map((o) => o.revalidate)).toEqual([120, 120]);
  });
});
