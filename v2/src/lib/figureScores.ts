/**
 * Our figures scored against the agency's own, DOL's and USCIS's (scripts/score_official_figures.py writes
 * figure_scores; the admin's Scorecard tab shows these lines). One line per figure, scope and day, newest first, in
 * words. libSQL returns numbers as strings, so every number goes through Number().
 */
import { MONTH_NAMES } from "@convex/lib/months";

export interface FigureScoreRow {
  figure: string;
  scope: string;
  as_of: string;
  unit: string;
  ours: number | string;
  theirs: number | string;
  tolerance: number | string;
  gap: number | string;
  gap_pct: number | string | null;
  within: number | string;
  ours_source: string;
  theirs_source: string;
  theirs_read_on: string | null;
  note: string | null;
  /** "score", "context" or "coverage" (scripts/lib_figure_scores.py); absent on rows from before Dec 9 2026. */
  kind?: string | null;
}

/**
 * How a line reads: inside or outside its tolerance (a score); a wider count shown beside a score, by design (context);
 * the share of the agency's count ours covers, when ours is a known part of it (coverage); or a part above the whole,
 * which needs a check.
 */
export type ScoreStatus = "inside" | "outside" | "context" | "coverage" | "check";

export interface ScoreLine {
  key: string;
  title: string;
  /** Whose count ours is scored against: a `uscis.` figure is USCIS's, the rest DOL's. */
  agency: "DOL" | "USCIS";
  scope: string;
  asOf: string;
  ours: number;
  theirs: number;
  unit: string;
  tolerance: number;
  within: boolean;
  gapText: string;
  oursSource: string;
  theirsSource: string;
  note: string;
  status: ScoreStatus;
  /** The scope in plain words: the month, or which cases. */
  scopeLabel: string;
  /** For coverage: the share of the agency's count ours covers (0.56 is 56%). */
  covers: number | null;
  /** For coverage: the form's newest 12 scored months together are within 5% of the agency's count, so the sample
   * reads nearly every one, and a single month above or below the agency's count isn't a check. */
  nearlyAll: boolean;
  /** What the line's note adds to its card's: all of it, unless the card says the part every line shares. */
  noteRest: string;
  /** The card the line sits in: a USCIS figure's forms share one ("USCIS receipts in the month, by form"). */
  family: string;
  /** The line's name inside its card: the scope, or for a USCIS form card the form and the month. */
  rowLabel: string;
}

const capitalised = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

const USCIS_FAMILIES: Record<string, string> = {
  receipts: "USCIS receipts in the month, by form",
  approved: "USCIS approvals in the month, by form",
  denied: "USCIS denials in the month, by form",
  pending: "USCIS pending at the month's end, by form",
  denied_share: "USCIS denials among the month's decisions, by form",
  pending_6mo_share: "USCIS pending over six months, by form",
  processing_months: "USCIS months from receipt to decision, by form",
};

/** The card a figure sits in and its name there. */
function placeOf(figure: string, scopeLabel: string, title: string): { family: string; rowLabel: string } {
  const m = /^uscis\.([a-z_0-9]+)\.(.+)$/.exec(figure);
  const family = m ? USCIS_FAMILIES[m[1]!] : undefined;
  if (m && family) return { family, rowLabel: `${m[2]}, ${scopeLabel}` };
  return { family: title, rowLabel: scopeLabel };
}

/** "2026-08" in words: "August 2026". */
const monthWords = (ym: string) => {
  const m = /^(\d{4})-(\d{2})/.exec(ym);
  return m ? `${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}` : ym;
};

/** A line's scope in plain words: the month it counts, or which cases. */
export function scopeLabelOf(figure: string, scope: string, asOf: string): string {
  const received = /^received (\d{4}-\d{2})$/.exec(scope);
  if (received) return `Received ${monthWords(received[1]!)}`;
  if (scope === "every receipt month DOL lists") return "All months together";
  if (scope === "every open case") return "Every open case";
  if (scope === "DOL's apparent scope") return "The cases DOL counts";
  if (/^uscis\.(receipts|approved|denied|denied_share|pending_6mo_share|processing_months)\./.test(figure)) return monthWords(asOf);
  if (/^uscis\.pending\./.test(figure)) return `End of ${monthWords(asOf)}`;
  return scope.charAt(0).toUpperCase() + scope.slice(1);
}

function titleOf(figure: string): string {
  if (figure === "perm.pending") return "PERM cases pending";
  if (figure === "pwd.pending_perm") return "PERM wage requests waiting";
  const m = /^perm\.analyst_review_mean_(\d+)d$/.exec(figure);
  if (m) return `Days to a decision out of analyst review, last ${m[1]} days`;
  const counted = /^uscis\.(receipts|approved|denied)\.(.+)$/.exec(figure);
  if (counted) return `${counted[2]} ${{ receipts: "receipts", approved: "approvals", denied: "denials" }[counted[1] as "receipts"]} in the month`;
  const pending = /^uscis\.pending\.(.+)$/.exec(figure);
  if (pending) return `${pending[1]} pending at the month's end`;
  const share = /^uscis\.(denied_share|pending_6mo_share)\.(.+)$/.exec(figure);
  if (share) {
    return share[1] === "denied_share"
      ? `${share[2]} denials among the month's decisions`
      : `${share[2]} pending over six months at the month's end`;
  }
  const months = /^uscis\.processing_months\.(.+)$/.exec(figure);
  if (months) return `${months[1]} months from receipt to decision`;
  return figure;
}

const signed = (n: number, digits = 0) =>
  `${n > 0 ? "+" : n < 0 ? "-" : ""}${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: digits })}`;

/** A figure the scorer names that can't score yet, with why (figure_score_waits, rewritten whole on each run). */
export interface FigureWaitRow {
  figure: string;
  scope: string;
  reason: string;
}

export interface WaitLine {
  key: string;
  title: string;
  agency: "DOL" | "USCIS";
  /** The forms waiting for the same reason, e.g. ["I-485", "I-765"]. */
  forms: string[];
  reason: string;
}

const WAIT_TITLES: Record<string, string> = {
  "uscis.pending": "Pending at the month's end",
  "uscis.denied_share": "Denials among the month's decisions",
  "uscis.pending_6mo_share": "Pending over six months at the month's end",
  "uscis.processing_months": "Average months from receipt to completion",
};

/** One line per waiting figure and reason, its forms gathered and sorted, in the order the rows first name them. */
export function waitLines(rows: FigureWaitRow[]): WaitLine[] {
  const groups = new Map<string, WaitLine>();
  for (const r of rows) {
    const cut = r.figure.lastIndexOf(".");
    const family = cut > 0 ? r.figure.slice(0, cut) : r.figure;
    const key = `${family}|${r.reason}`;
    const line = groups.get(key) || {
      key,
      title: WAIT_TITLES[family] || family,
      agency: family.startsWith("uscis.") ? ("USCIS" as const) : ("DOL" as const),
      forms: [],
      reason: r.reason,
    };
    if (cut > 0) line.forms.push(r.figure.slice(cut + 1));
    groups.set(key, line);
  }
  return [...groups.values()].map((l) => ({ ...l, forms: [...l.forms].sort() }));
}

/** How near the whole a coverage figure's months together come: within this of 1 reads as nearly all. */
export const NEARLY_ALL = 0.05;

/** How many of a coverage figure's newest months count together. Only the newest: the sample barely holds the I-751
 * before it reached the online numbers (Nov 2022 to May 2023), and those months took its share from 100% to 91%. */
export const TOGETHER_MONTHS = 12;

/** Each coverage figure's newest months together, ours over the agency's: the reading a single month is judged against. */
function coverageTotals(rows: FigureScoreRow[]): Map<string, number> {
  const months = new Map<string, FigureScoreRow[]>();
  for (const r of rows) {
    if (r.kind !== "coverage") continue;
    months.set(r.figure, [...(months.get(r.figure) ?? []), r]);
  }
  const totals = new Map<string, number>();
  for (const [figure, got] of months) {
    const recent = [...got].sort((a, b) => b.as_of.localeCompare(a.as_of)).slice(0, TOGETHER_MONTHS);
    const whole = recent.reduce((s, r) => s + Number(r.theirs), 0);
    if (whole > 0) totals.set(figure, recent.reduce((s, r) => s + Number(r.ours), 0) / whole);
  }
  return totals;
}

function statusOf(r: FigureScoreRow, totals: Map<string, number>): { status: ScoreStatus; covers: number | null; nearlyAll: boolean } {
  const ours = Number(r.ours);
  const theirs = Number(r.theirs);
  if (r.kind === "coverage") {
    const whole = totals.get(r.figure);
    const nearlyAll = whole !== undefined && Math.abs(whole - 1) <= NEARLY_ALL;
    const covers = theirs > 0 ? ours / theirs : null;
    // A part can't be above the whole, unless the sample reads nearly every one: then a single month's count can sit a
    // little either side of the agency's.
    if (theirs > 0 && ours > theirs && !nearlyAll) return { status: "check", covers, nearlyAll };
    return { status: "coverage", covers, nearlyAll };
  }
  if (r.kind === "context") return { status: "context", covers: null, nearlyAll: false };
  return { status: Number(r.within) === 1 ? "inside" : "outside", covers: null, nearlyAll: false };
}

export interface ScoreGroup {
  key: string;
  title: string;
  agency: "DOL" | "USCIS";
  /** The explanation every line shares, said once for the card; empty when the lines' notes differ. */
  note: string;
  lines: ScoreLine[];
}

/**
 * The lines gathered into one card per figure (its title), the cards with something outside or needing a check
 * first, then the scored ones, then context and coverage; each card's lines in the order scoreLines gives them.
 */
export function scoreGroups(lines: ScoreLine[]): ScoreGroup[] {
  const groups = new Map<string, ScoreGroup>();
  for (const l of lines) {
    const g = groups.get(l.family) || { key: l.family, title: l.family, agency: l.agency, note: l.note, lines: [] };
    g.lines.push(l);
    groups.set(l.family, g);
  }
  // The clauses every line's note starts with are said once on the card; each line keeps only what its own adds.
  for (const g of groups.values()) {
    const clauses = g.lines.map((l) => (l.note ? l.note.split("; ") : []));
    let n = 0;
    while (clauses.every((c) => c.length > n && c[n] === clauses[0]![n])) n++;
    g.note = capitalised((clauses[0] ?? []).slice(0, n).join("; "));
    g.lines = g.lines.map((l, i) => ({ ...l, noteRest: capitalised(clauses[i]!.slice(n).join("; ")) }));
  }
  const rank = (g: ScoreGroup) =>
    g.lines.some((l) => l.status === "outside" || l.status === "check") ? 0
    : g.lines.some((l) => l.status === "inside") ? 1
    : 2;
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}

/** The panel's one-line summary: how many scored lines are inside, outside, and how many read as coverage or context. */
export function scoreSummary(lines: ScoreLine[]): { inside: number; outside: number; check: number; other: number } {
  return {
    inside: lines.filter((l) => l.status === "inside").length,
    outside: lines.filter((l) => l.status === "outside").length,
    check: lines.filter((l) => l.status === "check").length,
    other: lines.filter((l) => l.status === "context" || l.status === "coverage").length,
  };
}

export function scoreLines(rows: FigureScoreRow[]): ScoreLine[] {
  const totals = coverageTotals(rows);
  return rows
    .map((r) => {
      const gap = Number(r.gap);
      const pct = r.gap_pct === null || r.gap_pct === "" ? null : Number(r.gap_pct);
      return {
        key: `${r.figure}|${r.scope}|${r.as_of}`,
        title: titleOf(r.figure),
        agency: r.figure.startsWith("uscis.") ? ("USCIS" as const) : ("DOL" as const),
        scope: r.scope,
        asOf: r.as_of,
        ours: Number(r.ours),
        theirs: Number(r.theirs),
        unit: r.unit,
        tolerance: Number(r.tolerance),
        within: Number(r.within) === 1,
        // A share's gap is in points: a percent of a percent would read as nonsense.
        gapText:
          r.unit === "percent"
            ? `${signed(gap, 1)} points`
            : `${signed(gap, 1)} ${Math.abs(gap) === 1 ? r.unit.replace(/s$/, "") : r.unit}${pct === null ? "" : ` (${pct > 0 ? "+" : ""}${pct.toFixed(2)}%)`}`,
        oursSource: r.ours_source,
        theirsSource: r.theirs_source,
        note: capitalised(r.note ?? ""),
        noteRest: capitalised(r.note ?? ""),
        ...statusOf(r, totals),
        scopeLabel: scopeLabelOf(r.figure, r.scope, r.as_of),
        ...placeOf(r.figure, scopeLabelOf(r.figure, r.scope, r.as_of), titleOf(r.figure)),
      };
    })
    .sort((a, b) => b.asOf.localeCompare(a.asOf) || a.title.localeCompare(b.title) || a.scope.localeCompare(b.scope));
}
