/**
 * One month of USCIS's monthly report to Congress, a row a form (the I-485 one a basis), for the monthly write-up
 * (content/blog/uscis-monthly-report-*.mdx through <UscisMonthNow />): what came in, what was decided, the share
 * denied, what was waiting at the month's end, each beside the same month a year before. Pure.
 */
import { deniedShareOfDecisions } from "@convex/lib/approval";
import { monthFromIndex, monthIndex } from "@convex/lib/months";

import type { MonthlyPoint, UscisMonthly } from "./uscisMonthly";

export interface UscisMonthRow {
  form: string;
  name: string;
  received: number | null;
  decided: number | null;
  approved: number | null;
  denied: number | null;
  deniedShare: number | null;
  pending: number | null;
  avgMonths: number | null;
  decidedYearAgo: number | null;
  pendingYearAgo: number | null;
}

const decidedOf = (p: { approved: number | null; denied: number | null }) =>
  p.approved === null || p.denied === null ? null : p.approved + p.denied;

/** The month's row for each form line the report holds that month, the I-485 first by basis, then by form. */
export function uscisMonthRows(doc: UscisMonthly | null, month: string): UscisMonthRow[] {
  if (!doc) return [];
  const yearAgo = monthFromIndex(monthIndex(month) - 12);
  return doc.lines
    .flatMap((l) => {
      const p = l.points.find((x) => x.month === month);
      if (!p) return [];
      const before = l.points.find((x) => x.month === yearAgo) ?? null;
      const decided = decidedOf(p);
      return [
        {
          form: l.form,
          name: l.basis ? `${l.form}, ${l.basis.toLowerCase()}-based` : l.form,
          received: p.received,
          decided,
          approved: p.approved,
          denied: p.denied,
          deniedShare: decided && p.denied !== null && p.approved !== null ? deniedShareOfDecisions(p.approved, p.denied) : null,
          pending: p.pending,
          avgMonths: p.avg_months,
          decidedYearAgo: before ? decidedOf(before) : null,
          pendingYearAgo: before ? before.pending : null,
        },
      ];
    })
    .sort((a, b) => a.form.localeCompare(b.form) || a.name.localeCompare(b.name));
}

export interface UscisMonthTrend {
  /** "employment-based I-485s", as the report's basis names them. */
  nouns: string;
  /** Oldest first, ending at the write-up's month; null where USCIS lists no report for that month. */
  months: { month: string; point: MonthlyPoint | null }[];
  now: MonthlyPoint;
  /** The month before, null when USCIS lists no report for it. */
  before: MonthlyPoint | null;
  /** The first month the report holds, when this month's receipts are the most of any month since; null otherwise. */
  mostReceivedSince: string | null;
}

/** The I-485s filed on one basis over the `span` months ending at `month`, for "did it hold?". */
export function uscisMonthTrend(doc: UscisMonthly | null, month: string, basis: string, span = 13): UscisMonthTrend | null {
  const line = doc?.lines.find((l) => l.form === "I-485" && l.basis === basis);
  const at = (m: string) => line?.points.find((p) => p.month === m) ?? null;
  const now = at(month);
  if (!line || !now) return null;
  const end = monthIndex(month);
  const upTo = line.points.filter((p) => p.month < month && p.received !== null);
  const isMost = now.received !== null && upTo.length >= 12 && upTo.every((p) => p.received! < now.received!);
  return {
    nouns: `${basis.toLowerCase()}-based I-485s`,
    months: Array.from({ length: span }, (_, i) => monthFromIndex(end - span + 1 + i)).map((m) => ({ month: m, point: at(m) })),
    now,
    before: at(monthFromIndex(end - 1)),
    mostReceivedSince: isMost ? upTo.map((p) => p.month).sort()[0]! : null,
  };
}
