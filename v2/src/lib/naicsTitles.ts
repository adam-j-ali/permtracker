import "server-only";

import table from "../../scripts/data/naics_titles.json";

/**
 * NAICS titles, from the Census Bureau's own code lists, 2022 back to 2002.
 *
 * DOL's PERM file prints the employer's industry as a bare code
 * (`EMP_NAICS`, Form 9089 Section A, Item 13). The titles come from
 * `scripts/data/naics_titles.json`, which `scripts/build_naics_titles.py`
 * writes from Census's "2-6 digit" lists (the newest edition wins; a code a later
 * edition retired keeps its newest title and that edition's year). The ingest labels its facets with the same file and the
 * same parent-fallback rule, so a code reads the same in a facet and a row.
 *
 * Server-only: the table is 130 KB, which belongs in no browser bundle.
 */

type Entry = [string, number];
const TITLES = table as unknown as Record<string, Entry>;

/** The first and last Census editions the table holds (2002 and 2022 since Nov 30 2026). */
export const NAICS_EDITIONS: readonly [number, number] = (() => {
  const years = Object.values(TITLES).map((e) => e[1]);
  return [Math.min(...years), Math.max(...years)] as const;
})();

/**
 * The title for a code, or its nearest parent's, naming whose it is.
 * `541599` has no title of its own, so it reads as its 4-digit group's.
 */
export function naicsTitle(code: string | null | undefined): { code: string; title: string; edition: number } | null {
  if (!code || !/^\d{2,6}$/.test(code)) return null;
  for (let n = code.length; n >= 2; n--) {
    const hit = TITLES[code.slice(0, n)];
    if (hit) return { code: code.slice(0, n), title: hit[0], edition: hit[1] };
  }
  return null;
}

/**
 * An industry page's name, by the rule scripts/build_groups.py stores in perm_groups.label: the code's own title, its
 * nearest listed group's as "<title> (group <code>)", or "NAICS <code>". The detail page reads it here, so a rebuilt
 * table names the page at its next render, not at the next group build after a DOL load.
 */
export function industryLabel(code: string): string {
  const hit = naicsTitle(code);
  if (!hit) return `NAICS ${code}`;
  return hit.code === code ? hit.title : `${hit.title} (group ${hit.code})`;
}
