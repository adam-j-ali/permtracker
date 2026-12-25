import { describe, expect, it } from "vitest";
import { dolFiledDays } from "@/lib/dolWait";

// Day 100 of 2026 in the numbers: April 10, by UTC. DOL's record puts the filing on the evening of the 9th, Eastern.
const PERM = "G-100-26100-111111";
const WAGE = "P-100-26100-111111";

describe("dolFiledDays", () => {
  it("counts from the day on DOL's record when the person gave none", () => {
    expect(dolFiledDays({ caseNumber: PERM, dolFiledOn: "2026-04-09" }).perm).toBe("2026-04-09");
    expect(dolFiledDays({ caseNumber: PERM, eta9089CaseNumber: PERM.toLowerCase(), dolFiledOn: "2026-04-09" }).perm).toBe("2026-04-09");
    expect(dolFiledDays({ caseNumber: WAGE, dolFiledOn: "2026-04-09" })).toEqual({ perm: null, pwd: "2026-04-09" });
  });

  it("keeps the person's own date above it", () => {
    expect(dolFiledDays({ caseNumber: PERM, eta9089FilingDate: "2026-04-08", dolFiledOn: "2026-04-09" }).perm).toBe("2026-04-08");
  });

  it("falls to the number's own day with no DOL answer yet", () => {
    expect(dolFiledDays({ caseNumber: PERM }).perm).toBe("2026-04-10");
  });

  it("never dates a step by another number's day", () => {
    // The watched number is the PERM's; the wage request has its own.
    expect(dolFiledDays({ caseNumber: PERM, pwdCaseNumber: "P-100-26050-111111", dolFiledOn: "2026-04-09" }).pwd).toBe("2026-02-19");
    expect(dolFiledDays({ caseNumber: PERM, eta9089CaseNumber: "G-100-26050-222222", dolFiledOn: "2026-04-09" }).perm).toBe("2026-02-19");
  });
});
