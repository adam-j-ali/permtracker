import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Every page render reads the USCIS sample's day for its page date. It came from the 4.5 MB blocks document, which
 * SQLite parses whole for one field: 19 ms against 5 ms for the load's own small `uscis_sample` document, 716 times an
 * hour (the server's readings, Nov 30 2026). The load writes both with the same day, so the small one is read.
 */
vi.mock("server-only", () => ({}));
const one = vi.fn();
const rows = vi.fn();
vi.mock("../client", () => ({ one: (...a: unknown[]) => one(...a), rows: (...a: unknown[]) => rows(...a) }));
vi.mock("../publicData", () => ({ getFreshness: async () => ({}) }));
const checkTimes = vi.fn();
vi.mock("../sweepCoverage", () => ({ getSweepCoverage: async () => null, getCheckTimes: () => checkTimes() }));
vi.mock("@/lib/content", () => ({ latestPostDate: () => null }));

beforeEach(() => {
  vi.resetModules();
  one.mockReset();
  rows.mockReset().mockResolvedValue([]);
  checkTimes.mockReset().mockResolvedValue(null);
  one.mockImplementation(async (sql: string) => (sql.includes("'uscis_sample'") ? { d: "2026-11-30" } : null));
});

describe("the USCIS sample's day", () => {
  it("comes from the load's small document, never a large figures document", async () => {
    const { getDateSources } = await import("../dateSources");
    const s = await getDateSources();
    expect(s.uscisSample).toBe("2026-11-30");
    const sql = one.mock.calls.map((c) => String(c[0])).find((q) => q.includes("uscis_sample"));
    expect(sql).toContain("key = 'uscis_sample'");
    expect(sql).not.toMatch(/uscis_sample_(blocks|months|paper_blocks|block_mix)/);
  });
});

describe("when each source was last read, for the Live tag", () => {
  it("is each source's own finish time, as a number, though libSQL answers in strings", async () => {
    const at = Date.parse("2026-12-24T19:47:00-05:00");
    one.mockImplementation(async (sql: string) =>
      sql.includes("'uscis_sample'") ? { d: "2026-12-24", at: String(at) } : sql.includes("reported_summary") ? { at: String(at - 1) } : null,
    );
    rows.mockResolvedValue([{ program: "pwd", at: String(at - 2) }, { program: "lca", at: null }]);
    checkTimes.mockResolvedValue({ newest: at - 3 });
    const { getDateSources } = await import("../dateSources");
    const s = await getDateSources();
    expect(s.readAt).toEqual({ perm: at - 3, uscis: at, reported: at - 1, pwd: at - 2, lca: null });
    expect(s.reported).toBe("2026-12-24");
  });

  it("is missing, never an old time, for a source that couldn't be read", async () => {
    one.mockRejectedValue(new Error("down"));
    rows.mockRejectedValue(new Error("down"));
    checkTimes.mockRejectedValue(new Error("down"));
    const { getDateSources } = await import("../dateSources");
    expect((await getDateSources()).readAt).toEqual({ perm: null, uscis: null, reported: null });
  });
});
