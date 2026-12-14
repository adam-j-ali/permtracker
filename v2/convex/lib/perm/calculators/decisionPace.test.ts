import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isBusinessDay } from "../dates/holidays";
import { dayFromNumber, dayNumber } from "../../time";
import {
  LATE_DECEMBER,
  yearEndDays,
  seasonFactor,
  MAX_BAND_DAYS,
  MAX_HORIZON_DAYS,
  boundRange,
  MIN_BAND_DAYS,
  MIN_BAND_FRACTION,
  estimateByPace,
  measurePace,
  type DecisionDay,
  type MeasuredPace,
} from "./decisionPace";

/** An arbitrary "today", as a day number since the epoch. */
const T = 20710;

/**
 * A window of `len` calendar days at `n` decisions per weekday.
 *
 * Weekends run at a third of the weekday rate, which is what the live event
 * log actually shows (weekdays 700-1000, weekends 165-256, measured
 * 2026-09-13). A fixture that put weekends at zero would make the 5:2 mix
 * untested in the only direction it matters.
 */
const mk = (n: number, len = 28): DecisionDay[] =>
  Array.from({ length: len }, (_, i) => {
    const dayOfWeek = (i + 1) % 7;
    const weekend = dayOfWeek === 0 || dayOfWeek === 6;
    return { dayOfWeek, n: weekend ? Math.round(n * 0.33) : n };
  });

const normal = measurePace(mk(800)) as MeasuredPace;

/** A fully-specified happy-path estimate input, overridable per test. */
const ask = (over: Partial<Parameters<typeof estimateByPace>[0]> = {}) =>
  estimateByPace({
    today: T,
    casesAhead: 30_000,
    pace: normal,
    status: "ANALYST REVIEW",
    monthsBehindFrontier: 4,
    sweepAgeDays: 0,
    ...over,
  });

describe("measurePace", () => {
  it("measures a rate from an ordinary window", () => {
    expect(normal).not.toBeNull();
    expect(normal.pace).toBeGreaterThan(0);
  });

  it("puts the calendar pace BELOW the weekday rate", () => {
    // The whole reason the calendar mean exists. A weekday-only rate
    // projected across seven days is the 11%-high bug.
    expect(normal.pace).toBeLessThan(normal.weekdayMean);
  });

  it("refuses a window with too few weekdays", () => {
    expect(measurePace(mk(800, 6))).toBeNull();
  });

  it("refuses a window of all zeros rather than reporting a zero rate", () => {
    // A zero pace would divide into Infinity days, not an error.
    expect(measurePace(mk(0))).toBeNull();
  });

  it("refuses a window containing no weekend (a broken feed, not a 7-day DOL)", () => {
    const noWeekend = Array.from({ length: 20 }, (_, i) => ({
      dayOfWeek: (i % 5) + 1,
      n: 800,
    }));
    expect(measurePace(noWeekend)).toBeNull();
  });

  it("keeps an isolated holiday IN the rate", () => {
    // A federal holiday is part of the calendar. Dropping it is exactly how
    // the rate read 11% high against the rival dashboard's published daily volume.
    const withHoliday = mk(800);
    withHoliday[3] = { ...withHoliday[3]!, n: 2 };
    const held = measurePace(withHoliday) as MeasuredPace;
    expect(held.pace).toBeLessThan(normal.pace);
  });

  it("EXCLUDES a sustained collapse, leaving the rate unchanged", () => {
    // The right assertion is that the collapse does not move the rate, not
    // that the rate clears some number: a clean fixture here paces at ~647,
    // and asserting ">700" was reasoning about a weekday-only rate.
    const shutdown = mk(800).map((d, i) =>
      i >= 5 && i <= 11 ? { ...d, n: 1 } : d,
    );
    const collapsed = measurePace(shutdown) as MeasuredPace;
    expect(collapsed).not.toBeNull();
    expect(Math.abs(collapsed.pace - normal.pace)).toBeLessThan(1);
    expect(collapsed.daysUsed).toBeLessThan(normal.daysUsed);
  });

  it("still measures when only half the window is alive", () => {
    const half = mk(800).map((d, i) => (i < 14 ? { ...d, n: 1 } : d));
    expect(measurePace(half)).not.toBeNull();
  });

  it("orders the band edges around the central rate", () => {
    expect(normal.slow).toBeLessThanOrEqual(normal.pace);
    expect(normal.fast).toBeGreaterThanOrEqual(normal.pace);
  });

  it("widens the band when the daily rate is volatile", () => {
    const steady = measurePace(mk(800)) as MeasuredPace;
    const jumpy = measurePace(
      mk(800).map((d, i) =>
        d.dayOfWeek === 0 || d.dayOfWeek === 6
          ? d
          : { ...d, n: i % 2 ? 1400 : 300 },
      ),
    ) as MeasuredPace;
    expect(jumpy.fast - jumpy.slow).toBeGreaterThan(steady.fast - steady.slow);
  });

  it("is unaffected by the ORDER of days in the window", () => {
    // The collapse walk-back indexes into the array; a rate that moved when
    // the same days arrived in a different order would be reading position.
    const days = mk(800);
    const shuffled = [...days.slice(14), ...days.slice(0, 14)];
    expect(measurePace(shuffled)!.pace).toBeCloseTo(normal.pace, 6);
  });
});

describe("estimateByPace: refusals come before any date", () => {
  it("refuses on a stale sweep", () => {
    const r = ask({ sweepAgeDays: 9 });
    expect(r).toMatchObject({ kind: "refused", reason: "stale-data" });
  });

  it("refuses a case that is not in filing order", () => {
    const r = ask({ status: "RFI ISSUED" });
    expect(r).toMatchObject({ kind: "refused", reason: "side-queue" });
  });

  it("refuses once the queue has passed the filing month", () => {
    const r = ask({ monthsBehindFrontier: -2 });
    expect(r).toMatchObject({ kind: "refused", reason: "overdue" });
    // The absence IS the answer here, so the detail must say what happened.
    expect((r as { detail: string }).detail).toContain("passed");
  });

  it("refuses when the queue position is unknown", () => {
    expect(ask({ casesAhead: null })).toMatchObject({
      kind: "refused",
      reason: "unknown-case",
    });
  });

  it("refuses when the pace could not be measured", () => {
    expect(ask({ pace: null })).toMatchObject({
      kind: "refused",
      reason: "pace-unmeasurable",
    });
  });

  it("refuses beyond the horizon instead of printing a date years out", () => {
    const r = ask({ casesAhead: 50_000_000 });
    expect(r).toMatchObject({ kind: "refused", reason: "beyond-horizon" });
    expect((r as { rawDays: number }).rawDays).toBeGreaterThan(MAX_HORIZON_DAYS);
  });

  it("checks staleness BEFORE the queue position", () => {
    // Order matters: a stale sweep makes every other input suspect, so a
    // reader must be told about the sweep rather than about their case.
    const r = ask({ sweepAgeDays: 9, casesAhead: null });
    expect(r).toMatchObject({ reason: "stale-data" });
  });
});

describe("estimateByPace: the queue-clear branch", () => {
  it("does NOT promise an imminent decision when the queue is clear", () => {
    const r = ask({ casesAhead: 10 });
    expect(r.kind).toBe("queue-clear");
    // Measured, U-shaped: less than a day's work ahead means a median
    // 34-day wait, LONGER than a case with three to ten days ahead.
    expect(r).toMatchObject({ medianDays: 34, p75Days: 81, p90Days: 149 });
  });

  it("fires on the pace NUMBER, not the pace object", () => {
    // `casesAhead <= pace` compared a number to an object, coerced to NaN,
    // and the branch never ran at all. A case exactly at the rate must hit it.
    const r = ask({ casesAhead: Math.floor(normal.pace) });
    expect(r.kind).toBe("queue-clear");
  });

  it("does not fire one case above the rate", () => {
    const r = ask({ casesAhead: Math.ceil(normal.pace) + 1 });
    expect(r.kind).toBe("estimate");
  });
});

describe("estimateByPace: the date and its band", () => {
  it("divides the queue by the calendar pace", () => {
    const r = ask({ casesAhead: 30_000 });
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.rawDays).toBe(Math.round(30_000 / normal.pace));
    expect(r.day).toBe(T + r.rawDays);
  });

  it("brackets the estimate with the band", () => {
    const r = ask({ casesAhead: 30_000 });
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.early).toBeLessThanOrEqual(r.day);
    expect(r.late).toBeGreaterThanOrEqual(r.day);
  });

  it("never places the early edge in the past", () => {
    const r = ask({ casesAhead: Math.round(normal.pace * 1.2) });
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.early).toBeGreaterThan(T);
  });

  it("floors a collapsed band at the measured fraction of the horizon", () => {
    // A metronome fortnight gives fast == slow and a one-day band at four
    // months out. Stable recent pace is not a certain forecast.
    const flat = mk(800).map((d) =>
      d.dayOfWeek === 0 || d.dayOfWeek === 6 ? d : { ...d, n: 800 },
    );
    const steady = measurePace(flat) as MeasuredPace;
    expect(steady.fast).toBeCloseTo(steady.slow, 6);
    const r = estimateByPace({
      today: T,
      casesAhead: 60_000,
      pace: steady,
      status: "ANALYST REVIEW",
      monthsBehindFrontier: 6,
      sweepAgeDays: 0,
    });
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    const width = r.late - r.early;
    const floor = Math.max(
      MIN_BAND_DAYS,
      Math.round(r.rawDays * MIN_BAND_FRACTION),
    );
    // `- 1` only for the two roundings in the late-heavy split, nothing else.
    expect(width).toBeGreaterThanOrEqual(floor - 1);
    // And the floor must actually be BINDING here, or this test would pass
    // against a build with no floor at all - which is how it was first
    // written: `min(floor, width) <= width` is true for every input.
    expect(steady.fast - steady.slow).toBeLessThan(1);
    expect(floor).toBeGreaterThan(MIN_BAND_DAYS);
  });

  it("grows a floored band LATE-heavy, not symmetrically", () => {
    // Misses run late far more often than early (35% vs 23% near-horizon):
    // an audit delays a case, nothing decides it sooner than the queue allows.
    const flat = mk(800).map((d) =>
      d.dayOfWeek === 0 || d.dayOfWeek === 6 ? d : { ...d, n: 800 },
    );
    const steady = measurePace(flat) as MeasuredPace;
    const r = estimateByPace({
      today: T,
      casesAhead: 60_000,
      pace: steady,
      status: "ANALYST REVIEW",
      monthsBehindFrontier: 6,
      sweepAgeDays: 0,
    });
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.late - r.day).toBeGreaterThan(r.day - r.early);
  });

  it("is monotonic: a longer queue never yields an earlier day", () => {
    let prev = -Infinity;
    for (const ahead of [5_000, 20_000, 60_000, 120_000, 200_000]) {
      const r = ask({ casesAhead: ahead });
      if (r.kind !== "estimate") continue;
      expect(r.day).toBeGreaterThanOrEqual(prev);
      prev = r.day;
    }
  });

  it("is monotonic in the pace: a faster DOL never yields a later day", () => {
    const slowPace = measurePace(mk(400)) as MeasuredPace;
    const fastPace = measurePace(mk(1200)) as MeasuredPace;
    const slow = ask({ pace: slowPace, casesAhead: 60_000 });
    const fast = ask({ pace: fastPace, casesAhead: 60_000 });
    if (slow.kind !== "estimate" || fast.kind !== "estimate") {
      throw new Error("expected estimates");
    }
    expect(fast.day).toBeLessThanOrEqual(slow.day);
  });

  it("carries NO fitted correction - the day is the raw division, plus late December's measured share", () => {
    // An earlier version subtracted a per-horizon median error. Deleting it
    // cost nothing at the horizons that exist (86% of the live queue is
    // under four months) and removed the last tunable number in the model.
    // A day that differs from casesAhead/pace (and the days a wait across
    // December 21 to 31 loses at DOL's measured share) means a constant crept back.
    for (const ahead of [12_000, 45_000, 90_000]) {
      const r = ask({ casesAhead: ahead });
      if (r.kind !== "estimate") continue;
      expect(r.day - T).toBe(Math.round(ahead / normal.pace) + yearEndDays(T, ahead, normal.pace));
    }
  });
});

describe("estimateByPace: a measured range wins where one exists", () => {
  const rows = [{ fromDays: 0, toDays: 14, earlyDays: -6, lateDays: 13 }];

  it("uses the measured edges at a measured distance", () => {
    const casesAhead = Math.round(normal.pace * 10);
    const r = ask({ casesAhead, measuredRange: rows });
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.rangeFrom).toBe("measured");
    expect(r.late).toBe(r.day + 13);
    expect(r.early).toBe(Math.max(T + 1, r.day - 6));
  });

  it("never opens the measured range in the past", () => {
    const r = ask({ casesAhead: Math.round(normal.pace * 2), measuredRange: rows });
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.early).toBe(T + 1);
    expect(r.early).toBeLessThanOrEqual(r.day);
  });

  it("keeps the pace rule at a distance nobody has measured", () => {
    const r = ask({ casesAhead: 30_000, measuredRange: rows });
    const plain = ask({ casesAhead: 30_000 });
    if (r.kind !== "estimate" || plain.kind !== "estimate") throw new Error("expected estimates");
    expect(r.rawDays).toBeGreaterThan(14);
    expect(r.rangeFrom).toBe("pace");
    expect([r.early, r.late]).toEqual([plain.early, plain.late]);
  });

  it("refuses exactly as before: a measured range never dates a case the rules refuse", () => {
    const r = ask({ casesAhead: 30_000, status: "RFI ISSUED", measuredRange: rows });
    expect(r.kind).toBe("refused");
  });
});

describe("no range is wider than MAX_BAND_DAYS", () => {
  it("cuts a wide range to a third before the date and two thirds after", () => {
    expect(boundRange(1138, 1100, 1214, 1001)).toEqual([1118, 1178]);
    expect(boundRange(1010, 1004, 1023, 1001)).toEqual([1004, 1023]);
    expect(boundRange(1005, 990, 1080, 1001)).toEqual([1001, 1061]);
  });

  it("bounds the pace rule far out", () => {
    const r = ask({ casesAhead: Math.round(normal.pace * 138) });
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.late - r.early).toBeLessThanOrEqual(MAX_BAND_DAYS);
    expect(r.early).toBeLessThanOrEqual(r.day);
    expect(r.late).toBeGreaterThanOrEqual(r.day);
  });

  it("bounds a measured range too", () => {
    const r = ask({ casesAhead: Math.round(normal.pace * 10), measuredRange: [{ fromDays: 0, toDays: 14, earlyDays: -40, lateDays: 90 }] });
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.late - r.early).toBeLessThanOrEqual(MAX_BAND_DAYS);
  });
});

/* ---- One rule: the calendar pace, plus late December (Dec 14 2026) ------------------------ */

/**
 * A dated 28-day window ending the day before `today`, at `wd` a DOL working day and `we` a weekend or holiday; `at`
 * overrides any day's count.
 */
const dated = (todayIso: string, wd: number, we: number, at: (iso: string) => number | null = () => null): DecisionDay[] =>
  Array.from({ length: 28 }, (_, i) => {
    const iso = dayFromNumber(dayNumber(todayIso) - 28 + i);
    const n = at(iso) ?? (isBusinessDay(iso) ? wd : we);
    return { dayOfWeek: new Date(`${iso}T00:00:00Z`).getUTCDay(), n, date: iso };
  });

describe("yearEndDays and seasonFactor: the twin of scripts/lib_pace_walk.py", () => {
  const fx = JSON.parse(readFileSync(join(process.cwd(), "scripts", "fixtures", "pace_walk.json"), "utf8")) as {
    yearEnd: { today: string; cases: number; rate: number; days: number }[];
    factors: { date: string; factor: number }[];
  };

  it.each(fx.yearEnd)("$cases cases at $rate a day from $today: late December adds $days", (c) => {
    expect(yearEndDays(dayNumber(c.today), c.cases, c.rate)).toBe(c.days);
  });

  it.each(fx.factors)("$date counts $factor of a normal weekday", (f) => {
    expect(seasonFactor(f.date)).toBe(f.factor);
  });
});

describe("estimateByPace: the cases ahead over the calendar pace, plus late December", () => {
  const today = "2026-11-03";
  const pace = measurePace(dated(today, 760, 5)) as MeasuredPace;
  const at = (casesAhead: number, p = pace, from = today) =>
    estimateByPace({ today: dayNumber(from), casesAhead, pace: p, status: "ANALYST REVIEW", monthsBehindFrontier: 4, sweepAgeDays: 0 });

  it("dates a wait that ends before December 21 by the pace alone, Thanksgiving and all", () => {
    // Replayed on the scorecard's frozen predictions, walking each holiday as a closed day was further off than
    // this (692 graded, 0.4 days on average): the window's holidays already stand for the ones ahead.
    const r = at(20_000);
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(dayFromNumber(r.day) < "2026-12-21").toBe(true);
    expect(r.rawDays).toBe(Math.round(20_000 / pace.pace));
    expect(r.holidayDays).toBe(0);
  });

  it("adds late December's slower days to a wait that crosses them", () => {
    const r = at(36_061);
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    const added = yearEndDays(dayNumber(today), 36_061, pace.pace);
    expect(added).toBeGreaterThan(0);
    expect(r.holidayDays).toBe(added);
    expect(r.rawDays).toBe(Math.round(36_061 / pace.pace) + added);
  });

  it("adds nothing in a stretch with no late December", () => {
    const march = "2027-03-01";
    const r = at(7_600, measurePace(dated(march, 760, 5)) as MeasuredPace, march);
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.holidayDays).toBe(0);
  });

  it("measures January's pace as if late December had run at a normal day's", () => {
    // A window holding Dec 21 to 31 at their share counts each back to a normal weekday, so the slowdown isn't
    // charged twice: once in the pace and again where a date crosses it.
    const slowed = measurePace(dated("2027-01-08", 760, 5, (iso) => (iso >= "2026-12-21" && iso <= "2026-12-31" && isBusinessDay(iso) ? 760 * LATE_DECEMBER : null))) as MeasuredPace;
    // A normal window's pace: 760 a weekday, 5 a weekend day.
    expect(slowed.pace).toBeCloseTo((760 * 5 + 5 * 2) / 7, 6);
    const march = measurePace(dated("2027-03-29", 760, 5)) as MeasuredPace;
    expect(slowed.pace).toBeCloseTo(march.pace, 6);
  });

  it("keeps the band around the date, each edge dated by the same rule", () => {
    const r = at(36_061);
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.early).toBeLessThanOrEqual(r.day);
    expect(r.late).toBeGreaterThanOrEqual(r.day);
    expect(r.late - r.early).toBeLessThanOrEqual(MAX_BAND_DAYS);
  });

  it("dates an undated window by the same rule", () => {
    const r = ask({ casesAhead: 30_000 });
    if (r.kind !== "estimate") throw new Error("expected an estimate");
    expect(r.rawDays).toBe(Math.round(30_000 / normal.pace) + yearEndDays(T, 30_000, normal.pace));
  });
});
