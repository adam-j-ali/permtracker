import { describe, expect, it } from "vitest";

import { groupLabel, statusShown } from "../words";

/**
 * Each program in its own words (Dec 2 2026): a wage request is determined, a PERM case, an LCA and a seasonal filing
 * are certified, a USCIS form is approved. Picking PERM never says "determined".
 */
describe("the status groups in the picked programs' words", () => {
  it("names the approved group by the one program picked", () => {
    expect(groupLabel("approved", ["perm"])).toBe("Certified");
    expect(groupLabel("approved", ["pwd"])).toBe("Determined");
    expect(groupLabel("approved", ["lca"])).toBe("Certified");
    expect(groupLabel("approved", ["h2a", "h2b", "cw1"])).toBe("Certified");
    expect(groupLabel("approved", ["uscis"])).toBe("Approved");
  });

  it("joins the words of several programs, each once, in a fixed order", () => {
    expect(groupLabel("approved", ["pwd", "perm"])).toBe("Certified or determined");
    expect(groupLabel("approved", ["perm", "lca"])).toBe("Certified");
    expect(groupLabel("approved", ["uscis", "pwd", "perm"])).toBe("Certified, determined or approved");
  });

  it("with no program picked, names every word the search holds", () => {
    expect(groupLabel("approved", [])).toBe("Certified, determined or approved");
  });

  it("names the other groups the same for every program", () => {
    for (const p of [["perm"], ["pwd"], []] as const) {
      expect(groupLabel("waiting", p)).toBe("Waiting");
      expect(groupLabel("denied", p)).toBe("Denied");
      expect(groupLabel("withdrawn", p)).toBe("Withdrawn");
    }
  });
});

describe("a case's status in its program's word", () => {
  it("shows a PERM, LCA or seasonal case DOL marked DETERMINATION ISSUED as certified", () => {
    expect(statusShown("perm", "DETERMINATION ISSUED")).toBe("CERTIFIED");
    expect(statusShown("h2b", "Determination Issued")).toBe("CERTIFIED");
  });

  it("leaves a wage request's determination, and every other word, as DOL wrote it", () => {
    expect(statusShown("pwd", "DETERMINATION ISSUED")).toBe("DETERMINATION ISSUED");
    expect(statusShown("perm", "ANALYST REVIEW")).toBe("ANALYST REVIEW");
    expect(statusShown("perm", "DETERMINATION ISSUED - CERTIFICATION")).toBe("DETERMINATION ISSUED - CERTIFICATION");
  });
});
