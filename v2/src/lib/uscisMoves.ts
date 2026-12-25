/**
 * What USCIS did each day, from the sample ('uscis_sample_daily_moves', scripts/ingest_uscis_sample.py
 * write_daily_moves): every status change it saw, by USCIS's own day, sorted into the kinds of
 * scripts/data/uscis_move_kinds.json. A change that isn't a step (a file moved to another USCIS system, the same outcome
 * in other words) is its own kind, "Paperwork only", so a day of those never reads as a busy one.
 */
import table from "../../scripts/data/uscis_move_kinds.json";
import { formatInt, formatShareOf } from "@/lib/format";
import { settledThrough } from "@/lib/uscisMonthPace";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { monthDay, shortDate } from "@convex/lib/months";

export interface DailyMovesDoc {
  from: string;
  /** The newest day counted. */
  to: string;
  /** The newest day our checks have finished with. */
  settled: string;
  /** The order of each day's counts. */
  kinds: string[];
  /** Each form's counts a day, oldest first; "" is every form together. */
  forms: Record<string, number[][]>;
}

export type MoveKind = "approved" | "ended" | "evidence" | "appointment" | "card" | "moved" | "paper";

/** The kinds in the order they stack and their keys read, with the words a page prints. */
export const MOVE_KINDS: readonly { key: MoveKind; name: string }[] = table.kinds as { key: MoveKind; name: string }[];

/** The most days the chart holds: more are thinner than a finger on a phone. */
export const MOVES_DAYS_SHOWN = 31;

/** A form with fewer changes than this over the days shown has no chart. */
const MOVES_MIN = 200;

/** From this share up, a day's paperwork is said beside the chart. */
const PAPER_DAY_SHARE = 0.25;

export interface MovesDay {
  day: string;
  counts: Record<MoveKind, number>;
  /** Changes that were a step in a case. */
  steps: number;
  total: number;
  /** Still filling: its changes are still turning up. */
  settling: boolean;
}

/** The newest days of a form's changes (null for every form), oldest first; null when there are too few to draw. */
export function movesDays(doc: DailyMovesDoc | null, form: string | null): MovesDay[] | null {
  const rows = doc?.forms[form ?? ""];
  if (!doc || !rows || rows.length < 2) return null;
  const settled = settledThrough(doc);
  const all = rows.map((row, i): MovesDay => {
    const day = addDaysToISO(doc.from, i);
    const of = (k: string) => Number(row[doc.kinds.indexOf(k)] ?? 0);
    const counts = Object.fromEntries(MOVE_KINDS.map((k) => [k.key, of(k.key)])) as Record<MoveKind, number>;
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    return { day, counts, total, steps: total - counts.paper, settling: day > settled };
  });
  const shown = all.slice(-MOVES_DAYS_SHOWN);
  return shown.reduce((n, d) => n + d.total, 0) >= MOVES_MIN ? shown : null;
}

/**
 * The chart in words: how many changes, the busiest day by steps in cases, and how much was paperwork, with the day that
 * was most of. The two days named are ones our checks have finished with: a day still filling can be nearly all paperwork.
 */
export function movesSentence(days: readonly MovesDay[]): string {
  const total = days.reduce((n, d) => n + d.total, 0);
  const paper = days.reduce((n, d) => n + d.counts.paper, 0);
  const finished = days.filter((d) => !d.settling);
  const said = [`Our sample saw ${formatInt(total)} status changes from ${monthDay(days[0]!.day)} to ${shortDate(days.at(-1)!.day)}.`];
  if (finished.length > 1) {
    const busiest = finished.reduce((a, b) => (b.steps > a.steps ? b : a));
    said.push(`The busiest day was ${monthDay(busiest.day)}, with ${formatInt(busiest.steps)}.`);
  }
  if (paper > 0) {
    const top = finished.length > 0 ? finished.reduce((a, b) => (b.counts.paper > a.counts.paper ? b : a)) : null;
    const spike = top && top.counts.paper >= top.total * PAPER_DAY_SHARE && top.counts.paper > 0 ? `, and ${formatShareOf(top.counts.paper, top.total)} on ${monthDay(top.day)}` : "";
    said.push(`Paperwork only, where USCIS moved a file or reworded a status and nothing happened in the case, was ${formatShareOf(paper, total)} of them${spike}.`);
  }
  return said.join(" ");
}
