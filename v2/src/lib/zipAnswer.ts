/**
 * What /api/uscis-offices/<first three digits> answers, and how a reader's browser picks its own ZIP code out of it.
 * The browser asks for the three digits only and reads the last two here, so a whole ZIP code never leaves it.
 *
 * Plain module: the ZIP list itself stays on the server (src/lib/zipOffices.ts).
 */

export interface ZipFact {
  /** The page about it, or null for an office the site has no page for. */
  href: string | null;
  /** The time USCIS posts there, as its words; null where it posts none. */
  time: string | null;
}

export interface ZipAnswer {
  /** The field office as the site names it. */
  office: string;
  /** USCIS's three-letter code for it. */
  code: string;
  n400: ZipFact;
  family: ZipFact;
  asylum: { label: string; href: string };
}

export interface ZipGroup {
  /** The day of USCIS's list of ZIP codes. */
  asOf: string;
  source: string;
  /** The day of USCIS's newest posted times; null when they couldn't be read. */
  postedAsOf: string | null;
  /** One character for each last two digits: an index into `answers` in base 36, or a dot for a ZIP not listed. */
  row: string;
  answers: ZipAnswer[];
}

export const ZIP_DIGITS = 5;
export const PREFIX_DIGITS = 3;

/** The digits a box holds, a ZIP+4 cut to its first five. */
export const zipDigits = (typed: string): string => typed.replace(/\D/g, "").slice(0, ZIP_DIGITS);

/** The answer for one ZIP code within its prefix's group; null for one that isn't on USCIS's list. */
export function pickZip(group: ZipGroup, zip: string): ZipAnswer | null {
  const mark = group.row.charAt(Number(zip.slice(PREFIX_DIGITS)));
  return mark && mark !== "." ? (group.answers[parseInt(mark, 36)] ?? null) : null;
}
