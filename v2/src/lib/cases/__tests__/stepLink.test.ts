/** A station on a road links to its step's panel: every step of the one road has a panel by that name. */

import { describe, expect, it } from "vitest";
import { caseRoadView } from "@/lib/caseRoadView";
import { myCaseRoad } from "@/lib/myCase/road";
import { caseRoadOf } from "@/lib/perm";
import { myStepAnchor, stepAnchor } from "../stepLink";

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

describe("a station's link lands on its step", () => {
  it.each(Object.entries(CASES))("%s", (_name, c) => {
    const family = caseRoadOf(c as never) === "family";
    const panels = new Set(myCaseRoad(c).steps.map((s) => myStepAnchor(s.key, family)));
    for (const step of caseRoadView(c as never)) expect(panels).toContain(stepAnchor(step.id));
  });
});
