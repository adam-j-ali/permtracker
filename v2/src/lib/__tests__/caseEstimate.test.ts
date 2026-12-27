import { describe, expect, it } from "vitest";
import { expectedStage, PERM_PASSED_AHEAD, permExpected } from "@convex/lib/expectedStage";

import { MAX_BAND_DAYS, type RangeCoverage } from "@/lib/perm";
import { buildCaseEstimate, holidayLine } from "../caseEstimate";
import type { EstimatorData } from "../db/estimate";
import { passedRangeText } from "../rangeCoverage";
import { daysBetween } from "../time";
import { TEST_RFI_CLOCK as clock } from "../../../test-utils/rfi-clock";

/**
 * The per-case estimate: the composite that finally answers "when could MY
 * case be decided" on the case-status page.
 *
 * The pieces are all tested elsewhere (queueEstimate's models, queueForecast's
 * stage placement); what this file pins is the COMPOSITION - which piece wins
 * for which case, and above all where it refuses. A wrong refusal is invisible
 * on the page (the block simply doesn't render) and a wrong answer looks
 * exactly like a right one, which is why every branch gets a test.
 */

const TODAY = "2026-08-28";

const ESTIMATOR: EstimatorData = {
  frontier: {
    analystQueueMonth: "2025-09",
    officialAvgDays: 372,
    asOf: "2026-08-20",
  },
  cohorts: [
    {
      cohortMonth: "2024-06",
      decided: 8200,
      totalReceived: 8400,
      p25: 410,
      p50: 455,
      p75: 505,
      p90: 540,
    },
  ],
  frontierAdvance: { rate: 1.8, slowest: 1.05, fastest: 2.0 },
  frontierHistory: [],
  disclosure: null,
} as unknown as EstimatorData;

describe("buildCaseEstimate", () => {
  it("returns null for a decided case: there is nothing left to estimate", () => {
    expect(
      buildCaseEstimate({
        filingDate: "2024-06-15",
        status: "CERTIFIED",
        isFinal: true,
        estimator: ESTIMATOR,
        today: TODAY,
      }),
    ).toBeNull();
  });

  it("returns null without a filing date or estimator data", () => {
    expect(
      buildCaseEstimate({
        filingDate: null,
        status: "ANALYST REVIEW",
        isFinal: false,
        estimator: ESTIMATOR,
        today: TODAY,
      }),
    ).toBeNull();
    expect(
      buildCaseEstimate({
        filingDate: "2025-06-15",
        status: "ANALYST REVIEW",
        isFinal: false,
        estimator: null,
        today: TODAY,
      }),
    ).toBeNull();
  });

  it("keeps every range within 60 days when the pace model is missing, at every stage and for a case behind the queue", () => {
    const width = (e: ReturnType<typeof buildCaseEstimate>) =>
      e?.kind === "date" && e.earliestDate && e.latestDate ? daysBetween(e.earliestDate, e.latestDate) : null;
    const at = (filingDate: string, status: string, more = {}) => buildCaseEstimate({ filingDate, status, isFinal: false, estimator: ESTIMATOR, today: TODAY, ...more });
    // Filed the month before today: the frontier's fastest and slowest advance put the ends about nine months apart.
    for (const status of ["ANALYST REVIEW", "RFI ISSUED", "ON HOLD"]) {
      const e = at("2026-07-20", status);
      if (e?.kind !== "date") throw new Error(`no date at ${status}`);
      expect(e.modelId).not.toBe("decision-pace");
      expect(width(e)).toBe(60);
      expect(e.earliestDate! <= e.estimatedDate && e.estimatedDate <= e.latestDate!).toBe(true);
    }
    const stragglers = { dailyRate: 0.01, medianDays: 45, windowDays: 28, decided: 300, pool: 1000 };
    expect(width(at("2025-07-20", "ANALYST REVIEW", { stragglers }))).toBe(MAX_BAND_DAYS - 1); // tomorrow to the 60th day
  });

  it("gives an analyst-review case the cohort estimate at the median, unshifted", () => {
    const e = buildCaseEstimate({
      filingDate: "2025-12-15",
      status: "ANALYST REVIEW",
      isFinal: false,
      estimator: ESTIMATOR,
      today: TODAY,
    });
    expect(e).not.toBeNull();
    if (e?.kind !== "date") throw new Error("expected a dated estimate");
    expect(e.stage?.percentile).toBe(50);
    // Median placement multiplies by 1.0: the date is the model's own.
    expect(e.estimatedDate).toBe(e.modelDate);
  });

  it("shifts an RFI case to its cohort's p90, later than the median read", () => {
    const median = buildCaseEstimate({
      filingDate: "2025-12-15",
      status: "ANALYST REVIEW",
      isFinal: false,
      estimator: ESTIMATOR,
      today: TODAY,
    });
    const rfi = buildCaseEstimate({
      filingDate: "2025-12-15",
      status: "RFI ISSUED",
      isFinal: false,
      estimator: ESTIMATOR,
      today: TODAY,
    });
    if (median?.kind !== "date" || rfi?.kind !== "date") {
      throw new Error("expected dated estimates");
    }
    expect(rfi.stage?.percentile).toBe(90);
    expect(rfi.totalDays).toBeGreaterThan(median.totalDays);
    // p90 factor is 1.03 (the estimator's cohort shape): a shift measured in days, not a rewrite.
    expect(rfi.totalDays - median.totalDays).toBeLessThan(median.totalDays * 0.05);
  });

  it("refuses a date for an appeal, with the measured age instead", () => {
    const e = buildCaseEstimate({
      filingDate: "2024-01-15",
      status: "BALCA APPEALS",
      isFinal: false,
      estimator: ESTIMATOR,
      today: TODAY,
    });
    expect(e).not.toBeNull();
    if (e?.kind !== "no-date") throw new Error("expected a refusal with context");
    // A measured stage, so the number is the POPULATION mean and the panel is
    // allowed to call it an average.
    expect(e.age.of).toBe("stage");
    expect(e.age.days).toBeGreaterThan(600);
    expect(e.note.toLowerCase()).toContain("appeal");
  });

  it("keeps the cohort estimate for an unmeasured status, flagged as unadjusted", () => {
    const e = buildCaseEstimate({
      filingDate: "2025-12-15",
      status: "SOME STATUS DOL INVENTED ON TUESDAY",
      isFinal: false,
      estimator: ESTIMATOR,
      today: TODAY,
    });
    if (e?.kind !== "date") throw new Error("expected a dated estimate");
    expect(e.stage).toBeNull();
    expect(e.caveats.join(" ").toLowerCase()).toContain("hasn't been measured");
  });
});

describe("a filing month the frontier has already passed", () => {
  it("refuses a date and says the case is out of filing order", () => {
    // Filed Nov 2024 against a Sep 2025 frontier: every filing-anchored model
    // has elapsed, so the calculator withholds them all. The honest output is
    // the overdue explanation with the measured age - never a past-dated
    // window, which is what this case rendered before the rule existed.
    const e = buildCaseEstimate({
      filingDate: "2024-11-05",
      status: "ANALYST REVIEW",
      isFinal: false,
      estimator: ESTIMATOR,
      today: TODAY,
    });
    expect(e).not.toBeNull();
    if (e?.kind !== "no-date") throw new Error("expected the overdue refusal");
    expect(e.note.toLowerCase()).toContain("passed this filing month");
    // THE DISTINCTION THIS FILE EXISTS TO HOLD. The overdue branch has no
    // measured stage to average, so the number is this case's own wait. The
    // panel called it "a measured average" for both shapes until 2026-09-10,
    // and it read as true because both land in the same range.
    expect(e.age.of).toBe("this-case");
    expect(e.age.days).toBeGreaterThan(600);
  });
});

describe("a case still in line behind DOL's queue, with the straggler rate", () => {
  const STRAGGLERS = {
    asOf: TODAY, frontierMonth: "2025-09", windowDays: 14, pending: 1242, pool: 4408,
    decided: 2952, dailyRate: 0.088, medianDays: 8,
  };
  const PASSED = { judged: 9265, inside: 8283, cases: 5012 };
  const COVERAGE = { insideShare: 0.3, judged: 8000, within7Share: 0.8, through: TODAY, passed: PASSED };

  it("dates it from how fast DOL is deciding that group, not from the filing month", () => {
    const e = buildCaseEstimate({
      filingDate: "2024-11-05",
      status: "ANALYST REVIEW",
      isFinal: false,
      estimator: ESTIMATOR,
      stragglers: STRAGGLERS,
      rangeCoverage: COVERAGE,
      today: TODAY,
    });
    if (e?.kind !== "date") throw new Error("expected a dated estimate");
    expect(e.modelId).toBe("stragglers");
    expect(e.estimatedDate).toBe("2026-09-05"); // today + the median, 8 days
    expect(e.earliestDate).toBe("2026-08-29");
    expect(e.latestDate).toBe("2026-10-27"); // the 60th day from today
    expect(e.held).toEqual(PASSED);
    expect(e.caveats[0]).toBe(passedRangeText(PASSED));
    expect(e.basis).toContain("2,952 of the 4,408");
    expect(expectedStage(permExpected(e), TODAY)).toBe("late"); // DOL's queue has passed it
    expect(e.estimatedDate > TODAY).toBe(true);
  });

  it("claims a share only once it's checked, for a case known to be in review, and gives a date past the range none", () => {
    const at = (rangeCoverage: RangeCoverage | null, more: Partial<Parameters<typeof buildCaseEstimate>[0]> = {}) => {
      const e = buildCaseEstimate({ filingDate: "2024-11-05", status: "ANALYST REVIEW", isFinal: false, estimator: ESTIMATOR, stragglers: STRAGGLERS, rangeCoverage, today: TODAY, ...more });
      if (e?.kind !== "date") throw new Error("expected a dated estimate");
      return e;
    };
    for (const e of [at(null), at({ ...COVERAGE, passed: undefined }), at(COVERAGE, { filingDate: "2025-08-25", status: null })]) {
      expect([e.earliestDate, e.latestDate, e.held]).toEqual(["2026-08-29", "2026-10-27", undefined]);
      expect(e.caveats).toHaveLength(1);
    }
    const slow = at(COVERAGE, { stragglers: { ...STRAGGLERS, medianDays: MAX_BAND_DAYS + 1 } });
    expect([slow.earliestDate, slow.latestDate, slow.held]).toEqual([null, null, undefined]);
    expect(expectedStage(permExpected(slow), TODAY)).toBe("late");
  });

  it("prefers the rate to DOL's published average, even while that average still names a future day", () => {
    // Filed Aug 25 2025 against a Sep 2025 frontier: filed + 372 days is
    // Sep 1 2026, after TODAY, so the average would still answer. Backtested
    // Oct 7 2026, that average ran typically 29 days late for exactly these
    // cases and the measured rate about 6.
    const e = buildCaseEstimate({
      filingDate: "2025-08-25",
      status: "ANALYST REVIEW",
      isFinal: false,
      estimator: ESTIMATOR,
      stragglers: STRAGGLERS,
      today: TODAY,
    });
    if (e?.kind !== "date") throw new Error("expected a dated estimate");
    expect(e.modelId).toBe("stragglers");
    expect(e.estimatedDate).toBe("2026-09-05");
  });

  it("calls a case with no DOL status late too, once DOL's queue has passed its day", () => {
    const stage = (casesAhead: number) => {
      const e = buildCaseEstimate({ filingDate: "2025-08-25", status: null, isFinal: false, estimator: ESTIMATOR, stragglers: STRAGGLERS, casesAhead, today: TODAY });
      if (e?.kind !== "date") throw new Error("expected a dated estimate");
      return expectedStage(permExpected(e), TODAY);
    };
    expect(stage(1006)).toBe("late");
    expect(stage(PERM_PASSED_AHEAD + 1)).toBeNull();
  });

  it("gives a case with no DOL status the day its public page gives, while DOL's average still names one ahead", () => {
    const at = (filingDate: string, status: string | null) =>
      buildCaseEstimate({ filingDate, status, isFinal: false, estimator: ESTIMATOR, stragglers: STRAGGLERS, today: TODAY });
    const [saved, known] = [at("2025-08-25", null), at("2025-08-25", "ANALYST REVIEW")];
    if (saved?.kind !== "date" || known?.kind !== "date") throw new Error("expected two dated estimates");
    expect([saved.estimatedDate, saved.earliestDate, saved.latestDate]).toEqual([known.estimatedDate, known.earliestDate, known.latestDate]);
    // It says what it can't see, and never that the case is in review.
    expect(known.basis).toContain("this case is still in analyst review");
    expect(saved.basis).toContain("This date is for a case still in analyst review.");
    expect(saved.caveats).toEqual([expect.stringContaining("Without DOL's status")]);
    // Filed Nov 2024, the average's day is long gone: most of that month's cases left are at a hold or an RFI.
    expect(at("2024-11-05", null)?.kind).toBe("no-date");
    expect(at("2024-11-05", "ANALYST REVIEW")?.kind).toBe("date");
  });

  it("keeps the refusal for a case out of line (an RFI, a hold): the rate is about the line", () => {
    const e = buildCaseEstimate({
      filingDate: "2024-11-05",
      status: "RFI ISSUED",
      isFinal: false,
      estimator: ESTIMATOR,
      stragglers: STRAGGLERS,
      today: TODAY,
    });
    expect(e?.kind === "date" && e.modelId === "stragglers").toBe(false);
  });

  it("keeps the refusal when there is no usable rate", () => {
    const e = buildCaseEstimate({
      filingDate: "2024-11-05",
      status: "ANALYST REVIEW",
      isFinal: false,
      estimator: ESTIMATOR,
      stragglers: null,
      today: TODAY,
    });
    expect(e?.kind).toBe("no-date");
  });
});

describe("statuses where a decision already exists", () => {
  it("refuses to estimate a case at DETERMINATION ISSUED", () => {
    // The decision has been made; only the published outcome lags. An
    // estimate for an event that already happened is checkably wrong.
    expect(
      buildCaseEstimate({
        filingDate: "2026-05-05",
        status: "Determination Issued",
        isFinal: false,
        estimator: ESTIMATOR,
        today: TODAY,
      }),
    ).toBeNull();
  });
});

describe("an RFI case is dated from its own RFI day (Oct 8 2026)", () => {
  const base = {
    filingDate: "2025-10-15",
    status: "RFI ISSUED",
    isFinal: false,
    estimator: ESTIMATOR,
    today: "2026-10-08",
  };

  it("names the RFI clock, the day and the range", () => {
    const e = buildCaseEstimate({ ...base, rfi: { enteredOn: "2026-10-01", clock } });
    expect(e?.kind).toBe("date");
    if (e?.kind !== "date") return;
    expect(e.modelId).toBe("rfi-clock");
    expect([e.earliestDate, e.estimatedDate, e.latestDate]).toEqual(["2026-11-03", "2026-11-05", "2026-11-15"]);
    expect(e.basis).toContain("October 1, 2026");
    expect(e.caveats.join(" ")).toContain("an immigration attorney's estimate");
  });

  it("says the day is the case's own when it was read off the case, and points at no DOL status", () => {
    const e = buildCaseEstimate({ ...base, rfi: { enteredOn: "2026-10-01", from: "case", clock } });
    if (e?.kind !== "date") throw new Error("expected a dated estimate");
    expect(e.basis).toMatch(/^The request for information saved on this case came on October 1, 2026,/);
    expect(`${e.basis} ${e.caveats.join(" ")}`).not.toMatch(/Our check saw|status above/);
  });

  it("says an RFI past its window can't be dated, instead of guessing", () => {
    const e = buildCaseEstimate({ ...base, today: "2026-10-20", rfi: { enteredOn: "2026-08-28", clock } });
    expect(e?.kind).toBe("no-date");
  });

  it("falls to what it did before when the RFI day isn't known", () => {
    const withUnknown = buildCaseEstimate({ ...base, rfi: { enteredOn: null, clock } });
    const without = buildCaseEstimate(base);
    expect(withUnknown).toEqual(without);
  });

  it("leaves a case in analyst review alone", () => {
    const e = buildCaseEstimate({ ...base, status: "ANALYST REVIEW", rfi: { enteredOn: "2026-10-01", clock } });
    expect(e?.kind === "date" && e.modelId).not.toBe("rfi-clock");
  });
});

/**
 * The holidays inside the date. The pace holds the window's holidays, and late December's slowdown is added where
 * a wait crosses it (decisionPace.ts, LATE_DECEMBER); the estimate knows how many days that adds. The page says so
 * in one line, because "does it count the holidays?" is the first thing people ask about the date.
 */
describe("the holidays inside an estimate", () => {
  const PACE = {
    pace: 544, fast: 650, slow: 450, weekdayMean: 760, weekendMean: 5, weekdaysUsed: 20, daysUsed: 28,
  };
  const inLine = {
    status: "ANALYST REVIEW",
    isFinal: false,
    estimator: { ...ESTIMATOR, frontier: { analystQueueMonth: "2025-07", officialAvgDays: 372, asOf: "2026-10-28" } } as unknown as EstimatorData,
    decisionPace: PACE,
    sweepAgeDays: 0,
  };

  it("carries the days late December adds when the wait crosses it", () => {
    const est = buildCaseEstimate({ ...inLine, filingDate: "2025-11-10", casesAhead: 36_061, today: "2026-11-03" });
    if (est?.kind !== "date") throw new Error("expected a date");
    expect(est.modelId).toBe("decision-pace");
    // 9 weekdays from Dec 21 to 31 at a third less: 9 x 0.33 x 544 = 1,616 cases, 3 calendar days.
    expect(est.holidayDays).toBe(3);
    expect(est.opens).toBe(est.earliestDate); // tested near its day, so it can be said to be near
    expect(holidayLine(est)).toBe(
      "It allows 3 days for late December, when DOL decides about a third fewer cases each working day.",
    );
  });

  it("says nothing for a wait that doesn't reach late December", () => {
    const est = buildCaseEstimate({
      ...inLine,
      estimator: { ...ESTIMATOR, frontier: { analystQueueMonth: "2025-11", officialAvgDays: 372, asOf: "2027-02-24" } } as unknown as EstimatorData,
      filingDate: "2026-03-10",
      casesAhead: 7_600,
      today: "2027-03-01",
    });
    if (est?.kind !== "date") throw new Error("expected a date");
    expect(est.modelId).toBe("decision-pace");
    expect(est.holidayDays ?? 0).toBe(0);
    expect(holidayLine(est)).toBeNull();
  });

  it("says nothing for a date another model produced, and one day reads as one day", () => {
    const other = buildCaseEstimate({
      filingDate: "2026-01-15", status: "ANALYST REVIEW", isFinal: false, estimator: ESTIMATOR, today: TODAY,
    });
    if (other?.kind !== "date") throw new Error("expected a date");
    expect(other.modelId).not.toBe("decision-pace");
    expect(other.opens).toBeUndefined(); // nor is a filing month's date
    expect(holidayLine(other)).toBeNull();
    expect(holidayLine({ ...other, holidayDays: 1 })).toBe(
      "It allows 1 day for late December, when DOL decides about a third fewer cases each working day.",
    );
  });
});
