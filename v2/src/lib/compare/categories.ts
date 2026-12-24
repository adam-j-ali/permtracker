/**
 * The comparisons by kind, so a reader isn't sent to every name at once. /compare is the PERM and green card one, and
 * /compare/uscis-apps holds the trackers that follow a USCIS receipt. A tracker belongs to the second by carrying
 * `apps` on its own record (rivals.ts); it's listed first on /compare when it covers PERM or another DOL program.
 * Nothing here is a second list: every word comes from the marks and the store record.
 */
import { APP_PICKS, type FinderRow, type PickKey, SITE_PICKS } from "./finder";
import { HOME_SHOTS, OWN_SHOT } from "./homeShots";
import { phoneKind, storesOf } from "./phones";
import { PLANS, planWords } from "./plans";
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

/** One app on the USCIS comparison, in words. */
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

export function appRow(t: Tracker): AppRow {
  const ours = t.slug === PERM_TRACKER.slug;
  const facts = ours ? { reads: "receipt" as const, spanish: false } : t.apps!;
  const lang = t.cells.languages;
  const stores = storesOf(t.slug);
  const shot = ours ? OWN_SHOT : HOME_SHOTS[t.slug];
  return {
    slug: t.slug,
    name: t.name,
    bestFor: t.bestFor,
    worksOn: ours ? "Browser on any phone or computer; no store app" : worksOn(t.slug),
    cost: t.price,
    price: planWords(t.slug),
    reads: READS[facts.reads],
    alerts: alertsWords(t),
    languages: lang.mark === "no" ? "English only" : (lang.note ?? "Not said"),
    account: ACCOUNT[t.cells.noAccount.mark],
    ads: ADS[t.cells.noAds.mark],
    shot: shot ? { src: shot.src, alt: shot.alt } : null,
    iphone: stores?.ios != null,
    android: stores?.android != null,
    browser: phoneKind(t.slug) === "browser",
    phoneAlerts: t.cells.push.mark === "yes",
    emailAlerts: t.cells.alerts.mark === "yes",
    free: t.cells.free.mark === "yes",
    noAccount: t.cells.noAccount.mark === "yes",
    noAds: t.cells.noAds.mark === "yes",
    spanish: facts.spanish,
    readsAccount: facts.reads === "account",
  };
}

export const APP_TRACKERS: readonly Tracker[] = RIVALS.filter((t) => t.apps);

/** This site first, then every tracker that follows a receipt. */
export const appRows = (): AppRow[] => [PERM_TRACKER, ...APP_TRACKERS].map(appRow);

const APP_FIELD: Record<(typeof APP_PICKS)[number], keyof AppRow> = {
  iphone: "iphone",
  android: "android",
  browser: "browser",
  phonealerts: "phoneAlerts",
  emailalerts: "emailAlerts",
  free: "free",
  noaccount: "noAccount",
  noads: "noAds",
  spanish: "spanish",
  account: "readsAccount",
};

const card = (t: Tracker, ownHref: string, has: readonly PickKey[]): FinderRow => {
  const ours = t.slug === PERM_TRACKER.slug;
  return {
    slug: t.slug,
    name: t.name,
    bestFor: t.bestFor,
    price: PLANS[t.slug] ? planWords(t.slug) : t.price,
    shot: (ours ? OWN_SHOT : HOME_SHOTS[t.slug])?.src ?? null,
    href: ours ? ownHref : `/compare/${t.slug}`,
    ours,
    has,
  };
};

/** The app comparison's cards. */
export const appCards = (ownHref: string): FinderRow[] =>
  [PERM_TRACKER, ...APP_TRACKERS].map((t) => {
    const r = appRow(t);
    return card(t, ownHref, APP_PICKS.filter((k) => r[APP_FIELD[k]]));
  });

const SITE_HAS: Record<(typeof SITE_PICKS)[number], (t: Tracker) => boolean> = {
  perm: (t) => t.group === "perm",
  lookup: (t) => t.cells.lookup.mark === "yes",
  pending: (t) => t.cells.pending.mark === "yes",
  uscis: (t) => t.cells.uscis.mark === "yes",
  wage: (t) => t.cells.wage.mark === "yes",
  employers: (t) => t.cells.employers.mark === "yes",
  emailalerts: (t) => t.cells.alerts.mark === "yes",
  phonealerts: (t) => t.cells.push.mark === "yes",
  free: (t) => t.cells.free.mark === "yes",
  noads: (t) => t.cells.noAds.mark === "yes",
};

/** Every site's card for /compare, the ones for DOL's cases first. */
export const siteCards = (ownHref: string): FinderRow[] => dolFirst([PERM_TRACKER, ...RIVALS]).map((t) => card(t, ownHref, SITE_PICKS.filter((k) => SITE_HAS[k](t))));

/** The four to look at first, each by the need it answers. Never a winner: which one fits turns on the reader. */
export const PICKS: readonly { slug: string; need: string; why: string }[] = [
  { slug: "permtracker", need: "Any phone or computer", why: "Nothing to install. Email and phone alerts for USCIS and DOL cases, in English only." },
  { slug: "lawfully", need: "An app on iPhone or Android", why: "Follows USCIS, NVC and immigration court cases." },
  { slug: "micaso", need: "Spanish, and a court date", why: "Follows a USCIS case and a court hearing, in English and Spanish." },
  { slug: "casesignal", need: "Your own USCIS account", why: "An iPhone app that reads the account you sign in to and flags quiet changes." },
];

/** The cheapest plan by the month for each app that posts one, cheapest first, the ones with no paid plan at zero. */
export function monthlyPlans(rows: readonly AppRow[] = appRows()): { slug: string; name: string; amount: number }[] {
  return rows
    .flatMap((r) => {
      const p = PLANS[r.slug];
      return p?.kind === "none" ? [{ slug: r.slug, name: r.name, amount: 0 }] : p?.kind === "monthly" ? [{ slug: r.slug, name: r.name, amount: p.amount }] : [];
    })
    .sort((a, b) => a.amount - b.amount);
}

const list = (names: string[]) => (names.length < 2 ? (names[0] ?? "none of them") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

export function appsFaq(rows: readonly AppRow[] = appRows()): { q: string; a: string }[] {
  const names = (keep: (r: AppRow) => boolean) => list(rows.filter(keep).map((r) => r.name));
  return [
    { q: "Which USCIS case trackers have an Android app?", a: `${names((r) => r.android)} are on Google Play. ${names((r) => r.browser)} run in a phone's browser, on Android too.` },
    { q: "Which have an iPhone app?", a: `${names((r) => r.iphone)} are on Apple's App Store.` },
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
