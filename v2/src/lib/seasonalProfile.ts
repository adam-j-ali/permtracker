import { medianOffset } from "./employerPrograms";

/**
 * The employer page's H-2A, H-2B and CW-1 line from `seasonal_cases_profile` (scripts/build_seasonal_profile.py, after
 * each seasonal load): one row per spelling with its counts and its hourly wages counted. The page sums its spellings
 * here, and takes the median by walking the wage counts in order to the wage the live read's `ORDER BY wage LIMIT 1
 * OFFSET` finds, so the two give the same figure.
 */

/** One spelling's stored row, as libSQL hands it back (integers may come as text). */
export interface SeasonalStoredRow {
  employer_slug: string;
  applications: number | string | null;
  wage_n: number | string | null;
  certified: number | string | null;
  /** JSON `[[wage, applications], ...]`, ascending: the spelling's hourly wages from the profile's hourly band. */
  wages: string | null;
}

/** One spelling's applications counted live on the employer index (the index alone, never the rows). */
export interface SeasonalSpellingCount {
  employer_slug: string;
  applications: number | string;
}

/** The seasonal line's figures, however they were read. */
export interface SeasonalTotals {
  published: number;
  wageN: number;
  /** Workers DOL certified; null when no application carries a count, as `SUM` gives. */
  certified: number | null;
  medianHourlyWage: number | null;
}

export const NO_SEASONAL: SeasonalTotals = { published: 0, wageN: 0, certified: null, medianHourlyWage: null };

/** The middle of counted wages: the wage at `medianOffset` of their total, in ascending order. Null with none. */
export function medianOfCounts(pairs: ReadonlyArray<readonly [number, number]>): number | null {
  const total = pairs.reduce((sum, [, n]) => sum + n, 0);
  if (total <= 0) return null;
  const offset = medianOffset(total);
  let seen = 0;
  for (const [wage, n] of [...pairs].sort((a, b) => a[0] - b[0])) {
    seen += n;
    if (seen > offset) return wage;
  }
  return null;
}

/** A stored wage list, or null when it isn't one (a pair that isn't a wage and a positive whole count). */
function wagePairs(text: string | null): [number, number][] | null {
  if (!text) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const ok = parsed.every(
    (p) => Array.isArray(p) && p.length === 2 && typeof p[0] === "number" && Number.isInteger(p[1]) && p[1] > 0,
  );
  return ok ? (parsed as [number, number][]) : null;
}

/**
 * The stored rows summed over the employer's spellings, or null when the table doesn't hold exactly the spellings and
 * counts the employer index shows (a spelling newer than the build, a load the builder hasn't caught up with, a
 * spelling whose filings are gone) or a row doesn't add up: the page then adds the rows up live.
 */
export function seasonalTotalsFromStored(
  live: readonly SeasonalSpellingCount[],
  stored: readonly SeasonalStoredRow[],
): SeasonalTotals | null {
  const counts = new Map(live.map((r) => [String(r.employer_slug), Number(r.applications)]));
  if (stored.length !== counts.size) return null;
  let published = 0;
  let wageN = 0;
  let certified: number | null = null;
  const pairs: [number, number][] = [];
  for (const r of stored) {
    const applications = Number(r.applications);
    if (counts.get(String(r.employer_slug)) !== applications) return null;
    const own = wagePairs(r.wages);
    const n = Number(r.wage_n || 0);
    if (!own || own.reduce((sum, [, k]) => sum + k, 0) !== n) return null;
    published += applications;
    wageN += n;
    if (r.certified !== null && r.certified !== "") certified = (certified || 0) + Number(r.certified);
    pairs.push(...own);
  }
  return { published, wageN, certified, medianHourlyWage: medianOfCounts(pairs) };
}
