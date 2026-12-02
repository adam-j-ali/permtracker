import { describe, expect, it } from "vitest";

import { readPick } from "../pick";
import { packSeries, readSeries, type SeriesInput } from "../record";
import { barsOf, changeWords, compareOf, offWords, viewOf, type MeasureChange } from "../summary";

const TODAY = "2026-12-02";
const ASOF = Date.parse("2026-12-02T14:41:00Z"); // 9:41 AM ET

/**
 * Weekdays 100 certified, 5 denied, 2 withdrawn; weekends nothing, but Saturday Nov 28 2026 (as our check sees DOL
 * certify most weekends now); July 2026 and Aug 1 to 12 never counted.
 */
function input(over: Partial<SeriesInput> = {}): SeriesInput {
  return {
    key: "decided",
    width: 3,
    first: "2007-10-01",
    last: "2026-12-01",
    dayFrom: "2024-01-01",
    workdays: true,
    valueOn: (day) => {
      if (day >= "2026-07-01" && day <= "2026-07-31") return null;
      if (day >= "2026-08-01" && day <= "2026-08-12") return null;
      if (day === "2026-11-28") return [118, 11, 1];
      const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
      return wd === 0 || wd === 6 ? [0, 0, 0] : [100, 5, 2];
    },
    soFar: { day: TODAY, asOf: ASOF, values: [40, 1, 0], sameHour: [{ day: "2026-12-01", values: [35, 2, 1] }] },
    ...over,
  };
}
const S = readSeries(packSeries(input()));
const pick = (q: string) => readPick(new URLSearchParams(q), { today: TODAY, first: S.first, last: S.last });

describe("a period added up", () => {
  it("counts a whole month and isn't under way", () => {
    const v = viewOf(S, pick("pick=month&at=2026-11").period, TODAY);
    // 21 weekdays, and Saturday Nov 28.
    expect(v.tally?.values).toEqual([2218, 116, 43]);
    expect([v.toDate, v.soFar, v.empty]).toEqual([false, null, null]);
  });

  it("counts a month under way through the last whole day, with today so far apart", () => {
    const v = viewOf(S, pick("pick=month&at=2026-12").period, TODAY);
    expect(v.tally?.values).toEqual([100, 5, 2]);
    expect(v.toDate).toBe(true);
    expect(v.soFar).toEqual({ values: [40, 1, 0], asOf: ASOF });
  });

  it("is today so far alone on today, and says when today hasn't been read", () => {
    expect(viewOf(S, pick("pick=day&at=2026-12-02").period, TODAY).soFar?.values).toEqual([40, 1, 0]);
    const unread = readSeries(packSeries(input({ soFar: null })));
    expect(viewOf(unread, pick("pick=day&at=2026-12-02").period, TODAY).empty).toBe("not-read");
  });

  it("names a day nobody counted, and keeps what a weekend decided, never a zero", () => {
    expect(viewOf(S, pick("pick=day&at=2026-07-15").period, TODAY).empty).toBe("missing");
    const sat = viewOf(S, pick("pick=day&at=2026-11-28").period, TODAY);
    expect(sat.day).toBe("off");
    expect(sat.tally?.values).toEqual([118, 11, 1]);
    expect(offWords("2026-11-28")).toBe("Nov 28, 2026 was a Saturday, outside DOL's working week.");
    expect(offWords("2026-11-26")).toBe("Nov 26, 2026 was Thanksgiving Day, a federal holiday.");
    expect(offWords("2025-10-15")).toMatch(/October 2025 shutdown/);
  });

  it("asks for a month for a day older than the days", () => {
    expect(viewOf(S, pick("pick=day&at=2015-03-04").period, TODAY).empty).toBe("by-month");
    expect(viewOf(S, pick("pick=month&at=2015-03").period, TODAY).tally?.values[0]).toBeGreaterThan(0);
  });
});

describe("two periods side by side", () => {
  it("sets a whole month beside the month before, per working day when they hold different numbers", () => {
    // Nov 2026 holds 19 working days, Oct 2026 21 (Columbus Day off).
    const c = compareOf(S, pick("pick=month&at=2026-11"), TODAY);
    expect(c?.kind).toBe("ok");
    if (c?.kind !== "ok") return;
    expect([c.base.workdays, c.other.workdays, c.perUnit]).toEqual([19, 21, true]);
    // 100 a weekday, and November's Saturday: per working day Nov is 2218/19, Oct 2200/21.
    expect(c.changes[0]!.rateNow).toBeCloseTo(2218 / 19);
    expect(c.changes[0]!.rateBefore).toBeCloseTo(2200 / 21);
  });

  it("sets two periods of the same working days beside each other by their counts", () => {
    // The weeks of Oct 26 and Oct 19 2026 each hold five working days.
    const c = compareOf(S, pick("pick=week&at=2026-10-26"), TODAY);
    expect(c?.kind === "ok" ? [c.perUnit, c.changes[0]!.change.direction] : null).toEqual([false, "same"]);
  });

  it("sets a month under way beside as many working days of the month before", () => {
    // Dec 1 2026 is December's first working day; November's first is Monday Nov 2, after a weekend.
    const c = compareOf(S, pick("pick=month&at=2026-12"), TODAY);
    expect(c?.kind === "ok" ? [c.base.start, c.base.end, c.other.start, c.other.end, c.perUnit] : null).toEqual([
      "2026-12-01",
      "2026-12-01",
      "2026-11-01",
      "2026-11-02",
      false,
    ]);
  });

  it("sets a record of calendar days under way beside as many calendar days", () => {
    const filed = readSeries(packSeries(input({ key: "filed", width: 1, workdays: false, valueOn: () => [7] })));
    const c = compareOf(filed, pick("pick=month&at=2026-12"), TODAY);
    expect(c?.kind === "ok" ? [c.other.start, c.other.end] : null).toEqual(["2026-11-01", "2026-11-01"]);
  });

  it("sets today beside the working day before, counted to the same time, and nothing else", () => {
    const c = compareOf(S, pick("pick=day&at=2026-12-02"), TODAY);
    expect(c?.kind === "ok" ? [c.sameHour, c.other.values] : null).toEqual([ASOF, [35, 2, 1]]);
    const year = compareOf(S, pick("pick=day&at=2026-12-02&vs=year"), TODAY);
    expect(year?.kind === "refused" ? year.reason : "").toMatch(/same time of day/);
  });

  it("refuses a period before the record, one mostly not counted, and a day DOL didn't work", () => {
    const old = compareOf(S, pick("pick=month&at=2007-10"), TODAY);
    expect(old?.kind === "refused" ? old.reason : "").toContain("Oct 1, 2007");
    const july = compareOf(S, pick("pick=month&at=2026-08"), TODAY);
    expect(july?.kind === "refused" ? july.reason : "").toMatch(/holds only 0 of the 22 working days in Jul 2026/);
    const sat = compareOf(S, pick("pick=day&at=2026-11-28&vs=other&other=2026-11-27"), TODAY);
    expect(sat?.kind === "refused" ? sat.reason : "").toBe("Nov 28, 2026 was a Saturday, outside DOL's working week. It isn't set beside a working day.");
  });

  it("sets a Saturday beside the Saturday before, by their counts", () => {
    const c = compareOf(S, pick("pick=day&at=2026-11-28"), TODAY);
    expect(c?.kind === "ok" ? [c.other.start, c.perUnit, changeWords(c.changes[0]!, true)] : null).toEqual([
      "2026-11-21",
      false,
      "up 118, from none",
    ]);
  });

  it("compares a month with a hole per working day when it still holds most of its days", () => {
    // Aug 2026 lost Aug 3 to 12 (8 working days) of its 21.
    const c = compareOf(S, pick("pick=month&at=2026-09&vs=other&other=2026-08"), TODAY);
    expect(c?.kind === "ok" ? [c.perUnit, c.other.workdays] : null).toEqual([true, 13]);
  });

  it("is nothing with the comparison off", () => {
    expect(compareOf(S, pick("pick=month&at=2026-11&vs=off"), TODAY)).toBeNull();
  });
});

describe("a change in words", () => {
  const m = (now: number, before: number, rates?: [number, number]): MeasureChange => {
    const [rn, rb] = rates ?? [null, null];
    const a = rn ?? now;
    const b = rb ?? before;
    return {
      now,
      before,
      change: { delta: a - b, pct: b === 0 ? null : ((a - b) / b) * 100, direction: a > b ? "up" : a < b ? "down" : "same" },
      rateNow: rn,
      rateBefore: rb,
    };
  };

  it("gives the count and the percent", () => {
    expect(changeWords(m(21480, 20168), true)).toBe("up 1,312 (6.5%)");
    expect(changeWords(m(602, 616), true)).toBe("down 14 (2.3%)");
    expect(changeWords(m(5, 5), true)).toBe("no change");
  });

  it("says a change from a few as its count, never a percent", () => {
    expect(changeWords(m(5, 2), true)).toBe("up 3, from 2");
    expect(changeWords(m(12, 0), true)).toBe("up 12, from none");
  });

  it("says a change per working day with both rates", () => {
    expect(changeWords(m(2100, 2200, [2100 / 19, 2200 / 21]), true)).toBe("up 5.5% a working day (111 against 105)");
    expect(changeWords(m(300, 310, [10, 10.33]), false)).toBe("down 3.2% a day (10 against 10.3)");
  });
});

describe("the bars", () => {
  it("draws a month by day, a holiday with nothing decided as a day DOL didn't work, each marked with the month before", () => {
    const b = barsOf(S, pick("pick=month&at=2026-11"), TODAY);
    expect(b.unit).toBe("day");
    // 21 weekdays and the one Saturday with decisions; the empty weekend days are left out.
    expect(b.bars).toHaveLength(22);
    // A holiday and a weekend that decided something keep their counts, outside the working days the marks line up.
    expect(b.bars.find((x) => x.key === "2026-11-26")).toMatchObject({ state: "off", total: 107, mark: null });
    expect(b.bars.find((x) => x.key === "2026-11-28")).toMatchObject({ state: "off", total: 130, mark: null });
    const quiet = readSeries(packSeries(input({ valueOn: (d) => (d === "2026-11-26" ? [0, 0, 0] : [100, 5, 2]) })));
    expect(barsOf(quiet, pick("pick=month&at=2026-11"), TODAY).bars.find((x) => x.key === "2026-11-26")).toMatchObject({
      state: "off",
      values: null,
    });
    expect(b.bars[0]).toMatchObject({ key: "2026-11-02", total: 107, mark: 107, markLabel: "Thursday, Oct 1, 2026" });
    expect(b.notes.join(" ")).toMatch(/weekend day with nothing decided is left out/);
    expect(b.markKey).toBe("Oct 2026, working day for working day");
  });

  it("sets each working day beside the other month's working day in the same place, past a holiday", () => {
    // Thu Nov 12 is November's 8th working day (Veterans Day off); October's 8th is Tue Oct 13 (Columbus Day off).
    const b = barsOf(S, pick("pick=month&at=2026-11"), TODAY);
    expect(b.bars.find((x) => x.key === "2026-11-12")?.markLabel).toBe("Tuesday, Oct 13, 2026");
    expect(b.bars.find((x) => x.key === "2026-11-11")?.mark).toBeNull();
  });

  it("sets a calendar day beside the same weekday, never a Sunday beside a Thursday", () => {
    const filed = readSeries(packSeries(input({ key: "filed", width: 1, workdays: false, valueOn: () => [7] })));
    const b = barsOf(filed, pick("pick=month&at=2026-11"), TODAY);
    expect(b.bars[0]).toMatchObject({ key: "2026-11-01", markLabel: "Sunday, Oct 4, 2026" });
    expect(b.markKey).toBe("Oct 2026, weekday for weekday");
  });

  it("hatches today's bar so far, and draws no day after it", () => {
    const b = barsOf(S, pick("pick=month&at=2026-12"), TODAY);
    expect(b.bars.map((x) => [x.key, x.state])).toEqual([
      ["2026-12-01", "counted"],
      ["2026-12-02", "so-far"],
    ]);
    expect(b.bars[1]!.total).toBe(41);
  });

  it("draws a day in the four weeks to the end of its week, the day outlined and marked with the day compared", () => {
    const b = barsOf(S, pick("pick=day&at=2026-11-30"), TODAY);
    expect([b.window.start, b.window.end]).toEqual(["2026-11-09", "2026-12-02"]);
    const picked = b.bars.filter((x) => x.picked);
    expect(picked.map((x) => [x.key, x.mark])).toEqual([["2026-11-30", 107]]);
    expect(b.markKey).toBe("Nov 27, 2026, the day compared");
    expect(barsOf(S, pick("pick=day&at=2026-12-02"), TODAY).markKey).toBe("Dec 1, 2026, to the same time of day");
  });

  it("draws a quarter by week, a year by month, and an old month in its year by month", () => {
    expect(barsOf(S, pick("pick=quarter&at=2026-07"), TODAY).unit).toBe("week");
    const y = barsOf(S, pick("pick=year&at=2025"), TODAY);
    expect([y.unit, y.bars.length]).toEqual(["month", 12]);
    const old = barsOf(S, pick("pick=month&at=2015-03"), TODAY);
    expect([old.unit, old.bars.length, old.bars.filter((x) => x.picked).map((x) => x.key)]).toEqual(["month", 12, ["2015-03-01"]]);
    expect(old.bars.find((x) => x.picked)?.mark).toBeGreaterThan(0);
    expect(old.notes.join(" ")).toMatch(/goes back to Jan 1, 2024/);
  });

  it("draws July's weeks as not counted, never as zero", () => {
    const b = barsOf(S, pick("pick=quarter&at=2026-07"), TODAY);
    expect(b.bars.find((x) => x.key === "2026-07-13")?.state).toBe("missing");
  });
});
