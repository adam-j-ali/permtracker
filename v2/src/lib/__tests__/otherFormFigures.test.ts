/**
 * The wait figures of a case on another USCIS form: what's held for that form, and no day where nothing is.
 */
import { describe, expect, it } from "vitest";

import { bestWindow, stepEstimates, type EstimateCaseDates } from "../caseStepEstimates";
import { buildStepFigures } from "../caseStepFigures";
import { stepFiguresQuery, stepFiguresRequestOf } from "../stepFiguresRequest";
import type { UscisPosted } from "../uscisPosted";

const TODAY = "2026-12-29";
const row = (subtype: string, months: number) => ({ form: "I-90", subtype, office: "SCOPS", officeLabel: "Service Center Operations", posted: months, label: subtype });
const posted = { published: "2026-12-15", newest: [row("a", 8), row("b", 12)] } as unknown as UscisPosted;
const figures = (from: UscisPosted | null) =>
  buildStepFigures({ posted: from, sample: null, summary: null, today: TODAY, basis: null, other: { id: "i90", form: "I-90", visa: null, reports: null } });
const filed: EstimateCaseDates = { caseBasis: "other", otherForm: "i90", otherFilingDate: "2026-03-02" };

describe("a case on another form", () => {
  it("asks for its own form's figures, and only a case of that kind does", () => {
    expect(stepFiguresQuery(undefined, "other", { otherForm: "i129", otherClass: "h1b" })).toEqual({ basis: "other", form: "i129", class: "h1b" });
    expect(stepFiguresQuery(undefined, "employment", { otherForm: "i129" })).toEqual({ basis: "employment" });
    expect(stepFiguresRequestOf({ caseBasis: "other", otherForm: "i90" }).other).toEqual({ id: "i90", form: "I-90", visa: null });
    expect(stepFiguresRequestOf({ caseBasis: "other", otherForm: "i999" }).other).toBeNull();
  });

  it("is dated from USCIS's time for its form, across that form's kinds", () => {
    const f = figures(posted);
    expect(f.other).toMatchObject({ min: 8, max: 12, postedOn: "2026-12-15" });
    expect(bestWindow("other", f, filed, TODAY)).toMatchObject({ basis: "posted", from: "2026-11-01", to: "2027-03-02" });
  });

  it("gets no day where there's no figure, and says so", () => {
    const f = figures(null);
    expect(bestWindow("other", f, filed, TODAY)).toBeNull();
    for (const e of stepEstimates("other", f, filed)) expect(e.note).toBe("We have no figure for this form yet.");
  });

  it("says a figure couldn't be read, not that there's none, when the read failed", () => {
    const f = { ...figures(null), unreadable: ["posted" as const] };
    expect(stepEstimates("other", f, filed)[0]!.note).toContain("can't be read just now");
  });
});
