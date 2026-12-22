import type { FigureTrend } from "@/components/data/FigureRow";
import { slotNamed } from "@/lib/uscisForms";
import { countVs } from "@/lib/uscisTrends";

/**
 * One form at one office in USCIS's quarterly office files (the N-400 and the I-130): what the office received,
 * approved, denied and held pending in a quarter, by the file's own Total columns. A plain module: the office page and
 * the tests read it; `src/lib/db/uscisQuarterly.ts` reads the rows.
 *
 * A cell USCIS withholds (it prints D for one to nine cases) is null, and stays "withheld": never a zero, and never
 * compared with anything.
 */

export interface OfficeFormQuarter {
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
export interface OfficeFormRows {
  newest: { fy: number; quarter: number } | null;
  rows: readonly OfficeFormQuarter[];
}

export interface OfficeFormHere {
  now: OfficeFormQuarter;
  /** The quarter right before `now`, only when it's held for this office: never an older one across a missing quarter. */
  before: OfficeFormQuarter | null;
}

/** A fiscal quarter as one number, so the quarter before Q1 is the previous year's Q4. */
const index = (q: { fy: number; quarter: number }) => q.fy * 4 + q.quarter;

/**
 * The office's newest quarter in the file and the one right before it. Null when the office isn't in the newest quarter the
 * file holds: an office USCIS stopped listing gets no figures, never last year's under this quarter's name.
 */
export function officeFormHere(data: OfficeFormRows): OfficeFormHere | null {
  if (!data.newest) return null;
  const at = index(data.newest);
  const now = data.rows.find((r) => index(r) === at);
  if (!now) return null;
  return { now, before: data.rows.find((r) => index(r) === at - 1) ?? null };
}

export interface OfficeFormFigure {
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
export function officeFormFigures(here: OfficeFormHere): OfficeFormFigure[] {
  const { now, before } = here;
  const label = before ? slotNamed(before) : "";
  const fig = (key: OfficeFormFigure["key"], name: string, good: "fewer" | "more" | null): OfficeFormFigure => {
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
