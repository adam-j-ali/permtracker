import "server-only";

/**
 * The whole visa bulletin board, not one cell of it.
 *
 * The priority-date page reads the archive one category, one country and one
 * chart at a time, which is the right shape for "where does MY date sit" and
 * the wrong shape for the question underneath it: which queues are actually
 * moving. There are three categories times five countries times two charts in
 * the archive, and until now nothing could see more than one of the thirty at
 * once.
 *
 * The measurement this makes possible is the pace ratio, and it is the one
 * number in the archive nobody else publishes: a cutoff that advances thirty
 * days per calendar month is holding station, and a queue is only shortening
 * above that. Measured across the archived run, EB-3 India advanced 610 days
 * while 35 months of calendar went past, so anyone waiting in it lost about
 * fifteen months of ground during a period when the line was moving forward
 * the whole time. EB-1 India advanced 2,113 days over the same window.
 *
 * It is arithmetic over a closed window, not a forecast. Nothing here says
 * when a date becomes current, and the ratio is withheld outright for a
 * category that is shut, because a pace computed up to the moment a queue
 * stopped reads as a promise it cannot keep.
 */

import { rows } from "./client";
import { unstable_cache } from "next/cache";

import { getFamilyBulletinSeries, getVisaBulletins } from "./publicData";
import { paceByLine, parseCutoff, type BulletinMonth, type CountryKey, type ChartKind, type Cutoff } from "@/lib/perm";
import type { FamilyLinePace } from "@/lib/familyReach";
import { getFamilyBulletinCheck } from "./bulletinCheck";
import { DAYS_PER_MONTH, daysBetween } from "@/lib/time";
import { shiftMonth } from "@convex/lib/months";

export const BOARD_COUNTRIES: readonly CountryKey[] = [
  "worldwide",
  "china",
  "india",
  "mexico",
  "philippines",
];

export interface BoardCell {
  category: string;
  country: CountryKey;
  /** The cell in the newest bulletin held here. */
  latest: Cutoff;
  /** The newest bulletin month that published this cell, `YYYY-MM`. */
  latestMonth: string;
  /** Days between the first and last real cutoff DATE since BOARD_MEASURED_FROM. */
  movedDays: number | null;
  /** Whole months between those two bulletins. */
  spanMonths: number | null;
  /**
   * Cutoff days gained per calendar month.
   *
   * 1.0 is holding station: the cutoff advances one month per month and the
   * wait ahead of a fixed priority date neither grows nor shrinks. Below 1.0
   * the queue is lengthening even though the number on the page goes up.
   *
   * Null when there are fewer than two dated bulletins, and null when the
   * category is currently unavailable: a pace measured up to the month a
   * queue shut is a fact about a queue that no longer exists.
   */
  pace: number | null;
  /** Bulletin months since BOARD_MEASURED_FROM where the cutoff went backwards, or the category shut. */
  retrogressions: string[];
  /** Every state the cell took across the window, oldest first. */
  states: Array<{ month: string; cutoff: Cutoff }>;
}

export interface BulletinBoard {
  /** Oldest and newest bulletin months in the archive, `YYYY-MM`. */
  firstMonth: string;
  /** The first bulletin month the paces and backward steps are measured from, `YYYY-MM`. */
  measuredFrom: string;
  lastMonth: string;
  bulletinCount: number;
  /** Categories the archive actually publishes, in bulletin order. */
  categories: string[];
  finalAction: BoardCell[];
  datesForFiling: BoardCell[];
}

/**
 * The categories the archive holds, read from the data rather than declared.
 *
 * The visa bulletin publishes more employment-based rows than this ingest
 * captures (EB-4, EB-5 and the EB-3 other-workers line among them). Listing
 * them from memory in a selector offers a reader an answer the archive cannot
 * give, and the failure is silent: every panel simply stops rendering. Taking
 * the list from the bulletins themselves means the selector can only ever
 * offer what can be answered, and it picks up new rows the day an ingest
 * starts writing them.
 */
export function categoriesIn(bulletins: readonly BulletinMonth[]): string[] {
  const seen = new Set<string>();
  for (const b of bulletins) {
    for (const key of Object.keys(b.finalAction ?? {})) seen.add(key);
    for (const key of Object.keys(b.datesForFiling ?? {})) seen.add(key);
  }
  // Bulletin order, not alphabetical: EB-1 through EB-5 then the other-worker
  // lines, which is how the State Department prints them and how a reader
  // looking for their own row will scan.
  const ORDER = ["EB1", "EB2", "EB3", "EW3", "EB4", "CRW", "EB5", "EB5R", "EB5HU", "EB5I"];
  return [...seen].sort((a, z) => {
    const ia = ORDER.indexOf(a);
    const iz = ORDER.indexOf(z);
    if (ia === -1 && iz === -1) return a.localeCompare(z);
    if (ia === -1) return 1;
    if (iz === -1) return -1;
    return ia - iz;
  });
}

/**
 * Where a cell's pace, move and backward steps are measured from.
 *
 * The archive reaches back to 2005 since Oct 2 2026, with gaps where State's
 * older pages don't parse. Those months are history (each cell's `states`, the
 * month pages, the open data), but the figures the estimates divide by stay on
 * the window they have always used: one unbroken run, in the current layout,
 * so adding old bulletins never quietly moved a published estimate.
 */
export const BOARD_MEASURED_FROM = "2014-10";

function monthsBetween(from: string, to: string): number {
  return (
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    (Number(to.slice(5, 7)) - Number(from.slice(5, 7)))
  );
}

function cellFor(
  bulletins: readonly BulletinMonth[],
  chart: ChartKind,
  category: string,
  country: CountryKey,
): BoardCell | null {
  const states: Array<{ month: string; cutoff: Cutoff }> = [];
  for (const b of bulletins) {
    const cutoff = parseCutoff(b[chart]?.[category]?.[country]);
    if (cutoff) states.push({ month: b.bulletinMonth, cutoff });
  }
  const newest = states[states.length - 1];
  if (!newest) return null;
  const measured = states.filter((s) => s.month >= BOARD_MEASURED_FROM);

  const dated = measured.filter(
    (s): s is { month: string; cutoff: { kind: "date"; iso: string } } =>
      s.cutoff.kind === "date",
  );
  const first = dated[0];
  const last = dated[dated.length - 1];

  let movedDays: number | null = null;
  let spanMonths: number | null = null;
  if (first && last && first !== last) {
    movedDays = daysBetween(first.cutoff.iso, last.cutoff.iso);
    spanMonths = monthsBetween(first.month, last.month);
  }

  const retrogressions: string[] = [];
  for (let i = 1; i < measured.length; i += 1) {
    const prev = measured[i - 1]!.cutoff;
    const curr = measured[i]!.cutoff;
    if (curr.kind === "unavailable" && prev.kind !== "unavailable") {
      retrogressions.push(measured[i]!.month);
    } else if (prev.kind === "date" && curr.kind === "date" && curr.iso < prev.iso) {
      retrogressions.push(measured[i]!.month);
    }
  }

  // Withheld for a shut category on purpose. See the field note on `pace`.
  const pace =
    newest.cutoff.kind === "unavailable" ||
    movedDays === null ||
    spanMonths === null ||
    spanMonths <= 0
      ? null
      : movedDays / (spanMonths * DAYS_PER_MONTH);

  return {
    category,
    country,
    latest: newest.cutoff,
    latestMonth: newest.month,
    movedDays,
    spanMonths,
    pace,
    retrogressions,
    states,
  };
}

/**
 * How far a line's cutoff moved over the 12 months to the newest bulletin, in days: that bulletin's date against the
 * one of the same month a year earlier. Null when either isn't a date (current or unavailable) or wasn't printed. What
 * happened, never what comes next.
 */
export function pastYearMove(cell: Pick<BoardCell, "latest" | "latestMonth" | "states">, lastMonth: string): number | null {
  const then = cell.states.find((s) => s.month === shiftMonth(lastMonth, -12))?.cutoff;
  if (cell.latestMonth !== lastMonth || cell.latest.kind !== "date" || then?.kind !== "date") return null;
  return daysBetween(then.iso, cell.latest.iso);
}

/**
 * Summarise every category and country in the archive, for both charts.
 *
 * Pure, so the arithmetic can be tested against fixtures without a database.
 */
export function summariseBulletins(bulletins: readonly BulletinMonth[]): BulletinBoard | null {
  const sorted = [...bulletins].sort((a, z) =>
    a.bulletinMonth.localeCompare(z.bulletinMonth),
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return null;

  const categories = categoriesIn(sorted);
  const build = (chart: ChartKind): BoardCell[] => {
    const out: BoardCell[] = [];
    for (const category of categories) {
      for (const country of BOARD_COUNTRIES) {
        const cell = cellFor(sorted, chart, category, country);
        if (cell) out.push(cell);
      }
    }
    return out;
  };

  return {
    firstMonth: first.bulletinMonth,
    measuredFrom: BOARD_MEASURED_FROM,
    lastMonth: last.bulletinMonth,
    bulletinCount: sorted.length,
    categories,
    finalAction: build("finalAction"),
    datesForFiling: build("datesForFiling"),
  };
}

/**
 * A cell as the browser gets it: every figure the board draws, without the month-by-month history it never draws.
 * `states?: never` makes handing the board a whole cell a type error.
 */
export type BoardCellSummary = Omit<BoardCell, "states"> & { states?: never };

export interface BulletinBoardSummary extends Omit<BulletinBoard, "finalAction" | "datesForFiling"> {
  finalAction: BoardCellSummary[];
  datesForFiling: BoardCellSummary[];
}

/**
 * The board for a client component. Each cell's `states` holds every bulletin since 2005, and across both charts
 * that was 0.76 MB of the priority date page's 1.61 MB (Nov 23 2026; that page is now part of /tools/i485-queue-position) for a drawing that reads none of it.
 */
export function boardSummary(board: BulletinBoard): BulletinBoardSummary {
  const slim = (cells: readonly BoardCell[]): BoardCellSummary[] =>
    cells.map(({ states: _history, ...figures }) => {
      void _history;
      return figures;
    });
  return { ...board, finalAction: slim(board.finalAction), datesForFiling: slim(board.datesForFiling) };
}

/**
 * The newest bulletin the archive holds: its month and its employment final action chart. Null when the archive is
 * empty. A failed read throws (getVisaBulletins), so a page or picture keeps its last good render.
 */
export async function getNewestBulletin(): Promise<{ month: string; finalAction: Record<string, Record<string, string>> } | null> {
  const [newest] = await rows<{ bulletin_month: string; final_action: string | null }>(
    "SELECT bulletin_month, final_action FROM visa_bulletins ORDER BY bulletin_month DESC LIMIT 1",
  );
  if (!newest) return null;
  const finalAction = newest.final_action ? (JSON.parse(newest.final_action) as Record<string, Record<string, string>>) : {};
  return { month: String(newest.bulletin_month), finalAction };
}

/**
 * The family charts' pace for every line, by the board's own measure (the movement /visa-bulletin/family prints), for
 * the place-in-line card on a family road. Null when the archive holds no family chart. A failed read throws, and a
 * throw is never cached.
 *
 * Kept a day in Next's data cache (no cached read holds less, isr-window-caps.test.ts): the signed-in dashboard asks on
 * every visit, the read parses every family chart the archive holds, and the bulletin changes once a month.
 */
export const getFamilyLinePace = unstable_cache(
  async (): Promise<FamilyLinePace | null> => {
    const [board, check] = await Promise.all([getFamilyBoard(), getFamilyBulletinCheck()]);
    if (!board) return null;
    return { month: board.lastMonth, pace: paceByLine(board.finalAction, (c) => `${c.category}|${c.country}`), check };
  },
  ["family-line-pace-tested"],
  { revalidate: 86400 },
);

/** The board, read from the archive. Null when the archive is empty. */
export async function getBulletinBoard(): Promise<BulletinBoard | null> {
  const raw = await getVisaBulletins();
  return summariseBulletins(
    raw.map((b) => ({
      bulletinMonth: b.bulletinMonth,
      finalAction: (b.finalAction ?? {}) as BulletinMonth["finalAction"],
      datesForFiling: (b.datesForFiling ?? {}) as BulletinMonth["datesForFiling"],
    })),
  );
}

/** The family charts' board (F1 to F4), by the same measure. Null when the archive holds none. A failed read throws. */
export async function getFamilyBoard(): Promise<BulletinBoard | null> {
  return summariseBulletins(await getFamilyBulletinSeries());
}
