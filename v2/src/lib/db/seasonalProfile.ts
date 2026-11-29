import "server-only";

import { medianOffset } from "../employerPrograms";
import {
  NO_SEASONAL,
  seasonalTotalsFromStored,
  type SeasonalSpellingCount,
  type SeasonalStoredRow,
  type SeasonalTotals,
} from "../seasonalProfile";
import { one, rows } from "./client";
import type { EmployerMatch } from "./employerSlugs";
import COLUMNS from "../../../scripts/data/seasonal_profile_columns.json";

/**
 * One employer's H-2A, H-2B and CW-1 figures over its spellings (`employerMatch`): the applications DOL published, the
 * workers it certified, and the median hourly wage offered.
 *
 * Added up live, every row of the employer's `seasonal_cases` is opened for the counts and sorted again for the median:
 * 1.3 to 1.7 s for the big H-2A employers (Nov 29 2026). `seasonal_cases_profile` (scripts/build_seasonal_profile.py,
 * after each seasonal load) holds each spelling's counts and its hourly wages counted, so a page sums its spellings and
 * walks the wage counts to the same median (src/lib/seasonalProfile.ts). Beside it, the page counts each spelling's
 * applications on the employer index alone, which opens no row; the table is used only when it holds exactly those
 * spellings and counts, so a spelling newer than the build or a load the builder hasn't caught up with is read live.
 */

const HOURLY = COLUMNS.hourly;

/** The wages the median reads: an hourly wage outside the band is a typo or another unit, not a seasonal wage. */
export const HOURLY_SQL =
  `wage_unit IN (${HOURLY.units.map((u) => `'${u}'`).join(", ")}) AND wage BETWEEN ${HOURLY.min} AND ${HOURLY.max}`;

/** The counted columns, in the one list the precomputed table is built from. */
export const SEASONAL_COUNTS: readonly (readonly [string, string])[] = COLUMNS.counts.map(
  ([alias, expr]) => [alias!, expr!.replace("{hourly}", HOURLY_SQL)] as const,
);

/** The live aggregate over one employer's spellings (`where`). */
export function seasonalCountsSql(where: string): string {
  return (
    `SELECT ${SEASONAL_COUNTS.map(([a, e]) => `${e} AS ${a}`).join(", ")} ` +
    `FROM seasonal_cases INDEXED BY seasonal_cases_emp WHERE ${where}`
  );
}

/** The live median: the middle hourly wage, at `medianOffset` of the count. */
export function seasonalMedianSql(where: string): string {
  return (
    `SELECT wage FROM seasonal_cases INDEXED BY seasonal_cases_emp WHERE ${where} AND ${HOURLY_SQL} ` +
    "ORDER BY wage LIMIT 1 OFFSET ?"
  );
}

/** Each spelling's applications, from the employer index alone: what the stored rows must match to be used. */
export function seasonalSpellingCountsSql(where: string): string {
  return (
    "SELECT employer_slug, COUNT(*) AS applications FROM seasonal_cases INDEXED BY seasonal_cases_emp " +
    `WHERE ${where} GROUP BY employer_slug`
  );
}

export function seasonalStoredSql(where: string): string {
  return `SELECT employer_slug, applications, wage_n, certified, wages FROM seasonal_cases_profile WHERE ${where}`;
}

/** The stored rows, or undefined while the table isn't built (the live read stands in). */
async function storedRows(where: string, args: unknown[]): Promise<SeasonalStoredRow[] | undefined> {
  try {
    return await rows<SeasonalStoredRow>(seasonalStoredSql(where), args);
  } catch (e) {
    if (/no such table/i.test(String(e))) return undefined;
    throw e;
  }
}

type CountsRow = { applications: number | string; wage_n: number | string | null; certified: number | string | null };

async function liveTotals(match: EmployerMatch): Promise<SeasonalTotals> {
  const counts = await one<CountsRow>(seasonalCountsSql(match.where), match.args);
  const wageN = Number(counts?.wage_n ?? 0);
  let median: number | null = null;
  if (wageN > 0) {
    const mid = await one<{ wage: number | string }>(seasonalMedianSql(match.where), [...match.args, medianOffset(wageN)]);
    median = mid ? Number(mid.wage) : null;
  }
  return {
    published: Number(counts?.applications ?? 0),
    wageN,
    certified: counts?.certified === null || counts?.certified === undefined ? null : Number(counts.certified),
    medianHourlyWage: median,
  };
}

/**
 * The employer's seasonal figures: from the stored rows when they match the employer index spelling for spelling,
 * otherwise added up live. A failed read throws, so the caller decides what the page does without it.
 */
export async function getSeasonalTotals(match: EmployerMatch): Promise<SeasonalTotals> {
  const [spellings, stored] = await Promise.all([
    rows<SeasonalSpellingCount>(seasonalSpellingCountsSql(match.where), match.args),
    storedRows(match.where, match.args),
  ]);
  // No application under any spelling: nothing to add up, whether or not the table is built.
  if (spellings.length === 0) return { ...NO_SEASONAL };
  const fromTable = stored ? seasonalTotalsFromStored(spellings, stored) : null;
  if (fromTable) return fromTable;
  return liveTotals(match);
}
