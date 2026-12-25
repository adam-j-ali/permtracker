/** The one line under a road on the home that says when: the day to act by first, else the step's own estimate. */
import { describe, expect, it } from "vitest";
import { longDate } from "@convex/lib/months";
import { k1MarryLines } from "@convex/lib/k1Road";
import { roadStepLines } from "@/lib/caseRoadView";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { laneWhen, type LaneFacts } from "../laneWhen";

const TODAY = "2026-12-25";
const day = (d: string) => longDate(d) ?? d;
const none: LaneFacts = { estimate: { step: null }, figures: null, courtOpen: false, household: false };
const when = (c: Record<string, unknown>, facts: Partial<LaneFacts> = {}) => laneWhen(c, { ...none, ...facts }, TODAY, day);

describe("when, on each road of the home", () => {
  it("says the K-1's day to marry by, as its case page does", () => {
    const c = { caseBasis: "k1", k1FilingDate: "2026-01-05", k1ApprovalDate: "2026-08-01", k1EntryDate: "2026-12-01" };
    expect(when(c)).toBe(k1MarryLines(c, TODAY, day)[0]);
    expect(when(c)).toContain("Marry by February 28, 2027");
  });

  it("says when an asylum case can ask for its work permit, until that's filed", () => {
    const c = { caseBasis: "asylum", i589FilingDate: "2026-11-25" };
    expect(when(c)).toBe("You can apply for your work permit from April 24, 2027, if nothing stops the clock.");
    expect(when({ ...c, i589FilingDate: "2026-06-01" })).toBe("You can apply for your work permit now, on Form I-765 under (c)(8).");
    expect(when({ ...c, eadFilingDate: "2026-12-20" })).toBeNull();
  });

  it("says the step's own estimate once there's nothing to do but wait, in the case page's words", () => {
    const set = { office: null, sample: null, reported: null };
    const steps = Object.fromEntries(["i485", "ead", "ap", "i130", "i821", "tpsEad", "i140", "i821d", "dacaEad", "n400", "o1", "opt", "i751", "h4", "h4Stay", "k1"].map((k) => [k, set]));
    const figures = {
      steps,
      daca: { i821d: { initial: null, renewal: { min: 5.5, max: 5.5, office: null, postedOn: "2026-12-15" } }, ead: null },
      unreadable: [],
    } as unknown as StepFiguresPayload;
    const c = { caseBasis: "daca", dacaRequestType: "renewal", i821dFilingDate: "2026-11-10", i821dBiometricsDate: "2026-12-01", dacaExpirationDate: "2027-04-01" };
    // Without a posted figure there is no estimate, and the road says its step alone.
    expect(when(c)).toBeNull();
    const line = when(c, { figures });
    expect(line).toMatch(/^By USCIS's posted time .* 8 in 10 are decided by /);
    expect(Object.values(roadStepLines(figures, c as never, day, TODAY))).toContain(line);
  });

  it("never tells the reader to do what a spouse's or a child's road asks of them", () => {
    const c = { caseBasis: "k1", k1ApprovalDate: "2026-08-01", k1EntryDate: "2026-12-01" };
    expect(when(c, { household: true })).toBeNull();
  });

  it("asks for the one date that would say when, only while it's missing and still matters", () => {
    expect(when({ caseBasis: "n400" })).toBe("Add the day you became a permanent resident to see when you can file.");
    expect(when({ caseBasis: "n400", n400FilingDate: "2026-12-01" })).toBeNull();
    expect(when({ caseBasis: "i751" })).toBe("Add the day your conditional green card ends to see when you can file.");
    expect(when({ caseBasis: "i751" }, { household: true })).toBeNull();
  });

  it("says nothing on a road with no day known and none to ask for", () => {
    expect(when({ caseBasis: "eb2" })).toBeNull();
  });
});
