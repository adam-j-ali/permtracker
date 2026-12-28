import { describe, expect, it } from "vitest";

import { caseNameAlone, caseNameOf, rowNameParts, unnamedRowName } from "./caseWhose";

const perm = { ownRoad: true };
const eb5 = { ownCase: true, ebCategory: "EB-5" };

describe("which case a name points at", () => {
  it("tells two employment cases apart by the category one of them holds", () => {
    expect(caseNameOf(eb5, [perm, eb5]).title).toBe("Your EB-5 green card");
    expect(caseNameOf(perm, [perm, eb5]).title).toBe("Your green card through a job");
  });

  it("names an employment case by the category it holds beside any other case, as its own page does", () => {
    const daca = { ownCase: true, caseBasis: "daca" };
    expect(caseNameOf(eb5, [eb5, daca]).title).toBe("Your EB-5 green card");
    expect(caseNameOf(eb5, [eb5, daca])).toEqual(caseNameAlone(eb5));
    expect(caseNameOf(daca, [eb5, daca]).title).toBe("Your DACA case");
  });

  it("never renames a row that an employer, a person or a given name already names", () => {
    expect(unnamedRowName({ ...perm, employerName: "Acme" }, [perm, eb5])).toBeNull();
    expect(unnamedRowName({ beneficiaryIdentifier: "J.D." }, [perm, eb5])).toBeNull();
    expect(unnamedRowName({ ...eb5, roadName: "Mine" }, [perm, eb5])).toBeNull();
    expect(unnamedRowName(eb5, [perm, eb5])).toBe("Your EB-5 green card");
  });

  it("names a client's row by the client when it has no employer, and sends the client only then", () => {
    const client = { beneficiaryIdentifier: "J.D.", caseBasis: "o1" };
    expect(rowNameParts(client, [perm, client])).toEqual({ beneficiaryIdentifier: "J.D." });
    expect(rowNameParts({ ...client, employerName: "Acme" }, [client])).toEqual({ beneficiaryIdentifier: "J.D." });
    expect(rowNameParts({ ...client, employerName: "Acme", ownCase: true }, [client])).toEqual({});
    expect(rowNameParts({ ...client, roadName: "Mine" }, [client])).toEqual({ roadName: "Mine", beneficiaryIdentifier: "J.D." });
    expect(rowNameParts({ caseNumber: "G-100-1" }, [client])).toEqual({ caseNumber: "G-100-1" });
    expect(rowNameParts({ ...client, householdRole: "spouse" }, [client])).toEqual({ roadName: "Your spouse's case" });
    expect(rowNameParts(eb5, [perm, eb5])).toEqual({ roadName: "Your EB-5 green card" });
    // Two of the person's own at one employer: its name can't tell them apart.
    const [job, h1b] = [{ ...perm, employerName: "Acme" }, { ownCase: true, caseType: "h1b", employerName: "Acme" }];
    expect([job, h1b].map((c) => rowNameParts(c, [job, h1b]).roadName)).toEqual(["Your green card through a job", "Your H-1B"]);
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

  it("says the kind on a case's own page, where the other cases can't be seen", () => {
    const alone = (c: Parameters<typeof caseNameAlone>[0]) => caseNameAlone(c).title;
    expect(alone({ ownCase: true, caseBasis: "daca" })).toBe("Your DACA case");
    expect(alone({ ownRoad: true, caseBasis: "employment", ebCategory: "EB-2" })).toBe("Your EB-2 green card");
    expect(alone({ ownRoad: true, caseBasis: "employment" })).toBe("Your green card through a job");
    expect(alone({ ownCase: true, caseType: "h2b" })).toBe("Your H-2B");
    expect(alone({ householdRole: "spouse", caseBasis: "daca" })).toBe("Your spouse's case");
    expect(alone({ ownCase: true, caseBasis: "daca", roadName: "Mine" })).toBe("Mine");
    // A category says the kind on a case saved before its basis was asked.
    expect(alone({ ownRoad: true, ebCategory: "EB-5" })).toBe("Your EB-5 green card");
    // Until a kind is picked there's none to say.
    expect(alone({ ownRoad: true })).toBe("Your case");
  });
});
