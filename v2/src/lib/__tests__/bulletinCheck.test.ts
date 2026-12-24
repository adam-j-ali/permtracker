import { describe, expect, it } from "vitest";

import { bulletinCheckSentence, missFrom, nearestGap, parseBulletinCheck, waitMarks } from "../bulletinCheck";

// The stored doc of Oct 7 2026, trimmed to what the reader uses.
const DOC = JSON.stringify({
  byGap: {
    "90": { readers: 1829, reached: 1734, typicalMissMonths: 2.1, withinQuarterShare: 0.595 },
    "180": { readers: 1829, reached: 1657, typicalMissMonths: 3.9, withinQuarterShare: 0.403 },
    "365": { readers: 1829, reached: 1539, typicalMissMonths: 7.7, withinQuarterShare: 0.23 },
    "730": { readers: 1829, reached: 1187, typicalMissMonths: 13.1, withinQuarterShare: 0.145 },
  },
});

// The stored test's marks as of Dec 2026: two years past the cutoff has no slow mark.
const MARKED = parseBulletinCheck(
  JSON.stringify({
    byGap: {
      "90": { readers: 1877, reached: 1747, typicalMissMonths: 2.1, withinQuarterShare: 0.598, ratioMarks: { fast: 0.65, typical: 1.45, slow: 3.16 } },
      "180": { readers: 1877, reached: 1664, typicalMissMonths: 3.9, withinQuarterShare: 0.403, ratioMarks: { fast: 0.53, typical: 1.27, slow: 3.2 } },
      "365": { readers: 1877, reached: 1558, typicalMissMonths: 7.7, withinQuarterShare: 0.23, ratioMarks: { fast: 0.49, typical: 1.17, slow: 2.96 } },
      "730": { readers: 1877, reached: 1218, typicalMissMonths: 13.4, withinQuarterShare: 0.141, ratioMarks: { fast: 0.45, typical: 1.45, slow: null } },
    },
  }),
)!;

describe("bulletinCheck", () => {
  const check = parseBulletinCheck(DOC)!;

  it("reads the backtest's result per distance", () => {
    expect(Object.keys(check)).toEqual(["90", "180", "365", "730"]);
    expect(parseBulletinCheck("nope")).toBeNull();
    expect(parseBulletinCheck(JSON.stringify({ byGap: { "90": { readers: 0 } } }))).toBeNull();
  });

  it("picks the nearest tested distance on a log scale", () => {
    expect(nearestGap(check, 30)).toBe(90);
    expect(nearestGap(check, 400)).toBe(365);
    // 530 days: nearer a year than two years by ratio.
    expect(nearestGap(check, 500)).toBe(365);
    expect(nearestGap(check, 3000)).toBe(730);
    expect(nearestGap(check, 0)).toBeNull();
  });

  it("says how the pace did, plainly", () => {
    expect(bulletinCheckSentence(check, 380)).toBe(
      "Tested on 1,829 past bulletin readings: for a date about a year past the cutoff, this pace was typically 8 months off, and within a quarter of the real wait 1 time in 4.",
    );
    expect(bulletinCheckSentence(check, 80)).toContain("about three months past the cutoff, this pace was typically 2 months off, and within a quarter of the real wait 6 times in 10.");
    expect(bulletinCheckSentence(null, 380)).toBeNull();
    expect(bulletinCheckSentence(check, 0)).toBeNull();
  });

  it("gives the reader's own wait three ways from the measured marks, and nothing it can't place", () => {
    // The Oct 31 2026 run: a year past the cutoff, fast 0.49, typical 1.18, slow 2.93; two years, no slow mark.
    const marked = parseBulletinCheck(
      JSON.stringify({
        byGap: {
          "365": { readers: 1853, reached: 1544, typicalMissMonths: 7.6, withinQuarterShare: 0.229, ratioMarks: { fast: 0.49, typical: 1.18, slow: 2.93 } },
          "730": { readers: 1853, reached: 1218, typicalMissMonths: 13.4, withinQuarterShare: 0.141, ratioMarks: { fast: 0.44, typical: 1.43, slow: null } },
        },
      }),
    )!;
    expect(waitMarks(marked, 380, 20)).toEqual({ fast: 9.8, typical: 23.8, slow: 58.6 });
    expect(waitMarks(marked, 900, 30)).toEqual({ fast: 13.2, typical: 42.9, slow: null });
    // A doc written before the marks existed has none: nothing is said.
    expect(waitMarks(check, 380, 20)).toBeNull();
    expect(waitMarks(marked, 380, 0)).toBeNull();
  });

  it("never tells a later priority date an earlier month, at any distance past the cutoff", () => {
    // Arrange: a line that moves about as fast as any measured has, 35 days a month, and the stored test's marks.
    const marked = MARKED;
    const miss = missFrom(marked)!;
    let last = { low: 0, high: 0, fast: 0, typical: 0 };
    for (let gap = 1; gap <= 1500; gap += 1) {
      // Act
      const months = gap / 35;
      const off = miss(gap)!;
      const own = waitMarks(marked, gap, months)!;
      const now = { low: Math.max(0, months - off), high: months + off, fast: own.fast!, typical: own.typical! };
      // Assert
      for (const k of ["low", "high", "fast", "typical"] as const) expect(now[k], `${k} at ${gap} days`).toBeGreaterThanOrEqual(last[k] - 1e-9);
      last = now;
    }
    expect([miss(90), miss(365), miss(5000)]).toEqual([2.1, 7.7, 13.4]);
  });

  /** Every distance of a record, for a line moving 35 days a month. */
  const ordered = (record: ReturnType<typeof parseBulletinCheck>) => {
    for (let gap = 1; gap <= 1500; gap += 1) {
      const m = waitMarks(record, gap, gap / 35);
      if (!m) continue;
      const said = [m.fast, m.typical, m.slow].filter((x) => x !== null);
      expect(said, `at ${gap} days`).toEqual([...said].sort((a, b) => a - b));
    }
  };

  it("never prints the slow mark sooner than the typical one, where only one side has a slow mark", () => {
    const row = (ratioMarks: object) => ({ readers: 900, reached: 700, typicalMissMonths: 5, withinQuarterShare: 0.2, ratioMarks });
    const record = parseBulletinCheck(JSON.stringify({ byGap: { "365": row({ fast: 0.9, typical: 2.5, slow: null }), "730": row({ fast: 0.4, typical: 1.1, slow: 1.3 }) } }))!;
    ordered(record);
    // Nearer the two-year test: its slow mark is under the typical one here, so it isn't said until it can be.
    expect(waitMarks(record, 540, 10)!.slow).toBeNull();
    expect(waitMarks(record, 725, 10)!.slow).toBe(13);
  });

  it("keeps the three marks in order at every distance of the stored record", () => {
    ordered(MARKED);
    // A year past, the slow mark is there; past the middle it's gone, as two years have none.
    expect(waitMarks(MARKED, 400, 10)!.slow).toBe(29.6);
    expect(waitMarks(MARKED, 700, 10)!.slow).toBeNull();
  });
});
