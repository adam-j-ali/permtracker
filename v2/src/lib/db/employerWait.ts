import "server-only";

import { cache } from "react";

import { one, rows } from "@/lib/db/client";
import { estimatePermCase, loadPermEstimateContext } from "@/lib/db/permEstimate";
import { summariseWaits, type WaitSummary } from "@/lib/waitSummary";
import { daysPastBar, type LateBar } from "@/lib/lateCases";
import { MS_PER_DAY } from "@/lib/time";
import { easternDay } from "@convex/lib/time";

/**
 * How long one employer's PERM cases are taking, against every employer's,
 * and what a case filed today would wait. For the wait section on employer
 * pages.
 *
 * DECISIONS WE WATCHED, NOT FIRST SIGHTINGS. Both figures count only cases
 * the sweep saw pending and then decided (a final event), so a case found
 * months after DOL decided it can't read as a 500-day wait. Expirations and
 * withdrawals are left out. The all-employers figure is precomputed after
 * each sweep (`perm_docs['recent_decision_wait']`, build_entity_detail.py);
 * the employer's own is one bounded read keyed on its slug.
 */

export const RECENT_WAIT_DAYS = 90;
const DIRECT_SOURCE = "flag.dol.gov/recaptcha/caseStatus (DOL, direct)";

export interface RankedEmployerWait {
  slug: string;
  name: string;
  n: number;
  p50: number;
}

export interface FieldWait extends WaitSummary {
  windowDays: number;
  computedOn: string;
  /** The days 95 of every 100 first decisions took at most (src/lib/lateCases.ts). Absent from an older doc. */
  late?: { days: number; n: number };
  /** Employers with at least `minDecisions` observed decisions in the window. */
  employersRanked?: number;
  minDecisions?: number;
  fastest?: RankedEmployerWait[];
  slowest?: RankedEmployerWait[];
}

export const getFieldWait = cache(async (): Promise<FieldWait | null> => {
  const r = await one<{ json: string }>(`SELECT json FROM perm_docs WHERE key = 'recent_decision_wait'`);
  if (!r) return null;
  try {
    return JSON.parse(r.json) as FieldWait;
  } catch {
    return null;
  }
});

/** The bar a waiting case is held to, or null before the doc carries it. */
export const getLateBar = cache(async (): Promise<LateBar | null> => {
  const f = await getFieldWait();
  return f?.late && f.late.days > 0 ? { ...f.late, windowDays: f.windowDays } : null;
});

/** How many of one employer's open cases on DOL's first review have waited past the bar. One read on its slug. */
export const getEmployerLate = cache(async (slug: string): Promise<{ n: number; bar: LateBar } | null> => {
  const bar = await getLateBar();
  if (!bar) return null;
  const today = easternDay();
  const got = await rows<{ filing_date: string | null; status: string | null }>(
    "SELECT filing_date, status FROM perm_live_recent WHERE employer_slug = ? AND is_final = 0",
    [slug],
  );
  return { n: got.filter((r) => daysPastBar({ status: r.status, filed: r.filing_date, isFinal: false }, bar, today) !== null).length, bar };
});

export const getEmployerWait = cache(async (slug: string): Promise<WaitSummary> => {
  const since = Date.now() - RECENT_WAIT_DAYS * MS_PER_DAY;
  const got = await rows<{ f: string; t: number | string }>(
    `SELECT r.filing_date AS f, MIN(e.changed_at) AS t
       FROM perm_live_recent r
       JOIN perm_case_events e ON e.case_number = r.case_number
      WHERE r.employer_slug = ? AND e.changed_at >= ? AND e.source = ? AND e.to_final = 1
        AND e.from_status NOT LIKE 'CERTIFIED%' AND e.from_status NOT LIKE 'DENIED%'
        AND e.from_status NOT LIKE 'WITHDRAWN%' AND e.to_status NOT LIKE 'WITHDRAWN%'
      GROUP BY r.case_number`,
    [slug, since, DIRECT_SOURCE],
  );
  return summariseWaits(got.filter((g) => g.f).map((g) => ({ filed: g.f, stamp: Number(g.t) })));
});

export interface FiledToday {
  estimatedDate: string;
  earliestDate: string | null;
  latestDate: string | null;
  casesAhead: number | null;
}

/**
 * The estimate a case filed today gets on the case page: the shared assembler (estimatePermCase), so the employer page
 * never quotes a different date or range. Until Nov 25 2026 this built its own inputs and left out the measured range,
 * which sets the earliest and latest days. Early in a new month, before the census holds it, casesAhead is null and
 * the estimate falls back to the month-level models, as the case page does.
 */
export const getFiledTodayEstimate = cache(async (): Promise<FiledToday | null> => {
  // The Eastern day, as the case page counts, so both pages estimate the same filing day.
  const today = easternDay();
  const ctx = await loadPermEstimateContext();
  const { estimate: est, casesAhead } = estimatePermCase(ctx, { filingDate: today, status: "ANALYST REVIEW" }, today);
  if (!est || est.kind !== "date") return null;
  return { estimatedDate: est.estimatedDate, earliestDate: est.earliestDate, latestDate: est.latestDate, casesAhead };
});
