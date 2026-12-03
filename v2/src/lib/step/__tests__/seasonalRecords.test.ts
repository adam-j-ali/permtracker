import { describe, expect, it } from "vitest";

import { readSeries } from "../record";
import { seasonalRecords, type SeasonalRecordsInput } from "../seasonalRecords";
import type { ActivityDay } from "@/lib/activityStats";
import type { FileSeries, FormDayRow, SeasonalMoveRow } from "@/lib/seasonalBoard";

const DAY = 86_400_000;
/** An instant in Eastern time: EDT to Oct 31 2026, EST after. */
const et = (day: string, hour: number, minute = 0) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!, hour + (day < "2026-11-01" ? 4 : 5), minute);
};
const days = (from: string, to: string) => {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += DAY) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};
const weekday = (d: string) => ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay());

/** DOL's files by decision day, weekdays, Oct 1 2024 to Sep 30 2026. */
const fileDays = (certified: number): ActivityDay[] =>
  days("2024-10-01", "2026-09-30")
    .filter(weekday)
    .map((date) => ({ date, total: certified + 3, certified, denied: 1, withdrawn: 2 }));

const FILES: FileSeries[] = [
  { visa: "H-2A", days: fileDays(30), files: { "H-2A_Disclosure_Data_FY2025_Q4.xlsx": 1, "H-2A_Disclosure_Data_FY2026_Q4.xlsx": 1 } },
  { visa: "H-2B", days: fileDays(40), files: { "H-2B_Disclosure_Data_FY2025_Q4.xlsx": 1, "H-2B_Disclosure_Data_FY2026_Q4.xlsx": 1 } },
  // CW-1's files loaded leave July to September 2025 out.
  { visa: "CW-1", days: fileDays(2), files: { "CW_Disclosure_Data_FY2025_Q3.xlsx": 1, "CW_Disclosure_Data_FY2026_Q4.xlsx": 1 } },
];

/**
 * Our check's moves: each working day's decisions, read by the next morning's pass at 5:49 AM. H-2B applications 50
 * certified, CW-1 3, H-2A 20 (filed in September), and moves no step count takes: H-2B wage requests and H-2A job orders.
 */
function moves(): SeasonalMoveRow[] {
  const out: SeasonalMoveRow[] = [];
  for (const d of days("2026-10-01", "2026-12-01").filter(weekday)) {
    const next = days(d, "2026-12-31")[1]!;
    const t = et(next, 5, 49);
    out.push(
      { t, code: "H-400", from: "IN PROCESS", to: "FULL CERTIFICATION", filed: "2026-08-03", n: 50 },
      { t, code: "C-500", from: "IN PROCESS", to: "FULL CERTIFICATION", filed: "2026-08-03", n: 3 },
      { t, code: "H-300", from: "IN PROCESS", to: "FULL CERTIFICATION", filed: "2026-09-10", n: 20 },
      { t, code: "P-400", from: "IN PROCESS", to: "DETERMINATION ISSUED", filed: "2026-07-01", n: 10 },
      { t, code: "JO-A-", from: "IN PROCESS", to: "APPROVED", filed: "2026-09-01", n: 9 },
    );
  }
  return out;
}

/** Filings by day from Oct 1 2023: H-2B applications 30 a weekday, wage requests 5, H-2A applications 25. */
const FILED: FormDayRow[] = days("2023-10-01", "2026-12-02")
  .filter(weekday)
  .flatMap((d) => [
    { d, code: "H-400", n: 30 },
    { d, code: "P-400", n: 5 },
    { d, code: "H-300", n: 25 },
  ]);

const NOW = et("2026-12-02", 19);
const base = (program: SeasonalRecordsInput["program"], shortFrom: string | null = "2026-10"): SeasonalRecordsInput => ({
  program,
  now: NOW,
  today: "2026-12-02",
  files: FILES,
  // The reads open 36 days back: 8 PM EDT on Oct 27, so Oct 28 is the first whole day.
  moves: moves().filter((m) => m.t >= NOW - 36 * DAY),
  movesFrom: NOW - 36 * DAY,
  asOf: et("2026-12-02", 5, 52),
  filed: FILED,
  filedFrom: "2023-10-01",
  shortFrom,
});

describe("the seasonal step's decisions", () => {
  it("holds a program's applications by DOL's files' days, then our check's days from the first whole day it read", () => {
    // Act
    const s = readSeries(seasonalRecords(base("h-2b")).decided!);

    // Assert
    expect([s.first, s.dayFrom, s.last, s.workdays]).toEqual(["2024-10-01", "2024-10-01", "2026-12-01", true]);
    expect(s.day("2026-09-30")).toEqual([40, 1, 2]);
    // A weekend inside DOL's files decided none.
    expect(s.day("2026-09-27")).toEqual([0, 0, 0]);
    // Between the files' last day and the first day the check's read holds whole: nobody counted it.
    expect(s.day("2026-10-15")).toBeNull();
    expect(s.day("2026-10-27")).toBeNull();
    // A morning's pass is the working day before's: wage requests and job orders aren't applications.
    expect(s.day("2026-10-28")).toEqual([50, 0, 0]);
    expect(s.day("2026-11-30")).toEqual([50, 0, 0]);
    expect(s.soFar).toBeNull();
  });

  it("leaves out a day a visa's files don't cover, for that visa and for all three", () => {
    expect(readSeries(seasonalRecords(base("cw-1")).decided!).day("2025-08-01")).toBeNull();
    const all = readSeries(seasonalRecords(base("all")).decided!);
    expect(all.day("2025-08-01")).toBeNull();
    expect(all.day("2026-09-30")).toEqual([72, 3, 6]);
  });

  it("ends H-2A's and all three's days with DOL's files while our check is missing H-2A applications", () => {
    // Whatever month the shortfall is dated from: the applications it lacks are decided before that month too.
    for (const short of ["2026-10", "2026-12"]) {
      for (const program of ["h-2a", "all"] as const) {
        expect(readSeries(seasonalRecords(base(program, short)).decided!).last).toBe("2026-09-30");
      }
      // H-2B and CW-1 don't wait on H-2A.
      expect(readSeries(seasonalRecords(base("h-2b", short)).decided!).last).toBe("2026-12-01");
    }
    // With the check whole again, all three carry its days: every program's applications.
    const all = readSeries(seasonalRecords(base("all", null)).decided!);
    expect(all.last).toBe("2026-12-01");
    expect(all.day("2026-11-30")).toEqual([73, 0, 0]);
  });
});

describe("the seasonal step's filings", () => {
  it("holds a program's applications filed each day from the read's first day, to the day before the read", () => {
    const s = readSeries(seasonalRecords(base("h-2b")).filed!);
    expect([s.first, s.dayFrom, s.last, s.workdays]).toEqual(["2023-10-01", "2023-10-01", "2026-12-01", false]);
    expect(s.day("2026-11-30")).toEqual([30]);
    expect(s.day("2026-11-29")).toEqual([0]);
  });

  it("holds no H-2A applications filed from the month our check runs short, for H-2A and for all three", () => {
    const h2a = readSeries(seasonalRecords(base("h-2a")).filed!);
    expect(h2a.day("2026-09-30")).toEqual([25]);
    expect(h2a.day("2026-10-01")).toBeNull();
    const all = readSeries(seasonalRecords(base("all")).filed!);
    expect(all.day("2026-09-30")).toEqual([55]);
    expect(all.day("2026-11-30")).toBeNull();
  });

  it("carries nothing it can't read", () => {
    const none = seasonalRecords({ ...base("h-2b"), files: [], moves: [], movesFrom: null, asOf: null, filed: [], filedFrom: null });
    expect(none).toEqual({ decided: null, filed: null });
  });
});
