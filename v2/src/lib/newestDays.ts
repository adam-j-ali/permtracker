import type { DecisionRow } from "@/lib/uscisDecisions";

/** One line's newest finished day: what was approved (or a wage set), refused, and everything else it ended as. */
export interface NewestDay {
  day: string;
  good: number;
  bad: number;
  other: number;
}

/** USCIS decisions by outcome. An evidence request isn't a decision, so it's left out of all three. */
export function countOutcomes(rows: readonly Pick<DecisionRow, "grp">[]): { good: number; bad: number; other: number } {
  const n = { good: 0, bad: 0, other: 0 };
  for (const r of rows) {
    if (r.grp === "approved") n.good += 1;
    else if (r.grp === "denied" || r.grp === "revoked" || r.grp === "rejected") n.bad += 1;
    else if (r.grp === "withdrawn" || r.grp === "closed") n.other += 1;
  }
  return n;
}
