import { describe, expect, it } from "vitest";

import { CONSULAR_STAGE, PLAN_STAGES } from "@/lib/perm";
import { JOURNEY_STEPS } from "@/lib/journey";
import { GROUPS } from "@/lib/siteMap";
import { REPORTED_GROUPS } from "@/lib/reportedSummary";
import { STEP_GROUP_NAMES } from "@/lib/stepSources";
import { BESIDE_THE_ROAD, ROAD } from "@/lib/road";

/**
 * D2 (Nov 25 2026): the road to a green card is one ordered list (src/lib/road.ts), and the planner's stages, the
 * Data menu's step groups, the reported-case names and the journey guide's steps all follow it. Every name a reader
 * sees is pinned here exactly as it read before the road existed, so the move changed no word on any page.
 */
describe("the road", () => {
  it("runs from the wage request to the consulate, in order", () => {
    expect(ROAD.map((s) => s.id)).toEqual(["pwd", "recruitment", "perm", "i140", "visa", "i485", "consular"]);
  });

  it("covers the planner's stages in the planner's order, each once, the consulate as the other last step", () => {
    const inside = ROAD.filter((s) => s.where === "us").flatMap((s) => s.planner);
    expect(inside).toEqual(PLAN_STAGES.map((s) => s.key));
    expect(ROAD.filter((s) => s.where === "abroad").flatMap((s) => s.planner)).toEqual([CONSULAR_STAGE.key]);
  });

  it("orders the Data menu's step groups, between the reader's case and the rest", () => {
    expect(GROUPS).toEqual([
      "Your case",
      "Wage request",
      "Recruitment",
      "PERM",
      "I-140",
      "Visa availability",
      // Batch 8 (Nov 25 2026): the I-485 and the consulate get groups of their own, in the road's order.
      "I-485",
      "Consular processing",
      "After the green card",
      "Employers and firms",
      "Breakdowns",
      "Wages",
      "Other visas",
      "Asylum, TPS and DACA",
      "Students and OPT",
    ]);
  });

  it("names each step's reported cases as the pages always have", () => {
    // A step with no name breaks the page that draws it: an I-130 receipt's answer, Dec 28 2026.
    expect(Object.keys(STEP_GROUP_NAMES).sort()).toEqual([...REPORTED_GROUPS].sort());
    expect(STEP_GROUP_NAMES).toEqual({
      i130: "The I-130",
      h1b: "The H-1B and the LCA",
      pwd: "The wage request",
      perm: "PERM",
      i140: "The I-140",
      i485: "The I-485",
      consular: "Consular processing",
    });
    expect(BESIDE_THE_ROAD.planner).toEqual([]);
    expect(BESIDE_THE_ROAD.app).toBeNull();
  });

  it("walks the journey guide through the steps inside the US", () => {
    expect([...JOURNEY_STEPS]).toEqual(["pwd", "recruitment", "perm", "i140", "visa", "i485"]);
  });

  it("names the app's own stage for each step the app tracks, and no other", () => {
    expect(Object.fromEntries(ROAD.map((s) => [s.id, s.app]))).toEqual({
      pwd: "pwd",
      recruitment: "recruitment",
      perm: "eta9089",
      i140: "i140",
      visa: null,
      // Batch 7 (Nov 25 2026): the app tracks the I-485 and the consulate as stages of their own.
      i485: "i485",
      consular: "consular",
    });
  });
});
