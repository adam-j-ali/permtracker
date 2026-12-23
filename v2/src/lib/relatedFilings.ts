/**
 * The employer's other filings for an LCA's job that may be related to it.
 *
 * No public record ties an LCA to a PERM case: DOL names no worker on either, and only a cited wage request is written
 * on the LCA itself. What DOL does print on both is the employer, the job title and the day filed, so the page lists the
 * filings that share the first two and were filed within RELATED_MONTHS of the LCA, nearest first, and says they may be
 * related. There's no "most likely" here: with no worker on either record nothing can check one, unlike a PERM case's
 * wage request (wageLink.ts), which DOL names once the case is decided.
 *
 * A USCIS receipt gets no such list: USCIS's answer holds the form, the days and the status, never an employer or a job,
 * so nothing public points from it to a DOL filing.
 *
 * Plain module; the reads are lib/db/relatedFilings.ts.
 */
import { daysBetweenOrNull } from "@convex/lib/time";
import type { EmployerPermCase } from "./employerWageRequests";

/** How far from the LCA's filing day another filing may be, either way. */
export const RELATED_MONTHS = 12;
/** At most this many of each kind are listed. */
export const RELATED_SHOWN = 5;

export interface RelatedFilings {
  perms: EmployerPermCase[];
  wageRequests: EmployerPermCase[];
  /** More than RELATED_SHOWN of that kind were found: the list is the nearest of them. */
  morePerms: boolean;
  moreWageRequests: boolean;
}

/** The window's first and last day, `YYYY-MM-DD`; null when the filing day isn't one. */
export function relatedWindow(filed: string | null): { from: string; to: string } | null {
  const at = new Date(`${(filed ?? "").slice(0, 10)}T00:00:00Z`);
  if (!filed || Number.isNaN(at.getTime())) return null;
  const shift = (months: number) => {
    const d = new Date(at);
    d.setUTCMonth(d.getUTCMonth() + months);
    return d.toISOString().slice(0, 10);
  };
  return { from: shift(-RELATED_MONTHS), to: shift(RELATED_MONTHS) };
}

/** Nearest to the LCA's filing day first, capped. A filing with no day is left out: how close it is can't be said. */
export function nearestFilings(filings: readonly EmployerPermCase[], filed: string): { rows: EmployerPermCase[]; more: boolean } {
  const near = filings
    .map((f) => ({ f, gap: f.filed ? daysBetweenOrNull(f.filed.slice(0, 10), filed.slice(0, 10)) : null }))
    .filter((x): x is { f: EmployerPermCase; gap: number } => x.gap !== null)
    .sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap) || a.f.caseNumber.localeCompare(b.f.caseNumber));
  return { rows: near.slice(0, RELATED_SHOWN).map((x) => x.f), more: near.length > RELATED_SHOWN };
}
