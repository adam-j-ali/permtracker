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
  /** Each fiscal year the judge decided in, oldest first: decisions, outcomes and the in absentia share (Dec 14 2026). */
  by_fy?: EoirJudgeYear[];
  /** Asylum applications decided in the judge's cases each fiscal year, oldest first (from the load after Dec 22 2026). */
  asylum_by_fy?: { fy: number; granted: number; other_relief: number; denied: number }[];
}

export interface EoirJudgeYear {
  fy: number;
  decisions: number;
  outcomes: EoirOutcomes;
  in_absentia: number | null;
  /** The removal orders in absentia behind the share (from the load after Dec 22 2026). */
  absentia?: number;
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

/** A generational suffix, however EOIR wrote it: "JR.", "Jr", "III". */
const SUFFIX = /^(jr|sr|ii|iii|iv|v)\.?$/i;

/** A suffix the way a person writes it: "Jr." and "Sr." in small letters, a numeral in capitals. */
function suffixOf(word: string): string {
  const w = word.replace(/\.$/, "").toLowerCase();
  return w === "jr" || w === "sr" ? `${w[0]!.toUpperCase()}${w[1]}.` : w.toUpperCase();
}

/** A lone letter is an initial and takes its period: "H" to "H.". */
function initial(word: string): string {
  return /^\p{L}$/u.test(word) ? `${word}.` : word;
}

/** EOIR's "Last, First Middle." as a person says it: "First Middle Last". A stray period after a whole word goes; an
 *  initial keeps its own ("Amiena A."). A suffix goes after the last name wherever EOIR put it ("Crossan, Thomas G.,
 *  JR.", "Greene III, Charles S.", "Miller, Jr. James J."), and a third part that isn't one is a middle initial
 *  ("Brown, Bianca, H"). */
export function judgeName(raw: string): string {
  const clean = raw.trim().replace(/(\p{L}{2,})\.+$/u, "$1").trim();
  const shouted = clean === clean.toUpperCase();
  const say = (part: string) => (shouted ? part.split(/\s+/).map(unshout).join(" ") : part);
  const parts = clean.split(",").map((x) => x.trim()).filter(Boolean);
  const suffixes: string[] = [];
  const lastWords = (parts[0] ?? "").split(/\s+/).filter(Boolean);
  while (lastWords.length > 1 && SUFFIX.test(lastWords[lastWords.length - 1]!)) suffixes.unshift(lastWords.pop()!);
  const firstWords = (parts[1] ?? "").split(/\s+/).filter(Boolean);
  while (firstWords.length > 1 && SUFFIX.test(firstWords[0]!)) suffixes.push(firstWords.shift()!);
  for (const extra of parts.slice(2)) {
    if (SUFFIX.test(extra)) suffixes.push(extra);
    else firstWords.push(...extra.split(/\s+/).map(initial));
  }
  const name = [say(firstWords.join(" ")), say(lastWords.join(" ")), ...suffixes.map(suffixOf)].filter(Boolean).join(" ");
  return name.replace(/\s+/g, " ");
}

/** EOIR's own placeholder entries, never a judge: its test judge ("Test IJ for OIT YYY"), the unnamed visiting
 *  judges ("Visiting Judge 5") and its catch-all "<All Judges>" code. Their few decisions stay in every court's figures. */
export function isPlaceholderJudge(raw: string): boolean {
  return /^(visiting judge\b|test\b|<?\s*all judges\b)|\b(yyy|xxx)\b/i.test(raw.trim());
}

/**
 * The judges a page lists, most decisions first: only judges EOIR's list names. Two judges with one name are told apart
 * by EOIR's code in both addresses.
 */
export function shownJudges(doc: EoirJudgesDoc): ShownJudge[] {
  let list = listed.get(doc);
  if (!list) listed.set(doc, (list = nameAndRank(doc)));
  return list;
}

/** One list for each document read: naming and ranking every judge cost a page build several ms, twice. */
const listed = new WeakMap<EoirJudgesDoc, ShownJudge[]>();

function nameAndRank(doc: EoirJudgesDoc): ShownJudge[] {
  const named = doc.judges.filter(
    (j): j is EoirJudge & { name: string } => !!j.name && j.name.trim() !== "" && !isPlaceholderJudge(j.name) && j.decisions > 0,
  );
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

/** A judge's year: decisions, then each share over every outcome (null under the same floor as the newest year's). */
export interface JudgeYearRow {
  fy: number;
  decisions: number;
  removed: number | null;
  reliefOrProtection: number | null;
  voluntaryDeparture: number | null;
  inAbsentia: number | null;
}

/** A judge's years, newest first, each read by judgeShares' rule; empty for a record loaded before the years were kept. */
export function judgeYears(j: Pick<EoirJudge, "by_fy">): JudgeYearRow[] {
  return [...(j.by_fy ?? [])]
    .sort((a, b) => b.fy - a.fy)
    .map((y) => {
      const s = judgeShares(y);
      const o = y.outcomes;
      const total = o.removal + o.protection + o.relief + o.voluntary_departure + o.terminated + o.other;
      return {
        fy: y.fy,
        decisions: y.decisions,
        removed: s ? s.removed : null,
        reliefOrProtection: s ? s.reliefOrProtection : null,
        voluntaryDeparture: s ? o.voluntary_departure / total : null,
        inAbsentia: s ? y.in_absentia : null,
      };
    });
}

/** All of a judge's years as one row, its shares over every decision in them; null until each year holds its count. */
export function judgeAllYears(j: Pick<EoirJudge, "by_fy">): Omit<JudgeYearRow, "fy"> | null {
  const years = j.by_fy ?? [];
  if (years.length < 2 || years.some((y) => y.absentia === undefined)) return null;
  const outcomes = { removal: 0, protection: 0, relief: 0, voluntary_departure: 0, terminated: 0, other: 0 };
  for (const y of years) for (const k of Object.keys(outcomes) as (keyof EoirOutcomes)[]) outcomes[k] += y.outcomes[k];
  const decisions = years.reduce((a, y) => a + y.decisions, 0);
  const s = judgeShares({ decisions, outcomes });
  return {
    decisions,
    removed: s ? s.removed : null,
    reliefOrProtection: s ? s.reliefOrProtection : null,
    voluntaryDeparture: s ? outcomes.voluntary_departure / decisions : null,
    inAbsentia: s ? years.reduce((a, y) => a + y.absentia!, 0) / decisions : null,
  };
}

/** Asylum applications decided in a judge's cases: how many, and each outcome's share (null under the floor). */
export interface AsylumRow {
  fy: number | "all";
  decided: number;
  granted: number | null;
  otherRelief: number | null;
  denied: number | null;
}

/** The asylum table: every year together first when there's more than one, then each year, newest first. */
export function judgeAsylum(j: Pick<EoirJudge, "asylum_by_fy">): AsylumRow[] {
  const row = (fy: AsylumRow["fy"], granted: number, other: number, denied: number): AsylumRow => {
    const decided = granted + other + denied;
    const of = (n: number) => (decided < MIN_SHARE_DECISIONS ? null : n / decided);
    return { fy, decided, granted: of(granted), otherRelief: of(other), denied: of(denied) };
  };
  const years = [...(j.asylum_by_fy ?? [])].sort((a, b) => b.fy - a.fy);
  const total = (k: "granted" | "other_relief" | "denied") => years.reduce((a, y) => a + y[k], 0);
  const rows = years.map((y) => row(y.fy, y.granted, y.other_relief, y.denied));
  return years.length > 1 ? [row("all", total("granted"), total("other_relief"), total("denied")), ...rows] : rows;
}

/**
 * Every judge's years for the judges table, packed small (the page carries all of them, so changing the year needs no
 * request): court names once, then per judge [name, slug, court index, active, years], each year
 * [fy, decisions, removed, relief or protection, voluntary departure, in absentia] in thousandths, -1 under the floor.
 * A record loaded before the years were kept gives its newest year from its own figures.
 */
export type PackedYear = [fy: number, decisions: number, removed: number, relief: number, vd: number, absentia: number];
export type PackedJudge = [name: string, slug: string, court: number, active: 0 | 1, years: PackedYear[]];
export interface PackedJudges {
  courts: string[];
  judges: PackedJudge[];
}

/** One judge's row in the judges table, for one year. */
export interface JudgeTableRow {
  name: string;
  href: string;
  court: string;
  active: boolean;
  fy: number;
  decisions: number;
  removed: number | null;
  reliefOrProtection: number | null;
  voluntaryDeparture: number | null;
  inAbsentia: number | null;
}

const milli = (v: number | null): number => (v === null ? -1 : Math.round(v * 1000));
const fromMilli = (v: number): number | null => (v < 0 ? null : v / 1000);

export function packJudges(judges: readonly ShownJudge[], courtTitle: (code: string) => string, newestFy: number): PackedJudges {
  const courts: string[] = [];
  const index = new Map<string, number>();
  const packed = judges.map((j): PackedJudge => {
    const title = courtTitle(j.court);
    if (!index.has(title)) {
      index.set(title, courts.length);
      courts.push(title);
    }
    const years = j.by_fy?.length
      ? judgeYears(j)
      : judgeYears({ by_fy: [{ fy: newestFy, decisions: j.decisions, outcomes: j.outcomes, in_absentia: j.in_absentia }] });
    return [
      j.display,
      j.slug,
      index.get(title)!,
      j.active ? 1 : 0,
      years.map((y) => [y.fy, y.decisions, milli(y.removed), milli(y.reliefOrProtection), milli(y.voluntaryDeparture), milli(y.inAbsentia)]),
    ];
  });
  return { courts, judges: packed };
}

/** One year's rows for the table: every judge with a decision that year, in the order packed. */
export function unpackJudgeYear(data: PackedJudges, fy: number): JudgeTableRow[] {
  const out: JudgeTableRow[] = [];
  for (const [name, slug, court, active, years] of data.judges) {
    const y = years.find((x) => x[0] === fy);
    if (!y) continue;
    out.push({
      name,
      href: judgeHref({ slug }),
      court: data.courts[court] ?? "",
      active: active === 1,
      fy,
      decisions: y[1],
      removed: fromMilli(y[2]),
      reliefOrProtection: fromMilli(y[3]),
      voluntaryDeparture: fromMilli(y[4]),
      inAbsentia: fromMilli(y[5]),
    });
  }
  return out;
}

/** The judges whose busiest court is `court`, most decisions first. */
export function judgesAt(judges: readonly ShownJudge[], court: string): ShownJudge[] {
  return judges.filter((j) => j.court === court);
}
