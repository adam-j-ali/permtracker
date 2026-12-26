import "server-only";

import { cache } from "react";

import { getFreshness } from "@/lib/db/publicData";
import type { FormDayRow, SeasonalMoveRow } from "@/lib/seasonalBoard";
import { easternDaysBack } from "@/lib/time";

import { rows } from "./client";
import { filedSinceRows } from "./heldRows";
import { NEWEST_DAYS } from "./lcaBoard";

/**
 * The seasonal and CNMI work board's reads (/seasonal-cases), from our check of DOL's case-status service on the main
 * database: each filing day's H-2A, H-2B and CW-1 filings by form, those still waiting by form, the moves out of DOL's
 * line with each case's filing day, and when the check last read DOL. The rules over them are src/lib/seasonalBoard.ts;
 * the decided months are DOL's own files (daily_decisions, read by getDailyDecisions).
 *
 * MEASURED on production, one statement at a time through the tunnel (Dec 2 2026, with a round trip of about 0.22 s
 * in each): every statement is an index search. The filing days from October 2024 walk the filing-day index without
 * opening a row (0.69 s from December 2024, the longest); the filings still waiting, the finished-and-filed index
 * (0.51 s); the moves, the status-and-time index for each status over five weeks, each joined to its case by key for
 * the filing day (0.45 s). The moves open their rows for the form and the status before, so their window is held to
 * MOVE_DAYS: two months without the join already took 0.82 s.
 *
 * A failed read throws: the board keeps its last good render rather than drawing a quiet day.
 */

/** Whole Eastern days of moves read before today: the four weeks the day charts show, a week's room, and the morning a move is dated back by. */
export const MOVE_DAYS = 36;

/** The statuses a filing leaves DOL's line for. A job order's (APPROVED, ARCHIVED) and the later changes to a decision
 * (expired, revoked, withdrawn after it) aren't read: none is a decision on the day it's seen. */
export const DECISION_STATUSES = [
  "FULL CERTIFICATION",
  "PARTIAL CERTIFICATION",
  "DETERMINATION ISSUED",
  "REDETERMINATION AFFIRMED",
  "REDETERMINATION MODIFIED",
  "CENTER DIRECTOR REVIEW AFFIRMED DETERMINATION",
  "CENTER DIRECTOR REVIEW MODIFIED DETERMINATION",
  "DENIED",
  "NOR ISSUED",
  "WITHDRAWN",
  "RETURNED UNPROCESSED",
  "BALCA AFFIRMED",
  "BALCA OVERTURNED",
  "BALCA DISMISSED",
] as const;

export interface SeasonalBoardReads {
  /** Filings each day from `since`, by form code ("H-300", "JO-A-" for the job order). */
  filed: FormDayRow[];
  /** Filings still waiting, by filing day and form code, every filing day. */
  inProcess: FormDayRow[];
  /** Moves out of DOL's line in the last MOVE_DAYS, with each case's filing day. */
  moves: SeasonalMoveRow[];
  /** The first instant of the moves' window, epoch ms. */
  movesFrom: number;
  /** The first filing day the filed rows hold ("YYYY-MM-DD"). */
  since: string;
  /** When our check's newest pass over these forms finished, epoch ms (data_freshness 'seasonal-status'); null when unknown. */
  asOf: number | null;
  /** The clock the reads were taken at, epoch ms: what the board says "today" against. */
  now: number;
}

/**
 * The first filing day the board reads: October 1 of the fiscal year before last, so the newest whole fiscal year can
 * be set against the one before it, and each month and quarter against a year earlier.
 */
export function filedSince(now: number): string {
  const d = new Date(now);
  // The federal fiscal year starts October 1; its number is the calendar year it ends in.
  const fy = d.getUTCMonth() >= 9 ? d.getUTCFullYear() + 1 : d.getUTCFullYear();
  return `${fy - 3}-10-01`;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const formDays = (r: { d: string; p: string; n: number }[]): FormDayRow[] =>
  r.filter((x) => typeof x.d === "string" && DAY.test(x.d)).map((x) => ({ d: x.d, code: String(x.p ?? ""), n: Number(x.n) || 0 }));

/** Filings each day from `since`, by form code: the filing-day index, without opening a row. */
async function filedFrom(since: string, now: number): Promise<FormDayRow[]> {
  return formDays(
    await filedSinceRows<{ d: string; p: string; n: number }>(
      "SELECT filing_date AS d, substr(case_number, 1, 5) AS p, COUNT(*) AS n FROM seasonal_case_status",
      "GROUP BY filing_date, p",
      since,
      now,
    ),
  );
}

/** The moves into a decision since an instant: the status-and-time index, one range per status, each case joined by its
 *  key for the filing day. */
async function seasonalMovesSince(since: number): Promise<SeasonalMoveRow[]> {
  const statuses = DECISION_STATUSES.map((s) => `'${s}'`).join(", ");
  const moves = await rows<{ t: number; p: string; f: string | null; s: string; d: string | null; n: number }>(
    `SELECT e.changed_at AS t, substr(e.case_number, 1, 5) AS p, e.from_status AS f, e.to_status AS s, st.filing_date AS d,
            COUNT(*) AS n FROM seasonal_case_events e JOIN seasonal_case_status st ON st.case_number = e.case_number
      WHERE e.to_status IN (${statuses}) AND e.changed_at >= ?
      GROUP BY t, p, f, s, d`,
    [since],
  );
  return moves.map((r) => ({
    t: Number(r.t),
    code: String(r.p ?? ""),
    from: r.f === null || r.f === undefined ? null : String(r.f),
    to: String(r.s ?? ""),
    filed: typeof r.d === "string" && DAY.test(r.d) ? r.d : null,
    n: Number(r.n) || 0,
  }));
}

export const getSeasonalBoardReads = cache(async (now: number = Date.now()): Promise<SeasonalBoardReads> => {
  const since = filedSince(now);
  const movesFrom = easternDaysBack(now, MOVE_DAYS);
  const [filed, inProcess, moves, freshness] = await Promise.all([
    filedFrom(since, now),
    rows<{ d: string; p: string; n: number }>(
      "SELECT filing_date AS d, substr(case_number, 1, 5) AS p, COUNT(*) AS n FROM seasonal_case_status " +
        "WHERE is_final = 0 GROUP BY filing_date, p",
    ),
    seasonalMovesSince(movesFrom),
    getFreshness(),
  ]);
  // libSQL hands integers back as strings: one Number() for both.
  const fetched = Number(freshness["seasonal-status"]?.fetchedAt);
  return {
    filed,
    inProcess: formDays(inProcess),
    moves,
    movesFrom,
    since,
    asOf: Number.isFinite(fetched) && fetched > 0 ? fetched : null,
    now,
  };
});

/** The first filing month the H-2A shortfall can start in: DOL changed how it numbers the applications that month. */
const SHORT_SEARCH_FROM = "2026-10-01";

/**
 * What the newest day's reading needs of the board's reads, for a page that shows only that day: the moves of the
 * NEWEST_DAYS before the check's newest pass, and the filings since the H-2A shortfall could have begun
 * (h2aShortFrom). The whole board's reads held a database reader for 20 seconds while the disk was busy (Dec 24 2026).
 */
export const getSeasonalNewestReads = cache(
  async (now: number = Date.now()): Promise<Pick<SeasonalBoardReads, "filed" | "moves" | "asOf" | "now">> => {
    const fetched = Number((await getFreshness())["seasonal-status"]?.fetchedAt);
    const asOf = Number.isFinite(fetched) && fetched > 0 ? fetched : null;
    if (asOf === null) return { filed: [], moves: [], asOf, now };
    const since = filedSince(now) > SHORT_SEARCH_FROM ? filedSince(now) : SHORT_SEARCH_FROM;
    const [filed, moves] = await Promise.all([
      filedFrom(since, now),
      seasonalMovesSince(easternDaysBack(Math.min(asOf, now), NEWEST_DAYS)),
    ]);
    return { filed, moves, asOf, now };
  },
);

/**
 * The seasonal step's whole record of decisions: every move out of DOL's line since our check began (Oct 2 2026),
 * grouped by the hour it was seen, as the board's rows. The page dates each by the board's own rule (seasonalDayOf,
 * which turns on an Eastern hour; an Eastern hour is a UTC hour), so the step's pick reaches every month the check
 * holds, where the board's own read stops at MOVE_DAYS. Two months were 1,627 rows, 0.04 s (Dec 2 2026). Null with no
 * moves; a failed read throws, as the board's does.
 */
export const getSeasonalDecisionHours = cache(
  async (): Promise<{ moves: SeasonalMoveRow[]; from: number } | null> => {
    const statuses = DECISION_STATUSES.map((s) => `'${s}'`).join(", ");
    const got = await rows<{ h: number | string; p: string; f: string | null; s: string; n: number | string }>(
      `SELECT changed_at / 3600000 AS h, substr(case_number, 1, 5) AS p, from_status AS f, to_status AS s, COUNT(*) AS n
         FROM seasonal_case_events WHERE to_status IN (${statuses}) GROUP BY h, p, f, s`,
    );
    if (!got.length) return null;
    // libSQL hands integers back as strings: one Number() for both.
    const moves = got.map((r) => ({
      t: Number(r.h) * 3_600_000,
      code: String(r.p ?? ""),
      from: r.f === null || r.f === undefined ? null : String(r.f),
      to: String(r.s ?? ""),
      filed: null,
      n: Number(r.n) || 0,
    }));
    return { moves, from: Math.min(...moves.map((m) => m.t)) };
  },
);

/** Seasonal filings still waiting, by form code ("H-300") and filing month, newest month first. A failed read throws. */
export const getSeasonalWaiting = cache(async (): Promise<{ code: string; month: string; pending: number }[]> => {
  const r = await rows<{ p: string; m: string | null; n: number }>(
    "SELECT substr(case_number, 1, 5) AS p, substr(filing_date, 1, 7) AS m, COUNT(*) AS n FROM seasonal_case_status " +
      "WHERE is_final = 0 GROUP BY p, m ORDER BY m DESC",
  );
  return r.filter((x) => x.m).map((x) => ({ code: String(x.p), month: String(x.m), pending: Number(x.n) || 0 }));
});
