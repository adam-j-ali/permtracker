/**
 * Immigration judges' figures: perm_docs['eoir_judges'], written by scripts/ingest_eoir_courts.py beside the courts'
 * from EOIR's monthly case file. Each judge with a decision in the newest fiscal year, by EOIR's code and name, the
 * court the judge decided most in, and that year's decisions and how they ended. No person or case is in it, and never
 * a judge's street or phone. Pure, so the pages and their tests share it.
 */
import { slugify } from "@/lib/entitySlug";
import type { EoirOutcomes } from "@/lib/eoirCourts";

export interface EoirJudge {
  /** EOIR's judge code. */
  code: string;
  /** As EOIR's judge list prints it ("Last, First Middle."); null for a code the list doesn't name. */
  name: string | null;
  active: boolean;
  /** The court code the judge decided most cases in, in the newest fiscal year. */
  court: string;
  /** Decisions in the newest fiscal year. */
  decisions: number;
  outcomes: EoirOutcomes;
  /** Share 0 to 1 of the decisions that were removal orders in absentia; null under the loader's smallest count. */
  in_absentia: number | null;
  decisions_by_fy: Record<string, number>;
}

export interface EoirJudgesDoc {
  as_of: string;
  fy: number;
  source: { page: string; url: string; bytes: number; last_modified: string; folder: string };
  judges: EoirJudge[];
}

export interface ShownJudge extends EoirJudge {
  slug: string;
  /** The name as a person says it ("Anna Diao"). */
  display: string;
  /** 1 for the judge with the most decisions. */
  rank: number;
}

export const JUDGES_PATH = "/immigration-judges";

/**
 * The fewest decisions whose shares a page prints, the court loader's own floor (MIN_CELL): under it a handful of
 * cases would read as a rate.
 */
export const MIN_SHARE_DECISIONS = 10;

/** A word written in capitals, back to a capital and lower case: "O'NEIL" to "O'Neil", "MARY-KATE" to "Mary-Kate". */
function unshout(word: string): string {
  return word.toLowerCase().replace(/(^|[-'\s])([a-z])/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** EOIR's "Last, First Middle." as a person says it: "First Middle Last". A stray period after a whole word goes; an
 *  initial keeps its own ("Amiena A."). */
export function judgeName(raw: string): string {
  const clean = raw.trim().replace(/(\p{L}{2,})\.+$/u, "$1").trim();
  const shouted = clean === clean.toUpperCase();
  const [last, ...rest] = clean.split(",");
  const first = rest.join(",").trim();
  const name = first ? `${first} ${last!.trim()}` : last!.trim();
  return (shouted ? name.split(/\s+/).map(unshout).join(" ") : name).replace(/\s+/g, " ");
}

/**
 * The judges a page lists, most decisions first: only judges EOIR's list names. Two judges with one name are told apart
 * by EOIR's code in both addresses.
 */
export function shownJudges(doc: EoirJudgesDoc): ShownJudge[] {
  const named = doc.judges.filter((j): j is EoirJudge & { name: string } => !!j.name && j.name.trim() !== "" && j.decisions > 0);
  const display = new Map(named.map((j) => [j.code, judgeName(j.name)]));
  const counts = new Map<string, number>();
  for (const j of named) {
    const base = slugify(display.get(j.code)!);
    counts.set(base, (counts.get(base) ?? 0) + 1);
  }
  return named
    .slice()
    .sort((a, b) => b.decisions - a.decisions || display.get(a.code)!.localeCompare(display.get(b.code)!) || a.code.localeCompare(b.code))
    .map((j, i) => {
      const shown = display.get(j.code)!;
      const base = slugify(shown);
      const slug = (counts.get(base) ?? 0) > 1 ? `${base}-${slugify(j.code)}` : base;
      return { ...j, display: shown, slug, rank: i + 1 };
    });
}

export function judgeHref(j: Pick<ShownJudge, "slug">): string {
  return `${JUDGES_PATH}/${j.slug}`;
}

/**
 * The share of a judge's decisions that were removal orders, and the share that granted relief or protection; null
 * under MIN_SHARE_DECISIONS.
 */
export function judgeShares(j: Pick<EoirJudge, "decisions" | "outcomes">): { removed: number; reliefOrProtection: number } | null {
  const o = j.outcomes;
  const total = o.removal + o.protection + o.relief + o.voluntary_departure + o.terminated + o.other;
  if (total < MIN_SHARE_DECISIONS) return null;
  return { removed: o.removal / total, reliefOrProtection: (o.relief + o.protection) / total };
}

/** The judges whose busiest court is `court`, most decisions first. */
export function judgesAt(judges: readonly ShownJudge[], court: string): ShownJudge[] {
  return judges.filter((j) => j.court === court);
}
