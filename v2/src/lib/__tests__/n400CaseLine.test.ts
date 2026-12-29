import { describe, expect, it } from "vitest";

import { roadStepLines, roadStepWindow, roadWindowWords } from "@/lib/caseRoadView";
import { bestWindow, type EstimateCaseDates, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import { buildStepFigures } from "@/lib/caseStepFigures";
import { n400CountsOf } from "@/lib/n400Counts";
import { estimateN400Line, yearSpeed, type CountryMonth } from "@/lib/n400Line";
import { countryMonths, countsFor, officeQuarters } from "@/lib/n400Offices";
import { halfRange } from "@/lib/n400Words";
import { laneWhen } from "@/lib/greenCard/laneWhen";
import { boundEnd, boundStart, monthYear, shiftMonth } from "@convex/lib/months";
import { roadDecisionLine, roadDecisionWindow } from "@convex/lib/digestRoads";

const MONTHS = 26;
/** 1,000 filed and decided a month; everything filed ten months back or more is decided, nothing since. */
const COUNTRY: CountryMonth[] = Array.from({ length: MONTHS }, (_, i) => ({
  month: shiftMonth("2024-10", i), received: 1_000, decided: 1_000, done: i < MONTHS - 10 ? 1 : 0,
}));
const ENDS = ["2024-12-31", "2025-03-31", "2025-06-30", "2025-09-30", "2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"];
const rows = (code: string, pending: number, last: number) =>
  ENDS.map((end, i) => ({ quarter_end: end, code, civ_received: 300, civ_approved: i === ENDS.length - 1 ? last : 300, civ_denied: 0, civ_pending: pending }));
/** Chicago slows in its newest quarter, so the speeds differ; Atlanta has far more waiting. */
const ALL = [...rows("CHI", 1_000, 150), ...rows("ATL", 2_500, 300)];
const COUNTS = n400CountsOf(COUNTRY, ALL)!;
const FILED = "2026-07-16";
const TODAY = "2026-12-29";
const OFFICE = { code: "CHI", name: "Chicago" };
const CASE: EstimateCaseDates = { caseBasis: "n400", n400FilingDate: FILED, i485FieldOffice: "CHI" };

const posted = {
  published: "2026-12-09",
  newest: [{ form: "N-400", office: "CHI", label: "Application for Naturalization", subtype: "160A", posted: 15, officeLabel: "Chicago" }],
} as never;

const figures = (n400Line: StepFiguresPayload["n400Line"]): StepFiguresPayload =>
  buildStepFigures({ posted, sample: null, summary: null, today: TODAY, basis: null, office: { ...OFFICE, summary: null }, n400Line });

const WITH = figures({ office: "CHI", name: "Chicago", counts: countsFor(COUNTS, "CHI") });

describe("a saved N-400 is dated as its office's public page dates it", () => {
  const line = estimateN400Line(officeQuarters(COUNTS, "CHI"), countryMonths(COUNTS.country), FILED)!;
  const range = halfRange(line)!;

  it("says the month alone under a road on the home", () => {
    const facts = { estimate: { step: null }, figures: WITH, courtOpen: false, premiumKept: true, household: false };
    const month = monthYear(yearSpeed(line)!.half!);
    expect(laneWhen(CASE as Record<string, unknown>, facts, TODAY, (d) => d)?.text).toBe(`Likely decided around ${month}, at your office's speed of the last 12 months.`);
  });

  it("runs from the soonest speed's half month to the latest's", () => {
    expect(range.to).not.toBeNull();
    const w = bestWindow("n400", WITH, CASE)!;
    expect(w).toMatchObject({ basis: "office-line", byMonth: true, from: boundStart(range.from) });
    expect(boundEnd(range.to!) > w.to && w.to.startsWith(range.to!)).toBe(true);
    expect(w.likely!.startsWith(yearSpeed(line)!.half!)).toBe(true);
  });

  it("never reads another office's figures", () => {
    const moved = { ...CASE, i485FieldOffice: "ATL" };
    expect(bestWindow("n400", WITH, moved)?.basis ?? "none").not.toBe("office-line");
    const atlanta = figures({ office: "ATL", name: "Atlanta", counts: countsFor(COUNTS, "ATL") });
    expect(bestWindow("n400", atlanta, moved)!.to > bestWindow("n400", WITH, CASE)!.to).toBe(true);
  });

  it("keeps the office's line where the slowest speed reaches no half within ten years, and says or later", () => {
    // Next to nothing decided in the newest quarter: its speed names no month, the last year's does.
    const slowed = n400CountsOf(COUNTRY, rows("CHI", 1_000, 1))!;
    const range = halfRange(estimateN400Line(officeQuarters(slowed, "CHI"), countryMonths(slowed.country), FILED)!)!;
    expect(range.to).toBeNull();
    const f = figures({ office: "CHI", name: "Chicago", counts: slowed });
    const w = roadStepWindow(f, CASE, "n400Biometrics", TODAY) ?? roadStepWindow(f, CASE, "n400Interview", TODAY);
    expect(w).toMatchObject({ basis: "office-line", openEnd: true, from: boundStart(range.from) });
    expect(w!.to.startsWith(range.latest)).toBe(true);
    expect(roadWindowWords(w!, (d) => d, TODAY)).toMatch(/^\w+ \d{4} to \w+ \d{4} or later$/);
  });

  it("falls back to USCIS's posted time without the counts or with an interview saved", () => {
    const basisOf = (f: StepFiguresPayload, c: EstimateCaseDates) => bestWindow("n400", f, c)?.basis;
    expect(basisOf(figures(null), CASE)).toBe("posted");
    expect(basisOf(WITH, { ...CASE, n400InterviewDate: "2026-12-01" })).toBe("posted");
    expect(bestWindow("n400", WITH, { ...CASE, n400ApprovalDate: "2026-12-01" })).toBeNull();
    expect(bestWindow("n400", WITH, { ...CASE, n400FilingDate: null })).toBeNull();
    // Filed before the counted months: the page says nearly everyone has a decision, so no months are named.
    expect(basisOf(WITH, { ...CASE, n400FilingDate: "2024-01-10" })).toBe("posted");
  });

  it("says one thing on the page and in the Monday email", () => {
    // The email reads its own office's rows alone; the page is sent that office's slice of every office's.
    const emailed = figures({ office: "CHI", name: "Chicago", counts: n400CountsOf(COUNTRY, rows("CHI", 1_000, 150))! });
    const c = { _id: "c", caseStatus: "i140", caseBasis: "n400", n400FilingDate: FILED, i485FieldOffice: "CHI" };
    const day = (d: string) => d;
    const onPage = roadStepLines(WITH, CASE, day, TODAY).n400Interview ?? roadStepLines(WITH, CASE, day, TODAY).n400Biometrics;
    expect(onPage).toBeTruthy();
    const step = roadStepLines(WITH, CASE, day, TODAY).n400Interview ? "n400Interview" : "n400Biometrics";
    expect(roadDecisionLine(emailed, { step, case: c as never }, TODAY)).toBe(onPage);
    expect(roadDecisionWindow(emailed, { step, case: c as never }, TODAY)).toMatchObject({ basis: "office-line", from: roadStepWindow(WITH, CASE, step, TODAY)!.from });
  });
});
