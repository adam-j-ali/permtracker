import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const exec = vi.fn();
vi.mock("@/lib/db/client", () => ({ exec: (...a: unknown[]) => exec(...a), rows: vi.fn() }));

import { countToolCall, documentedPath, flushToolUsageForTests, resetToolUsageForTests } from "../toolUsage";

const NOW = new Date("2026-12-24T15:00:00Z");
const insert = () => exec.mock.calls.find((c) => String(c[0]).startsWith("INSERT INTO api_tool_calls"));

beforeEach(() => {
  resetToolUsageForTests();
  exec.mockReset().mockResolvedValue(1);
});
afterEach(() => resetToolUsageForTests());

describe("the name a /v1 call is counted under", () => {
  it("is the documented path, never what the caller filled in", () => {
    expect(documentedPath("/v1/cases/G-100-24001-000001")).toBe("/cases/{caseNumber}");
    expect(documentedPath("/v1/employers/shore-crabs-llc")).toBe("/employers/{slug}");
    expect(documentedPath("/v1/visa-bulletin/uscis-charts")).toBe("/visa-bulletin/uscis-charts");
    expect(documentedPath("/v1/cases")).toBe("/cases");
  });

  it("is only \"other\" for an address the documentation doesn't have", () => {
    for (const p of ["/v1/shore-crabs-llc", "/v1/cases/G-100-24001-000001/extra", "/", "/v1"]) expect(documentedPath(p)).toBe("other");
  });
});

describe("counting", () => {
  it("adds a day's calls up by tool, with the ones that found nothing, and writes nothing else", async () => {
    countToolCall("mcp", "get_case", false, NOW);
    countToolCall("mcp", "get_case", true, NOW);
    countToolCall("v1", "/cases/{caseNumber}", false, NOW);
    await flushToolUsageForTests();
    expect(insert()![1]).toEqual(["2026-12-24", "mcp", "get_case", 2, 1, "2026-12-24", "v1", "/cases/{caseNumber}", 1, 0]);
  });

  it("keeps the counts when the write fails, and never throws", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    exec.mockRejectedValue(new Error("down"));
    countToolCall("mcp", "get_case", false, NOW);
    await flushToolUsageForTests();
    exec.mockReset().mockResolvedValue(1);
    countToolCall("mcp", "get_case", false, NOW);
    await flushToolUsageForTests();
    expect(insert()![1]).toEqual(["2026-12-24", "mcp", "get_case", 2, 0]);
    warn.mockRestore();
  });
});
