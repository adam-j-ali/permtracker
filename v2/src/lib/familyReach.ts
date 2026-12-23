/**
 * When the final action date may reach a family priority date: the family charts' own pace (reachOf, the place-in-line
 * page's rule), widened by how far off that pace was when replayed on past family bulletins
 * (scripts/backtest_bulletin.py, `family`). A date farther past the cutoff than the replay covered gets its size in
 * years and no months, because a tested miss for two years says nothing exact about fifteen.
 */
import { bulletinCheckSentence, missFrom, type BulletinCheck } from "@/lib/bulletinCheck";
import { windowFromToday } from "@/lib/greenCard/home";
import type { PaceBasis } from "@/lib/perm";
import { reachOf } from "@/lib/placeInLine";
import { daysBetween, DAYS_PER_MONTH_2DP } from "@/lib/time";

/** Each family line's pace, keyed `F2A|mexico`, the bulletin month every pace ends at, and how it held on past bulletins. */
export interface FamilyLinePace {
  /** The newest bulletin month the family charts hold, `YYYY-MM`. */
  month: string;
  pace: Record<string, PaceBasis>;
  /** The replay's result; null or absent before it has run. */
  check?: BulletinCheck | null;
}

/** The farthest past the cutoff the replay tested is two years; half as far again is still near it. */
const TESTED_DAYS = 3 * 365;

export type FamilyReach =
  | { kind: "none" | "now" | "shut" | "stalled" }
  /** `when` follows "reach your priority date": "in December 2028", "from May to July 2029", "in about 14 years". */
  | { kind: "ahead"; when: string; far: boolean; tested: string | null };

/** When the months are said after "reach your priority date". */
export function reachWords(reach: { low: string; high: string }, today: string): string {
  const w = windowFromToday(reach.low, reach.high, today);
  return w.startsWith("by ") ? w : `${w.includes(" to ") ? "from" : "in"} ${w}`;
}

export function familyReach(family: FamilyLinePace, category: string, country: string, priorityDate: string, today: string): FamilyReach {
  const cell = family.pace[`${category}|${country}`];
  const check = family.check ?? null;
  const reach = reachOf(cell, priorityDate, family.month, missFrom(check));
  if (!cell || !reach) return { kind: "none" };
  if (reach.kind !== "window") return { kind: reach.kind };
  const gap = cell.latest.kind === "date" ? daysBetween(cell.latest.iso, priorityDate) : 0;
  if (gap > TESTED_DAYS) {
    const years = Math.max(1, Math.round(daysBetween(today, reach.mid) / (DAYS_PER_MONTH_2DP * 12)));
    return {
      kind: "ahead",
      when: `in about ${years} ${years === 1 ? "year" : "years"}`,
      far: true,
      tested: "We could test that pace only on dates up to two years past a cutoff. Yours is farther, so take it as a rough size.",
    };
  }
  return { kind: "ahead", when: reachWords(reach, today), far: false, tested: bulletinCheckSentence(check, gap) };
}
