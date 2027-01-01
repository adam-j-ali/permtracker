import { describe, expect, it } from "vitest";

import { DACA_ROAD, H4_ROAD, H4_STAY_ROAD, I751_ROAD, K1_ROAD, N400_ROAD, O1_ROAD, OPT_ROAD, ROAD, TPS_ROAD } from "@convex/lib/road/steps";
import { stepInSentence } from "../caseRoadView";

describe("stepInSentence: a step's name inside \"You're at ...\"", () => {
  it.each([
    [{ id: "i485", name: "I-485" }, "the I-485"],
    [{ id: "i485", name: "I-485 or consular processing" }, "the I-485 or consular processing step"],
    [{ id: "visa", name: "Visa availability" }, "the visa availability step"],
    [{ id: "perm", name: "PERM" }, "PERM"],
    [{ id: "tpsWorkPermit", name: "Work permit (I-765)" }, "the work permit (I-765) step"],
    [{ id: "optPeriod", name: "OPT period" }, "the OPT period"],
    [{ id: "lca", name: "LCA" }, "the LCA"],
    [{ id: "k1Nvc", name: "National Visa Center" }, "the National Visa Center"],
  ])("says %o as %s", (step, words) => {
    expect(stepInSentence(step)).toBe(words);
  });

  it("never prints an ordinary word's capital mid-sentence, on any road", () => {
    const names = [...ROAD.map((s) => ({ id: s.id, name: s.menu })), ...[TPS_ROAD, DACA_ROAD, N400_ROAD, O1_ROAD, OPT_ROAD, H4_ROAD, H4_STAY_ROAD, K1_ROAD, I751_ROAD].flat()];
    expect(names.length).toBeGreaterThan(40);
    for (const s of names) if (s.id !== "k1Nvc") expect(stepInSentence(s), s.id).not.toMatch(/^(the )?[A-Z][a-z]/);
  });
});
