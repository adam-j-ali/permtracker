import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { CaseEstimate as Estimate } from "@/lib/caseEstimate";
import { CaseEstimate, CaseEstimatePanel, pastTrack } from "../CaseEstimate";

/**
 * The refusal panel must not describe one case's wait as a population average.
 *
 * `buildCaseEstimate` returns `kind: "no-date"` from two places, and they mean
 * different things:
 *
 *   - a MEASURED stage (BALCA appeals, a hold, an RFI) carries the population
 *     mean for that stage, 170 to 714 days, from `queueForecast`;
 *   - the OVERDUE branch has no measured stage, so it carries `today - this
 *     case's filing date`.
 *
 * The panel rendered one sentence for both - "Cases at this stage have been
 * pending a measured average of N days" - so every overdue case saw its own
 * waiting time presented as an average of other people's. It read as true
 * because both numbers land in the same range, on a panel whose heading is
 * "No date can honestly be put on this case".
 *
 * These assertions are on the RENDERED SENTENCE, not the field, because the
 * field was never wrong - the claim made about it was.
 */
const ESTIMATOR = {
  frontier: { analystQueueMonth: "2025-11", officialAvgDays: 336, asOf: "2026-08-31" },
  cohorts: [],
} as never;

const TODAY = "2026-09-10";

describe("CaseEstimate refusal panel", () => {
  it("calls a measured stage figure an average, because it is one", () => {
    render(
      <CaseEstimate
        caseNumber="A-11111-11111"
        filingDate="2024-01-15"
        status="BALCA APPEALS"
        isFinal={false}
        estimator={ESTIMATOR}
        today={TODAY}
      />,
    );
    const body = document.body.textContent ?? "";
    expect(body).toMatch(/Cases at this stage have been pending a measured average of/);
    expect(body).not.toMatch(/This case has been pending/);
  });

  it("does NOT call an overdue case's own wait an average", () => {
    render(
      <CaseEstimate
        caseNumber="A-22222-22222"
        filingDate="2025-01-15"
        status={null}
        isFinal={false}
        estimator={ESTIMATOR}
        today={TODAY}
      />,
    );
    const body = document.body.textContent ?? "";
    expect(body).toMatch(/No date can honestly be put on this case/);
    // The regression, stated as the assertion: this number is one case's wait.
    expect(body).not.toMatch(/measured average/);
    expect(body).toMatch(/This case has been pending/);
  });
});

describe("what happens next", () => {
  it("tells an RFI case it rejoins the queue, which is the useful part", () => {
    render(
      <CaseEstimate
        caseNumber="A-33333-33333"
        filingDate="2025-01-15"
        status={null}
        isFinal={false}
        estimator={ESTIMATOR}
        today={TODAY}
        stageExit={{ to: "ANALYST REVIEW", share: 327 / 359, observed: 359 }}
      />,
    );
    const body = document.body.textContent ?? "";
    expect(body).toMatch(/91% of the 359 cases/);
    expect(body).toMatch(/back into DOL's line/);
    // And it must not imply we know the timing, which we do not: 422 RFI
    // entries watched, 3 exits seen.
    expect(body).toMatch(/can't measure how long that takes yet/);
  });

  it("says nothing at all when the exits are not measurable", () => {
    render(
      <CaseEstimate
        caseNumber="A-44444-44444"
        filingDate="2025-01-15"
        status={null}
        isFinal={false}
        estimator={ESTIMATOR}
        today={TODAY}
      />,
    );
    expect(document.body.textContent ?? "").not.toMatch(/What usually happens next/);
  });
});


/**
 * "Does the date count the holidays?" is answered on the page, in the sentence people read, and only when the
 * wait holds some. Asserted on the rendered text so a glued word ("promise.It allows") fails too.
 */
describe("CaseEstimate says what the holidays add", () => {
  const PACE = {
    pace: 544, fast: 650, slow: 450, weekdayMean: 760, weekendMean: 5, weekdaysUsed: 20, daysUsed: 28,
  };
  const frontier = (month: string, asOf: string) =>
    ({ frontier: { analystQueueMonth: month, officialAvgDays: 372, asOf }, cohorts: [] }) as never;

  it("prints the count when the wait crosses November and December", () => {
    render(
      <CaseEstimate
        caseNumber="A-33333-33333"
        filingDate="2025-11-10"
        status="ANALYST REVIEW"
        isFinal={false}
        estimator={frontier("2025-07", "2026-10-28")}
        casesAhead={36_061}
        decisionPace={PACE}
        sweepAgeDays={0}
        today="2026-11-03"
      />,
    );
    const body = (document.body.textContent ?? "").replace(/\s+/g, " ");
    expect(body).toMatch(/It isn't a promise\. It allows \d+ days? for late December, when DOL decides about a third fewer cases each working day\./);
  });

  it("prints nothing about holidays when the wait holds none", () => {
    render(
      <CaseEstimate
        caseNumber="A-44444-44444"
        filingDate="2026-03-10"
        status="ANALYST REVIEW"
        isFinal={false}
        estimator={frontier("2025-11", "2027-02-24")}
        casesAhead={7_600}
        decisionPace={PACE}
        sweepAgeDays={0}
        today="2027-03-01"
      />,
    );
    const body = (document.body.textContent ?? "").replace(/\s+/g, " ");
    expect(body).toMatch(/It isn't a promise\./);
    expect(body).not.toMatch(/for late December/);
  });
});

describe("what the check on past estimates covers", () => {
  const track = { from: "2026-12-01", to: "2026-12-21" };
  it("doesn't cover a date further ahead than the days it looked at", () => {
    expect(pastTrack("2027-01-10", track)).toBe(false);
    expect(pastTrack("2027-01-11", track)).toBe(true);
    expect(pastTrack("2027-06-01", track)).toBe(true);
  });

  it("is quoted only under a date from the method it tested", () => {
    const dated = (modelId: "decision-pace" | "stragglers" | "rfi-clock"): Estimate => ({
      kind: "date", modelId, estimatedDate: "2027-01-05", modelDate: "2027-01-05", earliestDate: null, latestDate: null,
      totalDays: 260, modelLabel: "", basis: "", source: "", stage: null, caveats: [],
    });
    const quoted = (modelId: Parameters<typeof dated>[0]) =>
      render(<CaseEstimatePanel est={dated(modelId)} track={{ ...track, within7Share: 0.83, decided: 10_047 }} />).container.textContent!.includes("83%");
    expect(quoted("decision-pace")).toBe(true);
    expect(quoted("stragglers")).toBe(false);
    expect(quoted("rfi-clock")).toBe(false);
  });
});
