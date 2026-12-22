/**
 * The H-2B cap as USCIS's own notices tell it (/seasonal-cases#h2b-cap): each fiscal year's visas, and the day USCIS
 * said each part had enough petitions. Read from the policy feed's rows (scripts/lib_policy_feed.py), never typed. A
 * notice whose words don't give the year or the part is left out, never guessed. Pure.
 *
 * The law's numbers, INA 214(g) (8 U.S.C. 1184(g)): (1)(B), H-2B "may not exceed 66,000" in a fiscal year; (10), "during
 * the first 6 months of such fiscal year is not more than 33,000".
 */
import type { PolicyNotice } from "@/lib/db/policyNotices";

export const H2B_YEAR_CAP = 66_000;
export const H2B_FIRST_HALF_CAP = 33_000;

export type H2bCapPart = "added" | "first-half" | "second-half" | "supplement";

export interface H2bCapEvent {
  /** The notice's day. */
  day: string;
  fiscalYear: number;
  /** "added": visas a rule added to the year. The rest: a part of the year USCIS had enough petitions for. */
  part: H2bCapPart;
  /** How many visas the notice names; null for a half of the law's own cap, which its notice doesn't count. */
  visas: number | null;
  /** The start dates a supplement covers, in the notice's words ("from April 1 to April 30, 2026"). */
  starts: string | null;
  title: string;
  url: string;
}

const YEAR = /(?:FY|Fiscal Year)\s*(20\d{2})/i;
const num = (s: string | undefined) => (s ? Number(s.replace(/,/g, "")) : null);

/** One notice as a cap event, or null when it isn't one. */
export function h2bCapEvent(n: Pick<PolicyNotice, "title" | "abstract" | "publicationDate" | "url" | "source" | "status">): H2bCapEvent | null {
  if (n.status === "withdrawn" || !/H-2B/.test(n.title)) return null;
  const fiscalYear = Number(YEAR.exec(n.title)?.[1] ?? 0);
  if (!fiscalYear) return null;
  const base = { day: n.publicationDate, fiscalYear, title: n.title, url: n.url };
  const text = n.abstract ?? "";
  if (n.source === "uscis-news" && /\bcap reached\b|\breaches H-2B cap\b/i.test(n.title)) {
    // "USCIS Reaches H-2B Cap for First Half": the law's own cap. "Cap Reached for ... Returning Worker": a supplement.
    if (/^USCIS reaches/i.test(n.title)) {
      const half = /\b(first|second) half\b/i.exec(n.title)?.[1]?.toLowerCase();
      return half ? { ...base, part: half === "first" ? "first-half" : "second-half", visas: null, starts: null } : null;
    }
    const visas = num(/additional ([\d,]+) H-2B visas/i.exec(text)?.[1]);
    return visas ? { ...base, part: "supplement", visas, starts: /start dates ((?:from|on or before) .*?20\d{2})/i.exec(text)?.[1] ?? null } : null;
  }
  const adds = /increase the fiscal year 20\d{2} numerical limitation/i.test(n.title) || /additional H-2B visas available/i.test(n.title);
  const visas = adds ? num((/([\d,]{5,}) additional visas/i.exec(text) ?? /additional ([\d,]{5,}) H-2B/i.exec(text))?.[1]) : null;
  return visas ? { ...base, part: "added", visas, starts: null } : null;
}

export interface H2bCapYear {
  fiscalYear: number;
  /** The newest notice first. */
  events: H2bCapEvent[];
}

/** How many fiscal years the page lists. */
const YEARS = 3;

/** The newest fiscal years with a notice, each part of a year named once, by the first notice that said it. */
export function h2bCapYears(notices: readonly PolicyNotice[]): H2bCapYear[] {
  const by = new Map<number, Map<string, H2bCapEvent>>();
  for (const e of notices.flatMap((n) => h2bCapEvent(n) ?? []).sort((a, b) => a.day.localeCompare(b.day))) {
    const year = by.get(e.fiscalYear) ?? new Map<string, H2bCapEvent>();
    const key = e.part === "supplement" ? `${e.part}|${e.visas}` : e.part;
    if (!year.has(key)) year.set(key, e);
    by.set(e.fiscalYear, year);
  }
  return [...by.entries()]
    .sort(([a], [b]) => b - a)
    .slice(0, YEARS)
    .map(([fiscalYear, m]) => ({ fiscalYear, events: [...m.values()].sort((a, b) => b.day.localeCompare(a.day)) }));
}
