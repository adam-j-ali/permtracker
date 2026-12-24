/**
 * How well "at the past pace it reaches your date in about N months" has held
 * on past bulletins: scripts/backtest_bulletin.py replays the arithmetic on
 * every bulletin since October 2016 and stores perm_docs['bulletin_backtest'].
 *
 * The green card line and the I-485 tool print the sentence beside their own
 * figure, because a bulletin moves in jumps and the long-run pace cannot see
 * them: measured Oct 7 2026, a date a year past the cutoff was typically about
 * 7 months off and within a quarter of the real wait 1 time in 4.
 *
 * Plain module, pure functions.
 */

import type { PlanFigures } from "@/lib/perm";

export interface GapResult {
  readers: number;
  reached: number;
  typicalMissMonths: number;
  withinQuarterShare: number;
  /**
   * The real wait as a multiple of the pace's months, at the quarter, half and three-quarter marks of past readers
   * (scripts/backtest_bulletin.py `ratio_marks`). Null where too few readers came current to place the mark.
   */
  marks?: WaitMarks;
}

export interface WaitMarks {
  fast: number | null;
  typical: number | null;
  slow: number | null;
}

function readMarks(v: unknown): WaitMarks | undefined {
  if (!v || typeof v !== "object") return undefined;
  const m = v as Record<string, unknown>;
  const one = (x: unknown) => (typeof x === "number" && x > 0 && x < 100 ? x : null);
  const out = { fast: one(m.fast), typical: one(m.typical), slow: one(m.slow) };
  return out.fast === null && out.typical === null ? undefined : out;
}

/** Keyed by days past the cutoff, as tested: 90, 180, 365 and 730. */
export type BulletinCheck = Record<number, GapResult>;

/** The employment lines' test, or with `part` "family" the family lines' own, kept in the same stored result. */
export function parseBulletinCheck(json: string, part?: "family"): BulletinCheck | null {
  let d: unknown;
  try {
    d = JSON.parse(json);
  } catch {
    return null;
  }
  type Tested = { byGap?: Record<string, Record<string, unknown>> } | null | undefined;
  const by = (part ? (d as { family?: Tested } | null)?.family : (d as Tested))?.byGap;
  if (!by || typeof by !== "object") return null;
  const out: BulletinCheck = {};
  for (const [gap, r] of Object.entries(by)) {
    const g = Number(gap);
    if (!Number.isInteger(g) || g <= 0 || !r) continue;
    const { readers, reached, typicalMissMonths, withinQuarterShare } = r;
    if (
      typeof readers === "number" && readers > 0 &&
      typeof reached === "number" &&
      typeof typicalMissMonths === "number" && typicalMissMonths >= 0 &&
      typeof withinQuarterShare === "number" && withinQuarterShare >= 0 && withinQuarterShare <= 1
    ) {
      const marks = readMarks(r.ratioMarks);
      out[g] = { readers, reached, typicalMissMonths, withinQuarterShare, ...(marks ? { marks } : {}) };
    }
  }
  return Object.keys(out).length ? out : null;
}

/** The tested distance nearest a reader's own gap, on a log scale (a year is nearer two years than three months). */
export function nearestGap(check: BulletinCheck, gapDays: number): number | null {
  const gaps = Object.keys(check).map(Number);
  if (gaps.length === 0 || !(gapDays > 0)) return null;
  return gaps.reduce((best, g) => (Math.abs(Math.log(g / gapDays)) < Math.abs(Math.log(best / gapDays)) ? g : best));
}

/**
 * A figure of the backtest at the reader's own distance past the cutoff: in a straight line between the two tested
 * distances around it, and the end one's own before the first and after the last. Taking the nearest tested distance
 * everywhere jumped halfway between two of them, so a priority date a month later could be told an earlier month.
 * Where one side has no figure, the nearest tested distance decides, so nothing is drawn towards a gap in the record.
 */
function atGap(check: BulletinCheck, gapDays: number, read: (r: GapResult) => number | null): number | null {
  const nearest = nearestGap(check, gapDays);
  if (nearest === null) return null;
  const gaps = Object.keys(check).map(Number);
  const below = gaps.filter((g) => g <= gapDays);
  const above = gaps.filter((g) => g > gapDays);
  if (below.length === 0 || above.length === 0) return read(check[nearest]!);
  const lo = Math.max(...below);
  const hi = Math.min(...above);
  const a = read(check[lo]!);
  const b = read(check[hi]!);
  if (a === null || b === null) return read(check[nearest]!);
  return a + ((gapDays - lo) / (hi - lo)) * (b - a);
}

/** How far off the cutoff's pace has been at a distance past the cutoff, from the bulletin backtest. */
export function missFrom(check: BulletinCheck | null): PlanFigures["missMonthsAt"] {
  return check ? (gapDays) => atGap(check, gapDays, (r) => r.typicalMissMonths) : null;
}

const DISTANCE: Record<number, string> = {
  90: "about three months",
  180: "about six months",
  365: "about a year",
  730: "about two years",
};

/** "1 time in 4": a share as the nearest plain fraction a reader can hold. */
function timesIn(share: number): string {
  if (share >= 0.9) return "almost every time";
  if (share >= 0.45) return `${Math.round(share * 10)} times in 10`;
  const n = Math.max(2, Math.round(1 / Math.max(share, 0.05)));
  return `1 time in ${n}`;
}

/**
 * The sentence, or null when there is no test for this reader: no doc, or a
 * date already current (nothing to estimate).
 */
export function bulletinCheckSentence(check: BulletinCheck | null, gapDays: number): string | null {
  if (!check) return null;
  const g = nearestGap(check, gapDays);
  if (g === null) return null;
  const r = check[g]!;
  const miss = Math.round(r.typicalMissMonths);
  return (
    `Tested on ${r.readers.toLocaleString("en-US")} past bulletin readings: for a date ${DISTANCE[g] ?? `${g} days`} past the ` +
    `cutoff, this pace was typically ${miss} month${miss === 1 ? "" : "s"} off, and within a quarter of the real wait ` +
    `${timesIn(r.withinQuarterShare)}.`
  );
}

/**
 * The reader's own wait, three ways, from how past readers this far behind fared: the pace's months times each
 * measured mark at that distance. Null without marks for the nearest one tested; `slow` null when too few came
 * current to say.
 *
 * A mark only one side of the reader's distance has comes from the nearest test while the others are drawn between the
 * two, so it can land on the wrong side of the typical one: it's left out there. Taking all three from the nearest
 * test instead would jump halfway between two distances, and tell a later priority date an earlier month.
 */
export function waitMarks(check: BulletinCheck | null, gapDays: number, paceMonths: number): WaitMarks | null {
  if (!check || !(paceMonths > 0)) return null;
  const g = nearestGap(check, gapDays);
  if (g === null || !check[g]?.marks) return null;
  const times = (mark: keyof WaitMarks) => {
    const x = atGap(check, gapDays, (r) => r.marks?.[mark] ?? null);
    return x === null ? null : Math.round(paceMonths * x * 10) / 10;
  };
  const typical = times("typical");
  const fast = times("fast");
  const slow = times("slow");
  const middle = typical ?? fast;
  return {
    fast: fast !== null && typical !== null && fast > typical ? null : fast,
    typical,
    slow: slow !== null && middle !== null && slow < middle ? null : slow,
  };
}
