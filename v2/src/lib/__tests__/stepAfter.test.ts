import { describe, expect, it } from "vitest";

import { SEASONAL_MATCHES_OPEN } from "@/lib/alertChannels";
import { awaitsNextStep, looksForNext, stepAfter, stepOf } from "@/lib/stepAfter";

/** Which filing follows which (src/lib/stepAfter.ts), and that only the PERM's is told while the switch is off. */
describe("the step after a DOL filing", () => {
  it("knows the four it can find", () => {
    expect(["P-100-26118-846661", "P-400-26240-000101", "P-500-26240-000101", "JO-A-300-26240-000101"].map((n) => stepOf(n)?.id)).toEqual([
      "perm",
      "h2b",
      "cw1",
      "h2a",
    ]);
  });

  it("has none for an H-1B wage request, whose matches were all wrong, or for a filing with no next one at DOL", () => {
    for (const n of ["P-200-26118-846661", "P-203-26118-846661", "I-200-26118-846661", "G-100-26070-123456", "H-400-27001-000202", "H-300-26310-000302"]) {
      expect(stepOf(n), n).toBeNull();
    }
  });

  it("waits only once DOL has finished well", () => {
    expect(awaitsNextStep("P-100-26118-846661", "DETERMINATION ISSUED")).toBe(true);
    expect(awaitsNextStep("P-100-26118-846661", "WITHDRAWN")).toBe(false);
  });

  it("looks from a job order's filing, and only once a wage is issued for the rest", () => {
    expect(looksForNext("JO-A-300-26240-000101", "IN PROCESS")).toBe(SEASONAL_MATCHES_OPEN);
    expect(looksForNext("P-400-26240-000101", "IN PROCESS")).toBe(false);
    expect(looksForNext("P-100-26118-846661", "IN PROCESS")).toBe(false);
    expect(looksForNext("G-100-26070-123456", "ANALYST REVIEW")).toBe(false);
  });

  it("tells only the PERM's while the seasonal switch is off", () => {
    expect(stepAfter("P-100-26118-846661")?.id).toBe("perm");
    if (SEASONAL_MATCHES_OPEN) return;
    for (const [n, status] of [
      ["P-400-26240-000101", "DETERMINATION ISSUED"],
      ["P-500-26240-000101", "DETERMINATION ISSUED"],
      ["JO-A-300-26240-000101", "APPROVED"],
    ] as const) {
      expect(stepAfter(n), n).toBeNull();
      expect(awaitsNextStep(n, status), n).toBe(false);
    }
  });
});
