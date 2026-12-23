import { addDays, isDay, pcts, type TimingPercentiles } from "@/lib/seasonalTiming";

/**
 * How long DOL takes to approve an H-2A job order, and what that means for one still in process. The figures are
 * perm_docs['job_order_timing'] (scripts/build_job_order_timing.py): the approvals our daily check saw in the last
 * month, since DOL publishes no approval day for a job order.
 */
export interface JobOrderTiming {
  /** The first and last approval day counted. */
  from: string;
  to: string;
  daysToApproval: TimingPercentiles;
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
  const days = pcts(o.daysToApproval);
  return days && isDay(o.from) && isDay(o.to) ? { from: o.from, to: o.to, daysToApproval: days } : null;
}

export interface JobOrderView {
  timing: JobOrderTiming;
  filed: string;
  /** The middle half's days for this job order. */
  early: string;
  late: string;
  /** The middle half's last day has passed. */
  pastMiddle: boolean;
  /** Nine in ten had been approved by this many days, and this one has waited longer. */
  pastMost: boolean;
}

/**
 * The view for a job order DOL hasn't acted on, or null. IN PROCESS alone: a notice of deficiency stops the wait on the
 * employer's answer, and one available for linking waits for its application.
 */
export function jobOrderView(a: {
  status: string;
  filed: string | null;
  today: string;
  timing: JobOrderTiming | null;
}): JobOrderView | null {
  if (!a.timing || !isDay(a.filed) || a.status.trim().toUpperCase() !== "IN PROCESS") return null;
  const p = a.timing.daysToApproval;
  const filed = a.filed.slice(0, 10);
  const late = addDays(filed, p.p75);
  return { timing: a.timing, filed, early: addDays(filed, p.p25), late, pastMiddle: a.today > late, pastMost: a.today > addDays(filed, p.p90) };
}
