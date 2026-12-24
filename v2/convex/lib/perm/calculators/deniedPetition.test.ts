import { describe, expect, it } from "vitest";

import { deniedPetition } from "./deniedPetition";

describe("the last day to appeal a denied petition", () => {
  it("counts an I-140's 30 days for an appeal to USCIS's own appeals office, and three more by mail", () => {
    expect(deniedPetition({ i140DenialDate: "2026-11-02" })).toEqual({
      form: "I-140", to: "AAO", on: "I-290B", deniedOn: "2026-11-02", revoked: false, due: "2026-12-02", dueIfMailed: "2026-12-07",
      motion: { due: "2026-12-02", dueIfMailed: "2026-12-07" },
    });
    expect(deniedPetition({ ebCategory: "EB-4", i140DenialDate: "2026-11-02" })).toMatchObject({ form: "I-360", to: "AAO" });
    expect(deniedPetition({ ebCategory: "EB-5", i140DenialDate: "2026-11-02" })).toMatchObject({ form: "I-526", to: "AAO" });
  });

  it("sends a family case's I-130 to the Board of Immigration Appeals, on the Board's form", () => {
    expect(deniedPetition({ caseBasis: "family", i130DenialDate: "2026-11-02" })).toMatchObject({ form: "I-130", to: "BIA", on: "EOIR-29", due: "2026-12-02" });
  });

  it("says nothing once the petition is approved, and never reads one road's denial on another", () => {
    expect(deniedPetition({ i140DenialDate: "2026-11-02", i140ApprovalDate: "2026-12-20" })).toBeNull();
    expect(deniedPetition({ caseBasis: "family", i130DenialDate: "2026-11-02", i130ApprovalDate: "2026-12-20" })).toBeNull();
    expect(deniedPetition({ caseBasis: "family", i140DenialDate: "2026-11-02" })).toBeNull();
    for (const caseBasis of ["asylum", "tps", "daca", "n400", "o1", "opt", "i751", "h4", "k1"] as const) {
      expect(deniedPetition({ caseBasis, i140DenialDate: "2026-11-02", i130DenialDate: "2026-11-02" })).toBeNull();
    }
    for (const caseType of ["h1b", "h2a", "h2b"] as const) expect(deniedPetition({ caseType, i140DenialDate: "2026-11-02" })).toBeNull();
    expect(deniedPetition({})).toBeNull();
  });
});
