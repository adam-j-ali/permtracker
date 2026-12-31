import { describe, expect, it } from "vitest";

import { BADGE_KINDS, badgeSpec, type BadgeData } from "../badge";
import { dacaFigure, formWaits, medianFigures, nvcFigures } from "../badgeFigures";
import { dacaPostedTimes } from "../caseStepFigures";
import { NVC_STEPS, type NvcReading } from "../nvcTimes";
import { counts, programDays, waitingSince } from "../seasonalBoard";
import type { UscisPosted } from "../uscisPosted";
import { formPage } from "../uscisForms";
import { monthsPhrase, pickFormRow } from "../uscisQuarterlyShape";

const base: BadgeData = {
  permQueueMonths: {}, analystReviewDays: null, pwdMonths: {}, dolAsOf: null, pwdAsOf: null,
  counts: {}, stages: {}, stagesTotal: null, bulletin: {},
};

/** The newer badges print what their pages print: each is read through the page's own function. */
describe("the newer badges", () => {
  const reading: NvcReading = { asOf: "2026-12-21", createdThrough: "2026-11-02", reviewedThrough: "2026-10-05", creationLagDays: 49, reviewLagDays: 77 };

  it("prints each NVC step's day as the NVC page reads it", () => {
    const nvc = nvcFigures([reading]);
    for (const step of NVC_STEPS) {
      const through = step.through(reading);
      expect(nvc[step.key]?.through).toBe(through);
    }
    const d = { ...base, nvc };
    expect(badgeSpec("nvc-cases", d)).toMatchObject({ value: "November 2, 2026", asOf: "2026-12-21", source: "State Department" });
    expect(badgeSpec("nvc-questions", d)).toBeNull();
    expect(nvcFigures([])).toEqual({});
  });

  const row = (form: string, title: string, medianMonths: number | null) => ({ form, title, medianMonths });
  const forms = [
    row("I-485", "Application to Register Permanent Residence (Family)", 9.9),
    row("I-485", "Application to Register Permanent Residence (Employment)", 7.2),
    row("I-140", "Immigrant Petition for Alien Workers", null),
  ];

  it("prints a form's median from the row the forms page picks, and nothing where USCIS printed none", () => {
    const medians = medianFigures({ quarterEnd: "2026-09-30", forms });
    expect(medians.i485?.months).toBe(pickFormRow(forms, { form: "I-485", contains: "(Employment)" })!.medianMonths);
    expect(medians.i140).toBeUndefined();
    const d = { ...base, medians };
    expect(badgeSpec("uscis-median-i485", d)?.alt).toBe("I-485, job-based typical time to a decision: 7.2 months, as of September 30, 2026");
    expect(badgeSpec("uscis-median-i140", d)).toBeNull();
  });

  it("prints DACA's posted renewal time as /daca reads it", () => {
    const posted = {
      published: "2026-12-15", postings: ["2026-12-15"], series: [], longestGapDays: 60, project: "",
      newest: [{ form: "I-821D", subtype: "", office: "SCOPS", posted: 7, postedText: null, requestDate: null, label: "Renewal", officeLabel: "Service Center Operations" }],
    } as UscisPosted;
    const daca = dacaFigure(posted, "2026-12-24");
    expect(daca?.months).toBe(dacaPostedTimes(posted, "2026-12-24")!.i821d.renewal!.min);
    expect(badgeSpec("daca-renewal", { ...base, daca })?.value).toBe("7 months");
    expect(dacaFigure(null, "2026-12-24")).toBeNull();
  });

  it("counts seasonal filings waiting as the board does, leaving the old years out", () => {
    const rows = [
      { d: "2024-09-01", code: "H-400", n: 5 },
      { d: "2025-03-01", code: "H-400", n: 7 },
      { d: "2026-11-01", code: "H-300", n: 2 },
    ];
    const days = programDays(rows.filter((r) => counts(r.code, "all", ["application", "wage", "jobOrder"])), "all", ["application", "wage", "jobOrder"]);
    expect(waitingSince(days, "2024-10-01")).toEqual({ waiting: 9, older: 5 });
  });

  it("states the PERM files' fiscal years from the data", () => {
    const counted = { ...base, counts: { "perm-decisions": { value: 10, asOf: "2026-09-30" } }, permYears: { first: 2024, last: 2026 } };
    expect(badgeSpec("perm-decisions", counted)?.meaning).toBe("PERM decisions in DOL's files for fiscal years 2024 to 2026.");
  });

  it("has every family line and the four filing lines the bulletin table needs", () => {
    for (const cat of ["f1", "f2a", "f2b", "f3", "f4"]) expect(BADGE_KINDS).toContain(`bulletin-${cat}-philippines`);
    expect(BADGE_KINDS.filter((k) => k.startsWith("bulletin-filing-")).sort()).toEqual([
      "bulletin-filing-eb2-china", "bulletin-filing-eb2-india", "bulletin-filing-eb3-china", "bulletin-filing-eb3-india",
    ]);
  });
});

describe("formWaits", () => {
  const row = (form: string, subtype: string, posted: number | null) => ({ form, subtype, office: "X", posted, label: null, requestDate: null, postedText: null });
  const posted = { published: "2026-12-15", newest: [row("I-131", "a", 3), row("I-131", "b", 14.5), row("I-539", "a", 6), row("I-589", "a", null)] } as never;
  const quarter = {
    quarterEnd: "2026-09-30",
    forms: [{ form: "I-751", title: formPage("i-751")!.lines[0]!.titles[0]!, medianMonths: 20 }],
  };

  it("takes the posted time while current, the quarter's median where none is posted, and nothing where neither is", () => {
    const got = formWaits(posted, quarter, "2026-12-20");
    expect(got["i-131"]).toEqual({ value: "3 to 14.5 months", asOf: "2026-12-15", from: "posted" });
    expect(got["i-539"]?.value).toBe(monthsPhrase(6));
    expect(got["i-751"]).toEqual({ value: monthsPhrase(20), asOf: "2026-09-30", from: "median" });
    expect(got["i-589"]).toBeUndefined();
    expect(got["i-140"]).toBeUndefined(); // it has a median badge of its own
  });

  it("drops a posting that's out of date", () => {
    expect(formWaits(posted, null, "2027-12-20")).toEqual({});
  });
});
