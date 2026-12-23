import { describe, expect, it } from "vitest";

import { filingInHand } from "../filingInHand";

const TODAY = "2026-12-22";
const of = (c: object) => filingInHand(c, TODAY);

describe("the filing a case is waiting on", () => {
  it("is the furthest one with no decision", () => {
    expect(of({ pwdFilingDate: "2026-01-05" })).toEqual({ what: "the wage request", filed: "2026-01-05" });
    const perm = { pwdFilingDate: "2025-01-05", pwdDeterminationDate: "2025-06-01", eta9089FilingDate: "2026-05-22" };
    expect(of(perm)).toEqual({ what: "the ETA 9089", filed: "2026-05-22" });
    const petition = { ...perm, eta9089CertificationDate: "2026-09-01", i140FilingDate: "2026-10-01" };
    expect(of(petition)).toEqual({ what: "the I-140", filed: "2026-10-01" });
    expect(of({ ...petition, ebCategory: "EB-4" })?.what).toBe("the I-360");
    expect(of({ ...petition, i140ApprovalDate: "2026-11-01", i485FilingDate: "2026-10-01" })?.what).toBe("the I-485");
    expect(of({ caseType: "h1b", h1bFilingDate: "2026-04-01" })?.what).toBe("the H-1B petition");
  });

  it("is none once it's decided, withdrawn or closed, or before it's filed", () => {
    const perm = { eta9089FilingDate: "2026-01-05" };
    expect(of({ ...perm, eta9089CertificationDate: "2026-09-01" })).toBeNull();
    expect(of({ ...perm, eta9089DenialDate: "2026-09-01" })).toBeNull();
    expect(of({ ...perm, liveStatusIsFinal: true })).toBeNull();
    expect(of({ ...perm, caseStatus: "closed" })).toBeNull();
    expect(of({ i140FilingDate: "2026-01-05", i140DenialDate: "2026-02-05" })).toBeNull();
    expect(of({ eta9089FilingDate: "2027-01-05" })).toBeNull();
    expect(of({})).toBeNull();
  });

  it("keeps counting a PERM whose denial DOL is reconsidering", () => {
    expect(of({ eta9089FilingDate: "2026-01-05", eta9089DenialDate: "2026-09-01", eta9089ReconsiderationDate: "2026-09-20" })?.filed).toBe("2026-01-05");
  });
});
