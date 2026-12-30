/**
 * The next visa bulletin, from the ones already held.
 *
 * Pure arithmetic over the archived series. Nothing here forecasts: a
 * "same-month move" is what that calendar month's bulletin did in each earlier
 * year, measured from the month before it, and a "months to reach" is the gap
 * divided by a pace that was itself measured over a closed window. Both are
 * printed with their basis so a reader can see how thin it is. Transitions
 * that are not date-to-date (opening from unavailable, going current, shutting)
 * are named, never turned into a number.
 */
import { parseCutoff, type BulletinMonth, type ChartKind, type CountryKey, type Cutoff } from "@/lib/perm";
import { daysBetween } from "@/lib/time";
import { formatInt } from "@convex/lib/format";
import { MONTH_NAMES, shiftMonth, shortDate } from "@convex/lib/months";

export type MoveKind =
  | "advanced"
  | "held"
  | "retrogressed"
  | "opened"
  | "shut"
  | "current"
  | "went-current"
  | "retrogressed-from-current"
  | "unavailable"
  | "unknown";

export interface SameMonthMove {
  bulletinMonth: string;
  from: Cutoff | null;
  to: Cutoff | null;
  /** Signed days, date-to-date only. */
  movedDays: number | null;
  kind: MoveKind;
}

function cutoffOf(b: BulletinMonth | undefined, chart: ChartKind, category: string, country: CountryKey): Cutoff | null {
  if (!b) return null;
  return parseCutoff(b[chart]?.[category]?.[country]);
}

/** The name of a category as the bulletin prints it, for every code the archive holds. */
export const CATEGORY_LABEL: Record<string, string> = {
  EB1: "EB-1 priority workers",
  EB2: "EB-2 advanced degree and NIW",
  EB3: "EB-3 skilled and professional",
  EW3: "EB-3 other workers",
  EB4: "EB-4 special immigrants",
  CRW: "EB-4 certain religious workers",
  EB5: "EB-5 unreserved",
  EB5R: "EB-5 rural set-aside",
  EB5HU: "EB-5 high-unemployment set-aside",
  EB5I: "EB-5 infrastructure set-aside",
};

export const COUNTRY_LABEL: Record<CountryKey, string> = {
  worldwide: "All other countries",
  china: "China",
  india: "India",
  mexico: "Mexico",
  philippines: "Philippines",
};

/** "2026-09" -> "September 2026". A value outside 1..12 prints as a defect. */
export function bulletinMonthLabel(ym: string): string {
  const n = Number(ym.slice(5, 7));
  return `${MONTH_NAMES[n - 1] ?? `month ${n}`} ${ym.slice(0, 4)}`;
}

/** A cutoff as a reader says it: "Jun 1, 2013", "Current", "Unavailable". */
export function cutoffLabel(c: Cutoff | null): string {
  if (!c) return "not listed";
  if (c.kind === "current") return "Current";
  if (c.kind === "unavailable") return "Unavailable";
  return shortDate(c.iso) ?? c.iso;
}

/**
 * How far a dated cutoff sits behind its bulletin's month, in whole months:
 * the November 2026 bulletin's November 1 2013 is 156 months (13 years). A
 * cutoff after the 1st doesn't reach its month's start, so that month isn't
 * counted. Null for Current, Unavailable or a missing cutoff.
 */
export function cutoffGap(bulletinMonth: string, c: Cutoff | null): { months: number; years: number; rest: number } | null {
  if (!c || c.kind !== "date") return null;
  const [cy, cm, cd] = c.iso.split("-").map(Number) as [number, number, number];
  const by = Number(bulletinMonth.slice(0, 4));
  const bm = Number(bulletinMonth.slice(5, 7));
  const months = Math.max(0, (by - cy) * 12 + (bm - cm) - (cd > 1 ? 1 : 0));
  return { months, years: Math.floor(months / 12), rest: months % 12 };
}

/** "13 years", "12 years, 11 months", "8 months". */
export function gapLabel(g: { years: number; rest: number }): string {
  const y = g.years > 0 ? `${g.years} year${g.years === 1 ? "" : "s"}` : "";
  const m = g.rest > 0 ? `${g.rest} month${g.rest === 1 ? "" : "s"}` : "";
  return [y, m].filter(Boolean).join(", ") || "less than a month";
}

/**
 * What a move means in words, with the signed day count where there is one. A cell that stays Current or Unavailable
 * says "unchanged", not its own label twice.
 */
export function moveLabel(kind: MoveKind, movedDays: number | null): string {
  switch (kind) {
    case "advanced": return `+${movedDays} days`;
    case "retrogressed": return `${movedDays} days`;
    case "held":
    case "current":
    case "unavailable": return "unchanged";
    case "opened": return "reopened";
    case "shut": return "became unavailable";
    case "went-current": return "became current";
    case "retrogressed-from-current": return "a cutoff returned";
    default: return "";
  }
}

export function classifyMove(from: Cutoff | null, to: Cutoff | null): { kind: MoveKind; movedDays: number | null } {
  return classify(from, to);
}

/**
 * A line's move from the bulletin before the newest one, as a figure's trend: a date going forward, a category reopening or
 * turning current is good; a date going back, a cutoff returning or a category shutting is bad. Null when it stayed put, or
 * when either bulletin doesn't list the line.
 */
export function moveSincePrior(
  cell: { latest: Cutoff; latestMonth: string; states: readonly { month: string; cutoff: Cutoff }[] },
  lastMonth: string,
): { dir: "up" | "down"; tone: "good" | "bad"; text: string } | null {
  if (cell.latestMonth !== lastMonth) return null;
  const { kind, movedDays } = classify(cell.states.find((s) => s.month === shiftMonth(lastMonth, -1))?.cutoff ?? null, cell.latest);
  return trendOfMove(kind, movedDays);
}

/** A move in the figure trend's terms (moveSincePrior), or null when the line stayed where it was. */
export function trendOfMove(kind: MoveKind, movedDays: number | null): { dir: "up" | "down"; tone: "good" | "bad"; text: string } | null {
  const days = Math.abs(movedDays ?? 0);
  const count = `${formatInt(days)} ${days === 1 ? "day" : "days"}`;
  switch (kind) {
    case "advanced": return { dir: "up", tone: "good", text: `+${count}` };
    case "opened": return { dir: "up", tone: "good", text: "reopened" };
    case "went-current": return { dir: "up", tone: "good", text: "became current" };
    case "retrogressed": return { dir: "down", tone: "bad", text: `-${count}` };
    case "retrogressed-from-current": return { dir: "down", tone: "bad", text: "a cutoff returned" };
    case "shut": return { dir: "down", tone: "bad", text: "became unavailable" };
    default: return null;
  }
}

function classify(from: Cutoff | null, to: Cutoff | null): { kind: MoveKind; movedDays: number | null } {
  if (!from || !to) return { kind: "unknown", movedDays: null };
  if (from.kind === "date" && to.kind === "date") {
    const days = daysBetween(from.iso, to.iso);
    return { kind: days > 0 ? "advanced" : days < 0 ? "retrogressed" : "held", movedDays: days };
  }
  if (from.kind === "current" && to.kind === "current") return { kind: "current", movedDays: null };
  if (from.kind === "unavailable" && to.kind === "unavailable") return { kind: "unavailable", movedDays: null };
  if (from.kind === "unavailable") return { kind: "opened", movedDays: null };
  if (to.kind === "unavailable") return { kind: "shut", movedDays: null };
  if (to.kind === "current") return { kind: "went-current", movedDays: null };
  return { kind: "retrogressed-from-current", movedDays: null };
}

/**
 * Every bulletin for `targetMonth` (1..12) in the series, paired with the
 * bulletin for the month before it. A year whose prior month is missing is
 * skipped: pairing across a gap would measure two moves as one.
 */
export function sameMonthMoves(
  bulletins: readonly BulletinMonth[],
  chart: ChartKind,
  category: string,
  country: CountryKey,
  targetMonth: number,
): SameMonthMove[] {
  const byMonth = new Map(bulletins.map((b) => [b.bulletinMonth, b] as const));
  const out: SameMonthMove[] = [];
  for (const b of [...bulletins].sort((a, z) => a.bulletinMonth.localeCompare(z.bulletinMonth))) {
    if (Number(b.bulletinMonth.slice(5, 7)) !== targetMonth) continue;
    const prev = byMonth.get(shiftMonth(b.bulletinMonth, -1));
    if (!prev) continue;
    const from = cutoffOf(prev, chart, category, country);
    const to = cutoffOf(b, chart, category, country);
    out.push({ bulletinMonth: b.bulletinMonth, from, to, ...classify(from, to) });
  }
  return out;
}

export interface MoveSummary {
  count: number;
  advanced: number;
  held: number;
  retrogressed: number;
  /** Median of the date-to-date moves only; null when there were none. */
  medianDays: number | null;
  minDays: number | null;
  maxDays: number | null;
}

export function summariseMoves(moves: readonly SameMonthMove[]): MoveSummary {
  const days = moves.map((m) => m.movedDays).filter((d): d is number => d !== null).sort((a, b) => a - b);
  const median = days.length === 0 ? null : days.length % 2 ? days[(days.length - 1) / 2]! : Math.round((days[days.length / 2 - 1]! + days[days.length / 2]!) / 2);
  return {
    count: moves.length,
    advanced: moves.filter((m) => m.kind === "advanced").length,
    held: moves.filter((m) => m.kind === "held").length,
    retrogressed: moves.filter((m) => m.kind === "retrogressed").length,
    medianDays: median,
    minDays: days.length ? days[0]! : null,
    maxDays: days.length ? days[days.length - 1]! : null,
  };
}

/**
 * A supply scenario: how long a queue of `ahead` applications takes to clear
 * at `perYear` visa numbers a year. Arithmetic on a number the reader chose,
 * which is the whole point: nobody publishes next year's supply for one
 * category and country, so the site never picks one. Null when the supply is
 * not a positive number.
 */
export function scenarioMonths(ahead: number, perYear: number): number | null {
  if (!(perYear > 0) || !(ahead >= 0)) return null;
  return ahead / (perYear / 12);
}

/** The lines answer engines are asked about most, in the order people ask. */
const ASKED_LINES: readonly { category: string; country: CountryKey; name: string }[] = [
  { category: "EB2", country: "india", name: "EB-2 India" },
  { category: "EB3", country: "india", name: "EB-3 India" },
  { category: "EB2", country: "china", name: "EB-2 China" },
];

interface AskedCell {
  category: string;
  country: CountryKey;
  latest: Cutoff;
}

/** A cutoff inside a sentence: a date, or what Current and Unavailable mean. */
function cutoffInWords(c: Cutoff): string {
  if (c.kind === "current") return "current, so every priority date qualifies";
  if (c.kind === "unavailable") return "unavailable, so no visa numbers this month";
  return cutoffLabel(c);
}

/**
 * The newest bulletin's cutoffs for the lines people ask about most, as questions and answers for the page's FAQ and
 * its FAQPage data: what an answer engine is asked ("Where is the EB-2 India cutoff in the latest visa bulletin?")
 * answered from the archive, with the bulletin's month. A line the bulletin doesn't print is left out.
 */
export function cutoffFaqs(board: {
  lastMonth: string;
  finalAction: readonly AskedCell[];
  datesForFiling: readonly AskedCell[];
}): { q: string; a: string }[] {
  const month = bulletinMonthLabel(board.lastMonth);
  const out: { q: string; a: string }[] = [];
  for (const line of ASKED_LINES) {
    const at = (cells: readonly AskedCell[]) => cells.find((c) => c.category === line.category && c.country === line.country);
    const fa = at(board.finalAction);
    if (!fa) continue;
    const dff = at(board.datesForFiling);
    out.push({
      q: `What is the ${line.name} cutoff date in the latest visa bulletin?`,
      a:
        `In the ${month} visa bulletin, the final action date for ${line.name} is ${cutoffInWords(fa.latest)}` +
        (dff ? `, and its date for filing is ${cutoffInWords(dff.latest)}` : "") +
        ". A priority date earlier than the final action date can be approved that month. Which chart USCIS takes for " +
        "filing an I-485 is on USCIS's own page each month, and this page shows both.",
    });
  }
  return out;
}

/** The two lines most people ask about, each over the three groups of countries most of them were born in. */
const SAID_CATEGORIES = [
  { key: "EB2", name: "EB-2" },
  { key: "EB3", name: "EB-3" },
] as const;
const SAID_COUNTRIES = [
  { key: "worldwide", name: "most countries" },
  { key: "india", name: "India" },
  { key: "china", name: "China" },
] as const;

/**
 * The newest bulletin's EB-2 and EB-3 final action dates in two sentences, for a reader who asks what the bulletin says.
 * Null when any of the six cells is missing: half an answer would read as the whole one.
 */
export function cutoffSentences(board: { lastMonth: string; finalAction: readonly AskedCell[] }): string | null {
  const said: string[] = [];
  for (const cat of SAID_CATEGORIES) {
    const parts: string[] = [];
    for (const c of SAID_COUNTRIES) {
      const cell = board.finalAction.find((x) => x.category === cat.key && x.country === c.key);
      if (!cell) return null;
      parts.push(`${cell.latest.kind === "date" ? cutoffLabel(cell.latest) : cell.latest.kind} for ${c.name}`);
    }
    said.push(`${cat.name} is ${parts[0]}, ${parts[1]} and ${parts[2]}.`);
  }
  return `Final action dates in the ${bulletinMonthLabel(board.lastMonth)} bulletin: ${said.join(" ")}`;
}
