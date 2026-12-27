/**
 * The USCIS estimates people were shown on their own cases (convex/estimateRecords.ts), graded as totals for the public
 * scorecard. The first range a case was shown for a step is the one graded, and only once the range and GRACE_DAYS have
 * passed: grading each as it's decided would fill the score with the early decisions first. A case with no decision by
 * then is a miss. An exception (a request for evidence, a notice of intent to deny, a move to another office) is counted
 * apart, and so is USCIS's own posted time, which isn't our estimate.
 *
 * Only totals leave the server, and never a count under SMALL: a grade is the whole-number share decided inside, with
 * none of its parts. With few graded that share and the count still give the number on each side, so a side of 1 to 9 is
 * said in words and no share is sent.
 */
import { v } from "convex/values";

import { PERSONAL_ONLY_BASES, isCaseBasis } from "./perm/greenCard";
import { datedByKind } from "./petitionKind";
import { metException, scoreEstimate, type EstimateShown } from "./estimateScore";
import { dayFromNumber, dayNumber } from "./time";

/** As the scorecard's own floor (src/lib/scorecard/score.ts, held equal by its test). */
export const MIN_GRADED = 30;
/** Days after a range ends for a decision made inside it to reach the case. */
export const GRACE_DAYS = 14;
/** A count of people under this is never printed. */
export const SMALL = 10;

export const TOTAL_GROUPS = ["i140", "i140Posted", "i485", "i485Posted"] as const;
export type TotalGroup = (typeof TOTAL_GROUPS)[number];

export interface ShownEstimate extends EstimateShown {
  basis: string;
}

export type Graded =
  | { group: TotalGroup; result: "inside" | "early" | "late" | "undecided" | "exception" }
  /** Its range, or the days after it, haven't passed: the day it can be graded. */
  | { group: TotalGroup; result: "ahead"; readable: string };

/** Ranges dated from the exception itself: the clock an answered request restarts, and an office move's. */
const EXCEPTION_BASES: ReadonlySet<string> = new Set(["rfe", "office-transfer"]);

/** One shown estimate against its case as it stands; null when it isn't one the scorecard grades. */
export function gradeShown(shown: ShownEstimate, c: Record<string, unknown>, today: string): Graded | null {
  // Premium processing's days are USCIS's own guarantee, so they grade nothing of ours.
  if ((shown.step !== "i140" && shown.step !== "i485") || shown.basis === "premium") return null;
  if (c.isSample === true || c.deletedAt !== undefined) return null;
  if ((isCaseBasis(c.caseBasis) && PERSONAL_ONLY_BASES.has(c.caseBasis)) || datedByKind(shown, c)) return null;
  const score = scoreEstimate(shown, c);
  if (!score) {
    const decided = shown.step === "i140" ? (c.i140ApprovalDate ?? c.i140DenialDate) : (c.i485ApprovalDate ?? c.i485DenialDate);
    // Decided before it was shown, or closed with no decision coming.
    if (decided || c.caseStatus === "closed") return null;
  }
  const group: TotalGroup = shown.basis === "posted" ? `${shown.step}Posted` : shown.step;
  const readable = dayFromNumber(dayNumber(shown.to) + GRACE_DAYS);
  if (readable > today) return { group, result: "ahead", readable };
  if (EXCEPTION_BASES.has(shown.basis) || (score ? score.exception : metException(shown, c, today))) return { group, result: "exception" };
  return { group, result: score ? score.outcome : "undecided" };
}

export interface GroupTotals {
  inside: number;
  early: number;
  late: number;
  undecided: number;
  exceptions: number;
  ahead: number;
  /** The soonest days the ones ahead can be graded, at most MIN_GRADED of them. */
  next: string[];
}
export type Totals = Partial<Record<TotalGroup, GroupTotals>>;

const group = v.optional(
  v.object({ inside: v.number(), early: v.number(), late: v.number(), undecided: v.number(), exceptions: v.number(), ahead: v.number(), next: v.array(v.string()) }),
);
export const estimateTotalsValidator = v.object({ i140: group, i140Posted: group, i485: group, i485Posted: group });

export const emptyTotals = (): Totals => ({});

export function addTo(t: Totals, g: Graded): Totals {
  const was = t[g.group] ?? { inside: 0, early: 0, late: 0, undecided: 0, exceptions: 0, ahead: 0, next: [] };
  const now = { ...was };
  if (g.result === "ahead") {
    now.ahead += 1;
    now.next = [...was.next, g.readable].sort().slice(0, MIN_GRADED);
  } else if (g.result === "exception") now.exceptions += 1;
  else now[g.result] += 1;
  return { ...t, [g.group]: now };
}

export interface PublicTotal {
  group: TotalGroup;
  /** Null is a count from 1 to 9 ("fewer than 10"). */
  recorded: number | null;
  graded: number | null;
  exceptions: number | null;
  /** The share decided inside the range, to the whole percent; which side is under SMALL when one is; null under MIN_GRADED. */
  inside: number | "few" | "all but few" | null;
  /** Under MIN_GRADED, the first day enough ranges will have ended; null when too few are recorded to say. */
  readableOn: string | null;
}

/** A share to the whole percent, never 0% or 100% unless it's exactly that. */
function wholeShare(k: number, n: number): number {
  const pct = Math.round((k / n) * 100);
  return (k === 0 || k === n ? pct : Math.min(99, Math.max(1, pct))) / 100;
}

/** What the page may print, one row per group with anything recorded. */
export function publicTotals(t: Totals): PublicTotal[] {
  const count = (n: number) => (n > 0 && n < SMALL ? null : n);
  return TOTAL_GROUPS.flatMap((group) => {
    const g = t[group];
    if (!g) return [];
    const graded = g.inside + g.early + g.late + g.undecided;
    const enough = graded >= MIN_GRADED;
    return [
      {
        group,
        recorded: count(graded + g.exceptions + g.ahead),
        graded: count(graded),
        exceptions: count(g.exceptions),
        inside: !enough ? null : count(g.inside) === null ? "few" : count(graded - g.inside) === null ? "all but few" : wholeShare(g.inside, graded),
        readableOn: enough ? null : (g.next[MIN_GRADED - graded - 1] ?? null),
      },
    ];
  });
}
