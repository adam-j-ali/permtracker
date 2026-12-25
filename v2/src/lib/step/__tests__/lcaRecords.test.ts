import { describe, expect, it } from "vitest";

import { lcaRecords, type LcaRecordsInput } from "../lcaRecords";
import { workdayBefore } from "../pick";
import { dayState, readSeries, tallySpan } from "../record";
import type { LcaMoveRow } from "@/lib/lcaBoard";

/** An instant in Eastern Standard Time (every day here is after Nov 1 2026, or before it in EDT where said). */
const est = (day: string, hour: number, minute = 0) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!, hour + 5, minute);
};
const edt = (day: string, hour: number, minute = 0) => {
  const [y, m, d] = day.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!, hour + 4, minute);
};

const TODAY = "2026-12-02";

/**
 * Our check's moves, the shape src/lib/db/lcaBoard.ts reads: a short start on Thu Sep 3 2026 (a pass at 9:57 AM), then
 * every weekday morning's batch at 5:47 AM, 1,500 certified, 3 denied and 10 withdrawn, and the withdrawals a Saturday
 * morning sees. On Tue Dec 1 a withdrawal came in at 4:05 PM, after the hour today was read.
 */
function moves(): LcaMoveRow[] {
  const out: LcaMoveRow[] = [{ t: edt("2026-09-03", 9, 57), to: "CERTIFIED", n: 108 }];
  for (let t = Date.parse("2026-09-08T12:00:00Z"); t < Date.parse(`${TODAY}T12:00:00Z`); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    const wd = new Date(t).getUTCDay();
    const at = day < "2026-11-01" ? edt(day, 5, 47) : est(day, 5, 47);
    if (wd === 6) out.push({ t: at, to: "WITHDRAWN", n: 4 });
    if (wd === 0 || wd === 6 || day === "2026-11-26") continue;
    out.push({ t: at, to: "CERTIFIED", n: 1500 }, { t: at, to: "DENIED", n: 3 }, { t: at, to: "WITHDRAWN", n: 10 });
  }
  out.push({ t: est("2026-12-01", 16, 5), to: "WITHDRAWN", n: 2 });
  // Today: the morning pass, and a later one at 9:15 AM.
  out.push({ t: est(TODAY, 5, 48), to: "WITHDRAWN", n: 15 }, { t: est(TODAY, 9, 15), to: "CERTIFIED", n: 3 });
  return out;
}

const filedByDay: [string, number][] = [];
for (let t = Date.parse("2026-01-01T12:00:00Z"); t <= Date.parse(`${TODAY}T12:00:00Z`); t += 86_400_000) {
  const day = new Date(t).toISOString().slice(0, 10);
  const wd = new Date(t).getUTCDay();
  if (wd !== 0 && wd !== 6) filedByDay.push([day, day === TODAY ? 90 : 1400]);
}

const base: LcaRecordsInput = {
  today: TODAY,
  moves: moves(),
  // The 9:15 AM pass is today's newest.
  asOf: est(TODAY, 9, 16),
  filedMonths: [
    { month: "2025-11", total: 40, pending: 0 },
    { month: "2025-12", total: 300, pending: 0 },
    { month: "2026-01", total: 29_000, pending: 0 },
    { month: "2026-11", total: 28_000, pending: 600 },
  ],
  filedByDay,
  filedFrom: "2026-01-01",
};

describe("the LCA step's records", () => {
  it("holds decisions by our check's days from the first whole month, to the day before today", () => {
    // Act
    const s = readSeries(lcaRecords(base).decided!);

    // Assert: September started on its 3rd, so the record opens with October, as the board's decided bars do.
    expect([s.first, s.dayFrom, s.last, s.workdays]).toEqual(["2026-10-01", "2026-10-01", "2026-12-01", "lca"]);
    expect(s.day("2026-11-30")).toEqual([1500, 3, 10]);
    // A Saturday holds the withdrawals that morning's pass saw; a holiday morning saw nothing leave.
    expect(s.day("2026-11-28")).toEqual([0, 0, 4]);
    expect(s.day("2026-11-26")).toEqual([0, 0, 0]);
    // The day before today, whole: its afternoon withdrawal included.
    expect(s.day("2026-12-01")).toEqual([1500, 3, 12]);
    expect(s.day(TODAY)).toBeNull();
  });

  it("holds DOL's files' months before our check's first whole month, never a month the check holds", () => {
    // perm_docs['lca_decided_months']: certified, denied, withdrawn by the files' decision month, through Sep 30 2026.
    const files = {
      through: "2026-09-30",
      months: [
        ["2025-09", 33577, 178, 1930],
        ["2026-09", 32897, 132, 3630],
        ["2026-10", 999, 9, 9],
      ] as [string, number, number, number][],
    };
    const s = readSeries(lcaRecords({ ...base, files }).decided!);
    expect([s.first, s.dayFrom]).toEqual(["2025-09-01", "2026-10-01"]);
    expect(s.month("2025-09")).toEqual([33577, 178, 1930]);
    expect(s.month("2026-09")).toEqual([32897, 132, 3630]);
    // A month the files don't hold isn't a zero.
    expect(s.month("2026-01")).toBeNull();
    // October is the check's: its days, never the files' month.
    expect(s.day("2026-11-30")).toEqual([1500, 3, 10]);
  });

  it("counts a day closed by executive order as worked, sets it beside its neighbours, and never a holiday", () => {
    // Christmas Eve 2026: DOL certified its usual batch of LCAs with federal offices closed by order.
    const batch = (day: string): LcaMoveRow => ({ t: est(day, 5, 47), to: "CERTIFIED", n: 1500 });
    const days = ["2026-12-01", "2026-12-02", "2026-12-17", "2026-12-22", "2026-12-23", "2026-12-24"];
    const record = lcaRecords({ ...base, today: "2026-12-25", asOf: est("2026-12-24", 5, 50), moves: [...moves().filter((m) => m.t < est("2026-12-01", 0)), ...days.map(batch)] });
    const s = readSeries(record.decided!);
    expect(dayState(s, "2026-12-24", "2026-12-28")).toBe("counted");
    expect(dayState(s, "2026-11-26", "2026-12-28")).toBe("off");
    expect(tallySpan(s, "2026-12-24", "2026-12-24")).toMatchObject({ workdays: 1, missing: 0 });
    expect(workdayBefore("2026-12-28", s.workdays)).toBe("2026-12-24");
    // The PERM decisions' and the wage requests' own rule keeps the day off.
    expect(workdayBefore("2026-12-28", true)).toBe("2026-12-23");
    // The strip's week before the last full day, Dec 24.
    expect(record.weekBefore?.date).toBe("2026-12-17");
  });

  it("leaves out a files' month that isn't whole", () => {
    const files = { through: "2026-09-15", months: [["2026-08", 1, 0, 0], ["2026-09", 2, 0, 0]] as [string, number, number, number][] };
    const s = readSeries(lcaRecords({ ...base, files }).decided!);
    expect(s.month("2026-08")).toEqual([1, 0, 0]);
    expect(s.month("2026-09")).toBeNull();
  });

  it("carries today so far, and the days a comparison sets beside it counted to the same time of day", () => {
    const s = readSeries(lcaRecords(base).decided!);
    expect(s.soFar).toMatchObject({ day: TODAY, asOf: est(TODAY, 9, 16), values: [3, 0, 15] });
    const byDay = Object.fromEntries(s.soFar!.sameHour.map((d) => [d.day, d.values]));
    // The working day before and the same weekday a week before, to 9:16 AM: Dec 1's 4:05 PM withdrawal is left out.
    expect(byDay["2026-12-01"]).toEqual([1500, 3, 10]);
    expect(byDay["2026-11-25"]).toEqual([1500, 3, 10]);
    // A year back is before the record: nothing to set beside it.
    expect(Object.keys(byDay).sort()).toEqual(["2026-11-25", "2026-12-01"]);
  });

  it("has no today so far before today's first pass, and the record runs to the newest day read", () => {
    const s = readSeries(lcaRecords({ ...base, asOf: est("2026-12-01", 5, 50), moves: moves().filter((m) => m.t < est("2026-12-01", 12)) }).decided!);
    expect(s.soFar).toBeNull();
    expect(s.last).toBe("2026-12-01");
    expect(s.day("2026-12-01")).toEqual([1500, 3, 10]);
  });

  it("holds filings by the census's months from the first busy one, then by day from the first day the days hold", () => {
    const s = readSeries(lcaRecords(base).filed!);
    expect([s.first, s.dayFrom, s.last, s.workdays]).toEqual(["2026-01-01", "2026-01-01", "2026-12-01", false]);
    expect(s.day("2026-01-05")).toEqual([1400]);
    // A day inside the days with no row had none filed.
    expect(s.day("2026-01-03")).toEqual([0]);
    // Today so far, as the check read it.
    expect(s.soFar).toMatchObject({ day: TODAY, asOf: est(TODAY, 9, 16), values: [90], sameHour: [] });
  });

  it("takes the census's months before the days begin", () => {
    const s = readSeries(lcaRecords({ ...base, filedFrom: "2026-02-01", filedByDay: filedByDay.filter(([d]) => d >= "2026-02-01") }).filed!);
    expect([s.first, s.dayFrom]).toEqual(["2026-01-01", "2026-02-01"]);
    expect(s.month("2026-01")).toEqual([29_000]);
  });

  it("sets the last full day beside the same weekday a week before, both whole", () => {
    // Act
    const r = lcaRecords(base);

    // Assert: today's last full day is Tue Dec 1, the Tuesday before it Nov 24.
    expect(r.weekBefore).toEqual({ date: "2026-11-24", total: 1513, certified: 1500, denied: 3, withdrawn: 10 });
    // The week after Thanksgiving: the Thursday before was a holiday, so nothing stands beside it.
    expect(lcaRecords({ ...base, today: "2026-12-04", asOf: est("2026-12-04", 5, 50) }).weekBefore).toBeNull();
  });

  it("carries nothing it can't read", () => {
    const none = lcaRecords({ today: TODAY, moves: [], asOf: null, filedMonths: [], filedByDay: [], filedFrom: null });
    expect(none).toEqual({ decided: null, filed: null, weekBefore: null });
  });
});
