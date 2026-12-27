import { describe, expect, it } from "vitest";

import { calculatePWDExpiration } from "@/lib/perm";
import { carriesToMyCases, dolCarriedFields, workVisaCaseFor, dolCarryHref, readDolCarry, wageRequestFileFacts } from "../dolCarried";

describe("Add to my cases, from a public case page", () => {
  it("carries a PERM case's public record to the new-case form and reads it back the same", () => {
    const href = dolCarryHref({ caseNumber: "G-100-25318-409609", employer: "FMR LLC", title: "Director, Full Stack Engineering", filed: "2025-11-14", decided: "2026-09-11", outcome: "CERTIFIED" });
    expect(href).toMatch(/^\/cases\/new\?add=G-100-25318-409609&/);
    const back = readDolCarry(new URL(`https://x${href}`).searchParams);
    expect(back).toEqual({ caseNumber: "G-100-25318-409609", employer: "FMR LLC", title: "Director, Full Stack Engineering", filed: "2025-11-14", decided: "2026-09-11", outcome: "CERTIFIED" });
  });

  it("fills a certified PERM case's number, filing and certification, and a denial in its own field", () => {
    expect(dolCarriedFields({ caseNumber: "G-100-25318-409609", employer: "FMR LLC", filed: "2025-11-14", decided: "2026-09-11", outcome: "CERTIFIED" })).toEqual({
      employerName: "FMR LLC",
      caseNumber: "G-100-25318-409609",
      eta9089CaseNumber: "G-100-25318-409609",
      eta9089FilingDate: "2025-11-14",
      eta9089CertificationDate: "2026-09-11",
    });
    expect(dolCarriedFields({ caseNumber: "G-100-25318-1", decided: "2026-09-11", outcome: "DENIED" }).eta9089DenialDate).toBe("2026-09-11");
    // Certified, then withdrawn or expired: no certification day is claimed.
    expect(dolCarriedFields({ caseNumber: "G-100-25318-1", decided: "2026-09-11", outcome: "CERTIFIED-WITHDRAWN" }).eta9089CertificationDate).toBeUndefined();
  });

  it("gives an issued wage request its determination day and the central rule's expiration", () => {
    const f = dolCarriedFields({ caseNumber: "P-100-26076-707795", filed: "2026-03-17", decided: "2026-06-24", outcome: "DETERMINATION ISSUED", level: "IV", wage: 238285 });
    expect(f).toMatchObject({ pwdCaseNumber: "P-100-26076-707795", pwdFilingDate: "2026-03-17", pwdDeterminationDate: "2026-06-24", pwdWageLevel: "Level IV", pwdWageAmount: 238285 });
    expect(f.pwdExpirationDate).toBe(calculatePWDExpiration("2026-06-24"));
    // Still in process: filed only.
    expect(dolCarriedFields({ caseNumber: "P-100-26324-376560", filed: "2026-11-20", outcome: "IN PROCESS" })).toEqual({ pwdCaseNumber: "P-100-26324-376560", pwdFilingDate: "2026-11-20" });
  });

  it("takes a wage request's own determination day before the file's decision day, and only a yearly wage", () => {
    const file = { decisionDate: "2026-07-07", wage: 153667, wageUnit: "Year" };
    expect(wageRequestFileFacts(file, { determinedOn: "2026-07-08", level: "III" })).toEqual({ decided: "2026-07-08", level: "III", wage: 153667 });
    expect(wageRequestFileFacts({ ...file, wage: 73.88, wageUnit: "Hour" }, null)).toEqual({ decided: "2026-07-07" });
    expect(wageRequestFileFacts(null, null)).toEqual({});
  });

  it("carries only the numbers the app tracks, and only fields that pass their shape", () => {
    expect(carriesToMyCases("P-400-26272-268643")).toBe(false);
    expect(carriesToMyCases("I-200-26125-868956")).toBe(false);
    expect(dolCarryHref({ caseNumber: "H-300-26272-266803" })).toBeNull();
    const back = readDolCarry(new URLSearchParams("add=g-100-25318-409609&filed=Nov%2014&decided=2026-09-11&level=V&wage=-5"));
    expect(back).toEqual({ caseNumber: "G-100-25318-409609", decided: "2026-09-11" });
    expect(readDolCarry(new URLSearchParams("add=not-a-case"))).toBeNull();
  });

  it("never stores the day our checks saw a decision as the certification day, since it can be later than DOL's", () => {
    const f = dolCarriedFields({ caseNumber: "G-200-26148-958224", filed: "2026-05-28", seenDecided: "2026-12-19", outcome: "CERTIFIED" });
    expect(f.eta9089CertificationDate).toBeUndefined();
    expect(f).toMatchObject({ caseNumber: "G-200-26148-958224", eta9089FilingDate: "2026-05-28" });
    // DOL's own day still fills it.
    expect(dolCarriedFields({ caseNumber: "G-200-26148-958224", decided: "2026-12-18", outcome: "CERTIFIED" }).eta9089CertificationDate).toBe("2026-12-18");
  });
});

describe("an LCA's and a seasonal case's own fields", () => {
  it("fills the filed and certified days, never a certification since withdrawn or revoked", () => {
    const lca = { caseNumber: "I-200-26300-111111", filed: "2026-10-27", decided: "2026-11-05", outcome: "CERTIFIED" };
    expect(dolCarriedFields(lca)).toEqual({ lcaFilingDate: "2026-10-27", lcaCertificationDate: "2026-11-05" });
    const h2 = { caseNumber: "H-300-26306-123456", filed: "2026-11-02", decided: "2026-11-25" };
    expect(dolCarriedFields({ ...h2, outcome: "PARTIAL CERTIFICATION" })).toEqual({ h2ApplicationDate: "2026-11-02", h2CertificationDate: "2026-11-25" });
    for (const outcome of ["FULL CERTIFICATION - WITHDRAWN", "FULL CERTIFICATION - REVOKED", "DENIED", "IN PROCESS"]) {
      expect(dolCarriedFields({ ...h2, outcome }), outcome).toEqual({ h2ApplicationDate: "2026-11-02" });
    }
  });
});

describe("the kind of case a number opens", () => {
  it("opens an H-1B case from an I-200 and each seasonal kind from its application, with the number in its own field", () => {
    expect(workVisaCaseFor("I-200-26001-123456")).toEqual({ caseType: "h1b", lcaCaseNumber: "I-200-26001-123456" });
    expect(workVisaCaseFor("H-300-26001-123456")).toEqual({ caseType: "h2a", h2CaseNumber: "H-300-26001-123456" });
    expect(workVisaCaseFor("H-400-26001-123456")?.caseType).toBe("h2b");
    expect(workVisaCaseFor("C-500-26001-123456")?.caseType).toBe("cw1");
    for (const n of ["I-201-26001-123456", "I-203-26001-123456", "G-100-25318-1", "P-400-26001-123456"]) expect(workVisaCaseFor(n)).toBeNull();
  });

  it("never takes a withdrawn LCA's day as the day it was certified", () => {
    const lca = { caseNumber: "I-200-26001-123456", filed: "2026-01-02", decided: "2026-06-01" };
    expect(dolCarriedFields({ ...lca, outcome: "CERTIFIED - WITHDRAWN" })).toEqual({ lcaFilingDate: "2026-01-02" });
    expect(dolCarriedFields({ ...lca, outcome: "CERTIFIED" }).lcaCertificationDate).toBe("2026-06-01");
  });
});

describe("a PERM under appeal", () => {
  it("fills the denial's day, which the appeal follows, and never a day for the appeal itself", () => {
    const perm = { caseNumber: "G-100-25300-123456", filed: "2025-10-27", decided: "2026-03-02" };
    for (const outcome of ["DENIED", "RECONSIDERATION APPEALS", "NORD ISSUED", "BALCA APPEALS", "DENIED - BALCA AFFIRMED"]) {
      expect(dolCarriedFields({ ...perm, outcome }), outcome).toMatchObject({ eta9089DenialDate: "2026-03-02" });
    }
    expect(dolCarriedFields({ ...perm, outcome: "BALCA APPEALS" })).not.toHaveProperty("eta9089BalcaRequestDate");
    for (const outcome of ["ANALYST REVIEW", "WITHDRAWN"]) expect(dolCarriedFields({ ...perm, outcome }).eta9089DenialDate, outcome).toBeUndefined();
  });
});
