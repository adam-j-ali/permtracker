/**
 * A step page's answer to a pick (U1, Dec 2026): the picked period added up, set beside another, and drawn as bars.
 *
 * OWNS: which days a period counts (inside the record, cut at the last whole day, today so far apart), the rule for a
 * fair comparison, the bars a period is drawn as, and every figure in words. The rules, each one an edge case the
 * step pages' plan names (Dec 2 2026):
 *
 *   - A period still under way is counted through the last whole day and set beside the same number of days of the
 *     other period (src/lib/search/compare.ts's to-date rule); today so far is drawn hatched and said apart.
 *   - Today is set beside another day only counted to the same time of day, from the reading's own counts.
 *   - Two periods holding different numbers of DOL working days, or one with a hole in the record, are compared per
 *     working day (the decisions chart's yardstick, src/lib/decisionPeriods.ts); a side holding under half its working
 *     days isn't compared at all, and says why.
 *   - A change from fewer than SMALL_BASE says its count ("up 3, from 2"), never a percent that reads like a trend.
 *   - A day DOL didn't work, a day nobody counted and a day not published yet are each said in words, never a zero.
 *
 * Plain module, so the unit project tests it and the client picker imports it.
 */

import { change, type Change } from "@/lib/search/compare";
import { periodLabel, periodOf, periodsCovering, shiftPeriod, type Grain, type Period } from "@/lib/search/periods";
import { formatInt } from "@/lib/format";
import { clockLabel, dayFromNumber, dayNumber } from "@/lib/time";
import { MONTH_ABBR, shortDate, weekdayName } from "@convex/lib/months";

import { isWorkday } from "@/lib/decisionPeriods";
import { federalHolidayName } from "@/lib/perm";
import { inShutdownWindow } from "@/lib/permShutdown2025";

import { againstOf, type Pick } from "./pick";
import { dayState, tallySpan, type DayState, type StepSeries, type Tally } from "./record";

/** Below this many, a change is said as its count, never as a percent. */
export const SMALL_BASE = 20;

const addDays = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const minDay = (a: string, b: string) => (a < b ? a : b);
const maxDay = (a: string, b: string) => (a > b ? a : b);
const spanDays = (start: string, end: string) => dayNumber(end) - dayNumber(start) + 1;
const dayWords = (day: string) => `${weekdayName(day) ?? ""}, ${shortDate(day) ?? day}`.replace(/^, /, "");

/** Why a period has nothing counted, in a word the page says in a sentence (emptyWords). */
export type Empty = "before" | "not-published" | "by-month" | "off" | "missing" | "not-read";

export interface PeriodView {
  period: Period;
  /** The days added up: the period inside the record, through the last whole day. Null with none. */
  tally: Tally | null;
  /** The period runs past the last whole day: still being counted. */
  toDate: boolean;
  /** Today so far, when the period holds today and a reading has it; never inside the tally. */
  soFar: { values: number[]; asOf: number } | null;
  /** Why nothing is counted, when nothing is. */
  empty: Empty | null;
  /** A one-day period's state (a day DOL didn't work keeps what was counted, and says so). */
  day: DayState | null;
}

/** The period `p` added up from the record, on `today`. */
export function viewOf(s: StepSeries, p: Period, today: string): PeriodView {
  const soFar =
    s.soFar && s.soFar.day === today && p.start <= today && today <= p.end && (s.last === null || today > s.last)
      ? { values: s.soFar.values, asOf: s.soFar.asOf }
      : null;
  const day = p.start === p.end ? dayState(s, p.start, today) : null;
  const base = { period: p, tally: null, toDate: false, soFar, day };
  if (p.end < s.first) return { ...base, empty: "before" };
  const start = maxDay(p.start, s.first);
  if (s.last === null || start > s.last) {
    const holdsToday = p.start <= today && today <= p.end;
    return { ...base, toDate: true, empty: soFar ? null : holdsToday && day !== "not-published" ? "not-read" : "not-published" };
  }
  const end = minDay(p.end, s.last);
  const t = tallySpan(s, start, end);
  if ("refused" in t) return { ...base, empty: "by-month" };
  const toDate = p.end > s.last;
  if (day === "off") return { ...base, tally: t, toDate, empty: null };
  if (t.days === 0 && t.missing > 0) return { ...base, tally: t, toDate, empty: "missing" };
  return { ...base, tally: t, toDate, empty: null };
}

/**
 * A day outside DOL's working week, in a sentence: a weekend, a federal holiday by its name, or a day of the 2025
 * shutdown. Never "DOL didn't work" for a weekend: our check sees DOL certify cases most weekends (344 on Saturday,
 * Nov 14 2026), and what it decided then is counted and shown.
 */
export function offWords(day: string): string {
  const name = shortDate(day) ?? day;
  const holiday = federalHolidayName(day);
  if (inShutdownWindow(day)) return `${name} was during the October 2025 shutdown, when DOL's PERM work stopped.`;
  if (holiday) return `${name} was ${holiday}, a federal holiday.`;
  return `${name} was a ${weekdayName(day) ?? "weekend day"}, outside DOL's working week.`;
}

/** The empty reason in a sentence about `label`. */
export function emptyWords(e: Empty, label: string, s: StepSeries): string {
  switch (e) {
    case "before":
      return `${label} is before our record, which starts ${shortDate(s.first)}.`;
    case "not-published":
      return `${label} isn't published yet: our record runs to ${s.last ? shortDate(s.last) : "no day yet"}.`;
    case "by-month":
      return `Day by day, this page goes back to ${shortDate(s.dayFrom)}. Pick a month, a quarter or a year for anything older.`;
    case "off":
      return `${label} isn't a DOL working day.`;
    case "missing":
      return `Nobody counted ${label}: neither DOL's file nor our daily check holds it. It isn't a zero.`;
    case "not-read":
      return "Today's first count hasn't run yet.";
  }
}

export interface Side {
  /** The days counted, in words ("Nov 1 to 20, 2026"). */
  label: string;
  start: string;
  end: string;
  values: number[];
  workdays: number;
  days: number;
}

export interface MeasureChange {
  now: number;
  before: number;
  /** Per working day (or per day) when the two sides differ in length or hold a hole; the raw counts otherwise. */
  change: Change;
  rateNow: number | null;
  rateBefore: number | null;
}

export type Comparison =
  | {
      kind: "ok";
      against: Period;
      base: Side;
      other: Side;
      /** Compared per working day (per day, for a record of calendar days). */
      perUnit: boolean;
      /** Today so far against the other day counted to the same time. */
      sameHour: number | null;
      changes: MeasureChange[];
    }
  | { kind: "refused"; against: Period; reason: string };

const rangeLabel = (start: string, end: string, p: Period) =>
  start === p.start && end === p.end ? periodLabel(p) : periodLabel({ grain: start === end ? "day" : "range", start, end });

/**
 * The pick's period set beside the one its comparison names (pick.ts againstOf), or null with the comparison off.
 */
export function compareOf(s: StepSeries, pick: Pick, today: string, set?: Period | null): Comparison | null {
  const against = set === undefined ? againstOf(pick, s.workdays) : set;
  if (!against) return null;
  const view = viewOf(s, pick.period, today);
  const label = periodLabel(against);
  const refuse = (reason: string): Comparison => ({ kind: "refused", against, reason });

  // Today, so far: only against a day counted to the same time of day.
  if (!view.tally && view.soFar) {
    const at = s.soFar?.sameHour.find((d) => d.day === against.start && against.start === against.end);
    if (!at) {
      return refuse(
        `Today isn't over, and ${label} wasn't counted to the same time of day, so the two are set side by side once today ends.`,
      );
    }
    const asOf = view.soFar.asOf;
    const side = (start: string, values: number[]): Side => ({ label: dayWords(start), start, end: start, values, workdays: 1, days: 1 });
    return {
      kind: "ok",
      against,
      base: side(today, view.soFar.values),
      other: side(at.day, at.values),
      perUnit: false,
      sameHour: asOf,
      changes: view.soFar.values.map((now, i) => measure(now, at.values[i] ?? 0, null)),
    };
  }
  if (!view.tally) return refuse(emptyWords(view.empty ?? "not-published", periodLabel(pick.period), s));
  const base = view.tally;

  // A period under way is set beside the same days of the other: the same offset in, the same length.
  let start = against.start;
  let end = against.end;
  const cut = view.toDate && !(pick.vs === "other" && pick.period.grain === "range");
  if (cut || base.start > pick.period.start) {
    start = addDays(against.start, dayNumber(base.start) - dayNumber(pick.period.start));
    end = minDay(against.end, addDays(against.start, dayNumber(base.end) - dayNumber(pick.period.start)));
    // DOL's days: as many working days as the pick has run, so a month that began on a Tuesday isn't set beside one
    // that began on a Sunday.
    if (s.workdays && cut) end = workdaysOn(start, base.workdays + base.missing, against.end);
  }
  if (start < s.first) return refuse(`Our record starts ${shortDate(s.first)}, so ${label} can't be set beside it.`);
  if (s.last === null || start > s.last) return refuse(`${label} isn't counted yet.`);
  end = minDay(end, s.last);
  const t = tallySpan(s, start, end);
  if ("refused" in t) return refuse(emptyWords("by-month", label, s));

  const unit = s.workdays ? "working days" : "days";
  for (const [side, name] of [
    [base, periodLabel(pick.period)],
    [t, label],
  ] as const) {
    const all = (s.workdays ? side.workdays : side.days) + side.missing;
    if (side.missing > 0 && (s.workdays ? side.workdays : side.days) * 2 < all) {
      const held = all - side.missing;
      return refuse(
        held === 0
          ? `Our record holds none of the ${formatInt(all)} ${unit} in ${name}, so it isn't compared.`
          : `Our record holds only ${formatInt(held)} of the ${formatInt(all)} ${unit} in ${name}, so it isn't compared.`,
      );
    }
  }
  // Two days outside the working week (a Saturday and the Saturday before) are set beside each other by their counts;
  // one outside it is never set beside a working day.
  if (s.workdays && (base.workdays === 0) !== (t.workdays === 0)) {
    const side = base.workdays === 0 ? base : t;
    return refuse(
      side.start === side.end
        ? `${offWords(side.start)} It isn't set beside a working day.`
        : `${rangeLabel(side.start, side.end, base.workdays === 0 ? pick.period : against)} holds no DOL working day, so it isn't compared.`,
    );
  }
  const lengthOf = (x: Tally) => (s.workdays ? x.workdays : x.days);
  const perUnit = base.missing > 0 || t.missing > 0 || lengthOf(base) !== lengthOf(t);
  const sideOf = (x: Tally, p: Period): Side => ({
    label: rangeLabel(x.start, x.end, p),
    start: x.start,
    end: x.end,
    values: x.values,
    workdays: x.workdays,
    days: x.days,
  });
  return {
    kind: "ok",
    against,
    base: sideOf(base, pick.period),
    other: sideOf(t, against),
    perUnit,
    sameHour: null,
    changes: base.values.map((now, i) => measure(now, t.values[i] ?? 0, perUnit ? [lengthOf(base), lengthOf(t)] : null)),
  };
}

/** The day `n` working days into a span starting `start`, never past `cap`. */
function workdaysOn(start: string, n: number, cap: string): string {
  let seen = 0;
  for (let d = start; d < cap; d = addDays(d, 1)) {
    if (isWorkday(d)) seen += 1;
    if (seen >= n) return d;
  }
  return cap;
}

function measure(now: number, before: number, per: [number, number] | null): MeasureChange {
  if (!per) return { now, before, change: change(now, before), rateNow: null, rateBefore: null };
  const rateNow = per[0] > 0 ? now / per[0] : 0;
  const rateBefore = per[1] > 0 ? before / per[1] : 0;
  return { now, before, change: change(rateNow, rateBefore), rateNow, rateBefore };
}

const rate = (x: number) => (x >= 100 ? formatInt(Math.round(x)) : x.toFixed(1).replace(/\.0$/, ""));

/**
 * A change in words, never by colour alone: "up 1,312 (6.5%)", "down 14 (2.3%)", "no change", "up 3, from 2" for a
 * small earlier figure, and per working day "up 6.5% a working day (1,023 against 960)".
 */
export function changeWords(m: MeasureChange, workdays: boolean): string {
  const c = m.change;
  if (c.direction === "same") return "no change";
  const dir = c.direction === "up" ? "up" : "down";
  if (m.rateNow !== null && m.rateBefore !== null) {
    const per = workdays ? "a working day" : "a day";
    if (m.before < SMALL_BASE || c.pct === null) return `${dir} to ${rate(m.rateNow)} ${per}, from ${rate(m.rateBefore)}`;
    return `${dir} ${Math.abs(c.pct).toFixed(1)}% ${per} (${rate(m.rateNow)} against ${rate(m.rateBefore)})`;
  }
  const by = formatInt(Math.abs(c.delta));
  if (m.before === 0) return `${dir} ${by}, from none`;
  if (m.before < SMALL_BASE || c.pct === null) return `${dir} ${by}, from ${formatInt(m.before)}`;
  return `${dir} ${by} (${Math.abs(c.pct).toFixed(1)}%)`;
}

/** "So far today, as of 9:41 AM ET". */
export const soFarWords = (asOf: number) => `so far, as of ${clockLabel(asOf)}`;

// ---------------------------------------------------------------------------
// Bars
// ---------------------------------------------------------------------------

export type BarState = "counted" | "partial" | "so-far" | "off" | "missing" | "not-published" | "not-read";

export interface StepBar {
  key: string;
  period: Period;
  /** The bar's period in words, for its readout and the table. */
  label: string;
  /** The short name under it. */
  tick: string;
  state: BarState;
  /** Each measure's count; null for a bar with nothing counted. */
  values: number[] | null;
  total: number;
  /** The comparison's bar in the same place, its total; null with none. */
  mark: number | null;
  markLabel: string | null;
  /** The picked day, outlined. */
  picked: boolean;
}

export interface Bars {
  unit: Grain;
  /** The days the bars cover. */
  window: Period;
  bars: StepBar[];
  /** Said under the picture: why it's drawn by month, where the weekends went. */
  notes: string[];
  /** The marks' words in the key, null with nothing compared. */
  markKey: string | null;
}

/** The bars' period for a pick, and one bar per what. */
export function barUnit(p: Period): { window: Period; unit: Grain } {
  switch (p.grain) {
    case "day":
      return { window: periodOf(p.start, "month"), unit: "day" };
    case "week":
    case "month":
      return { window: p, unit: "day" };
    case "quarter":
      return { window: p, unit: "week" };
    case "year":
    case "fy":
      return { window: p, unit: "month" };
    case "range": {
      const n = spanDays(p.start, p.end);
      return { window: p, unit: n <= 62 ? "day" : n <= 400 ? "week" : n <= 1830 ? "month" : "year" };
    }
  }
}

const tickOf = (p: Period, unit: Grain): string => {
  const m = Number(p.start.slice(5, 7));
  switch (unit) {
    case "day":
      return String(Number(p.start.slice(8, 10)));
    case "week":
      return `${MONTH_ABBR[m - 1]} ${Number(p.start.slice(8, 10))}`;
    case "month":
      return MONTH_ABBR[m - 1]!;
    case "quarter":
      return `Q${Math.floor((m - 1) / 3) + 1}`;
    default:
      return p.start.slice(0, 4);
  }
};

/** The window's bars, before marks: each sub-period inside the window, up to today. A weekend with nothing decided is
 * left out of DOL's days; a weekend or a holiday with decisions on record keeps its column. */
function barsIn(s: StepSeries, window: Period, unit: Grain, today: string): StepBar[] {
  const last = minDay(window.end, today);
  if (window.start > last) return [];
  const out: StepBar[] = [];
  for (const sub of periodsCovering(window.start, last, unit)) {
    const p: Period = { grain: sub.grain, start: maxDay(sub.start, window.start), end: minDay(sub.end, last) };
    if (p.end < s.first) continue;
    const v = viewOf(s, p, today);
    const label = unit === "day" ? dayWords(p.start) : periodLabel(p);
    let state: BarState;
    let values: number[] | null = v.tally && v.tally.days > 0 ? [...v.tally.values] : null;
    const total = values ? values.reduce((a, b) => a + b, 0) : 0;
    if (unit === "day" && s.workdays && isWeekend(p.start) && total === 0 && !v.soFar) continue;
    if (v.soFar) {
      values = values ? values.map((x, i) => x + (v.soFar!.values[i] ?? 0)) : [...v.soFar.values];
      state = unit === "day" ? "so-far" : "partial";
    } else if (unit === "day") {
      const d = v.day;
      state = d === "off" ? "off" : d === "missing" ? "missing" : d === "not-read" ? "not-read" : d === "not-published" ? "not-published" : "counted";
      if (state !== "counted" && state !== "off") values = null;
      if (state === "off" && total === 0) values = null;
    } else if (v.empty === "missing" || (!values && v.tally && v.tally.missing > 0)) {
      state = "missing";
    } else if (!values) {
      state = v.empty === "not-read" ? "not-read" : "not-published";
    } else {
      state = v.toDate || (v.tally?.missing ?? 0) > 0 ? "partial" : "counted";
    }
    out.push({
      key: p.start,
      period: unit === "day" ? periodOf(p.start, "day") : p,
      label,
      tick: tickOf(p, unit),
      state,
      values,
      total: values ? values.reduce((a, b) => a + b, 0) : 0,
      mark: null,
      markLabel: null,
      picked: false,
    });
  }
  return out;
}

const isWeekend = (day: string) => {
  const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
  return wd === 0 || wd === 6;
};

/**
 * The bars' window for a pick and what each bar is: a day sits in the four weeks to the end of its week, a month
 * older than the days in its year by month; anything else is drawn as itself.
 */
function windowOf(s: StepSeries, p: Period, today: string): { window: Period; unit: Grain; notes: string[] } {
  const notes: string[] = [];
  let { window, unit } = barUnit(p);
  if (p.grain === "day") {
    const week = periodOf(p.start, "week");
    window = { grain: "range", start: addDays(week.start, -21), end: minDay(week.end, today) };
  }
  if ((unit === "day" || unit === "week") && window.start < s.dayFrom) {
    unit = "month";
    window = periodOf(p.start < s.dayFrom ? p.start : window.start, "year");
    notes.push(`Day by day, this page goes back to ${shortDate(s.dayFrom)}, so this picture is drawn by month.`);
  }
  if (unit === "day" && s.workdays) notes.push("A weekend day with nothing decided is left out of the picture.");
  return { window, unit, notes };
}

/** The picture of a pick: its bars, each marked with the comparison's bar in the same place. */
export function barsOf(s: StepSeries, pick: Pick, today: string, set?: Period | null): Bars {
  const { window, unit, notes } = windowOf(s, pick.period, today);
  const bars = barsIn(s, window, unit, today);
  const against = set === undefined ? againstOf(pick, s.workdays) : set;
  const asItself = window.start === pick.period.start && window.end === pick.period.end;
  if (against && !asItself) {
    // The pick sits inside a wider picture: its own column carries the period compared.
    const c = compareOf(s, pick, today, against);
    const bar = bars.find((b) => b.period.start === pick.period.start && b.period.end === pick.period.end);
    if (bar && c?.kind === "ok") {
      bar.mark = c.other.values.reduce((a, b) => a + b, 0);
      bar.markLabel = c.other.label;
    }
  } else if (against && unit === "day") {
    // Day against day: DOL's nth working day against the other's nth; a calendar day against the same weekday
    // nearest the same place in the other period, so a Sunday is never set beside a Thursday.
    const theirs = barsIn(s, against, unit, today);
    const byDay = new Map(theirs.map((o) => [o.key, o]));
    const theirWork = theirs.filter((o) => isWorkday(o.key));
    let n = 0;
    const offset = dayNumber(against.start) - dayNumber(window.start);
    for (const b of bars) {
      let o: StepBar | undefined;
      if (s.workdays) {
        if (!isWorkday(b.key)) continue;
        o = theirWork[n];
        n += 1;
      } else {
        const target = dayNumber(b.key) + offset;
        const shift = (((dayNumber(b.key) - target) % 7) + 7) % 7;
        o = byDay.get(dayFromNumber(target + (shift > 3 ? shift - 7 : shift)));
      }
      if (o && o.values && (o.state === "counted" || o.state === "partial")) {
        b.mark = o.total;
        b.markLabel = o.label;
      }
    }
  } else if (against) {
    const theirs = barsIn(s, against, unit, today);
    bars.forEach((b, i) => {
      const o = theirs[i];
      if (o && o.values && (o.state === "counted" || o.state === "partial")) {
        b.mark = o.total;
        b.markLabel = o.label;
      }
    });
  }
  for (const b of bars) b.picked = !asItself && b.period.start === pick.period.start && b.period.end === pick.period.end;
  return { unit, window, bars, notes, markKey: keyOf(pick, against, asItself, unit, s.workdays, today) };
}

const GRAIN_WORD: Record<Period["grain"], string> = {
  day: "day",
  week: "week",
  month: "month",
  quarter: "quarter",
  fy: "fiscal year",
  year: "year",
  range: "period",
};

/** The marks' words in the key: the compared period and how its bars line up. */
function keyOf(pick: Pick, against: Period | null, asItself: boolean, unit: Grain, workdays: boolean, today: string): string | null {
  if (!against) return null;
  const name = periodLabel(against);
  if (pick.period.grain === "day" && pick.period.start === today) return `${name}, to the same time of day`;
  if (!asItself) return `${name}, the ${GRAIN_WORD[pick.period.grain]} compared`;
  if (unit === "day") return workdays ? `${name}, working day for working day` : `${name}, weekday for weekday`;
  return `${name}, ${GRAIN_WORD[unit]} for ${GRAIN_WORD[unit]}`;
}

/** The period one step on from `p`, for the picker's arrows. */
export const stepPeriod = (p: Period, n: number) => shiftPeriod(p, n);
