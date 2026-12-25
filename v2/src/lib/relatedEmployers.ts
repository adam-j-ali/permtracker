/**
 * Companies of one group that file under their own names (scripts/data/related_employers.json). Each keeps its own page
 * and its own counts, and the pages link to each other: a PERM case belongs to the legal employer that filed it, and
 * the figures differ between them. A former name the page already names (NameChanges) isn't listed twice, and a name
 * withheld at its owner's request is left out on both sides.
 */
import table from "../../scripts/data/related_employers.json";
import { formatInt } from "@convex/lib/format";
import { NEWER_FROM_FY } from "./employerPrograms";
import { nameChangesOf } from "./formerNames";
import { neutralPageEntry } from "./privacy/withheld";

export interface RelatedGroup {
  group: string;
  slugs: string[];
}

export interface RelatedEmployer {
  slug: string;
  name: string;
  /** Decided PERM applications in DOL's current files, or null for an employer with no PERM page. */
  perm: number | null;
  /** H-1B LCAs and wage requests, for an employer with no PERM page. */
  lca: number;
  pwd: number;
}

/** The other companies of this employer's group, or null when it's in none. */
export function relatedGroupOf(slug: string): RelatedGroup | null {
  if (neutralPageEntry("employer", slug)) return null;
  const found = table.groups.find((g) => g.slugs.includes(slug));
  if (!found) return null;
  const named = new Set(nameChangesOf(slug).map((c) => c.slug));
  const slugs = found.slugs.filter((s) => s !== slug && !named.has(s) && !neutralPageEntry("employer", s));
  return slugs.length ? { group: found.group, slugs } : null;
}

const count = (n: number, one: string, many: string) => `${formatInt(n)} ${n === 1 ? one : many}`;

/** What one company's page holds, in its own units: PERM decisions, or LCAs and wage requests where it has none. */
export function relatedCount(e: RelatedEmployer): string {
  if (e.perm !== null) return `${count(e.perm, "PERM application", "PERM applications")} decided since FY${NEWER_FROM_FY.perm}`;
  const parts = [
    e.lca ? count(e.lca, "H-1B LCA", "H-1B LCAs") : null,
    e.pwd ? count(e.pwd, "wage request", "wage requests") : null,
  ].filter(Boolean);
  return parts.join(" and ");
}
