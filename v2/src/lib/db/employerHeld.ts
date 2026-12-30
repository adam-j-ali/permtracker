import "server-only";

import { cache } from "react";

import { rows } from "./client";
import { debarmentsWhere } from "./debarments";
import { employerMatch } from "./employerSlugs";
import { tableColumns } from "./tableColumns";

/**
 * Which of an employer page's many records hold anything for this employer, asked at once.
 *
 * Most employers have no debarment, no OSHA inspection, no lottery registration and so on, and each of those parts read
 * its table only to learn that. One statement per database asks every one of them with an EXISTS on its own employer
 * index, and a part with nothing is not read. An answer of yes only means "read it": the part's own query still decides
 * what it shows, so a yes too many costs one read. A no too many would hide a record, so every condition matches the key
 * the part itself reads by. A table that isn't there is a yes: the part's own read handles that as it always has.
 *
 * A failed read throws, for the reason at `employerMatch`: never "no record".
 */

/** Keyed by the employer's own spellings (`employerMatch`), in the main database. */
const BY_SPELLING = {
  pwdLive: "pwd_case_status",
  pwdFile: "pwd_cases",
  lcaLive: "lca_case_status",
  seasonalLive: "seasonal_case_status",
  seasonalFile: "seasonal_cases",
  lcaOlder: "history_lca_spellings",
  h1b: "uscis_h1b_employers",
  h2a: "uscis_h2a_employers",
  lottery: "h1b_lottery_employers",
  careers: "careers_links",
  jobs: "job_lists",
  seasonalPostings: "seasonal_postings",
} as const;

/** Keyed by the employer's own spellings, in the LCA database. */
const BY_SPELLING_LCA = { lcaFile: "lca_cases", lcaHistory: "lca_cases_history", lcaYears: "lca_cases_years" } as const;

/** Keyed by the page's slug. */
const BY_PAGE = {
  whd: "whd_cases",
  osha: "osha_inspections",
  sam: "sam_exclusions",
  taa: "taa_petitions",
  ppp: "ppp_loans",
  warn: "warn_notices",
  historyCases: "perm_cases_history",
} as const;

/** The cap-exempt table is keyed by the page's slug in a column of its own name. */
const BY_SLUG = { acwia: "cap_exempt_employers" } as const;

/** The two tables keyed by (kind, slug). */
const BY_KIND = { workers: "perm_history_facets", makeup: "perm_history_entity_facets" } as const;

export type HeldPart =
  | keyof typeof BY_SPELLING
  | keyof typeof BY_SPELLING_LCA
  | keyof typeof BY_PAGE
  | keyof typeof BY_SLUG
  | keyof typeof BY_KIND
  | "debarments";

interface Ask {
  part: HeldPart;
  table: string;
  where: string;
  args: string[];
}

/** One statement over every ask whose table exists, and the parts that hold something. */
async function held(asks: Ask[]): Promise<Set<HeldPart>> {
  const columns = await Promise.all(asks.map((a) => tableColumns(a.table)));
  const have = asks.filter((_, i) => columns[i]!.size > 0);
  const found = new Set<HeldPart>(asks.filter((_, i) => columns[i]!.size === 0).map((a) => a.part));
  if (have.length === 0) return found;
  const [row] = await rows<Record<string, number | string>>(
    `SELECT ${have.map((a) => `EXISTS(SELECT 1 FROM ${a.table} WHERE ${a.where}) AS ${a.part}`).join(", ")}`,
    have.flatMap((a) => a.args),
  );
  for (const a of have) if (Number(row?.[a.part]) === 1) found.add(a.part);
  return found;
}

export const employerHeld = cache(async (slug: string): Promise<(part: HeldPart) => boolean> => {
  const match = await employerMatch(slug);
  if (!match) return () => true;
  const spelled = (parts: Record<string, string>): Ask[] =>
    Object.entries(parts).map(([part, table]) => ({ part: part as HeldPart, table, where: match.where, args: match.args }));
  const paged: Ask[] = [
    ...Object.entries(BY_PAGE).map(([part, table]) => ({
      part: part as HeldPart,
      table,
      where: "employer_slug = ?",
      args: [slug],
    })),
    ...Object.entries(BY_SLUG).map(([part, table]) => ({ part: part as HeldPart, table, where: "slug = ?", args: [slug] })),
    ...Object.entries(BY_KIND).map(([part, table]) => ({
      part: part as HeldPart,
      table,
      where: "kind = ? AND slug = ?",
      args: ["employer", slug],
    })),
  ];
  // Debarments are found by the name stem, not the slug: the same condition as `debarmentsForSlug`.
  const barred = debarmentsWhere(slug);
  if (barred) paged.push({ part: "debarments", table: "debarments", ...barred });
  const [main, lca] = await Promise.all([held([...spelled(BY_SPELLING), ...paged]), held(spelled(BY_SPELLING_LCA))]);
  return (part) => main.has(part) || lca.has(part);
});
