import { IV_CATEGORIES, type IvCategory } from "@/lib/consular/scheduling";
import { isFamilyBased, type CaseBasis } from "@/lib/perm";
import { monthFromIndex, monthIndex } from "@convex/lib/months";

/**
 * When NVC should reach a case at a consulate, from State's IV Scheduling Status Tool (src/lib/consular/scheduling.ts):
 * each monthly update names the month of documentarily complete cases NVC is scheduling interviews for at the post.
 * A case complete in or before that month is being scheduled now. A later one waits for that month to move up to it,
 * and how fast it has moved at this post over the last 6 and the last 12 months gives the early and the late month.
 *
 * It's NVC's paperwork queue: it says when the interview should be scheduled, not whether the post is holding
 * interviews, and a preference case also needs a current priority date. The page says both.
 */

/** The kind of case State's scheduling table reads a saved case under: an immediate relative is its own column. */
export function ivKindOf(c: { caseBasis?: CaseBasis | null; familyCategory?: string | null }): IvCategory {
  if (!isFamilyBased(c)) return "employment";
  return c.familyCategory === "IR" ? "immediate" : "family";
}

/** One of State's updates for one post and one kind of case: its day, and the month it showed, or null for none. */
export interface SchedulingReading {
  asOf: string;
  month: string | null;
}

export type SchedulingEstimate =
  /** No month shown, too little history for a pace, or no case month given. */
  | { kind: "unknown"; scheduling?: string; asOf?: string }
  /** The case's month is in or before the month being scheduled. */
  | { kind: "now"; scheduling: string; asOf: string }
  /** The post schedules its own update's month: no backlog on paper. */
  | { kind: "current"; scheduling: string; asOf: string }
  /** The month being scheduled hasn't moved in the windows read. */
  | { kind: "stalled"; scheduling: string; asOf: string; sinceMonths: number }
  /** Over ten years at the post's quicker pace: said as that, never a month. */
  | { kind: "beyond"; scheduling: string; asOf: string; gapMonths: number }
  | {
      kind: "estimate";
      scheduling: string;
      asOf: string;
      /** Months of cases between the month being scheduled and the case's month. */
      gapMonths: number;
      /** Months of cases the post moved a calendar month: the quicker and the slower of the 6 and 12 month windows. */
      pace: { fast: number; slow: number };
      /** The month NVC should reach the case at each pace; late is null when the slower window didn't move. */
      reach: { early: string; late: string | null };
    };

/** The windows the pace is read over, in months back from the newest update. */
export const PACE_WINDOWS = [6, 12] as const;
/** A window shorter than this many months of updates has no pace. */
export const PACE_MIN_SPAN = 3;
/** Past this many months the estimate says "over ten years" instead of a month. */
export const ESTIMATE_MAX_MONTHS = 120;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Months of cases moved per calendar month, from the update about `window` months before the newest to the newest. */
function paceOver(readings: readonly Required<{ asOf: string; month: string }>[], window: number): number | null {
  const newest = readings[readings.length - 1]!;
  const end = monthIndex(newest.asOf);
  const start = readings.find((r) => monthIndex(r.asOf) >= end - window);
  if (!start) return null;
  const span = end - monthIndex(start.asOf);
  if (span < PACE_MIN_SPAN) return null;
  return Math.round(((monthIndex(newest.month) - monthIndex(start.month)) / span) * 100) / 100;
}

export function estimateScheduling(readings: readonly SchedulingReading[], caseMonth: string): SchedulingEstimate {
  const known = readings
    .filter((r): r is { asOf: string; month: string } => r.month !== null && MONTH_RE.test(r.month))
    .slice()
    .sort((a, b) => a.asOf.localeCompare(b.asOf));
  const newest = known[known.length - 1];
  if (!newest) return { kind: "unknown" };
  const scheduling = newest.month;
  const asOf = newest.asOf;
  if (!MONTH_RE.test(caseMonth)) return { kind: "unknown", scheduling, asOf };

  const gapMonths = monthIndex(caseMonth) - monthIndex(scheduling);
  if (gapMonths <= 0) return { kind: "now", scheduling, asOf };
  if (monthIndex(scheduling) >= monthIndex(asOf)) return { kind: "current", scheduling, asOf };

  const paces = PACE_WINDOWS.map((w) => paceOver(known, w)).filter((p): p is number => p !== null);
  if (paces.length === 0) return { kind: "unknown", scheduling, asOf };
  const fast = Math.max(...paces);
  const slow = Math.min(...paces);
  if (fast <= 0) {
    // How long the month shown has stood still, back to the first update that showed it.
    let first = known.length - 1;
    while (first > 0 && known[first - 1]!.month === scheduling) first -= 1;
    return { kind: "stalled", scheduling, asOf, sinceMonths: monthIndex(asOf) - monthIndex(known[first]!.asOf) };
  }
  const soonest = Math.ceil(gapMonths / fast);
  if (soonest > ESTIMATE_MAX_MONTHS) return { kind: "beyond", scheduling, asOf, gapMonths };
  const from = monthIndex(asOf);
  const latest = slow > 0 ? Math.ceil(gapMonths / slow) : null;
  return {
    kind: "estimate",
    scheduling,
    asOf,
    gapMonths,
    pace: { fast, slow },
    reach: {
      early: monthFromIndex(from + soonest),
      late: latest === null || latest > ESTIMATE_MAX_MONTHS ? null : monthFromIndex(from + latest),
    },
  };
}

/** A post's history (src/lib/db/consularPosts.ts PostDetail.history) as each kind of case's readings, oldest first. */
export function schedulingReadings(
  history: readonly { asOf: string; cells: Record<IvCategory, { month: string | null }> }[],
): Record<IvCategory, SchedulingReading[]> {
  const out = Object.fromEntries(IV_CATEGORIES.map((c) => [c, [] as SchedulingReading[]])) as Record<IvCategory, SchedulingReading[]>;
  for (const r of history) for (const c of IV_CATEGORIES) out[c].push({ asOf: r.asOf, month: r.cells[c]?.month ?? null });
  return out;
}
