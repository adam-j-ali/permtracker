/**
 * What a step page shows (U1, Dec 2026): the period a reader picked and what it's set beside, read from the page's
 * address and written back to it, so a copied link opens the same view.
 *
 * OWNS: the address keys (`pick`, `at`, `vs`, `other`), reading them with every edge a link can carry (a day that
 * doesn't exist, a range picked backwards, a period before the record or after today), the view a bare address opens
 * on, and which period a comparison reads. Periods themselves are the shared ones (src/lib/search/periods.ts), and a
 * DOL working day is the decisions' own rule (src/lib/decisionPeriods.ts `isWorkday`).
 *
 *   pick   day, week, month, quarter, year, fy or range; month when left out
 *   at     a day, a month ("2026-11"), a year ("2026"), a fiscal year ("FY2026"), or a range ("2026-11-02..2026-11-20")
 *   vs     before (the default), year, other or off
 *   other  the period set beside the pick when vs is other, written the same way as at
 *
 * Plain module, so the unit project tests it and the client picker imports it.
 */

import { isWorkday, worksOn, type WorkdayRule } from "@/lib/decisionPeriods";
import { periodLabel, periodOf, sameTimeLastYear, shiftPeriod, type Period } from "@/lib/search/periods";
import { dayFromNumber, dayNumber } from "@/lib/time";
import { shortDate } from "@convex/lib/months";

export const PICK_GRAINS = ["day", "week", "month", "quarter", "year", "fy", "range"] as const;
export type PickGrain = (typeof PICK_GRAINS)[number];

export const PICK_GRAIN_LABEL: Record<PickGrain, string> = {
  day: "Day",
  week: "Week",
  month: "Month",
  quarter: "Quarter",
  year: "Year",
  fy: "Fiscal year",
  range: "Range",
};

export const VS_KINDS = ["before", "year", "other", "off"] as const;
export type Vs = (typeof VS_KINDS)[number];

export const VS_LABEL: Record<Vs, string> = { before: "Previous", year: "A year before", other: "Pick another", off: "Off" };

/** The address keys a step page owns; nothing else on the page may use them. */
export const PICK_KEYS = ["pick", "at", "vs", "other"] as const;

/**
 * The period a section elsewhere on a step page follows: the reader's own, and null while the address picks none, so
 * each section opens on its usual days.
 */
export function followedPick(params: URLSearchParams, b: PickBounds): Period | null {
  return params.has("pick") || params.has("at") ? readPick(params, b).period : null;
}

/** What the address is read against: the Eastern day today, the record's first day and its last whole day. */
export interface PickBounds {
  today: string;
  first: string;
  /** The last whole day on record; null when nothing is counted yet. */
  last: string | null;
}

export interface Pick {
  grain: PickGrain;
  period: Period;
  vs: Vs;
  /** The period picked to set beside it; null until one is picked. */
  other: Period | null;
  /** What was changed from the address, in words: a range turned around, a period brought inside the record. */
  notes: string[];
}

/** A month the page opens on needs this many working days counted, or it opens on the month before. */
export const DEFAULT_MONTH_WORKDAYS = 10;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const YEAR_RE = /^\d{4}$/;
const FY_RE = /^fy\s?(\d{4})$/i;

const addDays = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const isRealDay = (day: string) => DAY_RE.test(day) && Number.isFinite(dayNumber(day)) && dayFromNumber(dayNumber(day)) === day;

/** A value naming a day: the day itself, a month's first day, a year's Jan 1, a fiscal year's Oct 1; null otherwise. */
function dayIn(value: string): string | null {
  const v = value.trim();
  if (DAY_RE.test(v)) return isRealDay(v) ? v : null;
  if (MONTH_RE.test(v)) return `${v}-01`;
  if (YEAR_RE.test(v)) return `${v}-01-01`;
  const fy = FY_RE.exec(v);
  return fy ? `${Number(fy[1]) - 1}-10-01` : null;
}

/** A value naming a last day: a month's or a year's last day where it names one, the day itself otherwise. */
function lastDayIn(value: string): string | null {
  const v = value.trim();
  if (MONTH_RE.test(v)) return periodOf(`${v}-01`, "month").end;
  if (YEAR_RE.test(v)) return `${v}-12-31`;
  const fy = FY_RE.exec(v);
  if (fy) return `${fy[1]}-09-30`;
  return dayIn(v);
}

/** A range "a..b" as written, or null; `turned` when it was written backwards. */
function rangeIn(value: string): { start: string; end: string; turned: boolean } | null {
  const [a, b, extra] = value.split("..");
  if (a === undefined || b === undefined || extra !== undefined) return null;
  const start = dayIn(a);
  const end = lastDayIn(b);
  if (!start || !end) return null;
  return start <= end ? { start, end, turned: false } : { start: dayIn(b)!, end: lastDayIn(a)!, turned: true };
}

const range = (start: string, end: string): Period => ({ grain: "range", start, end });

/** The period a value names at a grain, or null when it names none. */
function periodIn(grain: PickGrain, value: string): { period: Period; turned: boolean } | null {
  if (grain === "range") {
    const r = rangeIn(value);
    return r ? { period: range(r.start, r.end), turned: r.turned } : null;
  }
  const day = dayIn(value);
  return day ? { period: periodOf(day, grain), turned: false } : null;
}

/** `p` brought inside the record and today, with what changed said in `notes`. */
function inside(p: Period, b: PickBounds, notes: string[]): Period {
  const firstWords = shortDate(b.first) ?? b.first;
  if (p.grain === "range") {
    let { start, end } = p;
    if (start > b.today) {
      notes.push(`${periodLabel(p)} hasn't come yet, so this shows today.`);
      return range(b.today, b.today);
    }
    if (end < b.first) {
      notes.push(`Our record starts ${firstWords}, so this shows its first month.`);
      return range(b.first, periodOf(b.first, "month").end);
    }
    if (start < b.first) {
      notes.push(`Our record starts ${firstWords}, so the range starts there.`);
      start = b.first;
    }
    if (end > b.today) end = b.today;
    return range(start, end);
  }
  if (p.start > b.today) {
    const now = periodOf(b.today, p.grain);
    notes.push(`${periodLabel(p)} hasn't come yet, so this shows ${periodLabel(now)}.`);
    return now;
  }
  if (p.end < b.first) {
    const first = periodOf(b.first, p.grain);
    notes.push(`Our record starts ${firstWords}, so this shows ${periodLabel(first)}.`);
    return first;
  }
  return p;
}

/** Working days from `start` through `end`, both included. */
function workdaysIn(start: string, end: string): number {
  let n = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) if (isWorkday(d)) n += 1;
  return n;
}

/**
 * The view a bare address opens on: the month holding the last whole day, compared with the month before; while that
 * month holds fewer than DEFAULT_MONTH_WORKDAYS working days, the whole month before it, so the page opens on a month
 * with something in it.
 */
export function defaultPick(b: PickBounds): Pick {
  const known = defaults.get(b);
  if (known) return known;
  const pick = firstView(b);
  defaults.set(b, pick);
  return pick;
}

/** One answer per set of bounds: every bar's link asks for it, and counting working days reads DOL's holidays. */
const defaults = new WeakMap<PickBounds, Pick>();

function firstView(b: PickBounds): Pick {
  const last = b.last ?? b.today;
  let month = periodOf(last, "month");
  if (workdaysIn(month.start, last) < DEFAULT_MONTH_WORKDAYS) month = shiftPeriod(month, -1);
  if (month.end < b.first) month = periodOf(b.first, "month");
  return { grain: "month", period: month, vs: "before", other: null, notes: [] };
}

/** The pick an address names, every value read with its edges; anything unreadable falls back to the default. */
export function readPick(params: URLSearchParams, b: PickBounds): Pick {
  const fallback = defaultPick(b);
  const notes: string[] = [];
  const grainRaw = params.get("pick");
  const grain = (PICK_GRAINS as readonly string[]).includes(grainRaw ?? "") ? (grainRaw as PickGrain) : null;
  const at = params.get("at");
  let period = fallback.period;
  let picked: PickGrain = fallback.grain;
  if (grain || at) {
    const g = grain ?? "month";
    const read = at ? periodIn(g, at) : { period: periodOf(fallback.period.start, g === "range" ? "month" : g), turned: false };
    if (!read) {
      notes.push(`"${(at ?? "").slice(0, 40)}" couldn't be read as a ${PICK_GRAIN_LABEL[g].toLowerCase()}, so this shows ${periodLabel(fallback.period)}.`);
    } else {
      if (read.turned) notes.push(`The range was picked backwards, so it runs from ${shortDate(read.period.start)} to ${shortDate(read.period.end)}.`);
      period = g === "range" && read.period.grain !== "range" ? range(read.period.start, read.period.end) : read.period;
      picked = g;
      period = inside(period, b, notes);
    }
  }
  const vsRaw = params.get("vs");
  const vs = (VS_KINDS as readonly string[]).includes(vsRaw ?? "") ? (vsRaw as Vs) : "before";
  const otherRaw = vs === "other" ? params.get("other") : null;
  const otherRead = otherRaw ? periodIn(picked, otherRaw) : null;
  const other = otherRead ? inside(otherRead.period, b, []) : null;
  // A period set beside the pick that the record can't hold is moved inside it, and the page says so: the address
  // still names the one asked for.
  if (otherRead && other && (other.start !== otherRead.period.start || other.end !== otherRead.period.end)) {
    notes.push(`${periodLabel(otherRead.period)} is outside our record, so ${periodLabel(other)} is set beside it instead.`);
  }
  return { grain: picked, period, vs, other, notes };
}

/** A period at its grain, written the shortest way the address reads it back. */
export function writeAt(p: Period): string {
  switch (p.grain) {
    case "day":
    case "week":
      return p.start;
    case "month":
    case "quarter":
      return p.start.slice(0, 7);
    case "year":
      return p.start.slice(0, 4);
    case "fy":
      return `FY${p.end.slice(0, 4)}`;
    case "range":
      return `${p.start}..${p.end}`;
  }
}

const samePeriod = (a: Period | null, b: Period | null) => a?.grain === b?.grain && a?.start === b?.start && a?.end === b?.end;

/** The address patch for a pick: every key, null where the default stands (the patch removes it). */
export function writePick(p: Pick, b: PickBounds): Record<(typeof PICK_KEYS)[number], string | null> {
  const fallback = defaultPick(b);
  const isDefault = p.grain === fallback.grain && samePeriod(p.period, fallback.period);
  return {
    pick: isDefault ? null : p.grain,
    at: isDefault ? null : writeAt(p.period),
    vs: p.vs === "before" ? null : p.vs,
    other: p.vs === "other" && p.other ? writeAt(p.other) : null,
  };
}

/**
 * DOL's working day before `day`; it never runs past the longest closure on record. The day a comparison sets beside a
 * working day, so a record that counts today so far carries this day counted to the same time.
 */
export function workdayBefore(day: string, rule: WorkdayRule = true): string {
  let d = addDays(day, -1);
  for (let i = 0; i < 60 && !worksOn(d, rule); i++) d = addDays(d, -1);
  return d;
}

/**
 * The period a pick is set beside, or null with the comparison off. With `workdays` (a record of DOL's decisions), a
 * day's period before is DOL's working day before it, and a day and a week a year earlier are 364 days back, so the
 * weekdays line up (the decisions chart's rule, src/lib/decisionPeriods.ts). A record of filings counts every
 * calendar day. "Pick another" with nothing picked yet reads as the period before.
 */
export function againstOf(p: Pick, workdays: WorkdayRule): Period | null {
  if (p.vs === "off") return null;
  if (p.vs === "other" && p.other) return p.other;
  if (p.vs === "year") {
    if (workdays && (p.period.grain === "day" || p.period.grain === "week")) {
      const start = addDays(p.period.start, -364);
      return p.period.grain === "day" ? periodOf(start, "day") : periodOf(start, "week");
    }
    return sameTimeLastYear(p.period);
  }
  // A working day is set beside the working day before it; a weekend or a holiday beside the same day a week before.
  if (workdays && p.period.grain === "day") {
    return periodOf(worksOn(p.period.start, workdays) ? workdayBefore(p.period.start, workdays) : addDays(p.period.start, -7), "day");
  }
  return shiftPeriod(p.period, -1);
}

/** "Nov 2026, compared with Oct 2026", or the period alone with the comparison off. */
export function pickWords(p: Pick, workdays: WorkdayRule): string {
  const against = againstOf(p, workdays);
  return against ? `${periodLabel(p.period)}, compared with ${periodLabel(against)}` : periodLabel(p.period);
}

