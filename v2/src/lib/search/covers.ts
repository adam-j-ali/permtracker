/**
 * Which days each program's record covers (Dec 22 2026): the first and newest filing and decision day it holds, and the
 * month from which it holds them in full, read from the case index's daily counts. The date filters say from it which
 * programs a chosen day can be in; a day no program holds reads as "not in our record", never as "nothing was filed".
 */
import { formatMonth } from "@/lib/dolFormat";

import type { Reader } from "./engine";
import { PROGRAM_LABEL } from "./address";
import type { Program, SearchQuery } from "./query";

export type CoverLens = "filed" | "decided";
export interface Cover {
  program: Program;
  lens: CoverLens;
  first: string;
  last: string;
  /** The first month the record holds in full, `YYYY-MM`: older ones hold the odd case that took years. */
  full: string;
}

const TABLES = ["case_search", "lca_search", "uscis_receipts"] as const;
/** A month counts as held in full from a tenth of the program's median month. */
const FULL_SHARE = 0.1;

interface MonthRow {
  program: string;
  lens: string;
  month: string;
  first: string;
  last: string;
  n: number | string;
}

/** Each program's cover from its months, oldest first. Pure, for the tests. */
export function coversFrom(rows: readonly MonthRow[]): Cover[] {
  const by = new Map<string, MonthRow[]>();
  for (const r of rows) {
    const key = `${r.program}|${r.lens}`;
    by.set(key, [...(by.get(key) ?? []), r]);
  }
  return [...by.values()].map((months) => {
    const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month));
    const counts = sorted.map((m) => Number(m.n)).sort((a, b) => a - b);
    const enough = counts[Math.floor(counts.length / 2)]! * FULL_SHARE;
    return {
      program: sorted[0]!.program as Program,
      lens: sorted[0]!.lens as CoverLens,
      first: sorted[0]!.first,
      last: sorted.at(-1)!.last,
      full: (sorted.find((m) => Number(m.n) >= enough) ?? sorted[0]!).month,
    };
  });
}

/** Every program's cover, from the three daily tables. A table that can't be read throws, so nothing is greyed on half an answer. */
export async function readCovers(read: Reader): Promise<Cover[]> {
  const parts = await Promise.all(
    TABLES.map((table) =>
      read(
        `SELECT program, lens, substr(day, 1, 7) AS month, MIN(day) AS first, MAX(day) AS last, SUM(n) AS n FROM ${table}_daily WHERE n > 0 GROUP BY program, lens, month`,
        [],
        table,
      ),
    ),
  );
  return coversFrom(parts.flat() as unknown as MonthRow[]);
}

type Range = Pick<SearchQuery, "filedFrom" | "filedTo" | "decidedFrom" | "decidedTo">;
const RANGES = [
  ["filed", "filedFrom", "filedTo"],
  ["decided", "decidedFrom", "decidedTo"],
] as const;

/** Whether the search asks for days at all. */
export const daysAsked = (q: Range) => RANGES.some(([, from, to]) => q[from] !== null || q[to] !== null);

/** The programs whose record holds no day of the range asked, by either date. */
export function uncovered(covers: readonly Cover[], q: Range): Set<Program> {
  const out = new Set<Program>();
  for (const [lens, , to] of RANGES) {
    // Only a record's start rules a day out: its newest day is just the last one anything was filed or decided on.
    if (q[to] === null) continue;
    for (const c of covers) if (c.lens === lens && q[to]! < c.first) out.add(c.program);
  }
  return out;
}

/**
 * One sentence on what the days asked can find, or null when every program holds them in full: which programs' records
 * begin later, and when.
 */
export function coverNote(covers: readonly Cover[], q: Range, programs: readonly Program[]): string | null {
  const late: string[] = [];
  for (const [lens, from, to] of RANGES) {
    const start = q[from] ?? q[to];
    if (start === null) continue;
    for (const c of covers) {
      if (c.lens !== lens || (programs.length > 0 && !programs.includes(c.program))) continue;
      if (start.slice(0, 7) < c.full) late.push(`${PROGRAM_LABEL[c.program]} ${lens} from ${formatMonth(c.full) ?? c.full}`);
    }
  }
  if (late.length === 0) return null;
  return `Each record starts with the oldest file or first check we hold for it, and an earlier day finds few cases or none: ${late.join("; ")}.`;
}
