/** A station on a road links to its step's panel: every step of the one road has a panel by that name. */

import { describe, expect, it } from "vitest";
import { caseRoadView } from "@/lib/caseRoadView";
import { myCaseRoad, type MyRoadStep } from "@/lib/myCase/road";
import { caseRoadOf } from "@/lib/perm";
import { drawsH1bSteps, myStepAnchor, stepAnchor } from "../stepLink";
import { workVisaLines } from "@/components/cases/detail/WorkVisaSteps";
import { plainLegs } from "@/components/timeline/useRoadLegs";
import { seasonalSteps } from "@/lib/myCase/seasonalSteps";
import { myTimeline } from "@/lib/myCase/timeline";
import { h1bSteps } from "@convex/lib/road/h1bSteps";

const CASES: Record<string, Record<string, unknown>> = {
  employment: { caseBasis: "employment" },
  "employment, filed together": { caseBasis: "employment", greenCardPath: "adjustment", i140FilingDate: "2026-03-02", i485FilingDate: "2026-03-02" },
  "employment abroad": { caseBasis: "employment", greenCardPath: "consular", i140ApprovalDate: "2026-03-02" },
  family: { caseBasis: "family", familyCategory: "F2A" },
  asylum: { caseBasis: "asylum", ownRoad: true },
  tps: { caseBasis: "tps", ownRoad: true },
  daca: { caseBasis: "daca", ownRoad: true },
  n400: { caseBasis: "n400", ownRoad: true },
  opt: { caseBasis: "opt", ownRoad: true },
  k1: { caseBasis: "k1", ownRoad: true },
};

const TODAY = "2026-12-31";

describe("a station's link lands on its step", () => {
  // The person's own page draws myCaseRoad's steps; a firm's and a client's draw the timeline's legs.
  it.each(Object.entries(CASES))("%s", (_name, c) => {
    const family = caseRoadOf(c as never) === "family";
    const own = new Set(myCaseRoad(c).steps.map((s) => myStepAnchor(s.key, family)));
    const firms = new Set(plainLegs(myTimeline(c, TODAY), TODAY).map((l) => myStepAnchor(l.step.key as MyRoadStep["key"], family)));
    for (const step of caseRoadView(c as never)) {
      expect(own).toContain(stepAnchor(step.id));
      expect(firms).toContain(stepAnchor(step.id));
    }
  });

  // An H-1B or H-2 page draws workVisaLines; its stations are h1bSteps' or seasonalSteps'.
  it.each(["h1b", "h2a", "h2b", "cw1"] as const)("%s", (caseType) => {
    const c = { caseType, ownVisa: caseType === "h1b" };
    const panels = new Set(workVisaLines(c as never, TODAY).map((l) => l.step.key));
    for (const step of caseType === "h1b" ? h1bSteps(c, TODAY) : seasonalSteps(c)) expect(panels).toContain(step.key);
  });

  it("links no H-1B station to a case that's since been made another kind", () => {
    expect(drawsH1bSteps({ caseType: "h1b", ownVisa: true })).toBe(true);
    for (const caseType of ["h2a", "h2b", "cw1", "green-card", undefined]) expect(drawsH1bSteps({ caseType, ownVisa: true })).toBe(false);
  });
});
