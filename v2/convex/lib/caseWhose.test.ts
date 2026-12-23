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
    expect(caseNameOf(daca, [eb5, daca]).title).toBe("Your DACA case");
  });

  it("never renames a row that an employer, a person or a given name already names", () => {
    expect(unnamedRowName({ ...perm, employerName: "Acme" }, [perm, eb5])).toBeNull();
    expect(unnamedRowName({ beneficiaryIdentifier: "J.D." }, [perm, eb5])).toBeNull();
    expect(unnamedRowName({ ...eb5, roadName: "Mine" }, [perm, eb5])).toBeNull();
    expect(unnamedRowName(eb5, [perm, eb5])).toBe("Your EB-5 green card");
  });

  it("calls each kind what people call it", () => {
    const named = ["employment", "family", "asylum", "tps", "daca", "n400", "o1", "opt", "i751", "h4", "k1"].map((caseBasis) =>
      caseNameOf({ ownCase: true, caseBasis }, [perm, { ownCase: true, caseBasis }]).title,
    );
    expect(named).toEqual([
      "Your green card through a job", "Your green card through family", "Your asylum case", "Your TPS case", "Your DACA case",
      "Your naturalization case", "Your O-1 case", "Your OPT case", "Your I-751 case", "Your H-4 work permit", "Your K-1 fiancé(e) visa",
    ]);
  });
});
