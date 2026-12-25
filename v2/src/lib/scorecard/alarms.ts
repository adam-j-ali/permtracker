/**
 * The scorecard's alarms: the few things about our own estimates that need a
 * person, worked out where the summaries are written so the morning email,
 * the admin page and anything else read one list.
 *
 * MEASURES PROGRESS, NOT ACTIVITY. A day with no new grade is normal (DOL
 * decides in bursts, and a young record has few dates due), so nothing here
 * fires on a quiet day. Each alarm needs evidence that something should have
 * happened and didn't, or that the misses moved:
 *
 *   recording stopped   a program that was being recorded has nothing for
 *                       RECORD_GAP_DAYS: the daily run is failing
 *   grades stopped      at least DUE_FLOOR predicted dates passed a week ago
 *                       or more, and no case was graded for GRADE_GAP_DAYS:
 *                       the grading or the sweep behind it has stopped (not
 *                       the visa bulletin: State being late is nobody's to fix)
 *   the miss worsened   the last RECENT_DAYS' typical miss, on at least
 *                       RECENT_FLOOR cases, is over twice the whole record's
 *                       and more than a week worse. H-2A, H-2B and CW-1 are
 *                       read a method at a time over the recordings nearly
 *                       all decided (completeRows), its newest RECENT_DAYS of
 *                       recordings against all of them: read by decision day,
 *                       the newest grades are DOL's fastest cases
 *   a weekly test stale a standing backtest older than BACKTEST_DAYS
 *
 * Plain module, pure functions.
 */

import { daysBetween } from "@/lib/time";

import { completeRows, H2A_START_FIRST_RULE, isGradedOutcome, MAX_OPEN_SHARE, type PredictionRow, type Program } from "./score";

export const RECORD_GAP_DAYS = 2;
/**
 * The bulletin's release day is recorded only in the run-up to each bulletin
 * (from when the last one is held until the earliest likely release day), so a
 * gap of three weeks or more is every month's normal quiet, not a failing run.
 * Past this many days, though, a whole bulletin's window went unrecorded.
 */
export const BULLETIN_RECORD_GAP_DAYS = 40;
export const DUE_FLOOR = 10;
export const GRADE_GAP_DAYS = 10;
export const RECENT_DAYS = 14;
export const RECENT_FLOOR = 10;
export const BACKTEST_DAYS = 9;

const LABEL: Record<Program, string> = {
  perm: "PERM decision dates",
  pwd: "Wage-request dates",
  seasonal: "H-2A, H-2B and CW-1 dates",
  bulletin: "Visa bulletin release days",
};

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

const latest = (xs: (string | null)[]): string | null =>
  xs.reduce<string | null>((a, x) => (x && (a === null || x > a) ? x : a), null);

const missOf = (r: PredictionRow): number => Math.abs(daysBetween(r.predicted, r.decidedOn!));
const isGraded = (r: PredictionRow): boolean => r.decidedOn !== null && isGradedOutcome(r.outcome, r.program);

/** The recent typical miss against the whole's, when it's over twice it and more than a week worse; null otherwise. */
function worse(recent: readonly PredictionRow[], whole: readonly PredictionRow[]): { now: number; all: number } | null {
  if (whole.length < RECENT_FLOOR * 2 || recent.length < RECENT_FLOOR) return null;
  const now = median(recent.map(missOf));
  const all = median(whole.map(missOf));
  return now > 2 * all && now > all + 7 ? { now, all } : null;
}

/** H-2A, H-2B and CW-1: each method's newest finished recordings against all its finished ones. */
function seasonalWorse(mine: readonly PredictionRow[]): string[] {
  const out: string[] = [];
  for (const [model, rows] of [...Map.groupBy(mine, (r) => r.model)].sort(([a], [b]) => a.localeCompare(b))) {
    // Its last date was recorded October 15 2026: nothing about it can be fixed any more.
    if (model === H2A_START_FIRST_RULE) continue;
    const done = completeRows(rows);
    const through = done.at(-1)?.recordedOn;
    if (!through) continue;
    const newest = done.filter((r) => daysBetween(r.recordedOn, through) < RECENT_DAYS);
    // The whole can be nearly all decided while its newest fortnight isn't.
    if (newest.filter((r) => r.outcome === null).length > MAX_OPEN_SHARE * newest.length) continue;
    const graded = newest.filter(isGraded);
    const got = worse(graded, done.filter(isGraded));
    if (got) {
      out.push(
        `${model} dates: those recorded in the ${RECENT_DAYS} days to ${through} missed by ${Math.round(got.now)} days on ${graded.length} cases, against ${Math.round(got.all)} over every finished recording.`,
      );
    }
  }
  return out;
}

export interface BacktestAge {
  /** What the test is, in words: "The weekly PERM backtest". */
  label: string;
  /** When it last wrote, ms since the epoch; null when it never has. */
  computedAt: number | null;
  /** How often it runs, in days; 7 when omitted. Alarms past this plus two. */
  everyDays?: number;
}

/** Our own estimates' alarms, as sentences, most urgent first. Empty when all is well. */
export function scorecardAlarms(
  rows: readonly PredictionRow[],
  today: string,
  backtests: readonly BacktestAge[] = [],
): string[] {
  const out: string[] = [];
  for (const program of ["perm", "pwd", "seasonal", "bulletin"] as const) {
    const mine = rows.filter((r) => r.source === "ours" && r.program === program);
    if (mine.length === 0) continue;
    const label = LABEL[program];

    const lastRecorded = latest(mine.map((r) => r.recordedOn));
    const gap = program === "bulletin" ? BULLETIN_RECORD_GAP_DAYS : RECORD_GAP_DAYS;
    if (lastRecorded && daysBetween(lastRecorded, today) > gap) {
      out.push(`${label}: nothing recorded since ${lastRecorded}. The daily scorecard run may be failing.`);
    }

    const graded = mine.filter(isGraded);
    // A release day is graded when the bulletin appears, so one ungraded past its day is State being late, which
    // nobody here can act on: no alarm. A stopped bulletin read is the browser timer's heartbeat alarm
    // (check_ingest_health.py), and the morning report's data section says a late bulletin in a plain line (Nov 23
    // 2026: "18 predictions past their day" counted each morning's copy and read as a thing to look at).
    const due = mine.filter((r) => daysBetween(r.predicted, today) >= 7).length;
    const lastGraded = latest(graded.map((r) => r.decidedOn));
    if (program !== "bulletin" && due >= DUE_FLOOR && (lastGraded === null || daysBetween(lastGraded, today) > GRADE_GAP_DAYS)) {
      out.push(
        `${label}: no case graded ${lastGraded ? `since ${lastGraded}` : "yet"}, though ${due} predicted dates passed a week ago or more. The grading or the sweep behind it may have stopped.`,
      );
    }

    if (program === "seasonal") {
      out.push(...seasonalWorse(mine));
      continue;
    }
    const recent = graded.filter((r) => daysBetween(r.decidedOn!, today) <= RECENT_DAYS);
    const got = worse(recent, graded);
    if (got) {
      out.push(
        `${label}: the last ${RECENT_DAYS} days' typical miss is ${Math.round(got.now)} days on ${recent.length} cases, against ${Math.round(got.all)} over the whole record.`,
      );
    }
  }
  const now = Date.parse(`${today}T12:00:00Z`);
  for (const b of backtests) {
    if (b.computedAt === null) continue;
    const age = Math.floor((now - b.computedAt) / 86_400_000);
    const every = b.everyDays ?? 7;
    if (age > (every === 7 ? BACKTEST_DAYS : every + 2)) {
      out.push(`${b.label} last ran ${age} days ago, but it runs ${every === 1 ? "every night" : "weekly"}.`);
    }
  }
  return out;
}
