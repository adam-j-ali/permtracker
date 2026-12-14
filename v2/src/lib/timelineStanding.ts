/**
 * Where a shared timeline's own spans stand among everyone's reports, shown right after it's saved: the reward for
 * sharing. From the same step figures the app dates a case with (/api/step-estimates: people's reported I-485 filed
 * to approval and to the work permit). A span counts only people whose step ended, so a pending one reads as "day N"
 * against when half had theirs; a finished one gets a plain verdict from the middle half.
 */
import { daysBetween } from "@convex/lib/perm";
import { formatInt } from "@/lib/format";
import type { ReportedStep, StepFiguresPayload } from "@/lib/caseStepEstimates";

/** A group needs this many people before a span is set against it. */
const MIN_PEOPLE = 20;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: unknown): string | null => (typeof v === "string" && ISO.test(v) ? v : null);

function verdict(days: number, r: ReportedStep): string {
  if (r.p25 !== null && days < r.p25) return "faster than three in four";
  if (r.p75 !== null && days > r.p75) return "slower than three in four";
  if (r.median !== null && days <= r.median) return "a little faster than most";
  return "a little slower than most";
}

function line(what: string, from: string | null, to: string | null, today: string, r: ReportedStep | null | undefined): string | null {
  if (!from || !r || r.median === null || r.n < MIN_PEOPLE) return null;
  if (to) {
    const days = daysBetween(from, to);
    if (days < 0) return null;
    return `Your ${what} took ${formatInt(days)} days: ${verdict(days, r)} of the ${formatInt(r.n)} people who reported one (half took ${formatInt(r.median)} days or less).`;
  }
  const so = daysBetween(from, today);
  if (so < 0) return null;
  return `You're at day ${formatInt(so)} of your ${what}. Half of the ${formatInt(r.n)} people who reported one had it by day ${formatInt(r.median)}.`;
}

export function timelineStanding(form: Readonly<Record<string, unknown>>, figures: StepFiguresPayload, today: string): string[] {
  const filed = day(form.i485FiledOn);
  return [
    line("I-485, from filing to approval", filed, day(form.greenCardOn), today, figures.steps.i485?.community),
    line("work permit, from the I-485's filing", filed, day(form.eadOn), today, figures.steps.ead?.community),
  ].filter((x): x is string => x !== null);
}
