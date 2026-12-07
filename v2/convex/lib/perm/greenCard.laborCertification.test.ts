/**
 * Which employment categories need a labor certification (a PERM) and which are self-petitions (convex/lib/perm/
 * greenCard.ts), each as 8 CFR 204.5 and 20 CFR 656.2 say.
 */
import { describe, expect, it } from "vitest";

import {
  petitionFormOf,
  EB_CATEGORIES,
  caseRoadOf,
  isSelfPetition,
  needsLaborCertification,
  type EbCategory,
} from "./greenCard";

describe("needsLaborCertification", () => {
  it("is true for EB-2 and every EB-3 subclass: 203(b)(2) and (3), where 20 CFR 656.2(c)(1) puts the labor certification", () => {
    for (const ebCategory of ["EB-2", "EB-3-professional", "EB-3-skilled", "EB-3-other"] as const) {
      expect(needsLaborCertification({ ebCategory }), ebCategory).toBe(true);
    }
  });

  it("is false for every EB-1 subclass, the national interest waiver, EB-4 and EB-5", () => {
    for (const ebCategory of ["EB-1A", "EB-1B", "EB-1C", "EB-2-NIW", "EB-4", "EB-5"] as const) {
      expect(needsLaborCertification({ ebCategory }), ebCategory).toBe(false);
    }
  });

  it("keeps a case with no category a PERM case, as every case saved before the category was", () => {
    expect(needsLaborCertification({})).toBe(true);
    expect(needsLaborCertification({ caseBasis: "employment" })).toBe(true);
    expect(needsLaborCertification({ ebCategory: null })).toBe(true);
  });

  it("is false for a family case, which has no PERM either", () => {
    expect(needsLaborCertification({ caseBasis: "family" })).toBe(false);
  });

  it("answers for every category the app offers", () => {
    const answered = EB_CATEGORIES.map((ebCategory: EbCategory) => typeof needsLaborCertification({ ebCategory }));
    expect(answered.every((t) => t === "boolean")).toBe(true);
  });
});

describe("isSelfPetition", () => {
  it("is EB-1A and EB-2 with a national interest waiver only: no employer or offer of employment needed", () => {
    const selfPetitions = EB_CATEGORIES.filter((ebCategory) => isSelfPetition({ ebCategory }));
    expect(selfPetitions).toEqual(["EB-1A", "EB-2-NIW"]);
  });

  it("is never a family case or a case with no category", () => {
    expect(isSelfPetition({ caseBasis: "family" })).toBe(false);
    expect(isSelfPetition({})).toBe(false);
  });
});

describe("caseRoadOf", () => {
  it("names what comes before a case's petition: a PERM, nothing, or a relative's I-130", () => {
    expect(caseRoadOf({})).toBe("perm");
    expect(caseRoadOf({ ebCategory: "EB-3-skilled" })).toBe("perm");
    expect(caseRoadOf({ ebCategory: "EB-2-NIW" })).toBe("petition");
    expect(caseRoadOf({ ebCategory: "EB-1A" })).toBe("petition");
    expect(caseRoadOf({ ebCategory: "EB-1C" })).toBe("petition");
    expect(caseRoadOf({ caseBasis: "family" })).toBe("family");
  });
});

describe("petitionFormOf", () => {
  it("names each category's own petition: the I-360 for EB-4, the I-526 for EB-5, the I-140 for the rest", () => {
    expect(petitionFormOf({ ebCategory: "EB-4" })).toBe("I-360");
    expect(petitionFormOf({ ebCategory: "EB-5" })).toBe("I-526");
    expect(petitionFormOf({ ebCategory: "EB-2-NIW" })).toBe("I-140");
    expect(petitionFormOf({ ebCategory: "EB-3-skilled" })).toBe("I-140");
    expect(petitionFormOf({})).toBe("I-140");
  });
});
