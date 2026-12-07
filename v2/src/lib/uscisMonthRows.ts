/**
 * One month of USCIS's monthly report to Congress, a row a form (the I-485 one a basis), for the monthly write-up
 * (content/blog/uscis-monthly-report-*.mdx through <UscisMonthNow />): what came in, what was decided, the share
 * denied, what was waiting at the month's end, each beside the same month a year before. Pure.
 */
import { deniedShareOfDecisions } from "@convex/lib/approval";
import { monthFromIndex, monthIndex } from "@convex/lib/months";

import type { UscisMonthly } from "./uscisMonthly";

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
