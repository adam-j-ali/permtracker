import { describe, expect, it } from "vitest";

import { decisionsOver, decisionsReach, formDaysOf, formMonthsOf, monthlyWords, type FormDecisions } from "@/lib/decisionsOverTime";
import type { UscisMonthly } from "@/lib/uscisMonthly";

const doc = (months: Record<string, [number, number][]>, from: string, to: string) => JSON.stringify({ form: "I-485", from, to, months });
/** December whole at 10 and 1 a day, then January 1 to 5 at 20 and 2. */
const days = formDaysOf(
  doc({ "2027-01": Array.from({ length: 5 }, () => [20, 2]), "2026-12": Array.from({ length: 31 }, () => [10, 1]) }, "2026-12-01", "2027-01-05"),
)!;
const point = (month: string, approved: number | null, denied: number | null = 5) => ({ month, received: 1, approved, denied, pending: 1, pending_6mo: 1, avg_months: 1 });
const report = (months = ["2026-08", "2026-10", "2026-11"]): UscisMonthly => ({
  newest: months.at(-1)!,
  months,
  missing: ["2026-09"],
  source: "USCIS",
  lines: [
    { form: "I-485", line: "Employment", basis: "Employment", points: months.map((m) => point(m, 100)) },
    { form: "I-485", line: "Family", basis: "Family", points: months.map((m) => point(m, m === "2026-08" ? null : 200)) },
    { form: "I-130", line: "Relative", basis: "", points: months.map((m) => point(m, 50)) },
  ],
});
const both: FormDecisions = { form: "I-485", days, official: formMonthsOf(report(), "I-485") };
const ours: FormDecisions = { form: "I-140", days, official: null };

describe("one form's stored figures", () => {
  it("runs the days on from the first, in order, and refuses a run with a hole", () => {
    expect(days).toMatchObject({ from: "2026-12-01", to: "2027-01-05" });
    expect(days.days).toHaveLength(36);
    expect(days.days[31]).toEqual([20, 2]);
    expect(formDaysOf(doc({ "2026-12": [[1, 0]], "2027-01": [[1, 0]] }, "2026-12-01", "2027-01-01"))).toBeNull();
    expect(formDaysOf("not json")).toBeNull();
    expect(formDaysOf(null)).toBeNull();
  });

  it("adds every basis of USCIS's own month, and leaves out a month missing one", () => {
    expect(both.official!.months).toEqual([
      { month: "2026-10", decided: [300, 10] },
      { month: "2026-11", decided: [300, 10] },
    ]);
    expect(formMonthsOf(report(), "I-140")).toBeNull();
    expect(formMonthsOf(null, "I-485")).toBeNull();
  });

  it("can be asked about from USCIS's first month, or our first day", () => {
    expect(decisionsReach(both)).toEqual({ earliest: "2026-10-01", today: "2027-01-05" });
    expect(decisionsReach(ours)).toEqual({ earliest: "2026-12-01", today: "2027-01-05" });
    expect(decisionsReach({ form: "I-485", days: null, official: both.official })).toEqual({ earliest: "2026-10-01", today: "2026-11-30" });
    expect(decisionsReach({ form: "x", days: null, official: null })).toBeNull();
  });
});

describe("decisions over a picked time", () => {
  it("counts our own days alone when the pick is inside them", () => {
    expect(decisionsOver(both, { kind: "range", from: "2026-12-30", to: "2027-01-02" })).toEqual({
      daily: { from: "2026-12-30", to: "2027-01-02", approved: 60, denied: 6, filling: false },
      monthly: null,
      startsLater: false,
    });
  });

  it("gives USCIS's months before ours beside our days, and never the two as one", () => {
    // The last three months are November, December and January: USCIS's November, then our 36 days.
    const r = decisionsOver(both, { kind: "last", months: 3 })!;
    expect(r.daily).toEqual({ from: "2026-12-01", to: "2027-01-05", approved: 410, denied: 41, filling: true });
    expect(r.monthly).toEqual({ from: "2026-11", to: "2026-11", months: 1, approved: 300, denied: 10, missing: [] });
  });

  it("says when the pick starts before our count and USCIS reports nothing for the form", () => {
    const r = decisionsOver(ours, { kind: "last", months: 3 })!;
    expect(r).toMatchObject({ monthly: null, startsLater: true, daily: { from: "2026-12-01" } });
    expect(decisionsOver(ours, { kind: "last", months: 1 })).toMatchObject({ startsLater: false, daily: { from: "2026-12-06", approved: 360 } });
  });

  it("gives both counts for one month USCIS has reported and we watched", () => {
    const later: FormDecisions = { form: "I-485", days, official: formMonthsOf(report(["2026-10", "2026-11", "2026-12"]), "I-485") };
    const r = decisionsOver(later, { kind: "month", month: "2026-12" })!;
    expect(r.daily).toMatchObject({ approved: 310, filling: false });
    expect(r.monthly).toMatchObject({ from: "2026-12", approved: 300 });
    // Over several months the months we watched are ours alone.
    expect(decisionsOver(later, { kind: "all" })!.monthly).toMatchObject({ to: "2026-11", months: 2 });
  });

  it("counts a range's months whole, and answers with nothing outside what's held", () => {
    expect(decisionsOver(both, { kind: "range", from: "2026-10-20", to: "2026-11-02" })).toMatchObject({ daily: null, monthly: { from: "2026-10", to: "2026-11", approved: 600 } });
    expect(decisionsOver(both, { kind: "month", month: "2020-01" })).toMatchObject({ daily: null, monthly: null });
    expect(decisionsOver(both, { kind: "range", from: "2019-01-01", to: "2019-02-01" })).toMatchObject({ daily: null, monthly: null });
  });

  it("names a month USCIS's report leaves out", () => {
    const gap: FormDecisions = { form: "I-130", days, official: formMonthsOf(report(), "I-130") };
    const m = decisionsOver(gap, { kind: "all" })!.monthly!;
    expect(m).toMatchObject({ from: "2026-08", to: "2026-11", months: 3, missing: ["2026-09"] });
    expect(monthlyWords(m)).toEqual({ when: "from August 2026 to November 2026", missing: "USCIS's report is missing September 2026, so it isn't counted." });
    // A pick that opens on the missing month names it too.
    expect(decisionsOver(gap, { kind: "range", from: "2026-09-03", to: "2026-12-02" })!.monthly).toMatchObject({ from: "2026-10", missing: ["2026-09"] });
  });
});
