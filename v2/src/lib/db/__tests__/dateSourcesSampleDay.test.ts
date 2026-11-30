import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Every page render reads the USCIS sample's day for its page date. It came from the 4.5 MB blocks document, which
 * SQLite parses whole for one field: 19 ms against 5 ms for the load's own small `uscis_sample` document, 716 times an
 * hour (the server's readings, Nov 30 2026). The load writes both with the same day, so the small one is read.
 */
vi.mock("server-only", () => ({}));
const one = vi.fn();
vi.mock("../client", () => ({ one: (...a: unknown[]) => one(...a) }));
vi.mock("../publicData", () => ({ getFreshness: async () => ({}) }));
vi.mock("../sweepCoverage", () => ({ getSweepCoverage: async () => null }));
vi.mock("@/lib/content", () => ({ latestPostDate: () => null }));

beforeEach(() => {
  one.mockReset();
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
