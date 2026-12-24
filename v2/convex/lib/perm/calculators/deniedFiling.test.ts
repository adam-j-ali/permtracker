import { describe, expect, it } from "vitest";

import { deniedFiling } from "./deniedFiling";

// Mon Nov 2 2026 is denied: 30 days end Wed Dec 2, and 33 end Sat Dec 5, so Mon Dec 7.
const ON = "2026-11-02";
const LAST = { due: "2026-12-02", dueIfMailed: "2026-12-07" };

describe("the last day after a denied filing", () => {
  it.each([
    [{ caseBasis: "n400", n400DenialDate: ON }, "N-400", "hearing"],
    [{ caseBasis: "i751", i751DenialDate: ON }, "I-751", "motion"],
    [{ caseType: "h1b", h1bDenialDate: ON }, "I-129", "appeal"],
    [{ caseBasis: "o1", o1DenialDate: ON }, "I-129", "appeal"],
    [{ caseBasis: "k1", k1DenialDate: ON }, "I-129F", "appeal"],
    [{ caseBasis: "tps", i821DenialDate: ON }, "I-821", "appeal"],
    [{ caseBasis: "asylum", i730DenialDate: ON }, "I-730", "motion"],
    [{ caseBasis: "opt", optDenialDate: ON }, "I-765", "motion"],
    [{ caseBasis: "h4", h4DenialDate: ON }, "I-765", "motion"],
  ] as const)("%j", (c, form, review) => {
    expect(deniedFiling(c as never)).toEqual({ form, review, deniedOn: ON, last: LAST });
  });

  it("gives a DACA denial no day: it has no appeal and no motion", () => {
    expect(deniedFiling({ caseBasis: "daca", i821dDenialDate: ON } as never)).toEqual({ form: "I-821D", review: "none", deniedOn: ON, last: null });
  });

  it("reads an I-539 beside any case, and only when asked", () => {
    const c = { caseBasis: "h4", i539DenialDate: ON } as never;
    expect(deniedFiling(c)).toBeNull();
    expect(deniedFiling(c, "i539")).toEqual({ form: "I-539", review: "motion", deniedOn: ON, last: LAST });
  });

  it("stands down for an approval on or after it, never for an earlier one, and for a day that isn't real", () => {
    const h1b = { caseType: "h1b", h1bDenialDate: ON };
    expect(deniedFiling({ ...h1b, h1bApprovalDate: "2027-01-05" } as never)).toBeNull();
    expect(deniedFiling({ ...h1b, h1bApprovalDate: "2024-01-05" } as never)?.last).toEqual(LAST);
    expect(deniedFiling({ ...h1b, h1bDenialDate: "2026-02-30" } as never)).toBeNull();
  });

  it("leaves the green card petitions to their own rule", () => {
    expect(deniedFiling({ i140DenialDate: ON } as never)).toBeNull();
    expect(deniedFiling({ caseBasis: "family", i130DenialDate: ON } as never)).toBeNull();
  });
});
