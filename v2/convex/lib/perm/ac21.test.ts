import { describe, expect, it } from "vitest";

import { ac21Reading, pickAc21Source, type Ac21Candidate } from "./ac21";

// Every expected day is worked by hand from 8 CFR 214.2(h)(13)(iii)(D) and (E) as calculators/h1b.ts quotes them:
// the one-year route opens once 365 days have passed since the earlier of the PERM and the I-140 filing, and the
// three-year route needs an approved I-140 and a priority date that isn't current.

const gc = (over: Partial<Ac21Candidate> & { id: string }): Ac21Candidate & { id: string } => ({
  caseStatus: "i140",
  beneficiaryIdentifier: "Jane D.",
  ...over,
});

describe("which green card case an H-1B case reads", () => {
  it("is the same person's, the identifier compared without case or the spaces around it", () => {
    const cases = [gc({ id: "other", beneficiaryIdentifier: "John R." }), gc({ id: "jane", beneficiaryIdentifier: "  jane d. " })];
    expect(pickAc21Source(" JANE D.", cases)?.id).toBe("jane");
  });

  it("is nobody's when either case names no person, so two unnamed cases never pair", () => {
    expect(pickAc21Source("", [gc({ id: "a", beneficiaryIdentifier: "" })])).toBeNull();
    expect(pickAc21Source("   ", [gc({ id: "a", beneficiaryIdentifier: "   " })])).toBeNull();
    expect(pickAc21Source(null, [gc({ id: "a", beneficiaryIdentifier: undefined })])).toBeNull();
    expect(pickAc21Source("Jane D.", [gc({ id: "a", beneficiaryIdentifier: undefined })])).toBeNull();
  });

  it("leaves out an H-1B or H-2 case, a family-based case, a sample, and a case that's closed or complete", () => {
    const cases = [
      gc({ id: "h1b", caseType: "h1b" }),
      gc({ id: "h2b", caseType: "h2b" }),
      gc({ id: "family", caseBasis: "family", caseStatus: "i130" }),
      gc({ id: "sample", isSample: true }),
      gc({ id: "closed", caseStatus: "closed" }),
      gc({ id: "complete", caseStatus: "complete" }),
    ];
    expect(pickAc21Source("Jane D.", cases)).toBeNull();
    expect(pickAc21Source("Jane D.", [...cases, gc({ id: "open", caseType: "green-card" })])?.id).toBe("open");
  });

  it("prefers a case whose I-140 is approved, then the one filed first", () => {
    const filedFirst = gc({ id: "first", eta9089FilingDate: "2024-05-01" });
    const filedLater = gc({ id: "later", eta9089FilingDate: "2025-01-10" });
    const noDate = gc({ id: "none" });
    const approved = gc({ id: "approved", eta9089FilingDate: "2025-06-01", i140ApprovalDate: "2026-02-02" });
    expect(pickAc21Source("Jane D.", [noDate, filedLater, filedFirst])?.id).toBe("first");
    expect(pickAc21Source("Jane D.", [noDate, filedLater, filedFirst, approved])?.id).toBe("approved");
    // An I-140 filed with no PERM (EB-1, a national interest waiver) counts from its own filing.
    expect(pickAc21Source("Jane D.", [filedLater, gc({ id: "niw", i140FilingDate: "2024-12-31" })])?.id).toBe("niw");
  });
});

describe("the ways past six years", () => {
  it("open one year at a time 365 days after the PERM, when it came before the I-140", () => {
    const r = ac21Reading({ eta9089FilingDate: "2025-03-10", i140FilingDate: "2025-11-03" }, "2026-05-01", null);
    expect(r.oneYear).toEqual({ state: "open", from: "2026-03-10", basis: "perm", filed: "2025-03-10" });
  });

  it("say how many days are left before the one-year route opens", () => {
    // Jan 15 to Mar 10, 2026: 16 days left in January, 28 in February, 10 in March.
    const r = ac21Reading({ eta9089FilingDate: "2025-03-10" }, "2026-01-15", null);
    expect(r.oneYear).toEqual({ state: "later", from: "2026-03-10", basis: "perm", filed: "2025-03-10", daysUntil: 54 });
  });

  it("count from the I-140 when there's no PERM, across a leap day", () => {
    // Feb 29, 2024 to Mar 1, 2025 is 366 days, so 365 days on is Feb 28, 2025.
    const r = ac21Reading({ i140FilingDate: "2024-02-29" }, "2025-02-28", null);
    expect(r.oneYear).toEqual({ state: "open", from: "2025-02-28", basis: "i140", filed: "2024-02-29" });
  });

  it("wait for a filing date before the one-year route can be named", () => {
    expect(ac21Reading({}, "2026-01-15", null).oneYear).toEqual({ state: "needs-filing" });
    // A date that isn't a real day is no date.
    expect(ac21Reading({ eta9089FilingDate: "2025-02-30" }, "2026-01-15", null).oneYear).toEqual({ state: "needs-filing" });
  });

  it("open three years at a time with an approved I-140 and a priority date that isn't current", () => {
    const approved = { eta9089FilingDate: "2023-04-03", i140ApprovalDate: "2024-08-19" };
    expect(ac21Reading(approved, "2026-01-15", false).threeYear).toEqual({ state: "open", approved: "2024-08-19" });
    expect(ac21Reading(approved, "2026-01-15", true).threeYear).toEqual({ state: "line-current", approved: "2024-08-19" });
    // The line couldn't be read: the route is named with its condition, never guessed.
    expect(ac21Reading(approved, "2026-01-15", null).threeYear).toEqual({ state: "if-not-current", approved: "2024-08-19" });
  });

  it("wait for the I-140's approval before the three-year route", () => {
    expect(ac21Reading({ eta9089FilingDate: "2023-04-03" }, "2026-01-15", false).threeYear).toEqual({ state: "needs-approval" });
  });
});
