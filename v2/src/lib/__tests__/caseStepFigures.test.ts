import { describe, expect, it } from "vitest";

import { buildStepFigures } from "../caseStepFigures";
import { KIND_LABELS, bestWindow, biometricsEstimate, officialTimeFor, ownStepFigures, stepEstimates, type EstimateCaseDates } from "../caseStepEstimates";
import type { UscisPosted } from "../uscisPosted";
import type { SampleMonthsDoc } from "../uscisSample";
import type { ReportedSummary, StepFigure } from "../reportedSummary";

/**
 * The three kinds of figure behind the green card tab's per-step estimates, built from the readers the public pages
 * use: USCIS's posted times (getUscisPosted), our receipt sample by the month USCIS received each case
 * (getSampleMonths), and the cases people reported (getReportedSummary). Aggregates only.
 */

const row = (form: string, subtype: string, office: string, posted: number | null, label: string, officeLabel?: string) => ({
  form, subtype, office, posted, postedText: posted === null ? "See the notes below" : `${posted} Months`, requestDate: null, label, officeLabel: officeLabel ?? null,
});

const POSTED: UscisPosted = {
  published: "2026-11-03",
  postings: ["2026-10-01", "2026-11-03"],
  newest: [
    row("I-485", "131A", "FOD", 11, "Employment-based adjustment applications", "All Field Offices"),
    row("I-485", "131A", "SCD", 47.5, "Employment-based adjustment applications", "Service Center Operations (SCOPS)"),
    row("I-485", "131B", "FOD", 36.5, "Based on grant of asylum more than 1 year ago", "All Field Offices"),
    row("I-485", "131A-FAM", "ATL", 14, "Family-based adjustment applications", "Atlanta GA"),
    row("I-485", "131A-FAM", "PHI", 23, "Family-based adjustment applications", "Philadelphia PA"),
    row("I-485", "131A-FAM", "SEA", null, "Family-based adjustment applications", "Seattle WA"),
    row("I-765", "765C9", "NBC", 12, "Based on a pending I-485 adjustment application (c)(9)", "National Benefits Center"),
  ],
  series: [],
  longestGapDays: 40,
  project: "",
};

const group = (share: number, count: number) => ({ count, estimated: count, share, low: share - 0.05, high: share + 0.05 });
const form = (approved: number, counted: number) => ({
  counted,
  walked_cases: 0,
  drawn_cases: counted,
  rest_unknown: false,
  rest_share: null,
  groups: {
    approved: group(approved, Math.round(approved * counted)),
    denied: group(0, 0),
    withdrawn: group(0, 0),
    closed: group(0, 0),
    revoked: group(0, 0),
    rfe: group(0.05, 2),
    waiting: group(1 - approved - 0.05, counted),
  },
});

const SAMPLE: SampleMonthsDoc = {
  as_of: "2026-11-24",
  groups: [],
  by_month: {
    "2026-11": { "I-485": form(0.01, 40) },
    "2026-08": { "I-485": form(0.31, 120), "I-765": form(0.6, 300) },
    "2026-07": { "I-485": form(0.4, 110) },
  },
};

const step = (id: string, median: number | null, n: number): StepFigure => ({
  id, label: id, group: "i485", verified: false, n, windowDays: median === null ? null : 365, median,
  p25: median === null ? null : median - 50, p75: median === null ? null : median + 60, before: null, allTime: n, months: [],
});

const SUMMARY = { steps: [step("i485-gc", 410, 37), step("i485-ead", null, 3), step("i485-bio", 40, 90)] } as unknown as ReportedSummary;

describe("buildStepFigures", () => {
  const built = buildStepFigures({ posted: POSTED, sample: SAMPLE, summary: SUMMARY, today: "2026-11-25" });

  it("dates each I-485 by its own basis and office, and names that group", () => {
    const at = buildStepFigures({ posted: POSTED, sample: null, summary: null, today: "2026-11-25", office: { code: "PHI", name: "Philadelphia", summary: null } });
    const official = (c: EstimateCaseDates) => stepEstimates("i485", at, { i485FilingDate: "2026-07-15", ...c })[0]!;
    const asylum = official({ caseBasis: "asylum" });
    expect(asylum.value).toBe("36.5 months");
    expect(asylum.note).toContain("USCIS's posted time for I-485s based on asylum at the field offices,");
    const family = official({ caseBasis: "family", i485FieldOffice: "PHI" });
    expect(family.value).toBe("23 months");
    expect(family.note).toContain("family-based I-485s at the Philadelphia field office,");
    // No office saved: every field office's, and an employment case could sit at the service centers too.
    expect(official({ caseBasis: "family" }).value).toBe("14 to 23 months");
    expect(official({ i485FieldOffice: "PHI" })).toMatchObject({ value: "11 months" });
    expect(official({ i485FieldOffice: "NSC" }).note).toContain("employment-based I-485s at Service Center Operations (SCOPS),");
    expect(official({}).value).toBe("11 to 47.5 months");
    expect(official({}).note).toContain("at the field offices and Service Center Operations (SCOPS),");
  });

  it("reads the row USCIS posts for the case's own kind of I-485, and none where it posts none", () => {
    // USCIS's November 20 2026 posting, read by hand: asylum 36 months, refugee 31.5, employment 10.5 and 47, and a
    // family-based one at Atlanta 15.5.
    const nov = {
      ...POSTED,
      published: "2026-11-20",
      newest: [
        row("I-485", "131A", "FOD", 10.5, "Employment-based adjustment applications", "All Field Offices"),
        row("I-485", "131A", "SCD", 47, "Employment-based adjustment applications", "Service Center Operations (SCOPS)"),
        row("I-485", "131B", "FOD", 36, "Based on grant of asylum more than 1 year ago", "All Field Offices"),
        row("I-485", "131C", "FOD", 31.5, "Based on refugee admission more than 1 year ago", "All Field Offices"),
        row("I-485", "131A-FAM", "ATL", 15.5, "Family-based adjustment applications", "Atlanta GA"),
      ],
    };
    const months = (posted: UscisPosted, c: EstimateCaseDates) =>
      officialTimeFor("i485", buildStepFigures({ posted, sample: null, summary: null, today: "2026-11-25", basis: null, office: { code: "ATL", name: "Atlanta", summary: null } }), c)?.max ?? null;
    expect(months(nov, { caseBasis: "asylum" })).toBe(36);
    expect(months(nov, { caseBasis: "asylum", i485FieldOffice: "ATL" })).toBe(36);
    // A K-1's I-485 is a family-based one (Form I-485's instructions, "Family-Based Applicants").
    expect(months(nov, { caseBasis: "k1", i485FieldOffice: "ATL" })).toBe(15.5);
    // The roads with no I-485 of their own read no row at all.
    for (const caseBasis of ["tps", "daca", "n400", "o1", "opt", "i751", "h4"]) expect(months(nov, { caseBasis }), caseBasis).toBeNull();
    // With no asylum row posted, or one with a note and no figure: nothing, never another category's.
    const without = { ...nov, newest: nov.newest.filter((r) => r.subtype !== "131B") };
    expect(months(without, { caseBasis: "asylum" })).toBeNull();
    const noted = { ...nov, newest: nov.newest.map((r) => (r.subtype === "131B" ? { ...r, posted: null } : r)) };
    expect(months(noted, { caseBasis: "asylum" })).toBeNull();
  });

  it("gives an asylum case no time from an answer kept before the times came by basis", () => {
    const old = { ...buildStepFigures({ posted: POSTED, sample: null, summary: null, today: "2026-11-25" }), i485Posted: undefined };
    expect(officialTimeFor("i485", old, { caseBasis: "asylum" })).toBeNull();
    expect(officialTimeFor("i485", old, { caseBasis: "k1" })).toBeNull();
    expect(officialTimeFor("i485", old, {})).not.toBeNull();
  });

  it("takes the (c)(9) work permit's posted time", () => {
    expect(built.steps.ead.official).toEqual({ min: 12, max: 12, postedOn: "2026-11-03", where: "National Benefits Center" });
  });

  it("gives the sample's share approved by receipt month, newest first, leaving out the month still filling", () => {
    expect(built.steps.i485.measured?.asOf).toBe("2026-11-24");
    expect(built.steps.i485.measured?.months.map((m) => m.month)).toEqual(["2026-08", "2026-07"]);
    expect(built.steps.i485.measured?.months[0]).toMatchObject({ counted: 120, share: 0.31 });
    expect(built.steps.ead.measured?.months.map((m) => m.month)).toEqual(["2026-08"]);
  });

  it("carries people's reports for each step, a step with too few kept with its count", () => {
    expect(built.steps.i485.community).toEqual({ median: 410, p25: 360, p75: 470, n: 37, windowDays: 365 });
    expect(built.steps.ead.community).toEqual({ median: null, p25: null, p75: null, n: 3, windowDays: null });
  });

  it("drops USCIS's figures once its newest posting is too old to stand for now", () => {
    const stale = buildStepFigures({ posted: POSTED, sample: SAMPLE, summary: SUMMARY, today: "2027-06-01" });
    expect(stale.steps.i485.official).toBeNull();
    expect(stale.steps.ead.official).toBeNull();
  });

  it("leaves a source it couldn't read as null, never an empty figure", () => {
    const none = buildStepFigures({ posted: null, sample: null, summary: null, today: "2026-11-25" });
    expect(none.steps.i485).toEqual({ official: null, measured: null, community: null });
  });

  it("carries every petition category's posted time, across the offices USCIS posts it under, for the page to pick its own", () => {
    const posted: UscisPosted = {
      ...POSTED,
      newest: [
        row("I-130", "134A-IR", "FOD", 29.5, "U.S. citizen filing for a spouse, parent, or child under 21", "All Field Offices"),
        row("I-130", "134A-IR", "NBC", 51.5, "U.S. citizen filing for a spouse, parent, or child under 21", "National Benefits Center"),
        row("I-140", "136A-E13", "SCD", 29.5, "Multinational executive or manager (E13)", "Service Center Operations (SCOPS)"),
        row("I-140", "136A-NUR", "SCD", null, "Schedule A Nurses", "Service Center Operations (SCOPS)"),
      ],
    };
    const { petitions } = buildStepFigures({ posted, sample: null, summary: null, today: "2026-11-25" });
    expect(petitions).toEqual({
      "I-130|134A-IR": { min: 29.5, max: 51.5, postedOn: "2026-11-03", where: "field offices and the National Benefits Center" },
      "I-140|136A-E13": { min: 29.5, max: 29.5, postedOn: "2026-11-03", where: "Service Center Operations (SCOPS)" },
    });
  });

  it("holds no receipt number", () => {
    expect(JSON.stringify(built)).not.toMatch(/[A-Za-z]{3}\d{10}/);
  });
});

// The biometrics appointment on a pending I-485: people's median, its count and its day, while the case has none yet.
describe("biometricsEstimate", () => {
  const summary = { today: "2026-12-22", steps: [{ ...step("i485-bio", 34, 966), p25: 25, p75: 47, windowDays: 183 }] } as unknown as ReportedSummary;
  const figures = buildStepFigures({ posted: null, sample: null, summary, today: "2026-12-22" });

  it("dates the appointment from the I-485's receipt, with how many cases and as of when", () => {
    expect(biometricsEstimate(figures, { i485FilingDate: "2026-12-01", i485ReceiptDate: "2026-12-04" }, "2026-12-22")).toEqual({
      kind: "community",
      label: KIND_LABELS.community,
      value: "34 days",
      note: "How long the cases people reported took from the I-485's filing to the biometrics appointment: typically 25 to 47 days. From 966 cases finished in the last 6 months, as of Dec 22, 2026. At the typical pace, yours would be around Jan 7, 2027.",
    });
  });

  it("names no day once the median's has passed", () => {
    const late = biometricsEstimate(figures, { i485FilingDate: "2026-11-01" }, "2026-12-22");
    expect(late?.note).not.toContain("yours would be");
    expect(late?.note).toContain("Yours was filed 51 days ago, with no appointment saved here.");
  });

  it("says nothing without an I-485 filed, or once biometrics, the interview or a decision is in", () => {
    const filed = { i485FilingDate: "2026-12-01" };
    expect(biometricsEstimate(figures, {}, "2026-12-22")).toBeNull();
    for (const done of [{ i485BiometricsDate: "2026-12-20" }, { i485InterviewDate: "2026-12-20" }, { i485ApprovalDate: "2026-12-20" }, { i485DenialDate: "2026-12-20" }]) {
      expect(biometricsEstimate(figures, { ...filed, ...done }, "2026-12-22")).toBeNull();
    }
  });

  it("says nothing under the floor, or from an answer kept before the figure came", () => {
    const few = buildStepFigures({ posted: null, sample: null, summary: { today: "2026-12-22", steps: [step("i485-bio", null, 3)] } as unknown as ReportedSummary, today: "2026-12-22" });
    expect(biometricsEstimate(few, { i485FilingDate: "2026-12-01" }, "2026-12-22")).toBeNull();
    expect(biometricsEstimate({ ...figures, biometrics: undefined }, { i485FilingDate: "2026-12-01" }, "2026-12-22")).toBeNull();
  });
});

describe("people's reports for an N-400, an I-751 and a K-1", () => {
  it("sit beside the step and never move its window", () => {
    const stat = { id: "i751", n: 29, median: 500, p25: 400, p75: 600, windowDays: 365, asOf: "2026-12-29" };
    const figures = buildStepFigures({ posted: null, sample: null, summary: null, today: "2026-12-29", ownReports: { steps: [], side: [stat] } as never });
    const c = { caseBasis: "i751", i751FilingDate: "2026-01-05" } as never;
    expect(figures.steps.i751.reports?.median).toBe(500);
    expect(ownStepFigures("i751", figures, c, false).map((f) => f.kind)).toEqual(["community"]);
    expect(bestWindow("i751", figures, c, "2026-12-29")).toBeNull();
  });
});
