import { describe, expect, it } from "vitest";

import { pwdRecords } from "../pwdRecords";
import { readSeries } from "../record";
import type { PwdQueueDoc, WaitTrend } from "@/lib/pwdNow";
import type { PwdTodaySoFar } from "@/lib/pwdToday";

const TODAY = "2026-12-02";

/** Our check from Mon Oct 5 2026: 300 a weekday issued, Oct 13 unsplit, filings by day from Jun 2026. */
function queue(): PwdQueueDoc {
  const days: PwdQueueDoc["days"] = [];
  const filedByDay: [string, number][] = [];
  for (let t = Date.parse("2026-06-15T12:00:00Z"); t <= Date.parse(`${TODAY}T12:00:00Z`); t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10);
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6) filedByDay.push([d, d === TODAY ? 40 : 150]);
    if (d >= "2026-10-05" && d < TODAY && wd !== 0 && wd !== 6) {
      days.push(d === "2026-10-13" ? { date: d, n: 310 } : { date: d, n: 330, issued: 300, withdrawn: 20, other: 10 });
    }
  }
  return { asOf: TODAY, days, filedByDay };
}

const trend: WaitTrend = {
  asOf: TODAY,
  filesThrough: "2026-09-30",
  // Oct 2025 is left out of DOL's files' months (under 500 determinations: the shutdown).
  months: [
    { m: "2025-08", n: 9000, p25: 1, p50: 2, p75: 3 },
    { m: "2025-09", n: 9500, p25: 1, p50: 2, p75: 3 },
    { m: "2025-11", n: 7000, p25: 1, p50: 2, p75: 3 },
    { m: "2026-09", n: 8800, p25: 1, p50: 2, p75: 3 },
  ],
} as WaitTrend;

const reading: PwdTodaySoFar = {
  now: Date.parse("2026-12-02T19:00:00Z"),
  day: TODAY,
  asOf: Date.parse("2026-12-02T18:30:00Z"),
  today: { day: TODAY, counts: { issued: 120, withdrawn: 4, other: 1, decided: 125 } },
  last: { day: "2026-12-01", counts: { issued: 290, withdrawn: 20, other: 10, decided: 320 } },
};

const filedMonths = [
  { month: "2025-06", total: 40, pending: 0 },
  { month: "2025-07", total: 3000, pending: 0 },
  { month: "2025-08", total: 3100, pending: 10 },
  { month: "2026-05", total: 3200, pending: 900 },
];

const built = () => pwdRecords({ today: TODAY, queue: queue(), trend, filedMonths, reading });

describe("the wage request step's records", () => {
  it("holds determinations by DOL's files' months, then our check's days after the files' last whole month", () => {
    const s = readSeries(built().decided!);
    expect([s.first, s.dayFrom, s.last]).toEqual(["2025-08-01", "2026-10-01", "2026-12-01"]);
    expect(s.month("2025-09")).toEqual([9500]);
    // A month DOL's files leave out (the shutdown's) isn't held, never a zero.
    expect(s.month("2025-10")).toBeNull();
    expect(s.day("2026-10-06")).toEqual([300]);
    // Our check began Oct 5: the days before it aren't held; a day it didn't split by kind isn't either.
    expect(s.day("2026-10-02")).toBeNull();
    expect(s.day("2026-10-13")).toBeNull();
    // A weekend inside our check, with no exits, decided none.
    expect(s.day("2026-10-10")).toEqual([0]);
    // The last whole day is the reading's, so the strip and a picked day agree.
    expect(s.day("2026-12-01")).toEqual([290]);
    expect(s.soFar).toMatchObject({ day: TODAY, values: [120], sameHour: [] });
  });

  it("holds filings by the census's months from the first busy one, then by day from the first whole month of the days", () => {
    const s = readSeries(built().filed!);
    expect([s.first, s.dayFrom, s.last]).toEqual(["2025-07-01", "2026-07-01", "2026-12-01"]);
    expect(s.month("2025-08")).toEqual([3100]);
    expect(s.month("2025-09")).toBeNull();
    expect(s.day("2026-07-01")).toEqual([150]);
    expect(s.day("2026-07-04")).toEqual([0]);
    expect(s.soFar).toMatchObject({ day: TODAY, values: [40] });
  });

  it("sets the last whole day beside the same weekday a week before, from our check", () => {
    expect(built().weekBefore).toEqual({ day: "2026-11-24", counts: { issued: 300, withdrawn: 20, other: 10, decided: 330 } });
  });

  it("reads the whole daily record where the 28-day check no longer reaches, the check winning a day both hold", () => {
    // The whole record from Sep 4 2026 (perm_docs['pwd_day_history']), 250 a weekday issued.
    const history: PwdQueueDoc["days"] = [];
    for (let t = Date.parse("2026-09-04T12:00:00Z"); t < Date.parse("2026-10-08T12:00:00Z"); t += 86_400_000) {
      const d = new Date(t).toISOString().slice(0, 10);
      const wd = new Date(t).getUTCDay();
      history.push(wd === 0 || wd === 6 ? { date: d, n: 0, issued: 0, withdrawn: 0, other: 0 } : { date: d, n: 260, issued: 250, withdrawn: 6, other: 4 });
    }
    const s = readSeries(pwdRecords({ today: TODAY, queue: queue(), trend, filedMonths, reading, history }).decided!);
    // October's first days come from the whole record, so the month is held whole.
    expect(s.day("2026-10-02")).toEqual([250]);
    // A day both hold: the 28-day check's count.
    expect(s.day("2026-10-06")).toEqual([300]);
    // The check's unsplit day stays unread, never filled from the other record.
    expect(s.day("2026-10-13")).toBeNull();
    // DOL's files still hold September by its month.
    expect(s.month("2026-09")).toEqual([8800]);
  });

  it("carries nothing it can't read", () => {
    const none = pwdRecords({ today: TODAY, queue: null, trend: null, filedMonths: [], reading: null });
    expect(none).toEqual({ decided: null, filed: null, weekBefore: null });
  });
});
