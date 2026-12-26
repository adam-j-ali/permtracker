import "server-only";

import { cache } from "react";

import { getFreshness } from "@/lib/db/publicData";
import { lcaDayOf, lcaDays, type LcaMoveRow, type LcaWaitRow } from "@/lib/lcaBoard";
import { MS_PER_DAY, MS_PER_HOUR, easternDay, easternDaysBack } from "@/lib/time";

import { rows } from "./client";
import { filedSinceRows } from "./heldRows";

/**
 * The H-1B LCA board's reads (/lca-cases), from our check of DOL's case-status service on the main database: each
 * filing day's LCAs and those still in process, the moves out of the line by the instant our check saw them, the filing
 * days behind each day's certifications, and when the check last read DOL. The rules over them are src/lib/lcaBoard.ts.
 *
 * MEASURED on production, one statement at a time through the tunnel (Dec 2 2026, each about a quarter second with a
 * 0.24 s round trip in it): every statement is an index search, none touches `lca_cases` (DOL's files, the LCA
 * database). The filing days from Jan 2026 walk about 520,000 entries of the filing-day index without opening a row;
 * the LCAs in process, about 6,500 of the finished-and-filed index; the moves, the status-and-time index for three
 * statuses over the window (about 30,000 rows a month, so the window is held to DECIDED_MONTHS); the waits, five weeks
 * of certifications against the filing-day index (lcaWaitsSince). Counting DOL's files by decision month instead read one month in
 * 0.16 s and a quarter in 0.45 s, past a second for the two years the bars show, so the decided bars read our check.
 *
 * A failed read throws: the board keeps its last good render rather than drawing a quiet day.
 */

/** Months of moves the decided bars read: a year back from the newest whole month, so it can be set against a year earlier. */
export const DECIDED_MONTHS = 13;
/** Whole Eastern days of certifications the wait reads before today: the four weeks the day charts show, and a week's room. */
export const WAIT_DAYS = 35;
/** Whole Eastern days of moves the newest finished day is found in: past the longest run of weekend and holidays, with room. */
export const NEWEST_DAYS = 10;

export interface LcaBoardReads {
  /** LCAs filed each day from `from`, `[day, count]`, oldest first. */
  filedByDay: [string, number][];
  /** LCAs still in process, by filing day. */
  inProcessByDay: [string, number][];
  /** Moves out of IN PROCESS since the decided bars' window opens. */
  moves: LcaMoveRow[];
  /** The filing days behind each certification of the last WAIT_DAYS. */
  waits: LcaWaitRow[];
  /** When our check's newest pass over the LCAs finished, epoch ms (data_freshness 'lca-status'); null when unknown. */
  asOf: number | null;
  /** The clock the reads were taken at, epoch ms: what the board says "today" against. */
  now: number;
}

/** The first instant of the decided bars' window: the first of the month DECIDED_MONTHS before `now`'s, a day early. */
export function decidedSince(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - DECIDED_MONTHS, 1) - MS_PER_DAY;
}

const pairs = (r: { d: string; n: number }[]): [string, number][] =>
  r.filter((x) => typeof x.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.d)).map((x) => [x.d, Number(x.n) || 0]);

/** The moves out of IN PROCESS since an instant. The status-and-time index, one range per status: on the time index
 *  alone the planner chose to scan it whole. */
async function lcaMovesSince(since: number): Promise<LcaMoveRow[]> {
  const moves = await rows<{ t: number; s: string; n: number }>(
    `SELECT e.changed_at AS t, e.to_status AS s, COUNT(*) AS n FROM lca_case_events e
      WHERE e.to_status IN ('CERTIFIED', 'DENIED', 'WITHDRAWN') AND e.changed_at >= ? AND e.from_status = 'IN PROCESS'
      GROUP BY e.changed_at, e.to_status`,
    [since],
  );
  return moves.map((r) => ({ t: Number(r.t), to: String(r.s ?? ""), n: Number(r.n) || 0 }));
}

/** How far before the window the filing days are read ahead: an LCA is decided about a week after it's filed. */
const FILED_AHEAD_DAYS = 30;

/**
 * The filing days behind each certification since an instant. The filing days are read once from the filing-day index,
 * which holds the case number, and matched there: opening each certified case for its filing day read about 39,000 rows,
 * and held a database reader for 20 seconds while the disk was busy (Dec 24 2026). A case filed before that range is
 * opened by its key, so the counts are the same.
 */
async function lcaWaitsSince(since: number): Promise<{ t: number; f: string; n: number }[]> {
  return rows<{ t: number; f: string; n: number }>(
    `WITH filed AS MATERIALIZED (
       SELECT case_number, filing_date FROM lca_case_status INDEXED BY lca_case_status_filed WHERE filing_date >= ?),
     waits AS (
       SELECT e.changed_at AS t,
              COALESCE(filed.filing_date, (SELECT s.filing_date FROM lca_case_status s WHERE s.case_number = e.case_number)) AS f
         FROM lca_case_events e LEFT JOIN filed ON filed.case_number = e.case_number
        WHERE e.to_status = 'CERTIFIED' AND e.changed_at >= ? AND e.from_status = 'IN PROCESS')
     SELECT t, f, COUNT(*) AS n FROM waits WHERE f IS NOT NULL GROUP BY t, f`,
    [easternDay(since - FILED_AHEAD_DAYS * MS_PER_DAY), since],
  );
}

/** `from` is the first filing day the record holds whole ("YYYY-MM-DD"), or null to skip the filing days. */
export const getLcaBoardReads = cache(async (from: string | null, now: number = Date.now()): Promise<LcaBoardReads> => {
  const [filed, inProcess, moves, waits, freshness] = await Promise.all([
    from
      ? filedSinceRows<{ d: string; n: number }>(
          "SELECT filing_date AS d, COUNT(*) AS n FROM lca_case_status",
          "GROUP BY filing_date ORDER BY filing_date",
          from,
          now,
        )
      : Promise.resolve([]),
    rows<{ d: string; n: number }>(
      "SELECT filing_date AS d, COUNT(*) AS n FROM lca_case_status WHERE is_final = 0 GROUP BY filing_date ORDER BY filing_date",
    ),
    lcaMovesSince(decidedSince(now)),
    lcaWaitsSince(easternDaysBack(now, WAIT_DAYS)),
    getFreshness(),
  ]);
  // libSQL hands integers back as strings: one Number() for both.
  const fetched = Number(freshness["lca-status"]?.fetchedAt);
  return {
    filedByDay: pairs(filed),
    inProcessByDay: pairs(inProcess),
    moves,
    waits: waits.map((r) => ({ t: Number(r.t), f: String(r.f ?? ""), n: Number(r.n) || 0 })),
    asOf: Number.isFinite(fetched) && fetched > 0 ? fetched : null,
    now,
  };
});

/**
 * What the newest finished day needs of the board's reads, for a page that shows only that day: the moves of the last
 * NEWEST_DAYS and when the check last read DOL. The whole board's reads held both database readers for 20 seconds
 * while the disk was busy (Dec 24 2026), and every page behind them failed.
 */
export const getLcaNewestReads = cache(
  async (now: number = Date.now()): Promise<Pick<LcaBoardReads, "moves" | "asOf" | "now">> => {
    const [moves, freshness] = await Promise.all([lcaMovesSince(easternDaysBack(now, NEWEST_DAYS)), getFreshness()]);
    const fetched = Number(freshness["lca-status"]?.fetchedAt);
    return { moves, asOf: Number.isFinite(fetched) && fetched > 0 ? fetched : null, now };
  },
);

/** DOL's files' decided LCAs by month: certified, denied and withdrawn, through the files' newest decision. */
export interface LcaDecidedMonths {
  through: string | null;
  months: [string, number, number, number][];
}

/**
 * perm_docs['lca_decided_months'] (scripts/build_lca_decided_months.py, after each LCA load): the LCA step page's pick
 * reads it for the months before our check's own days. A malformed row is left out; a failed read throws.
 */
export const getLcaDecidedMonths = cache(async (): Promise<LcaDecidedMonths | null> => {
  const got = await rows<{ json: string }>("SELECT json FROM perm_docs WHERE key = 'lca_decided_months'");
  return parseLcaDecidedMonths(got[0]?.json ?? null);
});

export function parseLcaDecidedMonths(json: string | null): LcaDecidedMonths | null {
  if (!json) return null;
  let raw: { through?: unknown; months?: unknown };
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(raw.months)) return null;
  const months: [string, number, number, number][] = [];
  for (const r of raw.months as unknown[]) {
    if (!Array.isArray(r) || typeof r[0] !== "string" || !/^\d{4}-\d{2}$/.test(r[0])) continue;
    const [c, d, w] = [Number(r[1]), Number(r[2]), Number(r[3])];
    if ([c, d, w].every((n) => Number.isFinite(n) && n >= 0)) months.push([r[0], c, d, w]);
  }
  const through = typeof raw.through === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.through) ? raw.through : null;
  return months.length ? { through, months } : null;
}

/** One day's LCA decisions as the board dates them, and whether our check's morning pass has read that day yet. */
export interface LcaDayReading {
  day: string;
  certified: number;
  denied: number;
  withdrawn: number;
  /** The morning pass has run on this day (data_freshness 'lca-status'), so a zero is a day with none. */
  read: boolean;
}

/**
 * One Eastern day's LCA decisions by the board's own rule (`lcaDayOf`: the day our check saw the move; DOL issues the
 * day's certifications in one batch before the morning pass), for the bot's day message. Read over a window around the
 * day and dated by that rule in code, so the bot and the board can never date one batch two ways.
 */
export const getLcaDayReading = cache(async (day: string): Promise<LcaDayReading> => {
  const noon = Date.parse(`${day}T12:00:00Z`);
  const [moves, freshness] = await Promise.all([
    rows<{ t: number; s: string; n: number }>(
      `SELECT e.changed_at AS t, e.to_status AS s, COUNT(*) AS n FROM lca_case_events e
        WHERE e.to_status IN ('CERTIFIED', 'DENIED', 'WITHDRAWN') AND e.changed_at >= ? AND e.changed_at < ? AND e.from_status = 'IN PROCESS'
        GROUP BY e.changed_at, e.to_status`,
      [noon - 20 * MS_PER_HOUR, noon + 20 * MS_PER_HOUR],
    ),
    getFreshness(),
  ]);
  const got = lcaDays(
    moves.map((r) => ({ t: Number(r.t), to: String(r.s ?? ""), n: Number(r.n) || 0 })),
    day,
  ).find((d) => d.date === day);
  const fetched = Number(freshness["lca-status"]?.fetchedAt);
  return {
    day,
    certified: got?.certified ?? 0,
    denied: got?.denied ?? 0,
    withdrawn: got?.withdrawn ?? 0,
    read: Number.isFinite(fetched) && fetched > 0 && lcaDayOf(fetched) >= day,
  };
});
