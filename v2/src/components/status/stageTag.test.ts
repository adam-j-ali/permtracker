import { describe, expect, it } from "vitest";
import { caseStageVisual } from "./caseStageVisual";
import { STAGE_VISUALS } from "./stage-visuals";

const tag = (c: Partial<Parameters<typeof caseStageVisual>[0]>) => caseStageVisual({ caseStatus: "i485", ...c }).label;

describe("a case's tag", () => {
  it.each([
    ["daca", "DACA"],
    ["tps", "TPS"],
    ["k1", "K-1"],
    ["n400", "Citizenship"],
    ["o1", "O-1"],
    ["opt", "OPT"],
    ["i751", "I-751"],
    ["h4", "H-4 work permit"],
    ["asylum", "Asylum"],
  ])("names a %s case by its kind", (caseBasis, label) => {
    expect(tag({ caseBasis })).toBe(label);
  });

  it("names the I-485 for an asylum case that filed one, and for a green card through a job or family", () => {
    expect(tag({ caseBasis: "asylum", i485FilingDate: "2026-05-04" })).toBe(STAGE_VISUALS.i485.label);
    expect(tag({ caseBasis: "employment" })).toBe(STAGE_VISUALS.i485.label);
    expect(tag({ caseBasis: "family" })).toBe(STAGE_VISUALS.i485.label);
    expect(tag({})).toBe(STAGE_VISUALS.i485.label);
  });

  it("keeps the closed and complete looks, and an H-1B's own", () => {
    expect(tag({ caseBasis: "daca", caseStatus: "closed" })).toBe(STAGE_VISUALS.closed.label);
    expect(tag({ caseBasis: "daca", caseStatus: "complete" })).toBe(STAGE_VISUALS.complete.label);
    expect(tag({ caseType: "h1b" })).toBe("H-1B");
  });
});
