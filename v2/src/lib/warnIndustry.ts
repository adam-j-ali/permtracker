/**
 * The industry a WARN notice names, read into a NAICS sector. States print it their own way: a NAICS code
 * ("721110 - Hotels"), "Sector 23: Construction", or the sector's name. Anything else stays unclassified
 * rather than being guessed from its words.
 */
const SECTORS: ReadonlyArray<readonly [codes: string[], name: string]> = [
  [["11"], "Agriculture, Forestry, Fishing and Hunting"],
  [["21"], "Mining, Quarrying, and Oil and Gas Extraction"],
  [["22"], "Utilities"],
  [["23"], "Construction"],
  [["31", "32", "33"], "Manufacturing"],
  [["42"], "Wholesale Trade"],
  [["44", "45"], "Retail Trade"],
  [["48", "49"], "Transportation and Warehousing"],
  [["51"], "Information"],
  [["52"], "Finance and Insurance"],
  [["53"], "Real Estate and Rental and Leasing"],
  [["54"], "Professional, Scientific, and Technical Services"],
  [["55"], "Management of Companies and Enterprises"],
  [["56"], "Administrative and Support and Waste Management and Remediation Services"],
  [["61"], "Educational Services"],
  [["62"], "Health Care and Social Assistance"],
  [["71"], "Arts, Entertainment, and Recreation"],
  [["72"], "Accommodation and Food Services"],
  [["81"], "Other Services (except Public Administration)"],
  [["92"], "Public Administration"],
];

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/health care/g, "healthcare")
    .replace(/[^a-z]+/g, " ")
    .trim();

const BY_CODE = new Map(SECTORS.flatMap(([codes, name]) => codes.map((c) => [c, name] as const)));
const BY_NAME = new Map(SECTORS.map(([, name]) => [plain(name), name] as const));

export function warnSector(industry: string): string | null {
  // What follows any "Sector" label: "31-33 Manufacturing", "Sector: 56,2910: ...", "721110".
  const rest = industry.trim().replace(/^sector/i, "").replace(/^:/, "").trim();
  const code = /^\d{2}/.exec(rest)?.[0];
  if (code) return BY_CODE.get(code) ?? null;
  return BY_NAME.get(plain(rest)) ?? null;
}

export interface WarnIndustryRow {
  industry: string;
  state: string;
  notices: number;
  workers: number;
}

/** A month's industry notices for the picker: [month, unclassified, states, [sector index, notices, workers, …]]. */
export type WarnSectorMonth = [month: string, unclassified: number, states: string[], sectors: number[]];

export interface WarnSectorMonths {
  names: string[];
  months: WarnSectorMonth[];
}

/** Each month read into sectors by the same rule as the whole, oldest first. */
export function sectorMonths(rows: readonly (WarnIndustryRow & { month: string })[]): WarnSectorMonths {
  const names: string[] = [];
  const by = new Map<string, (WarnIndustryRow & { month: string })[]>();
  for (const r of rows) {
    const list = by.get(r.month) ?? [];
    list.push(r);
    by.set(r.month, list);
  }
  const months = [...by.keys()].sort().map((month): WarnSectorMonth => {
    const list = by.get(month)!;
    const t = sectorTotals(list);
    const flat = t.sectors.flatMap((s) => {
      let i = names.indexOf(s.name);
      if (i < 0) i = names.push(s.name) - 1;
      return [i, s.notices, s.workers];
    });
    return [month, t.unclassified, [...new Set(list.map((r) => r.state))], flat];
  });
  return { names, months };
}

/** The months added up, in the shape the whole record's totals have. */
export function addSectorMonths(packed: WarnSectorMonths, months: readonly WarnSectorMonth[]): WarnSectorTotals {
  const rows = months.flatMap(([, , , flat]) =>
    Array.from({ length: flat.length / 3 }, (_, i) => ({ name: packed.names[flat[i * 3]!]!, notices: flat[i * 3 + 1]!, workers: flat[i * 3 + 2]! })),
  );
  const by = new Map<string, { name: string; notices: number; workers: number }>();
  for (const r of rows) {
    const at = by.get(r.name) ?? { name: r.name, notices: 0, workers: 0 };
    at.notices += r.notices;
    at.workers += r.workers;
    by.set(r.name, at);
  }
  const unclassified = months.reduce((a, m) => a + m[1], 0);
  return {
    sectors: [...by.values()].sort((a, b) => b.notices - a.notices),
    unclassified,
    named: unclassified + rows.reduce((a, r) => a + r.notices, 0),
    states: new Set(months.flatMap((m) => m[2])).size,
  };
}

export interface WarnSectorTotals {
  sectors: { name: string; notices: number; workers: number }[];
  /** Notices naming an industry in words or codes that aren't a NAICS sector. */
  unclassified: number;
  named: number;
  states: number;
}

export function sectorTotals(rows: readonly WarnIndustryRow[]): WarnSectorTotals {
  const by = new Map<string, { name: string; notices: number; workers: number }>();
  let unclassified = 0;
  let named = 0;
  for (const r of rows) {
    named += r.notices;
    const name = warnSector(r.industry);
    if (!name) {
      unclassified += r.notices;
      continue;
    }
    const at = by.get(name) ?? { name, notices: 0, workers: 0 };
    at.notices += r.notices;
    at.workers += r.workers;
    by.set(name, at);
  }
  return {
    sectors: [...by.values()].sort((a, b) => b.notices - a.notices),
    unclassified,
    named,
    states: new Set(rows.map((r) => r.state)).size,
  };
}
