/**
 * Four of USCIS's record files that pages chart: the asylum offices' work and fear screenings month by month, I-140s
 * by state and country of birth, and green cards given up by office. Pure shaping of the rows `lib/db/uscisRecords`
 * reads; every record ends on its own day, and each chart names its years.
 */
import { US_STATE_NAMES } from "@/lib/usStateNames";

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

export type I140Measure = "received" | "approved";
export type I140PlaceKind = "state" | "country";

export interface I140PlaceRow {
  fy: number;
  measure: I140Measure;
  kind: I140PlaceKind;
  place: string;
  category: string;
  count: number;
  /** The quarters the year's count covers, "1,2,3,4" or, where USCIS left a quarter's file out, "2,3,4". */
  quarters: string;
}

/** The preference each of USCIS's category codes belongs to, in the order pages show them. */
export const I140_PREFERENCES = [
  { id: "eb1", label: "EB-1", codes: ["E11", "E12", "E13"] },
  { id: "eb2", label: "EB-2", codes: ["E21", "NIW"] },
  { id: "eb3", label: "EB-3", codes: ["E31", "E32", "EW3"] },
] as const;

export const I140_CATEGORY_NAMES: Readonly<Record<string, string>> = {
  E11: "Extraordinary ability (E11)",
  E12: "Outstanding professors and researchers (E12)",
  E13: "Multinational executives and managers (E13)",
  E21: "Advanced degree (E21)",
  NIW: "National interest waiver",
  E31: "Skilled workers (E31)",
  E32: "Professionals (E32)",
  EW3: "Other workers (EW3)",
};

/** A year's coverage in words: "FY2022", or "FY2023, quarters 2 to 4" where a quarter's file is missing. */
export function i140YearName(fy: number, quarters: string): string {
  const q = quarters.split(",").map(Number);
  if (q.length === 4) return `FY${fy}`;
  return `FY${fy}, ${q.length === 1 ? `quarter ${q[0]}` : `quarters ${q[0]} to ${q.at(-1)}`}`;
}

export interface I140Place {
  place: string;
  total: number;
  byCategory: Readonly<Record<string, number>>;
}

/** Each place's petitions of one kind of count in one year, most first. */
export function i140PlaceTotals(rows: readonly I140PlaceRow[], fy: number, measure: I140Measure, kind: I140PlaceKind): I140Place[] {
  const by = new Map<string, Record<string, number>>();
  for (const r of rows) {
    if (r.fy !== fy || r.measure !== measure || r.kind !== kind) continue;
    const cats = by.get(r.place) ?? {};
    cats[r.category] = (cats[r.category] ?? 0) + r.count;
    by.set(r.place, cats);
  }
  return [...by]
    .map(([place, byCategory]) => ({ place, byCategory, total: Object.values(byCategory).reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total || a.place.localeCompare(b.place));
}

/** The years held, oldest first. */
export const i140Years = (rows: readonly I140PlaceRow[]): number[] => [...new Set(rows.map((r) => r.fy))].sort((a, b) => a - b);

/** The quarters a year's count of this measure and kind covers, in `i140YearName`'s form. */
export const i140Quarters = (rows: readonly I140PlaceRow[], fy: number, measure: I140Measure, kind: I140PlaceKind): string =>
  rows.find((r) => r.fy === fy && r.measure === measure && r.kind === kind)?.quarters ?? "";

/** The petitions under one preference (EB-1 and so on) of one place's categories. */
export const i140Preference = (p: I140Place, codes: readonly string[]): number => codes.reduce((n, c) => n + (p.byCategory[c] ?? 0), 0);

/** The state code of a place USCIS names, or undefined for "Unknown" and places with no page. */
export function stateCodeOfPlace(place: string): string | undefined {
  const name = place === "Virgin Islands" ? "U.S. Virgin Islands" : place;
  return Object.keys(US_STATE_NAMES).find((code) => US_STATE_NAMES[code] === name);
}

/** USCIS's name for a state code, as its I-140 files print it. */
export const i140PlaceOfState = (code: string): string => (code === "VI" ? "Virgin Islands" : US_STATE_NAMES[code]!);

export interface I407Row {
  fy: number;
  /** The last day of the quarter the row covers. */
  quarterEnd: string;
  office: string;
  code: string;
  /** The country the office is in, as USCIS's file groups it. */
  place: string;
  /** Null where USCIS left the count blank. */
  processed: number | null;
}

export interface I407Office {
  office: string;
  code: string;
  place: string;
  /** The count in each fiscal year held, null where every one of its quarters was blank. */
  byYear: Record<number, number | null>;
  total: number;
}

/** USCIS's I-407 counts summed by office and fiscal year, the largest offices first, with the days they run from and to. */
export function i407ByOffice(rows: readonly I407Row[]): { offices: I407Office[]; years: number[]; first: string; last: string } | null {
  if (!rows.length) return null;
  const byCode = new Map<string, I407Office>();
  for (const r of rows) {
    const o = byCode.get(r.code) ?? { office: r.office, code: r.code, place: r.place, byYear: {}, total: 0 };
    o.byYear[r.fy] = add(o.byYear[r.fy] ?? null, r.processed);
    o.total += r.processed ?? 0;
    byCode.set(r.code, o);
  }
  const ends = rows.map((r) => r.quarterEnd).sort();
  return {
    offices: [...byCode.values()].sort((a, b) => b.total - a.total || a.office.localeCompare(b.office)),
    years: [...new Set(rows.map((r) => r.fy))].sort((a, b) => a - b),
    first: ends[0]!,
    last: ends[ends.length - 1]!,
  };
}
