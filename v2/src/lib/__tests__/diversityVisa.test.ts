import { describe, expect, it } from "vitest";
import { lastFullFiscalYear } from "../diversityVisa";

describe("the last full fiscal year", () => {
  it("is the year whose September the data reaches", () => {
    expect(lastFullFiscalYear("2026-02")).toEqual({ fy: 2025, from: "2024-10", to: "2025-09" });
    expect(lastFullFiscalYear("2026-09")).toEqual({ fy: 2026, from: "2025-10", to: "2026-09" });
    expect(lastFullFiscalYear("2026-10")).toEqual({ fy: 2026, from: "2025-10", to: "2026-09" });
  });
});
