/**
 * Whether an employer's name is on one of DOL's debarment lists (PERM, H-1B, H-2A, H-2B), for the "is my company
 * suspended?" check, which holds the rows in the page. The match is the one the employer pages make in the database
 * (src/lib/db/debarments.ts debarmentsForSlug), so the two can't answer differently.
 */
import { shortDate } from "@convex/lib/months";

export type DebarredProgram = "perm" | "h1b" | "h2a" | "h2b";
const PROGRAM_SHORT: Record<DebarredProgram, string> = { perm: "PERM", h1b: "H-1B", h2a: "H-2A", h2b: "H-2B" };

/** One row in force or still to start; a period that has ended isn't sent to the page. */
export interface DebarredRow {
  program: DebarredProgram;
  entity: string;
  slug: string;
  from: string;
  to: string;
}

export interface DebarredLists {
  asOf: string;
  rows: DebarredRow[];
}

/** The part of a slug the lists are matched on, or null when it's too short to tell two companies apart. */
export function debarmentStem(slug: string): string | null {
  const stem = slug.replace(/-(llc|inc|corp|corporation|co|ltd|lp|llp|pc|pllc)$/i, "");
  return stem.length < 8 ? null : stem;
}

/** The check's second line, or null when the name is too short to match on or the lists couldn't be read. */
export function debarredLine(picked: { slug: string; name: string }, lists: DebarredLists | null, today: string): { listed: boolean; text: string } | null {
  const stem = debarmentStem(picked.slug);
  if (!lists || !stem) return null;
  const found = lists.rows.filter((r) => (r.slug.startsWith(stem) || r.slug === picked.slug) && r.to >= today);
  const day = (iso: string) => shortDate(iso) ?? iso;
  if (!found.length) return { listed: false, text: `No matching name is barred on DOL's PERM, H-1B, H-2A or H-2B debarment lists, as of ${day(lists.asOf)}.` };
  const each = found.map((r) => `${PROGRAM_SHORT[r.program]} filings, ${r.from > today ? "starting " : ""}${day(r.from)} to ${day(r.to)} (listed as ${r.entity})`);
  return { listed: true, text: `DOL's debarment lists bar a matching name from ${each.join("; and from ")}. Check that it's the same company.` };
}
