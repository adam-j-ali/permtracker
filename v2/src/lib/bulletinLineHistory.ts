import { parseCutoff, type BulletinMonth, type CountryKey, type Cutoff } from "@/lib/perm";
import { daysBetween } from "@/lib/time";
import { monthIndex, shiftMonth } from "@convex/lib/months";

/**
 * One visa bulletin line (a category and a country), month by month, for a calculator that reads its history in the
 * browser. Sending the whole archive to every visitor would cost the page about 150 KB; one line is a few.
 *
 * Shared by the route that serves it and the calculator that reads it.
 */

export const LINE_COUNTRIES: readonly CountryKey[] = ["worldwide", "china", "india", "mexico", "philippines"];
export type LineChartSet = "employment" | "family";

export interface LineMonth {
  /** The bulletin's own month, YYYY-MM. */
  month: string;
  /** The Final Action cell as State printed it (`01JAN13`, `C`, `U`), or null where the bulletin has none. */
  finalAction: string | null;
  datesForFiling: string | null;
}

export interface BulletinLine {
  set: LineChartSet;
  category: string;
  country: CountryKey;
  months: LineMonth[];
}

/** The line's cells, oldest first; a month the archive holds with no cell for the line keeps its row, as null. */
export function lineOf(set: LineChartSet, category: string, country: CountryKey, series: readonly BulletinMonth[]): BulletinLine {
  const months = [...series]
    .sort((a, b) => a.bulletinMonth.localeCompare(b.bulletinMonth))
    .map((b) => ({
      month: b.bulletinMonth,
      finalAction: b.finalAction?.[category]?.[country] ?? null,
      datesForFiling: b.datesForFiling?.[category]?.[country] ?? null,
    }));
  return { set, category, country, months };
}

/** Back into the calculators' shape: one category and country per month. */
export function bulletinsOf(line: BulletinLine): BulletinMonth[] {
  return line.months.map((m) => ({
    bulletinMonth: m.month,
    finalAction: m.finalAction === null ? {} : { [line.category]: { [line.country]: m.finalAction } },
    datesForFiling: m.datesForFiling === null ? {} : { [line.category]: { [line.country]: m.datesForFiling } },
  }));
}

/**
 * One line's cells for every month from `from`, in order: "" where the archive has no bulletin or no cell, so a gap
 * stays a gap. `full` says it starts where the archive does.
 */
export interface LineCells {
  from: string;
  finalAction: string[];
  datesForFiling: string[];
  full: boolean;
}

/** The same cells as two short strings, for a page's props (a client part's props are page weight). */
export interface PackedLine {
  from: string;
  finalAction: string;
  datesForFiling: string;
}

/** A line's months laid out one a month, a month the archive skipped included; only the newest `last` when given. */
export function cellsOf(line: BulletinLine, last?: number): LineCells {
  const newest = line.months.at(-1)?.month;
  if (!newest) return { from: "", finalAction: [], datesForFiling: [], full: true };
  const oldest = line.months[0]!.month;
  const wanted = last === undefined ? oldest : shiftMonth(newest, 1 - last);
  const from = wanted > oldest ? wanted : oldest;
  const byMonth = new Map(line.months.map((m) => [m.month, m]));
  const finalAction: string[] = [];
  const datesForFiling: string[] = [];
  for (let month = from; month <= newest; month = shiftMonth(month, 1)) {
    finalAction.push(byMonth.get(month)?.finalAction ?? "");
    datesForFiling.push(byMonth.get(month)?.datesForFiling ?? "");
  }
  return { from, finalAction, datesForFiling, full: from === oldest };
}

export function packLine(cells: LineCells): PackedLine {
  return { from: cells.from, finalAction: cells.finalAction.join(","), datesForFiling: cells.datesForFiling.join(",") };
}

export function unpackLine(p: PackedLine): LineCells {
  return { from: p.from, finalAction: p.finalAction.split(","), datesForFiling: p.datesForFiling.split(","), full: false };
}

/** The cells for `months`, "" for a month outside the line. */
export function cellsFor(cells: LineCells, chart: "finalAction" | "datesForFiling", months: readonly string[]): string[] {
  const list = cells[chart];
  return months.map((m) => (m < cells.from ? "" : (list[monthIndex(m) - monthIndex(cells.from)] ?? "")));
}

/**
 * How far the cutoff moved between the period's two ends, in days; positive is forward. Null unless both ends print a
 * date: Current, Unavailable and a missing month are never turned into a number.
 */
export function periodMove(cells: readonly string[]): number | null {
  const first = parseCutoff(cells[0]);
  const last = parseCutoff(cells.at(-1));
  return first?.kind === "date" && last?.kind === "date" ? daysBetween(first.iso, last.iso) : null;
}

/**
 * The bulletins in the period that moved a line back, and those that shut it, each against the last one that printed
 * the line.
 */
export function timesBackOrShut(cells: readonly string[]): { back: number; shut: number } {
  let before: Cutoff | null = null;
  let back = 0;
  let shut = 0;
  for (const cell of cells) {
    const now = parseCutoff(cell);
    if (!now) continue;
    if (before) {
      if (now.kind === "unavailable") shut += before.kind === "unavailable" ? 0 : 1;
      else if (now.kind === "date" && (before.kind === "current" || (before.kind === "date" && now.iso < before.iso))) back += 1;
    }
    before = now;
  }
  return { back, shut };
}

/** A step: from the month at `start` to the month at `end` (exclusive) at one height. `iso` null is Current. */
export interface Step {
  start: number;
  end: number;
  iso: string | null;
}

/**
 * The drawing's runs: each cutoff holds until the next bulletin, so a run is level steps joined by upright ones, never
 * a slope. Unavailable and a missing month break it, and so does going to or from Current, which has its own line.
 */
export function stepRuns(cells: readonly string[]): Step[][] {
  const runs: Step[][] = [];
  let run: Step[] = [];
  const close = () => {
    if (run.length > 0) runs.push(run);
    run = [];
  };
  cells.forEach((cell, i) => {
    const c = parseCutoff(cell);
    if (!c || c.kind === "unavailable") return close();
    const iso = c.kind === "date" ? c.iso : null;
    const last = run.at(-1);
    if (last && (last.iso === null) !== (iso === null)) close();
    const held = run.at(-1);
    if (held && held.iso === iso) held.end = i + 1;
    else run.push({ start: i, end: i + 1, iso });
  });
  close();
  return runs;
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
