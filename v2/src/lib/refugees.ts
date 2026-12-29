/**
 * The State Department's refugee admissions as scripts/ingest_refugee_admissions.py stores them
 * (perm_docs['refugee_admissions']): each fiscal year's ceiling and arrivals month by month from October, and the newest
 * years' arrivals by nationality.
 */

import { formatInt } from "@/lib/format";
import { longDate } from "@convex/lib/months";

export interface RefugeeYear {
  fy: number;
  ceiling: number | null;
  total: number;
  /** Twelve months from October. */
  months: number[];
}

export interface RefugeeDoc {
  /** The day the report is as of. */
  asOf: string;
  source: string;
  /** Newest first. */
  years: RefugeeYear[];
  nationalities: { fy: number; rows: [string, number][] }[];
}

/** The page State's Refugee Processing Center lists the report on. */
export const REFUGEE_REPORT_PAGE = "https://www.rpc.state.gov/admissions-and-arrivals/";

/** A fiscal year's months that the report reaches, as "2026-10": October starts the year before. */
export function monthsReached(year: RefugeeYear, asOf: string): { month: string; admitted: number }[] {
  return year.months.flatMap((admitted, i) => {
    const month = `${i < 3 ? year.fy - 1 : year.fy}-${String(((i + 9) % 12) + 1).padStart(2, "0")}`;
    return month <= asOf.slice(0, 7) ? [{ month, admitted }] : [];
  });
}

/** Whether the report ends before this fiscal year does (September 30). */
export function stillRunning(year: RefugeeYear, asOf: string): boolean {
  return asOf < `${year.fy}-09-30`;
}

/** Each nationality's arrivals in every year kept, the most first. */
export function nationalityRows(doc: RefugeeDoc): { name: string; total: number; byYear: { fy: number; n: number }[] }[] {
  const names = new Map<string, number>();
  for (const y of doc.nationalities) for (const [name, n] of y.rows) names.set(name, (names.get(name) ?? 0) + n);
  return [...names]
    .map(([name, total]) => ({
      name,
      total,
      byYear: doc.nationalities.map((y) => ({ fy: y.fy, n: y.rows.find(([other]) => other === name)?.[1] ?? 0 })),
    }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

/** The President's determination for FY2027 (91 FR 63119, October 2, 2026). */
export const REFUGEE_CEILING = 17_500;
export const REFUGEE_DETERMINATION = "https://www.federalregister.gov/documents/2026/10/02/2026-20318/presidential-determination-on-refugee-admissions-for-fiscal-year-2027";
export const REFUGEE_PAGE = "https://www.uscis.gov/humanitarian/refugees-and-asylum/refugees";
/** Where admissions stand, in the page's first sentence, with the newest year's arrivals once the report has a month of it. */
export function refugeeAnswer(doc: RefugeeDoc | null): string {
  const year = doc?.years[0];
  const sofar = doc && year && monthsReached(year, doc.asOf).length ? ` ${formatInt(year.total)} arrived in FY${year.fy} by ${longDate(doc.asOf)}.` : "";
  return `Refugee entry is suspended, with exceptions. The FY2027 ceiling is ${formatInt(REFUGEE_CEILING)}.${sofar}`;
}

/** The page's questions. */
export const REFUGEE_FAQS = [
  {
    q: "Are refugees being admitted to the United States?",
    a: "Only as exceptions. Executive Order 14163 suspended refugee entry from January 27, 2025, unless an exception applies (USCIS's refugees page, updated July 6, 2026).",
  },
  {
    q: "What is the refugee ceiling for FY2027?",
    a: `Up to ${formatInt(REFUGEE_CEILING)}, set on September 25, 2026. The determination says admissions go primarily to Afrikaners from South Africa.`,
  },
  {
    q: "Can I ask USCIS to review a denied I-590?",
    a: "No. USCIS stopped accepting or considering Requests for Review for Form I-590 on April 23, 2026.",
  },
  {
    q: "How can a refugee bring a husband, wife or child?",
    a: "With Form I-730, for a spouse or unmarried child under 21, within two years of the refugee's admission. USCIS can extend that for humanitarian reasons.",
  },
  {
    q: "When does a refugee apply for a green card?",
    a: "USCIS says a refugee must apply one year after arriving in the United States, on Form I-485.",
  },
];
