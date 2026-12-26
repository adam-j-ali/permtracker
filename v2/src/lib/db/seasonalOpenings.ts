import "server-only";

import { lastApplicationDay, stillTaking } from "@/lib/seasonalOpen";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

import { rows } from "./client";
import type { EmployerMatch } from "./employerSlugs";

/** One of an employer's seasonal jobs that still has to take applications. */
export interface SeasonalOpening {
  caseNumber: string;
  jobTitle: string | null;
  workers: number | null;
  beginDate: string;
  endDate: string | null;
  wage: number | null;
  wageUnit: string | null;
  city: string | null;
  state: string | null;
  /** The last day it takes applications (src/lib/seasonalOpen.ts). */
  applyBy: string;
}

const str = (v: unknown): string | null => (v === null || v === undefined || v === "" ? null : String(v));
const num = (v: unknown): number | null => (str(v) === null || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * The employer's openings on `today`, the soonest to close first. Read over its
 * own spellings on `seasonal_postings_emp (employer_slug, accepted_date)`; a job
 * accepted over a year ago has closed. Applications only (H-300, H-400): an
 * H-2A job order has no page on DOL's job site. A failed read throws.
 */
export async function seasonalOpenings(match: Pick<EmployerMatch, "where" | "args">, today: string): Promise<SeasonalOpening[]> {
  const got = await rows<Record<string, unknown>>(
    `SELECT case_number, visa, job_title, workers, begin_date, end_date, wage, wage_unit, worksite_city, worksite_state
       FROM seasonal_postings INDEXED BY seasonal_postings_emp
      WHERE (${match.where}) AND accepted_date >= ? AND (case_number LIKE 'H-300-%' OR case_number LIKE 'H-400-%')
      ORDER BY accepted_date DESC LIMIT 500`,
    [...match.args, dayFromNumber(dayNumber(today) - 365)],
  );
  return got
    .flatMap((r): SeasonalOpening[] => {
      const beginDate = str(r.begin_date);
      const endDate = str(r.end_date);
      const applyBy = lastApplicationDay(String(r.visa), beginDate, endDate);
      if (!beginDate || applyBy === null || !stillTaking(applyBy, today)) return [];
      return [{
        caseNumber: String(r.case_number),
        jobTitle: str(r.job_title),
        workers: num(r.workers),
        beginDate,
        endDate,
        wage: num(r.wage),
        wageUnit: str(r.wage_unit),
        city: str(r.worksite_city),
        state: str(r.worksite_state),
        applyBy,
      }];
    })
    .sort((a, z) => a.applyBy.localeCompare(z.applyBy) || a.caseNumber.localeCompare(z.caseNumber));
}
