import type { FigureTrend } from "@/components/data/FigureRow";
import { slotShort } from "@/lib/uscisForms";
import { countVs } from "@/lib/uscisTrends";

/**
 * One office's citizenship applications (Form N-400) in USCIS's quarterly office file: what it received, approved,
 * denied and held pending in a quarter, civilian and military together (the file's own Total columns). A plain module:
 * the office page and the tests read it; `src/lib/db/uscisQuarterly.ts` reads the rows.
 *
 * A cell USCIS withholds (it prints D for one to nine cases) is null, and stays "withheld": never a zero, and never
 * compared with anything.
 */

export interface N400Quarter {
  fy: number;
  quarter: number;
  quarterEnd: string;
  sourceFile: string;
  received: number | null;
  approved: number | null;
  denied: number | null;
  pending: number | null;
}

/** What the reader hands the page: the newest quarter the file holds for any office, and this office's own rows. */
export interface N400OfficeRows {
  newest: { fy: number; quarter: number } | null;
  rows: readonly N400Quarter[];
}

export interface N400Here {
  now: N400Quarter;
  /** The quarter right before `now`, only when it's held for this office: never an older one across a missing quarter. */
  before: N400Quarter | null;
}

/** A fiscal quarter as one number, so the quarter before Q1 is the previous year's Q4. */
const index = (q: { fy: number; quarter: number }) => q.fy * 4 + q.quarter;

/**
 * The office's newest N-400 quarter and the one right before it. Null when the office isn't in the newest quarter the
 * file holds: an office USCIS stopped listing gets no figures, never last year's under this quarter's name.
 */
export function n400Here(data: N400OfficeRows): N400Here | null {
  if (!data.newest) return null;
  const at = index(data.newest);
  const now = data.rows.find((r) => index(r) === at);
  if (!now) return null;
  return { now, before: data.rows.find((r) => index(r) === at - 1) ?? null };
}

export interface N400Figure {
  key: "received" | "approved" | "denied" | "pending";
  label: string;
  /** Null where USCIS withheld the cell. */
  value: number | null;
  /** Against the quarter before, when both cells are printed. */
  trend?: FigureTrend;
}

/**
 * The four figures in the order the page prints them, each against the quarter before. Fewer pending and more approved
 * help someone waiting; received and denied are information, since more denials can be more decisions of every kind.
 */
export function n400Figures(here: N400Here): N400Figure[] {
  const { now, before } = here;
  const label = before ? slotShort(before) : "";
  const fig = (key: N400Figure["key"], name: string, good: "fewer" | "more" | null): N400Figure => {
    const trend = before ? countVs(now[key], before[key], label, good) : undefined;
    return { key, label: name, value: now[key], ...(trend ? { trend } : {}) };
  };
  return [
    fig("received", "Received", null),
    fig("approved", "Approved", "more"),
    fig("denied", "Denied", null),
    fig("pending", "Pending at the quarter's end", "fewer"),
  ];
}
