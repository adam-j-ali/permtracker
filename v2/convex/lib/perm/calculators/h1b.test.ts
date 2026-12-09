import { describe, expect, it } from "vitest";

import {
  ac21Extensions,
  extensionFilingOpens,
  gracePeriodEnd,
  h1bPetitionFilingOpens,
  h1bPetitionValidityEnd,
  lcaFilingOpens,
  lcaValidityEnd,
  sixYearEnd,
  timelyExtensionWorkThrough,
} from "./h1b";

// Every expected value is worked by hand from the rule cited in h1b.ts (8 CFR 214.2(h), 274a.12, 214.1; 20 CFR
// 655.730, 655.750), never read back from the code.

describe("the LCA (20 CFR 655.730(b), 655.750(a)(1))", () => {
  it("opens six months before the job starts", () => {
    expect(lcaFilingOpens("2027-10-01")).toBe("2027-04-01");
    expect(lcaFilingOpens("2027-08-31")).toBe("2027-02-28");
  });

  it("is good until the end date on the form or three years after the start, whichever comes first", () => {
    expect(lcaValidityEnd("2027-10-01", "2031-01-01")).toBe("2030-10-01");
    expect(lcaValidityEnd("2027-10-01", "2029-09-30")).toBe("2029-09-30");
  });
});

describe("the H-1B petition (8 CFR 214.2(h)(2)(i)(J), (h)(9)(iii)(A)(1))", () => {
  it("can't be filed earlier than six months before the work starts", () => {
    expect(h1bPetitionFilingOpens("2027-10-01")).toBe("2027-04-01");
  });

  it("is valid up to three years and never past its LCA", () => {
    expect(h1bPetitionValidityEnd("2027-10-01", "2031-01-01")).toBe("2030-09-30");
    expect(h1bPetitionValidityEnd("2027-10-01", "2029-03-15")).toBe("2029-03-15");
  });

  it("opens an extension's filing six months before its first day, the day after the stay ends", () => {
    expect(extensionFilingOpens("2030-09-30")).toBe("2030-04-01");
  });
});

describe("the six-year limit (8 CFR 214.2(h)(13)(iii)(A), (C))", () => {
  it("ends on the last day of six years counted from the first day in H or L status", () => {
    expect(sixYearEnd({ firstStatusDay: "2024-10-01", recapturedDays: 0 })).toBe("2030-09-30");
  });

  it("moves later by every day spent abroad that's recaptured", () => {
    expect(sixYearEnd({ firstStatusDay: "2024-10-01", recapturedDays: 45 })).toBe("2030-11-14");
  });

  it("refuses a negative count of days", () => {
    expect(() => sixYearEnd({ firstStatusDay: "2024-10-01", recapturedDays: -1 })).toThrow();
  });
});

describe("staying past six years (8 CFR 214.2(h)(13)(iii)(D), (E))", () => {
  it("allows one-year steps once 365 days have passed since the PERM or the I-140 was filed, the earlier of them", () => {
    const r = ac21Extensions({ permFiled: "2029-06-01", i140Filed: "2030-01-15", today: "2030-06-01" });
    expect(r.oneYear).toEqual({ from: "2030-06-01", basis: "perm" });
  });

  it("counts from the I-140 when there's no PERM, and says when the 365 days are up", () => {
    const r = ac21Extensions({ i140Filed: "2030-01-15", today: "2030-06-01" });
    expect(r.oneYear).toEqual({ from: "2031-01-15", basis: "i140" });
  });

  it("allows three-year steps with an approved I-140 while the person's line isn't current", () => {
    expect(ac21Extensions({ i140Approved: "2030-03-01", lineCurrent: false, today: "2030-06-01" }).threeYear).toBe(true);
    expect(ac21Extensions({ i140Approved: "2030-03-01", lineCurrent: true, today: "2030-06-01" }).threeYear).toBe(false);
    expect(ac21Extensions({ i140Filed: "2030-01-15", today: "2030-06-01" }).threeYear).toBe(false);
  });

  it("offers neither with nothing filed", () => {
    expect(ac21Extensions({ today: "2030-06-01" })).toEqual({ oneYear: null, threeYear: false });
  });
});

describe("after a stay ends or a job ends (8 CFR 274a.12(b)(20), 214.1(l)(2))", () => {
  it("lets work go on for 240 days beginning on the day the stay ends, when the extension was filed on time", () => {
    expect(timelyExtensionWorkThrough("2030-09-30")).toBe("2031-05-27");
  });

  it("gives 60 days after the job ends, or until the stay ends, whichever comes first", () => {
    expect(gracePeriodEnd({ jobEnded: "2030-03-01", validityEnd: "2030-09-30" })).toBe("2030-04-30");
    expect(gracePeriodEnd({ jobEnded: "2030-09-01", validityEnd: "2030-09-30" })).toBe("2030-09-30");
  });
});
