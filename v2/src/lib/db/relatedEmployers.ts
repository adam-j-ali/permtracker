import "server-only";

import { relatedGroupOf, type RelatedEmployer } from "../relatedEmployers";
import { rows } from "./client";

export interface RelatedEmployers {
  group: string;
  employers: RelatedEmployer[];
}

/**
 * The other companies of an employer's group that have a page today, the most filings first, or null when there are
 * none. Two reads by primary key, and none at all for an employer in no group.
 */
export async function getRelatedEmployers(slug: string): Promise<RelatedEmployers | null> {
  const group = relatedGroupOf(slug);
  if (!group) return null;
  const marks = group.slugs.map(() => "?").join(",");
  const [perm, other] = await Promise.all([
    rows<{ slug: string; name: string; total: number }>(
      `SELECT slug, name, total FROM perm_entities WHERE kind = 'employer' AND slug IN (${marks})`,
      group.slugs,
    ),
    rows<{ slug: string; name: string; lca: number; pwd: number }>(
      `SELECT slug, name, lca, pwd FROM employer_other_index WHERE slug IN (${marks})`,
      group.slugs,
    ),
  ]);
  const byPerm: RelatedEmployer[] = perm
    .map((r) => ({ slug: String(r.slug), name: String(r.name), perm: Number(r.total), lca: 0, pwd: 0 }))
    .sort((a, b) => b.perm - a.perm);
  const seen = new Set(byPerm.map((r) => r.slug));
  const rest: RelatedEmployer[] = other
    .filter((r) => !seen.has(String(r.slug)))
    .map((r) => ({ slug: String(r.slug), name: String(r.name), perm: null, lca: Number(r.lca), pwd: Number(r.pwd) }))
    .sort((a, b) => b.lca + b.pwd - (a.lca + a.pwd));
  const employers = [...byPerm, ...rest];
  return employers.length ? { group: group.group, employers } : null;
}
