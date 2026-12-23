/**
 * Cases whose number says one month while DOL's filing day is in another, from perm_docs['perm_number_months']
 * (`write_number_months` in scripts/ingest_case_status_direct.py): a filing made on a month's last evening, numbered
 * after midnight UTC, and a case DOL re-entered months after its filing day. A month's page counts by filing day, so
 * someone whose number says that month needs telling where their case is counted.
 */
import { ISO_MONTH_RE } from "@convex/lib/months";

export interface NumberMonths {
  /** Cases numbered in the month and counted under another one. */
  away: number;
  /** The months those are counted under, most cases first. */
  awayTo: { month: string; n: number }[];
}

/** One month's entry, or null when the document is malformed or every case numbered in the month is counted in it. */
export function parseNumberMonths(json: string, month: string): NumberMonths | null {
  let moved: unknown;
  try {
    moved = (JSON.parse(json) as { moved?: unknown }).moved;
  } catch {
    return null;
  }
  if (!Array.isArray(moved)) return null;
  const awayTo: { month: string; n: number }[] = [];
  for (const row of moved as unknown[]) {
    if (!Array.isArray(row)) return null;
    const [numbered, filed] = [String(row[0]), String(row[1])];
    const n = Number(row[2]);
    if (!ISO_MONTH_RE.test(numbered) || !ISO_MONTH_RE.test(filed) || !Number.isInteger(n) || n < 1) return null;
    if (numbered === month && filed !== month) awayTo.push({ month: filed, n });
  }
  if (awayTo.length === 0) return null;
  awayTo.sort((a, b) => b.n - a.n || (a.month < b.month ? 1 : -1));
  return { away: awayTo.reduce((s, r) => s + r.n, 0), awayTo };
}
