/**
 * Four of USCIS's record files that pages chart: the asylum offices' work and fear screenings month by month, I-140s
 * by state and country of birth, and green cards given up by office. Pure shaping of the rows `lib/db/uscisRecords`
 * reads; every record ends on its own day, and each chart names its years.
 */

/** The fiscal year a month falls in: USCIS's begins in October. */
export const fiscalYearOf = (month: string): number => Number(month.slice(0, 4)) + (Number(month.slice(5, 7)) >= 10 ? 1 : 0);

const SPAN = 12;

export interface AsylumMonth {
  office: string;
  month: string;
  received: number | null;
  completed: number | null;
  pending: number | null;
}

export interface AsylumYear {
  fy: number;
  /** Months USCIS published in this year; under 12 is a part year. */
  months: number;
  /** Null where no month of the year was published: a gap, never a zero. */
  received: number | null;
  completed: number | null;
  /** Waiting at the last month held in the year. */
  pending: number | null;
}

const add = (a: number | null, b: number | null): number | null => (b === null ? a : (a ?? 0) + b);

/**
 * One office's years (or every office's, added up), first year to last with a gap for each year USCIS didn't publish.
 */
export function asylumYears(rows: readonly AsylumMonth[], office?: string): AsylumYear[] {
  const byYear = new Map<number, { months: Set<string>; received: number | null; completed: number | null; last: string; pending: number | null }>();
  for (const r of rows) {
    if (office !== undefined && r.office !== office) continue;
    const fy = fiscalYearOf(r.month);
    const y = byYear.get(fy) ?? { months: new Set<string>(), received: null, completed: null, last: "", pending: null };
    y.months.add(r.month);
    y.received = add(y.received, r.received);
    y.completed = add(y.completed, r.completed);
    if (r.month > y.last) {
      y.last = r.month;
      y.pending = r.pending;
    } else if (r.month === y.last) {
      y.pending = add(y.pending, r.pending);
    }
    byYear.set(fy, y);
  }
  return everyYear(byYear, (fy, y) => ({
    fy,
    months: y?.months.size ?? 0,
    received: y?.received ?? null,
    completed: y?.completed ?? null,
    pending: y?.pending ?? null,
  }));
}

/** Every year between the first and last held, the ones with nothing held passed as undefined. */
function everyYear<T, R>(byYear: ReadonlyMap<number, T>, out: (fy: number, held: T | undefined) => R): R[] {
  const years = [...byYear.keys()].sort((a, b) => a - b);
  if (!years.length) return [];
  return Array.from({ length: years.at(-1)! - years[0]! + 1 }, (_, i) => out(years[0]! + i, byYear.get(years[0]! + i)));
}

export const SCREENINGS = [
  { id: "credible", label: "Credible fear" },
  { id: "reasonable", label: "Reasonable fear" },
] as const;

export type Screening = (typeof SCREENINGS)[number]["id"];

export interface FearRow {
  office: string;
  screening: string;
  month: string;
  established: number | null;
  notEstablished: number | null;
}

export interface FearYear {
  fy: number;
  months: number;
  found: number | null;
  notFound: number | null;
}

/** One screening's outcomes a year, for one office or every office. */
export function fearYears(rows: readonly FearRow[], screening: Screening, office?: string): FearYear[] {
  const byYear = new Map<number, { months: Set<string>; found: number | null; notFound: number | null }>();
  for (const r of rows) {
    if (r.screening !== screening || (office !== undefined && r.office !== office)) continue;
    const fy = fiscalYearOf(r.month);
    const y = byYear.get(fy) ?? { months: new Set<string>(), found: null, notFound: null };
    y.months.add(r.month);
    y.found = add(y.found, r.established);
    y.notFound = add(y.notFound, r.notEstablished);
    byYear.set(fy, y);
  }
  return everyYear(byYear, (fy, y) => ({ fy, months: y?.months.size ?? 0, found: y?.found ?? null, notFound: y?.notFound ?? null }));
}

export const isPartYear = (y: { months: number }): boolean => y.months > 0 && y.months < SPAN;
