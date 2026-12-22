import type { WarnNotice } from "@/lib/db/warn";
import { slugify } from "@/lib/entitySlug";

/**
 * The layoffs page's two payloads, packed: a client part's props travel whole in the page, so neither carries a key
 * name per row, the same web address twice, or a sponsor's page address its name already spells.
 */

/** Sponsors' notices counted by month, state and sponsor. */
export interface WarnGroup {
  month: string;
  state: string;
  slug: string;
  company: string;
  notices: number;
  employees: number;
}

export interface PackedGroups {
  months: string[];
  states: string[];
  /** Each sponsor once, named by the spelling its notices use most. No slug where the name spells it. */
  sponsors: [name: string, slug?: string][];
  /** Flat, five to a group: month, state and sponsor (indexes into the lists above), notices, employees. */
  rows: number[];
}

export function packGroups(groups: readonly WarnGroup[]): PackedGroups {
  const months = [...new Set(groups.map((g) => g.month))].sort();
  const states = [...new Set(groups.map((g) => g.state))].sort();
  const spellings = new Map<string, Map<string, number>>();
  for (const g of groups) {
    const names = spellings.get(g.slug) ?? new Map<string, number>();
    names.set(g.company, (names.get(g.company) ?? 0) + g.notices);
    spellings.set(g.slug, names);
  }
  const slugs = [...spellings.keys()];
  const sponsors = [...spellings].map(([slug, names]): [string, string?] => {
    const name = [...names].sort((a, b) => b[1] - a[1])[0]![0];
    return slugify(name) === slug ? [name] : [name, slug];
  });
  const at = <T>(list: readonly T[]) => new Map(list.map((v, i) => [v, i]));
  const monthAt = at(months);
  const stateAt = at(states);
  const sponsorAt = at(slugs);
  // Spellings of one sponsor in one month and state are one group.
  const held = new Map<string, number[]>();
  for (const g of groups) {
    const key = [monthAt.get(g.month)!, stateAt.get(g.state)!, sponsorAt.get(g.slug)!];
    const row = held.get(key.join()) ?? [...key, 0, 0];
    row[3]! += g.notices;
    row[4]! += g.employees;
    held.set(key.join(), row);
  }
  return { months, states, sponsors, rows: [...held.values()].flat() };
}

export function unpackGroups(p: PackedGroups): WarnGroup[] {
  const out: WarnGroup[] = [];
  for (let i = 0; i < p.rows.length; i += 5) {
    const [company, slug = slugify(company)] = p.sponsors[p.rows[i + 2]!]!;
    out.push({ month: p.months[p.rows[i]!]!, state: p.states[p.rows[i + 1]!]!, slug, company, notices: p.rows[i + 3]!, employees: p.rows[i + 4]! });
  }
  return out;
}

type Cells = [
  id: string,
  state: string,
  noticeDate: string,
  effectiveDate: string | null,
  company: string,
  kind: string | null,
  employees: number | null,
  county: string | null,
  /** 0 where the company's name spells it. */
  slug: string | 0 | null,
  url: number,
  site: string | null,
];

/** The table's notices. The industry isn't in the table or its download, so it doesn't travel. */
export interface PackedNotices {
  urls: string[];
  rows: Cells[];
}

export function packNotices(notices: readonly WarnNotice[]): PackedNotices {
  const urls = [...new Set(notices.map((n) => n.sourceUrl))];
  const urlAt = new Map(urls.map((u, i) => [u, i]));
  return {
    urls,
    rows: notices.map((n): Cells => [n.id, n.state, n.noticeDate, n.effectiveDate, n.company, n.kind, n.employees, n.county, n.employerSlug !== null && n.employerSlug === slugify(n.company) ? 0 : n.employerSlug, urlAt.get(n.sourceUrl)!, n.site]),
  };
}

export function unpackNotices(p: PackedNotices): WarnNotice[] {
  return p.rows.map(([id, state, noticeDate, effectiveDate, company, kind, employees, county, employerSlug, url, site]) => ({
    id,
    state,
    noticeDate,
    effectiveDate,
    company,
    kind,
    employees,
    county,
    industry: null,
    employerSlug: employerSlug === 0 ? slugify(company) : employerSlug,
    sourceUrl: p.urls[url]!,
    site,
  }));
}
