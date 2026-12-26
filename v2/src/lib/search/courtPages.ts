import { hasEveryWord, normalizeText } from "@/lib/fuzzy";

/**
 * The immigration courts and judges with a page, as every search on the site finds them: the homepage's box and the
 * header's (FindBox), the palette, and GET /find. One matcher, so "annandale", "annandale immigration court" and
 * "judge diao" mean the same thing wherever they're typed. The court decisions' own search (courts.ts) counts
 * decisions; this only opens pages.
 */

export interface CourtPage {
  kind: "court" | "judge";
  name: string;
  href: string;
  /** A court's cases waiting; a judge's decisions. */
  n: number;
}

/** One row of /court-names.json: the kind, the page's address segment, the name and the count, busiest first in each kind. */
export type PackedCourtPage = [kind: "c" | "j", slug: string, name: string, n: number];

const BASE = { c: "/immigration-courts", j: "/immigration-judges" } as const;

export function unpackCourtPages(rows: readonly PackedCourtPage[]): CourtPage[] {
  return rows.map(([k, slug, name, n]) => ({ kind: k === "c" ? "court" : "judge", name, href: `${BASE[k]}/${slug}`, n }));
}

/** Words that say which kind is meant, never part of the name looked for. */
const COURT_WORDS = new Set(["immigration", "court", "courts", "eoir"]);
const JUDGE_WORDS = new Set(["immigration", "judge", "judges", "ij", "eoir"]);

/** The name inside a typed line, and the kind its other words say ("court", "judge"), if they do. */
export function readCourtLine(line: string): { name: string; kind: CourtPage["kind"] | null } {
  const words = normalizeText(line).split(" ").filter(Boolean);
  const kind = words.some((w) => w === "judge" || w === "judges" || w === "ij") ? "judge" : words.some((w) => w === "court" || w === "courts" || w === "eoir") ? "court" : null;
  const drop = kind === "judge" ? JUDGE_WORDS : kind === "court" ? COURT_WORDS : null;
  return { name: (drop ? words.filter((w) => !drop.has(w)) : words).join(" "), kind };
}

/** The courts and judges whose names hold the typed words, `max` of each kind, in the list's order. */
export function courtPagesFor(line: string, pages: readonly CourtPage[], max: Record<CourtPage["kind"], number>): CourtPage[] {
  const asked = readCourtLine(line);
  if (asked.name.length < 2) return [];
  const left = { ...max };
  return pages.filter((p) => (asked.kind === null || asked.kind === p.kind) && left[p.kind] > 0 && hasEveryWord(asked.name, [p.name]) && left[p.kind]-- > 0);
}

/**
 * The one page a sent line means, or null: with "court" or "judge" said, the only one holding the name, or the one named
 * exactly; without, a judge's whole name. A court's bare city stays a search, since most lines naming a city are about
 * jobs there.
 */
export function theCourtPage(line: string, pages: readonly CourtPage[]): CourtPage | null {
  const asked = readCourtLine(line);
  if (asked.name.length < 2) return null;
  const exact = pages.filter((p) => (asked.kind ?? "judge") === p.kind && normalizeText(p.name) === asked.name);
  if (exact.length === 1 && (asked.kind || asked.name.includes(" "))) return exact[0]!;
  if (!asked.kind) return null;
  // A court EOIR keeps under a second code repeats the first one's name with that code after it: the first is the court.
  const holds = pages.filter((p) => p.kind === asked.kind && hasEveryWord(asked.name, [p.name]) && !/\(court code /.test(p.name));
  return holds.length === 1 ? holds[0]! : null;
}

/** What the count beside a name means. */
export function courtPageNote(p: CourtPage, count: (n: number) => string): string {
  if (p.kind === "court") return `${count(p.n)} ${p.n === 1 ? "case" : "cases"} waiting`;
  return `${count(p.n)} ${p.n === 1 ? "decision" : "decisions"}`;
}
