import { describe, expect, it } from "vitest";

import { askLine, decidingLine, filedRecord, monthLines, NO_MONTH_FORECAST, pastUsualLine, waitMonth, type FiledMonthsDoc } from "./filedMonths";
import type { SampleMonthsDoc } from "./uscisSample";

const spread = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`2025-${String(i + 1).padStart(2, "0")}`, [i === 0 ? 110 : 100, 1]])) as Record<string, [number, number]>;
const DOC: FiledMonthsDoc = {
  as_of: "2026-12-24",
  to: "2026-12-19",
  recent_days: 28,
  forms: {
    "I-130": { recent: spread },
    "I-129F": { months: [["2026-01", 2_476, 431, 12, 21, 2_012], ["2025-12", 2_824, 1_794, 125, 70, 835], ["2022-10", 99, 90, 0, 0, 9], ["2022-09", 4, 4, 0, 0, 0]], recent: { "2025-12": [426, 76], "2026-01": [311, 14], "2025-11": [205, 46], "2025-10": [119, 56] }, dated_within: 2, waits: [["2026-12", 1_269, 363]] },
  },
};
const group = (share: number, n: number) => ({ count: share * n, estimated: share * n, share, low: share, high: share });
const figure = (drawn: number) => ({
  counted: 1_000, walked_cases: 1_000 - drawn, drawn_cases: drawn, rest_unknown: false, rest_share: null,
  groups: { approved: group(0.3, 1_000), denied: group(0.02, 1_000), withdrawn: group(0.01, 1_000), closed: group(0, 1_000), revoked: group(0, 1_000), rfe: group(0.01, 1_000), waiting: group(0.66, 1_000) },
});
const SAMPLE = { as_of: "2026-12-24", groups: [], by_month: { "2025-01": { _whole: 1, _walked_share: 1, "I-130": figure(0) }, "2023-01": { _whole: 0, _walked_share: 0, "I-130": figure(1_000) } } } as unknown as SampleMonthsDoc;

describe("what became of a filing month", () => {
  const k1 = filedRecord(DOC, null, "I-129F")!;
  const i130 = filedRecord(DOC, SAMPLE, "I-130")!;

  it("counts where its cases stand and what became of them lately", () => {
    expect(monthLines(k1, k1.months[1]!)).toEqual([
      "We checked 2,824 I-129Fs filed in December 2025. As of December 24, 2026, 1,794 (64%) were approved, 195 (6.9%) ended another way (denied, withdrawn or closed) and 835 (30%) were still open.",
      "In the 4 weeks to December 19, 2026, 426 of them were approved and 76 ended another way.",
    ]);
  });

  it("gives a sampled I-130 month its shares with their range, never the draw's counts", () => {
    expect(monthLines(i130, i130.months[0]!)[0]).toContain("300 (30%) were approved");
    const drawn = monthLines(i130, i130.months[1]!);
    expect(drawn[0]).toBe("We checked 1,000 I-130s filed in January 2023. As of December 24, 2026, 30% were approved, 3.0% ended another way (denied, withdrawn or closed) and 67% were still open. That month was sampled, so the approved share has a 95% range of 27% to 33%.");
    expect(drawn[1]).toBe("None of them were decided in the 4 weeks to December 19, 2026.");
  });

  it("leaves out a month with too few checked, and any other form", () => {
    expect(k1.months.map((m) => m.month)).toEqual(["2026-01", "2025-12", "2022-10"]);
    expect(filedRecord(DOC, SAMPLE, "I-485")).toBeNull();
    expect(filedRecord(null, SAMPLE, "I-130")).toBeNull();
  });

  it("names the months being decided, or says no single one is", () => {
    expect(decidingLine(k1)).toBe("In the 4 weeks to December 19, 2026, USCIS approved 1,061 of the I-129Fs we check. The most were filed in December 2025 (40%), January 2026 (29%) and November 2025 (19%). Each share is give or take up to 3 points.");
    expect(decidingLine(i130)).toBe("No single month is being decided. In the 4 weeks to December 19, 2026, the 1,010 I-130s we saw approved came from 10 filing months, and the largest, January 2025, was 11% of them, give or take 2.1 points.");
  });

  it("speaks to someone past USCIS's median only once the whole month is", () => {
    const usual = { cases: "I-129Fs", months: 10.1, words: "10.1 months", when: "Jul to Sep 2026" };
    expect(pastUsualLine(usual, "2026-02", "2026-12-24")).toBeNull();
    expect(pastUsualLine(usual, "2026-01", "2026-12-24")).toBe("Half of the I-129Fs USCIS decided in Jul to Sep 2026 took 10.1 months or less. A case filed in January 2026 and still open has waited longer than that.");
  });

  it("sets USCIS's one posted cutoff against the month, and none when the kind or office changes it", () => {
    const posted = { on: "2026-12-15", cutoffs: ["2025-05-29"] };
    expect(askLine("I-129F", "2025-04", posted)).toBe("USCIS takes a question about an I-129F it received before May 29, 2025, from its times posted December 15, 2026. That covers everyone who filed in April 2025.");
    expect(askLine("I-129F", "2025-05", posted)).toContain("In May 2025, that depends on the day.");
    expect(askLine("I-129F", "2025-06", posted)).toContain("That doesn't reach June 2025 yet.");
    expect(askLine("I-130", "2025-04", { on: "2026-12-15", cutoffs: ["2025-05-29", "2024-01-01"] })).toBeNull();
  });

  it("never reads as a forecast, and marks an approval month still running", () => {
    expect(Object.values(NO_MONTH_FORECAST).join(" ")).not.toMatch(/\b(chance|likely|should)\b/);
    expect(waitMonth("2026-12", "2026-12-19")).toBe("December 2026 (to Dec 19)");
    expect(waitMonth("2026-11", "2026-12-19")).toBe("November 2026");
  });
});
