/**
 * The newest month of immigrant visas State issued for each of the 75 countries it refused from January 2026
 * (SEVENTY_FIVE), and the month before it, for the line on a case through a consulate. State counts visas by country of
 * chargeability, usually the country of birth.
 */
import { monthYear, shiftMonth } from "@convex/lib/months";

/** The two-letter country code a case keeps, to State's issuance key, for the 75 countries. */
export const PAUSED_KEY_BY_CODE: Readonly<Record<string, string>> = {
  AF: "afghanistan",
  AL: "albania",
  DZ: "algeria",
  AG: "antigua and barbuda",
  AM: "armenia",
  AZ: "azerbaijan",
  BS: "bahamas, the",
  BD: "bangladesh",
  BB: "barbados",
  BY: "belarus",
  BZ: "belize",
  BT: "bhutan",
  BA: "bosnia - herzegovina",
  BR: "brazil",
  MM: "burma",
  KH: "cambodia",
  CM: "cameroon",
  CV: "cabo verde",
  CO: "colombia",
  CI: "cote d'ivoire",
  CU: "cuba",
  CD: "congo, democratic republic of the",
  DM: "dominica",
  EG: "egypt",
  ER: "eritrea",
  ET: "ethiopia",
  FJ: "fiji",
  GM: "gambia, the",
  GE: "georgia",
  GH: "ghana",
  GD: "grenada",
  GT: "guatemala",
  GN: "guinea",
  HT: "haiti",
  IR: "iran",
  IQ: "iraq",
  JM: "jamaica",
  JO: "jordan",
  KZ: "kazakhstan",
  XK: "kosovo",
  KW: "kuwait",
  KG: "kyrgyzstan",
  LA: "laos",
  LB: "lebanon",
  LR: "liberia",
  LY: "libya",
  MD: "moldova",
  MN: "mongolia",
  ME: "montenegro",
  MA: "morocco",
  NP: "nepal",
  NI: "nicaragua",
  NG: "nigeria",
  MK: "north macedonia",
  PK: "pakistan",
  CG: "congo, republic of the",
  RU: "russia",
  RW: "rwanda",
  KN: "saint kitts and nevis",
  LC: "saint lucia",
  VC: "saint vincent and the grenadines",
  SN: "senegal",
  SL: "sierra leone",
  SO: "somalia",
  SS: "south sudan",
  SD: "sudan",
  SY: "syria",
  TZ: "tanzania",
  TH: "thailand",
  TG: "togo",
  TN: "tunisia",
  UG: "uganda",
  UY: "uruguay",
  UZ: "uzbekistan",
  YE: "yemen",
};

export interface PausedCounts {
  /** The newest month State has posted, "2026-09". */
  newest: string;
  /** Each country's visas in that month and in the month before; null where State hasn't posted the month before. */
  countries: Record<string, [newest: number, before: number | null]>;
}

/**
 * The counts over every month and country held. A country with no row in a posted month issued none that month; a month
 * State hasn't posted is never read as zero.
 */
export function pausedCounts(
  got: readonly { month: string; key: string; n: number }[],
  keys: ReadonlySet<string>,
): PausedCounts | null {
  const posted = new Set(got.map((r) => r.month));
  const newest = [...posted].sort().at(-1);
  if (!newest) return null;
  const before = shiftMonth(newest, -1);
  const of = (key: string, month: string) => got.reduce((a, r) => (r.key === key && r.month === month ? a + r.n : a), 0);
  return {
    newest,
    countries: Object.fromEntries([...keys].map((k) => [k, [of(k, newest), posted.has(before) ? of(k, before) : null]])),
  };
}

/** "State issued 120 immigrant visas charged to Nigeria in September 2026, up from 80 in August 2026." */
export function pausedLine(counts: PausedCounts, key: string, name: string): string | null {
  const own = counts.countries[key];
  if (!own) return null;
  const [n, was] = own;
  const named = (ym: string) => monthYear(ym) ?? ym;
  const month = named(counts.newest);
  const visas = `${n.toLocaleString("en-US")} immigrant ${n === 1 ? "visa" : "visas"}`;
  const change =
    was === null
      ? ""
      : n === was
        ? `, the same as in ${named(shiftMonth(counts.newest, -1))}`
        : `, ${n > was ? "up" : "down"} from ${was.toLocaleString("en-US")} in ${named(shiftMonth(counts.newest, -1))}`;
  return `State issued ${visas} charged to ${name} in ${month}${change}.`;
}
