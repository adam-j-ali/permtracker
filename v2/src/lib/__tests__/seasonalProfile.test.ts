import { describe, expect, it } from "vitest";

import { medianOffset } from "../employerPrograms";
import { medianOfCounts, seasonalTotalsFromStored, type SeasonalStoredRow } from "../seasonalProfile";

/**
 * The employer page's seasonal line from the precomputed table: a page sums its spellings, and the median comes from
 * each spelling's counts per hourly wage, walked in order to the wage the live read's ORDER BY wage OFFSET finds.
 */

/** The live read's median: every wage in a sorted list, the one at medianOffset. */
function offsetMedian(wages: number[]): number | null {
  if (wages.length === 0) return null;
  return [...wages].sort((a, b) => a - b)[medianOffset(wages.length)]!;
}

/** A spelling's wage counts, as the builder stores them: ascending, one pair per distinct wage. */
function countsOf(wages: number[]): [number, number][] {
  const m = new Map<number, number>();
  for (const w of wages) m.set(w, (m.get(w) || 0) + 1);
  return [...m.entries()].sort((a, b) => a[0] - b[0]);
}

function row(slug: string, wages: number[], extra: Partial<SeasonalStoredRow> = {}): SeasonalStoredRow {
  return {
    employer_slug: slug,
    applications: String(wages.length + 1),
    wage_n: String(wages.length),
    certified: "10",
    wages: JSON.stringify(countsOf(wages)),
    ...extra,
  };
}

/** A small deterministic generator (mulberry32, in 32-bit integer steps), so a failure names a case that can be run again. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("medianOfCounts", () => {
  it("finds the wage the OFFSET read finds, odd and even counts alike", () => {
    expect(medianOfCounts([[15, 1], [16.08, 2]])).toBe(16.08);
    expect(medianOfCounts([[15, 2], [16.08, 2]])).toBe(15);
    expect(medianOfCounts([[17.2, 1]])).toBe(17.2);
  });

  it("is null with no wages", () => {
    expect(medianOfCounts([])).toBeNull();
  });

  it("walks the wages in order even when spellings hand them over unsorted and repeated", () => {
    expect(medianOfCounts([[18, 1], [15, 1], [16, 1], [15, 1]])).toBe(15);
  });

  it("equals the OFFSET median over the same wages split across spellings, on 500 drawn cases", () => {
    const rand = seeded(29);
    let medians = 0;
    for (let c = 0; c < 500; c++) {
      const all: number[] = [];
      const pairs: [number, number][] = [];
      const spellings = 1 + Math.floor(rand() * 4);
      for (let s = 0; s < spellings; s++) {
        const own = Array.from({ length: Math.floor(rand() * 12) }, () => Math.round((10 + rand() * 8) * 100) / 100);
        all.push(...own);
        pairs.push(...countsOf(own));
      }
      expect(medianOfCounts(pairs), `case ${c}`).toBe(offsetMedian(all));
      if (all.length >= 3) medians++;
    }
    // The draw is a real test only if most cases hold enough wages for the middle to differ from the first.
    expect(medians).toBeGreaterThan(300);
  });
});

describe("seasonalTotalsFromStored", () => {
  const live = (...counts: [string, number][]) => counts.map(([employer_slug, applications]) => ({ employer_slug, applications: String(applications) }));

  it("sums the spellings and takes the median over all their wages", () => {
    const stored = [row("acme-farms", [15, 16.08, 16.08]), row("acme-farms-llc", [17.2])];
    expect(seasonalTotalsFromStored(live(["acme-farms", 4], ["acme-farms-llc", 2]), stored)).toEqual({
      published: 6,
      wageN: 4,
      certified: 20,
      medianHourlyWage: 16.08,
    });
  });

  it("leaves the certified workers null only when no spelling has any, as SUM does", () => {
    const stored = [row("a", [15], { certified: null }), row("b", [16], { certified: "3" })];
    expect(seasonalTotalsFromStored(live(["a", 2], ["b", 2]), stored)?.certified).toBe(3);
    const none = [row("a", [15], { certified: null })];
    expect(seasonalTotalsFromStored(live(["a", 2]), none)?.certified).toBeNull();
  });

  it("is zero, with no median, for an employer with no seasonal filings", () => {
    expect(seasonalTotalsFromStored([], [])).toEqual({ published: 0, wageN: 0, certified: null, medianHourlyWage: null });
  });

  it("gives way to the live read when a spelling has filings but no stored row (newer than the build)", () => {
    expect(seasonalTotalsFromStored(live(["acme-farms", 4], ["acme-farms-new", 1]), [row("acme-farms", [15, 16, 17])])).toBeNull();
  });

  it("gives way when a spelling's count moved since the build (a load the builder hasn't caught up with)", () => {
    expect(seasonalTotalsFromStored(live(["acme-farms", 5]), [row("acme-farms", [15, 16, 17])])).toBeNull();
  });

  it("gives way when the table holds a spelling whose filings are gone", () => {
    expect(seasonalTotalsFromStored(live(["a", 2]), [row("a", [15]), row("b", [16])])).toBeNull();
  });

  it("gives way when a stored wage list doesn't add up to its count, or isn't a list of pairs", () => {
    expect(seasonalTotalsFromStored(live(["a", 3]), [row("a", [15, 16], { wage_n: "3" })])).toBeNull();
    expect(seasonalTotalsFromStored(live(["a", 3]), [row("a", [15, 16], { wages: "not json" })])).toBeNull();
    expect(seasonalTotalsFromStored(live(["a", 3]), [row("a", [15, 16], { wages: '[["15", 2]]' })])).toBeNull();
    expect(seasonalTotalsFromStored(live(["a", 3]), [row("a", [15, 16], { wages: null })])).toBeNull();
  });

  it("reads a spelling with no hourly wage as no median, not as a broken row", () => {
    const stored = [row("a", [], { applications: "2", wage_n: "0" })];
    expect(seasonalTotalsFromStored(live(["a", 2]), stored)).toEqual({ published: 2, wageN: 0, certified: 10, medianHourlyWage: null });
  });
});
