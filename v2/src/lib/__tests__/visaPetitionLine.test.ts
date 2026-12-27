/** USCIS's posted time for a work visa's petition, counted from this one's filing. */
import { describe, expect, it } from "vitest";

import { expectedStage } from "@convex/lib/expectedStage";
import { visaPetitionWhen, type StepFiguresPayload } from "../caseStepEstimates";
import { officialTimeFor, postedGroup, postedKindWords } from "../caseStepEstimates";
import { petitionPostedTimes, visaPetitionTimes } from "../caseStepFigures";
import type { UscisPosted } from "../uscisPosted";

const TODAY = "2026-12-25";
const row = (form: string, label: string, posted: number | null) => ({ form, subtype: label, office: "SCD", officeLabel: "Service Center Operations", label, posted });
const posted = {
  published: "2026-12-15",
  newest: [
    row("I-129", "H-1B - Specialty occupation - Visa to be issued abroad", 16),
    row("I-129", "H-1B - Specialty occupation - Change of status in the U.S.", 6),
    row("I-129", "H-2B - Temporary nonagricultural workers", 4.5),
    row("I-129", "H-3 - Temporary trainees", 20.5),
    row("I-129", "H-2A - Temporary agricultural workers - Named Beneficiary", null),
    row("I-129CW", "CW-1 - CNMI-Only Nonimmigrant Transitional Worker", 14),
  ],
} as unknown as UscisPosted;
const figures = { petitionVisas: visaPetitionTimes(posted, TODAY) } as unknown as StepFiguresPayload;
const line = (c: Record<string, unknown>) => visaPetitionWhen(c, figures, TODAY, (d) => d)?.line ?? null;

describe("a work visa petition by USCIS's posted time", () => {
  it("reads each visa's own row, and none where USCIS prints no time", () => {
    expect(figures.petitionVisas).toMatchObject({ h1b: { min: 6, max: 16 }, h2b: { min: 4.5, max: 4.5 }, cw1: { min: 14, max: 14 } });
    expect(figures.petitionVisas).not.toHaveProperty("h2a");
  });

  it("counts from this petition's filing, both ends for an H-1B", () => {
    expect(line({ caseType: "h2b", h2PetitionFilingDate: "2026-11-20" })).toBe("By USCIS's posted time (as of 2026-12-15), 8 in 10 are decided by 2027-04-06.");
    expect(line({ caseType: "h1b", h1bFilingDate: "2026-11-15" })).toMatch(/by 2027-05-17 for the quickest kind .* by 2028-03-16 for the slowest/);
  });

  it("gives a case that says its kind USCIS's own time for that kind, in place of the range", () => {
    const coded = (form: string, subtype: string, months: number | null) => ({ ...row(form, subtype, months), subtype });
    const kinds = { published: "2026-12-15", newest: [coded("I-129", "137-H1B2", 6), coded("I-129", "137-H1B3", 12), coded("I-129", "137-L1A", 9), coded("I-360", "135D-RW", 15.5), coded("I-360", "135B", 23.5), coded("I-360", "135E", null)] } as unknown as UscisPosted;
    const own = { ...figures, petitions: petitionPostedTimes(kinds, TODAY) } as unknown as StepFiguresPayload;
    expect(Object.keys(own.petitions!).sort()).toEqual(["I-129|137-H1B2", "I-129|137-H1B3", "I-360|135B", "I-360|135D-RW"]);
    const h1b = { caseType: "h1b", h1bFilingDate: "2026-11-15", petitionKind: "h1b-extension" };
    const said = (c: Record<string, unknown>) => visaPetitionWhen(c, own, TODAY, (d) => d)?.line ?? null;
    expect(said(h1b)).toBe("USCIS's posted time (as of 2026-12-15) for H-1B petitions for an extension of stay in the US is 12 months: it decided 8 in 10 within that. From this filing, that's 2027-11-15.");
    expect(said({ ...h1b, h1bFilingDate: "2025-10-01" })).toMatch(/that was 2026-10-01\.$/);
    // USCIS posts nothing for the kind picked: the range again, never another kind's time.
    expect(said({ ...h1b, petitionKind: "h1b-abroad" })).toMatch(/for the quickest kind/);
    expect(said({ ...h1b, premiumStartDate: "2026-11-15" })).toBeNull();
    // An EB-4's I-360, which had no time at all without its kind.
    const eb4 = { ebCategory: "EB-4", i140FilingDate: "2026-06-01" };
    expect(officialTimeFor("i140", own, eb4)).toBeNull();
    expect(officialTimeFor("i140", own, { ...eb4, petitionKind: "eb4-religious" })).toMatchObject({ min: 15.5, max: 15.5 });
    expect(officialTimeFor("i140", own, { ...eb4, petitionKind: "eb4-afghan-iraqi" })).toBeNull();
    expect(postedGroup("i140", { ...eb4, petitionKind: "eb4-religious" })).toBe("religious workers' I-360s");
    // A juvenile's time is the row they share, and every way of saying it says so.
    for (const dated of [false, true]) expect(postedKindWords(own, { ...eb4, petitionKind: "eb4-juvenile" }, (d) => d, dated)).toMatch(/“all other special immigrants” is 23\.5 months.* USCIS posts no time for juveniles alone\.$/);
  });

  it("says a day behind us was likely, and that the petition is later than expected", () => {
    const stage = (filed: string) => expectedStage(visaPetitionWhen({ caseType: "h2b", h2PetitionFilingDate: filed }, figures, TODAY, (d) => d)?.w, TODAY);
    expect(line({ caseType: "h2b", h2PetitionFilingDate: "2026-01-02" })).toMatch(/a decision was likely by 2026-05-\d\d\.$/);
    expect(stage("2026-01-02")).toBe("late");
    // USCIS's posted time was never tested near its day, so it's never "soon".
    expect(stage("2026-08-20")).toBeNull();
  });

  it("says nothing once decided, premium, answered for or not filed", () => {
    const c = { caseType: "h2b", h2PetitionFilingDate: "2026-11-20" };
    for (const more of [{ h2PetitionApprovalDate: "2026-12-01" }, { h2PetitionDenialDate: "2026-12-01" }, { premiumStartDate: "2026-11-20" }, { rfeEntries: [{ id: "r" }] }, { petitionRevokedDate: "2026-12-02" }]) expect(line({ ...c, ...more })).toBeNull();
    expect(line({ caseType: "h2b" })).toBeNull();
    expect(line({ caseType: "h2a", h2PetitionFilingDate: "2026-11-20" })).toBeNull();
  });
});
