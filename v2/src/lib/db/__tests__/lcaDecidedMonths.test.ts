import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../client", () => ({ rows: vi.fn() }));
vi.mock("@/lib/db/publicData", () => ({ getFreshness: vi.fn(async () => ({})) }));

const { parseLcaDecidedMonths } = await import("../lcaBoard");

/** perm_docs['lca_decided_months'] as the LCA step page reads it: whole rows kept, anything malformed left out. */
describe("parseLcaDecidedMonths", () => {
  it("keeps each month's three counts and the files' newest day", () => {
    const got = parseLcaDecidedMonths(JSON.stringify({ through: "2026-09-30", months: [["2026-09", 32897, 132, 3630]] }));
    expect(got).toEqual({ through: "2026-09-30", months: [["2026-09", 32897, 132, 3630]] });
  });

  it("leaves out a malformed row and reads nothing unreadable", () => {
    const got = parseLcaDecidedMonths(JSON.stringify({ through: "Sep 30", months: [["2026-9", 1, 1, 1], ["2026-08", 1, -2, 0], ["2026-07", "3", 0, 0]] }));
    expect(got).toEqual({ through: null, months: [["2026-07", 3, 0, 0]] });
    expect(parseLcaDecidedMonths("{")).toBeNull();
    expect(parseLcaDecidedMonths(JSON.stringify({ months: [] }))).toBeNull();
    expect(parseLcaDecidedMonths(null)).toBeNull();
  });
});
