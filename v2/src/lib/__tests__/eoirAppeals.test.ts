import { describe, expect, it } from "vitest";

import { appealAnswer, appealOutcomes, outcomeShare, quarterMonths, type AppealGroup, type EoirAppealsDoc } from "@/lib/eoirAppeals";

const group = (year: number | null, more: Partial<AppealGroup> = {}): AppealGroup => ({
  waiting: 90,
  filed_12m: 100,
  within: { "90": 0.03, "180": 0.04, "365": year },
  year_before: null,
  decided_days: { n: 10, p25: 20, median: 30, p75: 40 },
  filed_fy: 100,
  decided_fy: 10,
  outcomes: { dismissed: 6, remanded: 3, withdrawn: 1 },
  ...more,
});
const doc = (free: number | null, held: number | null) =>
  ({ waiting: 330739, kinds: { removal: group(0.1) }, removal: { custody: { not_detained: group(free), detained: group(held) } } }) as unknown as EoirAppealsDoc;

describe("BIA appeals", () => {
  it("answers with the share decided within a year, never the decided ones' median, in 25 words or fewer", () => {
    const answer = appealAnswer(doc(0.0522, 0.4101));
    expect(answer).toBe("Within a year, the Board of Immigration Appeals decides about 5% of appeals when the person isn't detained, and 41% when the person is.");
    expect(answer.split(/\s+/).length).toBeLessThanOrEqual(25);
    expect(answer).not.toContain("30");
  });

  it("says how many are waiting when too few were followed a year", () => {
    expect(appealAnswer(doc(null, 0.41))).toBe("330,739 appeals are waiting at the Board of Immigration Appeals.");
  });

  it("names each outcome in plain words, and a visa petition's as USCIS's", () => {
    expect(appealOutcomes(group(0.1)).map((o) => [o.label, o.value])).toEqual([
      ["The judge's decision stands", 6],
      ["Sent back to the judge", 3],
      ["Withdrawn", 1],
    ]);
    expect(appealOutcomes(group(0.1), "petition").map((o) => o.label)).toEqual(["USCIS's denial stands", "Sent back to USCIS", "Withdrawn"]);
    // Every decided appeal lands in one part, whatever its outcome.
    const all = group(0.1, { outcomes: { dismissed: 1, summary: 1, remanded: 1, returned: 1, sustained: 1, denied: 1, withdrawn: 1, ended: 1, other: 1 } });
    for (const kind of ["court", "petition"] as const) expect(appealOutcomes(all, kind).reduce((a, o) => a + o.value, 0)).toBe(9);
    expect(outcomeShare(group(0.1), "remanded")).toBe("30%");
    expect(outcomeShare(group(0.1, { outcomes: {} }), "remanded")).toBeNull();
  });

  it("names a quarter by its months", () => {
    expect(quarterMonths("2025-Q1")).toBe("January to March 2025");
    expect(quarterMonths("2024-Q4")).toBe("October to December 2024");
  });
});
