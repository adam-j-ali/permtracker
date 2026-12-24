/**
 * What the app comparison's picker needs in the browser: a row's facts and the picks, and nothing else. The trackers'
 * full records stay on the server (categories.ts builds the rows from them).
 */
export interface AppRow {
  slug: string;
  name: string;
  /** Who it suits, in one line. */
  bestFor: string;
  worksOn: string;
  /** What it costs, in its own terms, and the same in a few words for a card. */
  cost: string;
  price: string;
  reads: string;
  alerts: string;
  languages: string;
  account: string;
  ads: string;
  shot: { src: string; alt: string } | null;
  /** What each pick keeps. */
  iphone: boolean;
  android: boolean;
  browser: boolean;
  phoneAlerts: boolean;
  emailAlerts: boolean;
  free: boolean;
  noAccount: boolean;
  noAds: boolean;
  spanish: boolean;
  readsAccount: boolean;
}

export const FILTERS = [
  { key: "iphone", field: "iphone", label: "iPhone app" },
  { key: "android", field: "android", label: "Android app" },
  { key: "browser", field: "browser", label: "Any browser" },
  { key: "phonealerts", field: "phoneAlerts", label: "Phone alerts" },
  { key: "emailalerts", field: "emailAlerts", label: "Email alerts" },
  { key: "free", field: "free", label: "All of it free" },
  { key: "noaccount", field: "noAccount", label: "No account" },
  { key: "noads", field: "noAds", label: "No ads" },
  { key: "spanish", field: "spanish", label: "In Spanish" },
  { key: "account", field: "readsAccount", label: "Reads your USCIS account" },
] as const;

export type FilterKey = (typeof FILTERS)[number]["key"];
export type FilterField = (typeof FILTERS)[number]["field"];

const FIELD = Object.fromEntries(FILTERS.map((f) => [f.key, f.field])) as Record<FilterKey, FilterField>;

export const keptBy = (rows: readonly AppRow[], on: readonly FilterKey[]): AppRow[] => rows.filter((r) => on.every((k) => r[FIELD[k]]));
