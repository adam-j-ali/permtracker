/**
 * The header's one box: what a person typed, read as what it is, and the page it opens.
 *
 * Owns the reading only (no page, no network): a DOL case number goes to its record, a USCIS receipt to the receipt
 * lookup, a month to that filing month's page, a day to the cases filed that day, and anything else to the search of
 * every case. SearchPalette shows the answer as the first row; universalQuery.test.ts holds every shape.
 *
 * A month or a day is read however people write one ("April 2026", "4/15/2026", "2026-04-15"). Slashes are read the
 * American way, month first, as DOL and USCIS print dates.
 */

import { normaliseCaseNumber } from "@/lib/caseNumberShape";
import { normaliseReceipt } from "@/lib/uscis/receipt";
import { MONTH_ABBR, MONTH_NAMES } from "@convex/lib/months";

export type QueryKind = "empty" | "case" | "receipt" | "month" | "date" | "words";

export interface ReadQuery {
  kind: QueryKind;
  /** The thing itself, tidied: a case number, a receipt, "YYYY-MM", "YYYY-MM-DD" or the words. */
  value: string;
  /** The page it opens, or null where no page can show it (a month not yet filed, a day to come). */
  href: string | null;
}

/**
 * The first filing month with a page of its own (measured Dec 1 2026: 2023-05 answers 404, 2023-06 a page). The month
 * pages read our live check of DOL's case index, which holds the cases still open and those decided since the check
 * began, so an older month has no live cases and no page. An older month still has its days, and its cases in the search.
 */
export const MONTH_PAGES_FROM = "2023-06";

/** The first filing day with a page: the PERM rule took effect on March 28, 2005, and the day pages read DOL's files. */
export const DAY_PAGES_FROM = "2005-03-28";

/**
 * Where a filing month's PERM cases are: its own page, or for a month before those pages, the search of every case DOL
 * published for it. Null for a month still to come and for one before PERM.
 */
export function filingMonthHref(month: string, today: string): string | null {
  if (month > today.slice(0, 7) || month < DAY_PAGES_FROM.slice(0, 7)) return null;
  return month >= MONTH_PAGES_FROM ? `/perm-queue/${month}` : `/case-search?programs=perm&filed=${month}`;
}

/** A month's number from its name or its short form, or null. */
function monthNumber(word: string): number | null {
  const w = word.toLowerCase().replace(/\.$/, "");
  if (w.length < 3) return null;
  const full = MONTH_NAMES.findIndex((m) => m.toLowerCase() === w);
  if (full >= 0) return full + 1;
  const short = MONTH_ABBR.findIndex((m) => m.toLowerCase() === w);
  if (short >= 0) return short + 1;
  // "Sept" is how many people shorten September.
  return w === "sept" ? 9 : null;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "YYYY-MM" when the month and year are real, else null. */
function isoMonth(year: number, month: number): string | null {
  if (!Number.isInteger(year) || year < 1990 || year > 2099 || month < 1 || month > 12) return null;
  return `${year}-${pad(month)}`;
}

/** "YYYY-MM-DD" when the day is on the calendar, else null. */
function isoDay(year: number, month: number, day: number): string | null {
  const m = isoMonth(year, month);
  if (!m || day < 1 || day > 31) return null;
  const iso = `${m}-${pad(day)}`;
  const t = Date.parse(`${iso}T12:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === iso ? iso : null;
}

/** A month typed any of the usual ways, as "YYYY-MM", or null. */
function readMonth(q: string): string | null {
  let m = /^(\d{4})[-/.](\d{1,2})$/.exec(q);
  if (m) return isoMonth(Number(m[1]), Number(m[2]));
  m = /^(\d{1,2})[-/.](\d{4})$/.exec(q);
  if (m) return isoMonth(Number(m[2]), Number(m[1]));
  m = /^([a-z]+\.?),?\s+(\d{4})$/i.exec(q);
  if (m) {
    const n = monthNumber(m[1]!);
    return n ? isoMonth(Number(m[2]), n) : null;
  }
  return null;
}

/** A day typed any of the usual ways, as "YYYY-MM-DD", or null. */
function readDay(q: string): string | null {
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(q);
  if (m) return isoDay(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(q);
  if (m) return isoDay(Number(m[3]), Number(m[1]), Number(m[2]));
  // "April 15, 2026", "Apr 15 2026", "April 15th, 2026".
  m = /^([a-z]+\.?)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i.exec(q);
  if (m) {
    const n = monthNumber(m[1]!);
    return n ? isoDay(Number(m[3]), n, Number(m[2])) : null;
  }
  // "15 April 2026".
  m = /^(\d{1,2})\s+([a-z]+\.?),?\s+(\d{4})$/i.exec(q);
  if (m) {
    const n = monthNumber(m[2]!);
    return n ? isoDay(Number(m[3]), n, Number(m[1])) : null;
  }
  return null;
}

/**
 * What a person typed, and where it goes. `today` is the Eastern day ("YYYY-MM-DD"): a month or a day after it has
 * no filings, so it has no page to open.
 */
export function readQuery(raw: string, today: string): ReadQuery {
  const q = raw.trim().replace(/\s+/g, " ");
  if (q === "") return { kind: "empty", value: "", href: null };

  const caseNumber = normaliseCaseNumber(q);
  if (caseNumber) return { kind: "case", value: caseNumber, href: `/perm-case-status?case=${encodeURIComponent(caseNumber)}` };

  const receipt = normaliseReceipt(q);
  if (receipt) return { kind: "receipt", value: receipt, href: `/uscis-case-status?receipt=${encodeURIComponent(receipt)}` };

  const day = readDay(q);
  if (day) {
    const shown = day <= today && day >= DAY_PAGES_FROM;
    return { kind: "date", value: day, href: shown ? `/perm-queue/${day.slice(0, 7)}/${day.slice(8, 10)}` : null };
  }

  const month = readMonth(q);
  if (month) return { kind: "month", value: month, href: filingMonthHref(month, today) };

  return { kind: "words", value: q, href: `/case-search?q=${encodeURIComponent(q)}` };
}
