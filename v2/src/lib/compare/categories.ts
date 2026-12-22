/**
 * The comparisons by kind, so a reader isn't sent to every name at once. /compare is the PERM and green card one, and
 * /compare/uscis-apps holds the trackers that follow a USCIS receipt. A tracker belongs to the second by carrying
 * `apps` on its own record (rivals.ts); it's listed first on /compare when it covers PERM or another DOL program.
 * Nothing here is a second list: every word comes from the marks and the store record.
 */
import { phoneKind, storesOf } from "./phones";
import { RIVALS } from "./rivals";
import { PERM_TRACKER, type Mark, type Tracker } from "./trackers";

export const APPS_PATH = "/compare/uscis-apps";
export const APPS_NAME = "USCIS case tracker apps compared";
export const COMPARE_NAME = "PERM trackers compared";

const some = (m: Mark) => m === "yes" || m === "partial";

/** Covers PERM, or another DOL program: what /compare lists first. */
export const coversDol = (t: Tracker): boolean =>
  t.group === "perm" || [t.cells.wage, t.cells.lca, t.cells.seasonal].some((c) => some(c.mark));

/** DOL coverage first, each part in the order it had. */
export const dolFirst = (trackers: readonly Tracker[]): Tracker[] => [...trackers.filter(coversDol), ...trackers.filter((t) => !coversDol(t))];

export interface AppRow {
  slug: string;
  name: string;
  worksOn: string;
  cost: string;
  reads: string;
  alerts: string;
  languages: string;
  account: string;
  ads: string;
  /** What each filter keeps. */
  android: boolean;
  free: boolean;
  noAccount: boolean;
  spanish: boolean;
  readsAccount: boolean;
}

export const FILTERS = [
  { key: "android", label: "Works on Android" },
  { key: "free", label: "Free" },
  { key: "noaccount", label: "No account", field: "noAccount" },
  { key: "spanish", label: "Spanish" },
  { key: "account", label: "Reads your USCIS account", field: "readsAccount" },
] as const;

export type FilterKey = (typeof FILTERS)[number]["key"];

export const filterField = (key: FilterKey): "android" | "free" | "noAccount" | "spanish" | "readsAccount" =>
  key === "noaccount" ? "noAccount" : key === "account" ? "readsAccount" : key;

export const keptBy = (rows: readonly AppRow[], on: readonly FilterKey[]): AppRow[] => rows.filter((r) => on.every((k) => r[filterField(k)]));

function alertsWords(t: Tracker): string {
  const part = (m: Mark, word: string) => (m === "yes" ? word : m === "partial" ? `${word} (in part)` : null);
  const found = [part(t.cells.alerts.mark, "Email"), part(t.cells.push.mark, "notifications")].filter((x) => x !== null);
  if (found.length) return found.join(" and ").replace(/^n/, "N");
  return t.cells.alerts.mark === "unknown" || t.cells.push.mark === "unknown" ? "Not said" : "None found";
}

const ACCOUNT: Record<Mark, string> = { yes: "No account", no: "Account needed", partial: "Not for everything", unknown: "Not said" };
const ADS: Record<Mark, string> = { yes: "No ads", no: "Has ads", partial: "Ads named, see its page", unknown: "Not said" };
const READS = { account: "Your USCIS account", receipt: "A receipt number", notSaid: "Not said" } as const;

function worksOn(slug: string): string {
  const kind = phoneKind(slug);
  if (kind === "both") return "iPhone and Android apps";
  if (kind === "iphoneOnly") return "iPhone app only";
  if (kind === "androidNamed") return "iPhone app; an Android app we didn't find";
  return "Browser";
}

export function appRow(t: Tracker): AppRow {
  const ours = t.slug === PERM_TRACKER.slug;
  const facts = ours ? { reads: "receipt" as const, spanish: false } : t.apps!;
  const lang = t.cells.languages;
  // A website works in Android's browser; an app without a Google Play link doesn't.
  const android = phoneKind(t.slug) === "browser" || storesOf(t.slug)?.android != null;
  return {
    slug: t.slug,
    name: t.name,
    worksOn: ours ? "Browser on any phone or computer; no store app" : worksOn(t.slug),
    cost: t.price,
    reads: READS[facts.reads],
    alerts: alertsWords(t),
    languages: lang.mark === "no" ? "English only" : (lang.note ?? "Not said"),
    account: ACCOUNT[t.cells.noAccount.mark],
    ads: ADS[t.cells.noAds.mark],
    android,
    free: t.cells.free.mark === "yes",
    noAccount: t.cells.noAccount.mark === "yes",
    spanish: facts.spanish,
    readsAccount: facts.reads === "account",
  };
}

export const APP_TRACKERS: readonly Tracker[] = RIVALS.filter((t) => t.apps);

/** This site first, then every tracker that follows a receipt. */
export const appRows = (): AppRow[] => [PERM_TRACKER, ...APP_TRACKERS].map(appRow);

export interface Need {
  title: string;
  trackers: readonly Tracker[];
}

/** The short lists by what a reader needs. */
export function needs(trackers: readonly Tracker[] = APP_TRACKERS): Need[] {
  return [
    { title: "If you want an app from Google Play", trackers: trackers.filter((t) => storesOf(t.slug)?.android) },
    { title: "If you want Spanish", trackers: trackers.filter((t) => t.apps!.spanish) },
    { title: "If you want your account's updates on an iPhone", trackers: trackers.filter((t) => t.apps!.reads === "account" && storesOf(t.slug)?.ios) },
    { title: "If you'd rather not make an account", trackers: trackers.filter((t) => t.cells.noAccount.mark === "yes") },
  ];
}

const list = (names: string[]) => (names.length < 2 ? (names[0] ?? "none of them") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

export function appsFaq(rows: readonly AppRow[] = appRows()): { q: string; a: string }[] {
  const names = (keep: (r: AppRow) => boolean) => list(rows.filter(keep).map((r) => r.name));
  return [
    { q: "Which USCIS case trackers work on Android?", a: `${names((r) => r.android)}. The ones with only an iPhone app, or whose Android app we didn't find, are left out.` },
    { q: "Which are free?", a: `${names((r) => r.free)}. The others have paid parts, and the table gives each price in its own words.` },
    { q: "Which are in Spanish?", a: `${names((r) => r.spanish)}. PERM Tracker is in English only.` },
    { q: "Which read your own USCIS account?", a: `${names((r) => r.readsAccount)}. PERM Tracker follows a receipt number. Where a tracker's pages don't say, the table says so.` },
    { q: "Which need no account?", a: `${names((r) => r.noAccount)}.` },
  ];
}

/** Up to three others in the same comparison, the ones used the same way first. */
export function nearest(t: Tracker, n = 3): Tracker[] {
  const pool = RIVALS.filter((r) => r.slug !== t.slug && !!r.apps === !!t.apps);
  const score = (r: Tracker) => Number(r.group === t.group) * 4 + Number(phoneKind(r.slug) === phoneKind(t.slug)) * 2 + Number(r.apps?.reads === t.apps?.reads);
  return [...pool].sort((a, b) => score(b) - score(a)).slice(0, n);
}
