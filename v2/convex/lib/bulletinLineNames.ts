/**
 * A visa bulletin line's names: its slug for `/visa-bulletin/categories/<slug>` and its short name for titles
 * and notifications. Here, not in src/lib/bulletinLines.ts (which re-exports them), so Convex's bulletin push
 * names a line exactly as its page does.
 *
 * The slug is words, not codes, because the words are what people search: "eb3 other workers" rather than
 * "EW3", "rest of world" rather than the bulletin's "all chargeability areas except those listed".
 */

import type { CountryKey } from "./perm/calculators/priorityDate";

/** Bulletin category code -> slug. A code with no entry gets no page. */
export const CATEGORY_SLUG: Record<string, string> = {
  EB1: "eb1",
  EB2: "eb2",
  EB3: "eb3",
  EW3: "eb3-other-workers",
  EB4: "eb4",
  CRW: "eb4-religious-workers",
  EB5: "eb5-unreserved",
  EB5R: "eb5-rural",
  EB5HU: "eb5-high-unemployment",
  EB5I: "eb5-infrastructure",
};

export const COUNTRY_SLUG: Record<CountryKey, string> = {
  india: "india",
  china: "china",
  mexico: "mexico",
  philippines: "philippines",
  worldwide: "rest-of-world",
};

/** In the order the pages list them: the two long queues first. */
export const LINE_PAGE_COUNTRIES: readonly CountryKey[] = ["india", "china", "philippines", "mexico", "worldwide"];

/** Short names for titles and headings. */
export const LINE_CATEGORY_SHORT: Record<string, string> = {
  EB1: "EB-1",
  EB2: "EB-2",
  EB3: "EB-3",
  EW3: "EB-3 Other Workers",
  EB4: "EB-4",
  CRW: "EB-4 Religious Workers",
  EB5: "EB-5 Unreserved",
  EB5R: "EB-5 Rural",
  EB5HU: "EB-5 High Unemployment",
  EB5I: "EB-5 Infrastructure",
};

export const LINE_COUNTRY_SHORT: Record<CountryKey, string> = {
  india: "India",
  china: "China",
  mexico: "Mexico",
  philippines: "Philippines",
  worldwide: "Rest of World",
};

export function lineSlug(category: string, country: CountryKey): string {
  return `${CATEGORY_SLUG[category] ?? category.toLowerCase()}-${COUNTRY_SLUG[country]}`;
}

/** "EB-2 India", "EB-3 Other Workers, Rest of World". */
export function lineName(category: string, country: CountryKey): string {
  const cat = LINE_CATEGORY_SHORT[category] ?? category;
  return cat.includes(" ") ? `${cat}, ${LINE_COUNTRY_SHORT[country]}` : `${cat} ${LINE_COUNTRY_SHORT[country]}`;
}

/** The employment rows an alert can follow, in the bulletin's order: every row the archive holds. */
export const EMPLOYMENT_ALERT_CATEGORIES = [
  "EB1", "EB2", "EB3", "EW3", "EB4", "CRW", "EB5", "EB5R", "EB5HU", "EB5I",
] as const;

/** The family rows an alert can follow (INA 203(a)). An immediate relative has no row: a visa is always available. */
export const FAMILY_ALERT_CATEGORIES = ["F1", "F2A", "F2B", "F3", "F4"] as const;

/** Every row an alert can follow, by email, browser notification or Telegram. */
export const ALERT_CATEGORIES = [...EMPLOYMENT_ALERT_CATEGORIES, ...FAMILY_ALERT_CATEGORIES] as const;
export type AlertCategory = (typeof ALERT_CATEGORIES)[number];

export function isAlertCategory(value: unknown): value is AlertCategory {
  return typeof value === "string" && (ALERT_CATEGORIES as readonly string[]).includes(value);
}

/** True for a row of the bulletin's family-sponsored charts. */
export function isFamilyLine(category: string): boolean {
  return (FAMILY_ALERT_CATEGORIES as readonly string[]).includes(category);
}

/** The page that shows a line: its own page for an employment row, the family cutoffs for a family one. */
export function linePath(category: string, country: CountryKey): string {
  return isFamilyLine(category) ? "/visa-bulletin/family" : `/visa-bulletin/categories/${lineSlug(category, country)}`;
}
