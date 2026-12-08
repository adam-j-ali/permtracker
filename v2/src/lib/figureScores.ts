/**
 * Our figures scored against the agency's own, DOL's and USCIS's (scripts/score_official_figures.py writes
 * figure_scores; the admin's Scorecard tab shows these lines). One line per figure, scope and day, newest first, in
 * words. libSQL returns numbers as strings, so every number goes through Number().
 */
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
}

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
}

function titleOf(figure: string): string {
  if (figure === "perm.pending") return "PERM cases pending";
  const m = /^perm\.analyst_review_mean_(\d+)d$/.exec(figure);
  if (m) return `Days to a decision out of analyst review, last ${m[1]} days`;
  const receipts = /^uscis\.receipts\.(.+)$/.exec(figure);
  if (receipts) return `${receipts[1]} receipts in the month`;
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

export function scoreLines(rows: FigureScoreRow[]): ScoreLine[] {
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
            : `${signed(gap, 1)} ${r.unit}${pct === null ? "" : ` (${pct > 0 ? "+" : ""}${pct.toFixed(2)}%)`}`,
        oursSource: r.ours_source,
        theirsSource: r.theirs_source,
        note: r.note ?? "",
      };
    })
    .sort((a, b) => b.asOf.localeCompare(a.asOf) || a.title.localeCompare(b.title) || a.scope.localeCompare(b.scope));
}
