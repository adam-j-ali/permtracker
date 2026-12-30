import type { FigureTrend } from "@/components/data/FigureRow";
import { slotNamed } from "@/lib/uscisForms";
import { quarterMonths } from "@/lib/uscisQuarterlyShape";
import { countVs } from "@/lib/uscisTrends";
import { formatInt } from "@convex/lib/format";
import { shiftMonth } from "@convex/lib/months";
import { countBusinessDays } from "@convex/lib/perm/dates/businessDays";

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

/** How many quarters an office needs before its newest one is ranked among them. */
const RANK_FROM = 12;
/** The places named at either end of the record; one in the middle says nothing. */
const PLACES = ["", "second ", "third "];

/** Workdays in the quarter ending on a day: weekdays that aren't federal holidays. */
const quarterWorkdays = (quarterEnd: string) => countBusinessDays(`${shiftMonth(quarterEnd.slice(0, 7), -2)}-01`, quarterEnd);

/** "about 12 a workday", for what an office approved in one quarter. */
export function perWorkday(approved: number, quarterEnd: string): string {
  const pace = approved / quarterWorkdays(quarterEnd);
  return pace < 1 ? "fewer than one a workday" : `about ${formatInt(Math.round(pace))} a workday`;
}

/**
 * What the office approves in a workday now and a year ago, and where the newest quarter stands in its whole record when
 * it's near either end. A withheld quarter holds one to nine cases, so it ranks below every printed one. Null when the
 * newest quarter's approvals are withheld or none.
 */
export function approvalPaceWords(now: OfficeFormQuarter, history: readonly OfficeFormQuarter[]): string | null {
  if (!now.approved) return null;
  const said = [`It approved ${formatInt(now.approved)} in ${quarterMonths(now.fy, now.quarter)}, ${perWorkday(now.approved, now.quarterEnd)}.`];
  const yearAgo = history.find((q) => index(q) === index(now) - 4);
  if (yearAgo?.approved) said.push(`A year earlier it was ${formatInt(yearAgo.approved)}, ${perWorkday(yearAgo.approved, yearAgo.quarterEnd)}.`);
  const first = history[0];
  if (first && history.length >= RANK_FROM) {
    const others = history.filter((q) => index(q) !== index(now)).map((q) => q.approved ?? 0);
    const place = (end: string, beyond: number) => (PLACES[beyond] === undefined ? null : `${PLACES[beyond]}${end}`);
    const stands = place("lowest", others.filter((n) => n < now.approved!).length) ?? place("highest", others.filter((n) => n > now.approved!).length);
    if (stands) said.push(`That's its ${stands} of the ${history.length} quarters we hold since ${quarterMonths(first.fy, first.quarter)}.`);
  }
  return said.join(" ");
}
