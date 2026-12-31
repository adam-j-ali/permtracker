/**
 * A USCIS receipt's road and how long each step takes (plan N27 E), for every place a receipt is shown. The road
 * itself (which status is which step, and how each is dated) is convex/lib/uscisRoad.ts, so the change emails read the
 * same rule; this file adds the step times, worked out once a night by scripts/lib_step_times.py and read from
 * perm_docs 'uscis_sample_steps' (src/lib/db/uscisSample.ts).
 */
import { formatDay } from "@/lib/dolFormat";
import { STEP_LABEL, type RoadVisit, type StepKey } from "@convex/lib/uscisRoad";

export {
  FINAL_STEPS,
  STEP_LABEL,
  receiptRoad,
  roadLine,
  stepOf,
  type Road,
  type RoadStep,
  type RoadVisit,
  type StepKey,
} from "@convex/lib/uscisRoad";

/** One measure of how long a step takes, for a form (and an office), from the receipts the sample watched move. */
export interface StepTime {
  form: string;
  office: string | null;
  /** "received-biometrics", "biometrics-decided", ... */
  id: string;
  from: StepKey;
  /** A step, or "decided" for any decision. */
  to: StepKey;
  /** The reported step it sits beside (lib_reported_summary.py's ids), when there is one. */
  reported: string | null;
  /** Cases watched begin the step; those that left; those decided without the step (an I-140 has no biometrics). */
  entered: number;
  reached: number;
  skipped: number;
  /** The longest any of them has been watched so far: no figure can be longer. */
  observedDays: number;
  p25: number | null;
  median: number | null;
  medianLow: number | null;
  medianHigh: number | null;
  p75: number | null;
  /** [day, watched that long, left by then], a point a week. */
  curve: [number, number, number][];
}

export interface StepTimesDoc {
  as_of: string;
  /** The day the sample began looking again each week, and how many days that is. */
  since: string;
  days: number;
  figures: StepTime[];
}

/** The plain name of where a measure goes ("a decision" for any decision). */
export function stepTarget(to: StepKey): string {
  return to === "decided" ? "a decision" : STEP_LABEL[to].toLowerCase();
}

/** The figures that start where a case now stands, for its form, every office together, measured ones first. */
export function nextSteps(doc: StepTimesDoc | null, form: string | null, at: StepKey): StepTime[] {
  if (!doc || !form) return [];
  return doc.figures
    .filter((f) => f.form === form && f.office === null && f.from === at && f.median !== null)
    .sort((a, b) => (a.median ?? 0) - (b.median ?? 0));
}

/** What the sample measures for a reported step, drawn on that step's bar: every office together, medians only. */
export function sampleMarks(doc: StepTimesDoc | null): { kind: "measured"; steps: string[]; days: number; name: string; value: string; note: string }[] {
  return (doc?.figures ?? []).flatMap((f) => {
    if (!f.reported || f.office !== null || f.median === null) return [];
    return [{
      kind: "measured" as const,
      steps: [f.reported],
      days: f.median,
      name: "Our receipt sample",
      value: `${f.median} ${f.median === 1 ? "day" : "days"}`,
      note:
        `It's the typical time across ${f.reached.toLocaleString("en-US")} ${f.form} receipts of every kind, by the day USCIS's status changed, ` +
        `through ${formatDay(doc!.as_of)}.`,
    }];
  });
}

/** True while the watching is too young for a long step to show (under a year): the pages say how long it's been. */
export const isYoung = (doc: Pick<StepTimesDoc, "days">): boolean => doc.days < 365;

/** The forms the step times are shown for, in the order a green card case files them. */
export const STEP_FORMS = ["I-485", "I-765", "I-131", "I-140", "I-130"] as const;

/**
 * A receipt's history brought up to the newest status the sample holds. The history loads after the cases table, so a
 * case that has just moved is there one status behind its own card: the newest status joins as the last visit (Dec 28
 * 2026). Its days: the load leaves the newest row's last day as it is when nothing else changed (Dec 2 2026: every open
 * case is seen again within two days, about 2.6 million such writes a day), so that day comes from the cases table too.
 */
export function withNewestCheck(
  visits: readonly RoadVisit[],
  newest: { status: string; grp: string; since_on: string; checked_on: string } | null,
): RoadVisit[] {
  const last = visits[visits.length - 1];
  if (!last || !newest || !/^\d{4}-\d{2}-\d{2}$/.test(newest.checked_on)) return [...visits];
  if (last.status !== newest.status) {
    const moved = last.firstSeen !== null && newest.since_on > last.firstSeen;
    return moved
      ? [...visits, { status: newest.status, grp: newest.grp, firstSeen: newest.since_on, lastSeen: newest.checked_on, uscOn: null }]
      : [...visits];
  }
  if (last.lastSeen && last.lastSeen >= newest.checked_on) return [...visits];
  return [...visits.slice(0, -1), { ...last, lastSeen: newest.checked_on }];
}
