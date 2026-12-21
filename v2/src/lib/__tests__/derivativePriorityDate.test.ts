import { describe, expect, it } from "vitest";

import { casePriorityDate } from "@convex/lib/perm/calculators/priorityDate";
import { myCaseRoad } from "../myCase/road";

// A derivative's priority date is its main case's, read onto it (convex/lib/derivativeRead.ts), never its own fields'.
describe("a derivative's priority date and its own case page", () => {
  it("takes the main case's date, and has none until the main case has one", () => {
    expect(casePriorityDate({ derivative: true, mainPriorityDate: "2025-03-04", eta9089FilingDate: "2026-01-01" })).toEqual({ date: "2025-03-04", from: "main" });
    expect(casePriorityDate({ derivative: true, mainPriorityDate: null })).toBeNull();
  });

  it("asks neither a category nor a kind of case, and lists no PERM or I-140 step", () => {
    const road = myCaseRoad({ derivative: true, householdOf: "main1", householdRole: "spouse", caseBasis: "employment", ebCategory: "EB-3-skilled" });
    expect(road.steps.map((s) => s.key)).not.toContain("perm");
    expect(road.steps.map((s) => s.key)).not.toContain("petition");
    expect(road.about.map((f) => f.field)).not.toContain("ebCategory");
    expect(road.ask?.field).not.toBe("ebCategory");
  });
});
