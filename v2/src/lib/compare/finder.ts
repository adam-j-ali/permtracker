/**
 * What the comparisons' picker needs in the browser: a card's few facts and the picks, and nothing else. The trackers'
 * full records stay on the server (categories.ts builds the rows from them).
 */
export const PICK_LABELS = {
  perm: "PERM cases",
  lookup: "Look up by case number",
  pending: "Cases still waiting",
  uscis: "USCIS receipts",
  wage: "Wage requests",
  employers: "A page per employer",
  iphone: "iPhone app",
  android: "Android app",
  browser: "Any browser",
  phonealerts: "Phone alerts",
  emailalerts: "Email alerts",
  free: "No paid plan",
  noaccount: "No account",
  noads: "No ads",
  spanish: "In Spanish",
  account: "Reads your USCIS account",
} as const;

export type PickKey = keyof typeof PICK_LABELS;

/** The tiles on /compare/uscis-apps, then the ones on /compare, in the order shown. */
export const APP_PICKS = ["iphone", "android", "browser", "phonealerts", "emailalerts", "free", "noaccount", "noads", "spanish", "account"] as const satisfies readonly PickKey[];
export const SITE_PICKS = ["perm", "lookup", "pending", "uscis", "wage", "employers", "emailalerts", "phonealerts", "free", "noads"] as const satisfies readonly PickKey[];

export interface FinderRow {
  slug: string;
  name: string;
  /** Who it suits, in one line. */
  bestFor: string;
  /** What it costs in a few words. */
  price: string;
  /** Its own site's first screen; null where it has only a store page. */
  shot: string | null;
  /** Where its card goes. */
  href: string;
  /** This site's own card. */
  ours: boolean;
  has: readonly PickKey[];
}

export const keptBy = <R extends { has: readonly PickKey[] }>(rows: readonly R[], on: readonly PickKey[]): R[] => rows.filter((r) => on.every((k) => r.has.includes(k)));
