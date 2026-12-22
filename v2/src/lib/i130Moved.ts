/**
 * "My I-130 was transferred to a field office. Why, and what's next?": where USCIS's waiting I-130s are held, from its
 * own office file (`getI130Where`). In April to June 2026 nearly all of them went from the service centers to the field
 * offices. The words are made here once, for the page, its FAQ data, each office's page and the API. Pure.
 */
import type { I130Where } from "@/lib/db/uscisQuarterly";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatPercent } from "@/lib/format";

export const I130_MOVED_ID = "moved-to-field-office";
export const I130_MOVED_QUESTION = "Why was my I-130 transferred to a field office?";

export interface I130Move {
  /** The quarter end before the biggest drop at the service centers, and the newest one. */
  before: I130Where;
  now: I130Where;
  quarters: I130Where[];
}

/** The move, when the service centers' share of the waiting I-130s fell by half or more inside the quarters given. */
export function i130Move(quarters: readonly I130Where[]): I130Move | null {
  const now = quarters[quarters.length - 1];
  if (!now) return null;
  let before: I130Where | null = null;
  let drop = 0;
  quarters.slice(0, -1).forEach((q, i) => {
    const fell = q.centers - quarters[i + 1]!.centers;
    if (fell > drop) [before, drop] = [q, fell];
  });
  const from = before as I130Where | null;
  return from && now.centers / now.total <= from.centers / from.total / 2 ? { before: from, now, quarters: [...quarters] } : null;
}

const day = (iso: string) => formatAsOf(iso) ?? iso;

export function i130MovedAnswer({ before, now }: I130Move): string {
  return `USCIS moved nearly all of them. On ${day(before.quarterEnd)} its service centers held ${formatInt(before.centers)} waiting I-130s, ${formatPercent(before.centers / before.total, 0)} of them. By ${day(now.quarterEnd)} they held ${formatInt(now.centers)}, and field offices held ${formatInt(now.field)}, ${formatPercent(now.field / now.total, 0)}.`;
}

/** What one office did with its I-130s in a quarter, against the ones it had waiting. Null when a count is withheld. */
export function officePace(o: { approved: number | null; denied: number | null; pending: number | null }): { decided: number; pending: number; share: number } | null {
  if (o.approved === null || o.denied === null || !o.pending) return null;
  const decided = o.approved + o.denied;
  return { decided, pending: o.pending, share: decided / o.pending };
}
