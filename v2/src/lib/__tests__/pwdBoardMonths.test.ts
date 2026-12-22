import { describe, expect, it } from "vitest";

import { filingMonthDays, otherJobsRequests, pwdDecidedBars, pwdFiledBars } from "@/lib/pwdBoardMonths";

/** A filing month from DOL's case-status service: its requests, how many still wait, the rest decided. */
const filed = (month: string, total: number, pending: number) => ({ month, total, pending, decided: total - pending });

describe("pwdFiledBars", () => {
  // The live table's shape on Dec 1 2026: slivers before 2026 (the walk reached a few hundred), every month whole since.
  const months = [
    filed("2025-10", 10, 0),
    filed("2025-11", 488, 0),
    filed("2025-12", 400, 0),
    filed("2026-01", 17050, 0),
    filed("2026-02", 12421, 0),
    filed("2026-03", 15873, 0),
    filed("2026-04", 16635, 5),
    filed("2026-05", 19048, 31),
    filed("2026-06", 17434, 68),
    filed("2026-07", 16428, 167),
    filed("2026-08", 15516, 4490),
    filed("2026-09", 14901, 14406),
    filed("2026-10", 13600, 13259),
    filed("2026-11", 11486, 11199),
    filed("2026-12", 488, 486),
  ];

  it("starts at the first month the record holds whole, never a sliver drawn as a dip", () => {
    const bars = pwdFiledBars(months, "month", "2026-08", "2026-12-02");
    expect(bars[0]!.label).toBe("Jan 2026");
    expect(bars).toHaveLength(12);
  });

  it("splits each month into decided and still waiting, and marks the month DOL is deciding", () => {
    const bars = pwdFiledBars(months, "month", "2026-08", "2026-12-02");
    const aug = bars.find((b) => b.key === "2026-08-01")!;
    expect(aug).toMatchObject({ label: "Aug 2026", total: 15516, waiting: 4490, decided: 11026, front: true, href: null });
    expect(bars.filter((b) => b.front)).toHaveLength(1);
  });

  it("sets a month against the one before, but against nothing the record doesn't hold whole", () => {
    const bars = pwdFiledBars(months, "month", "2026-08", "2026-12-02");
    const feb = bars.find((b) => b.key === "2026-02-01")!;
    expect(feb.previous).toEqual({ label: "Jan 2026", total: 17050 });
    // January's month before is a sliver: no comparison, never "+4,162%".
    expect(bars[0]!.previous).toBeNull();
    // A year earlier is a sliver too.
    expect(feb.lastYear).toBeNull();
  });

  it("compares nothing for the month still taking filings", () => {
    const bars = pwdFiledBars(months, "month", "2026-08", "2026-12-02");
    expect(bars.at(-1)).toMatchObject({ key: "2026-12-01", current: true, previous: null, lastYear: null });
  });

  it("keeps only the quarters and years the record holds from their first day", () => {
    const quarters = pwdFiledBars(months, "quarter", null, "2026-12-02");
    expect(quarters.map((b) => [b.label, b.total])).toEqual([
      ["Jan to Mar 2026", 17050 + 12421 + 15873],
      ["Apr to Jun 2026", 16635 + 19048 + 17434],
      ["Jul to Sep 2026", 16428 + 15516 + 14901],
      ["Oct to Dec 2026", 13600 + 11486 + 488],
    ]);
    expect(quarters[1]!.previous).toEqual({ label: "Jan to Mar 2026", total: 17050 + 12421 + 15873 });
    // FY2026 began in October 2025, which the record holds only a sliver of: the fiscal years start at FY2027.
    expect(pwdFiledBars(months, "fy", null, "2026-12-02").map((b) => b.label)).toEqual(["FY2027"]);
  });

  it("draws nothing from an empty record", () => {
    expect(pwdFiledBars([], "month", null, "2026-12-02")).toEqual([]);
  });

  it("names the months a record runs short in, compares nothing across them, and draws a wholly short period as a gap", () => {
    const short = { months: new Set(["2026-10", "2026-11"]) };
    const quarters = pwdFiledBars(months, "quarter", null, "2027-01-15", { notCounted: short });
    const q4 = quarters.find((b) => b.key === "2026-10-01")!;
    // December still counts, so the quarter isn't a gap: it says which months it lacks.
    expect(q4).toMatchObject({ uncounted: ["Oct 2026", "Nov 2026"], previous: null, lastYear: null });
    expect(q4.gap).toBeUndefined();
    const monthly = pwdFiledBars(months, "month", null, "2027-01-15", { notCounted: short });
    expect(monthly.find((b) => b.key === "2026-10-01")).toMatchObject({ gap: true, total: 0, uncounted: ["Oct 2026"] });
    // December, whole by mid-January, is set against nothing: the month before it is short.
    expect(monthly.find((b) => b.key === "2026-12-01")!.previous).toBeNull();
    expect(monthly.find((b) => b.key === "2026-09-01")!.previous).toEqual({ label: "Aug 2026", total: 15516 });
  });
});

describe("pwdDecidedBars", () => {
  const trend = (months: [string, number][], filesThrough: string) => ({
    filesThrough,
    months: months.map(([m, n]) => ({ m, n })),
  });
  // DOL's files from FY2024, October 2025 (the shutdown) under the trend's 500 and so not counted.
  const months: [string, number][] = [];
  for (let y = 2023, mo = 10; `${y}-${String(mo).padStart(2, "0")}` <= "2026-09"; mo === 12 ? ((y += 1), (mo = 1)) : (mo += 1)) {
    const key = `${y}-${String(mo).padStart(2, "0")}`;
    if (key !== "2025-10") months.push([key, 1000]);
  }
  const t = trend(months, "2026-09-30");

  it("counts each month DOL's files time, and draws a month they don't count as a gap, never a zero", () => {
    const bars = pwdDecidedBars(t, "month");
    expect(bars.at(-1)).toMatchObject({ label: "Sep 2026", total: 1000, decided: 1000, current: false });
    const oct = bars.find((b) => b.key === "2025-10-01")!;
    expect(oct).toMatchObject({ gap: true, total: 0, previous: null, lastYear: null });
    // The month after the gap is set against nothing before it, and the months past the files aren't drawn.
    expect(bars.find((b) => b.key === "2025-11-01")!.previous).toBeNull();
    expect(bars.find((b) => b.key === "2026-10-01")).toBeUndefined();
  });

  it("sets whole periods against the one before and a year earlier", () => {
    const bars = pwdDecidedBars(t, "month");
    const sep = bars.at(-1)!;
    expect(sep.previous).toEqual({ label: "Aug 2026", total: 1000 });
    expect(sep.lastYear).toEqual({ label: "Sep 2025", total: 1000 });
  });

  it("names the uncounted month inside a quarter or a year, and compares neither", () => {
    const fys = pwdDecidedBars(t, "fy");
    expect(fys.map((b) => [b.label, b.total])).toEqual([
      ["FY2024", 12000],
      ["FY2025", 12000],
      ["FY2026", 11000],
    ]);
    expect(fys[2]).toMatchObject({ uncounted: ["Oct 2025"], previous: null, lastYear: null });
    expect(fys[1]!.previous).toEqual({ label: "FY2024", total: 12000 });
    const q = pwdDecidedBars(t, "quarter");
    expect(q.find((b) => b.label === "Oct to Dec 2025")).toMatchObject({ total: 2000, uncounted: ["Oct 2025"] });
  });

  it("ends at the files' last whole month", () => {
    const short = trend(months, "2026-09-15");
    expect(pwdDecidedBars(short, "month").at(-1)!.label).toBe("Aug 2026");
  });

  it("draws nothing without a file", () => {
    expect(pwdDecidedBars(null, "month")).toEqual([]);
    expect(pwdDecidedBars(trend([], "2026-09-30"), "fy")).toEqual([]);
  });
});

describe("filingMonthDays", () => {
  const filedByDay: [string, number][] = [
    ["2026-07-30", 900],
    ["2026-07-31", 850],
    ["2026-08-01", 60],
    ["2026-08-03", 800],
    ["2026-08-04", 700],
  ];
  const inProcess: [string, number][] = [
    ["2026-08-03", 300],
    ["2026-08-04", 700],
  ];

  it("lays out a filing month's days, each split into decided and still in process", () => {
    const days = filingMonthDays(filedByDay, inProcess, "2026-08");
    expect(days).toEqual([
      { date: "2026-08-01", filed: 60, waiting: 0, decided: 60 },
      { date: "2026-08-03", filed: 800, waiting: 300, decided: 500 },
      { date: "2026-08-04", filed: 700, waiting: 700, decided: 0 },
    ]);
  });

  it("opens no month the record doesn't hold from its first day", () => {
    expect(filingMonthDays(filedByDay, inProcess, "2026-07")).toBeNull();
    expect(filingMonthDays(filedByDay, inProcess, "2026-09")).toBeNull();
  });
});

describe("otherJobsRequests", () => {
  const perm = { pending: 90, byMonth: [filed("2026-08", 900, 40), filed("2026-09", 800, 50)] };
  it("is the whole table less PERM's block, month by month", () => {
    expect(otherJobsRequests({ pending: 105, byMonth: [filed("2026-08", 960, 45), filed("2026-09", 850, 60)], perm })).toEqual({
      pending: 15,
      months: [{ month: "2026-08", total: 60, pending: 5 }, { month: "2026-09", total: 50, pending: 10 }],
    });
  });
  it("is nothing without the block, or when the two counts disagree", () => {
    expect(otherJobsRequests({ pending: 5, byMonth: [] })).toBeNull();
    expect(otherJobsRequests({ pending: 105, byMonth: [filed("2026-08", 960, 30)], perm })).toBeNull();
  });
});
