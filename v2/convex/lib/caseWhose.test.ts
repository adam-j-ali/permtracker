import { describe, expect, it } from "vitest";

import { caseNameOf, unnamedRowName } from "./caseWhose";

const perm = { ownRoad: true };
const eb5 = { ownCase: true, ebCategory: "EB-5" };

describe("which case a name points at", () => {
  it("tells two employment cases apart by the category one of them holds", () => {
    expect(caseNameOf(eb5, [perm, eb5]).title).toBe("Your EB-5 green card");
    expect(caseNameOf(perm, [perm, eb5]).title).toBe("Your green card through a job");
  });

  it("leaves the category out when only one case is an employment one", () => {
    const daca = { ownCase: true, caseBasis: "daca" };
    expect(caseNameOf(eb5, [eb5, daca]).title).toBe("Your green card through a job");
    expect(caseNameOf(daca, [eb5, daca]).title).toBe("Your Deferred Action for Childhood Arrivals");
  });

  it("never renames a row that an employer, a person or a given name already names", () => {
    expect(unnamedRowName({ ...perm, employerName: "Acme" }, [perm, eb5])).toBeNull();
    expect(unnamedRowName({ beneficiaryIdentifier: "J.D." }, [perm, eb5])).toBeNull();
    expect(unnamedRowName({ ...eb5, roadName: "Mine" }, [perm, eb5])).toBeNull();
    expect(unnamedRowName(eb5, [perm, eb5])).toBe("Your EB-5 green card");
  });
});
