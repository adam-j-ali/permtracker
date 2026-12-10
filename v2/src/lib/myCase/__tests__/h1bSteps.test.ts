import { describe, expect, it } from "vitest";
import { h1bSteps } from "../h1bSteps";

const states = (c: Record<string, unknown>) => h1bSteps(c, "2026-12-10").map((s) => s.state);

describe("the person's H-1B, step by step", () => {
  it("is at the LCA once its number is in, and never both done and current", () => {
    expect(states({ lcaCaseNumber: "I-200-26001-520130" })).toEqual(["now", "ahead", "ahead"]);
    expect(states({ lcaCaseNumber: "I-200-26001-520130", liveStatus: "CERTIFIED" })).toEqual(["done", "now", "ahead"]);
  });
  it("is at the petition while it's filed, and in status from the first day", () => {
    expect(states({ lcaCertificationDate: "2026-01-09", h1bFilingDate: "2026-03-01" })).toEqual(["done", "now", "ahead"]);
    expect(states({ lcaCertificationDate: "2026-01-09", h1bApprovalDate: "2026-05-01", h1bStartDate: "2026-10-01" })).toEqual(["done", "done", "now"]);
  });
  it("starts at the LCA with nothing saved", () => {
    expect(states({})).toEqual(["now", "ahead", "ahead"]);
  });
});
