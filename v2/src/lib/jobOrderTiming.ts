import { addDays, isDay, pcts, type TimingPercentiles } from "@/lib/seasonalTiming";
import { plainCountWords } from "@convex/lib/format";

/**
 * How long an H-2A job order waits until its application can be filed: until it's approved, or opened for its
 * application on day 7 with no decision, whichever is first. The figures are perm_docs['job_order_timing']
 * (scripts/build_job_order_timing.py), over the last month: DOL publishes neither day.
 */
export interface JobOrderTiming {
  /** The first and last day counted. */
  from: string;
  to: string;
  daysToReady: TimingPercentiles;
}

export function parseJobOrderTiming(json: string): JobOrderTiming | null {
  let d: unknown;
  try {
    d = JSON.parse(json);
  } catch {
    return null;
  }
  if (!d || typeof d !== "object") return null;
  const o = d as Record<string, unknown>;
  const days = pcts(o.daysToReady);
  return days && isDay(o.from) && isDay(o.to) ? { from: o.from, to: o.to, daysToReady: days } : null;
}

export interface JobOrderView {
  timing: JobOrderTiming;
  filed: string;
  /** The middle half's days for this job order. */
  early: string;
  late: string;
  /** The middle half's last day has passed. */
  pastMiddle: boolean;
  /** Nine in ten were ready by this many days, and this one has waited longer. */
  pastMost: boolean;
}

/**
 * The view for a job order nobody has acted on, or null. IN PROCESS alone: a notice of deficiency stops the wait on the
 * employer's answer, and one available for linking or approved is ready.
 */
export function jobOrderView(a: {
  status: string;
  filed: string | null;
  today: string;
  timing: JobOrderTiming | null;
}): JobOrderView | null {
  if (!a.timing || !isDay(a.filed) || a.status.trim().toUpperCase() !== "IN PROCESS") return null;
  const p = a.timing.daysToReady;
  const filed = a.filed.slice(0, 10);
  const late = addDays(filed, p.p75);
  return { timing: a.timing, filed, early: addDays(filed, p.p25), late, pastMiddle: a.today > late, pastMost: a.today > addDays(filed, p.p90) };
}

/**
 * The view for a saved H-2A case whose job order went in and whose application hasn't, or null. With no DOL number
 * saved nobody knows the order's status, so once nine in ten would be ready it says nothing.
 */
export function savedJobOrderView(c: Record<string, unknown>, timing: JobOrderTiming | null, today: string): JobOrderView | null {
  if (c.caseType !== "h2a" || c.h2ApplicationDate || c.h2CertificationDate || c.h2DenialDate) return null;
  const status = typeof c.liveStatus === "string" ? c.liveStatus : null;
  const view = jobOrderView({ status: status ?? "IN PROCESS", filed: typeof c.h2JobOrderDate === "string" ? c.h2JobOrderDate : null, today, timing });
  return view && (status !== null || !view.pastMost) ? view : null;
}

/** The wait in words: the usual days, this job order's own dates, and how it stands against them. */
export function jobOrderWords(view: JobOrderView, day: (iso: string) => string): { usual: string; own: string; past: string | null } {
  const { p25, p50, p75, p90 } = view.timing.daysToReady;
  return {
    usual: `The middle half of H-2A job orders were ready for their application ${p25 === p75 ? plainCountWords(p25, "day") : `${p25} to ${plainCountWords(p75, "day")}`} after filing, and the typical one took ${plainCountWords(p50, "day")}.`,
    own: view.early === view.late ? day(view.early) : `${day(view.early)} to ${day(view.late)}`,
    past: view.pastMost
      ? `It has waited longer than 9 in 10 of them, which were ready within ${plainCountWords(p90, "day")}.`
      : view.pastMiddle
        ? `9 in 10 were ready within ${plainCountWords(p90, "day")}.`
        : null,
  };
}
