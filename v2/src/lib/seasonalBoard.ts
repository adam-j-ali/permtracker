/**
 * The seasonal and CNMI work board's rules (/seasonal-cases, U1 stage 4): H-2A, H-2B and CW-1 on one board, with a
 * program picker. What DOL decided on its newest working day and each day before, the filing months of each program,
 * how long a filing waits, and whether DOL keeps up, all from our check of DOL's case-status service
 * (seasonal_case_status and its moves, seasonal_case_events); the decided months from DOL's published files
 * (daily_decisions). The reads are src/lib/db/seasonalBoard.ts.
 *
 * OWNS: the programs and the address value that picks one, which forms each program counts and in what role, the day
 * a move is dated by, what a move out of DOL's line means, folding the moves into days, the newest day's reading and
 * its words, the filing months and days of a program, the month our check started missing H-2A applications, the wait
 * from filing, and the in-and-out spans.
 *
 * THREE ROLES. Each program has an application DOL certifies (H-300, H-400, C-500), and H-2B and CW-1 have a
 * prevailing wage request before it (P-400, P-500), worked in filing order the way PERM's are. An H-2A job order
 * (JO-A-300) is its own step: its approvals come on Sundays and federal holidays too (83 seen the Monday morning of
 * Nov 23 2026, 40 the morning after Columbus Day), so they aren't DOL's working day and no figure here counts them
 * as a decision. The filing months count applications, the record DOL's files hold, so the two lenses count one
 * thing; a day counts applications and wage requests, each named.
 *
 * THE DAY A MOVE IS DATED BY. DOL decides these forms during its working day, and our check reads them once a day,
 * early the next morning (about 5:49 AM Eastern; the Sunday pass at 7:10 AM). Over Oct 2 to Dec 1 2026 the morning
 * passes from Tuesday to Saturday each carried 133 to 599 decisions, the Sunday and Monday passes 0 to 14 besides job
 * orders, and the passes after Columbus Day, Veterans Day and Thanksgiving none: a morning's moves are the day
 * before's work. So a move seen before noon Eastern is dated the day before (a pass that ran late, at 8:43 AM on
 * Oct 10, is still Friday's work), and one seen from noon on, by a reader's own lookup, the day it was seen. The PERM
 * rule's 7 AM DOL day (src/lib/dolDay.ts) would have dated that late Saturday pass Saturday, and the LCA rule, the day
 * seen (src/lib/lcaBoard.ts), every one of them a day late.
 *
 * Plain module, so the unit project tests it.
 */

import type { ActivityDay } from "@/lib/activityStats";
import { decidedSpan } from "@/lib/board";
import { decidedBars, type BoardBar, type BoardGrain } from "@/lib/boardMonths";
import { formatInt } from "@/lib/format";
import { workdayRunning } from "@/lib/lcaBoard";
import { pwdFiledBars } from "@/lib/pwdBoardMonths";
import { isDolWorkday } from "@/lib/pulseStats";
import type { FlowSpan } from "@/lib/pwdNow";
import { periodLabel, periodOf, sameTimeLastYear, shiftPeriod, type Period } from "@/lib/search/periods";
import { SEASONAL_FORMS, type SeasonalVisa } from "@/lib/seasonalForms";
import { PROGRAM_VISA, type SeasonalProgram } from "@/lib/seasonalPrograms";
import { SEASONAL_FINAL_STATUSES } from "@/lib/seasonalStatuses";
import { clockLabel, dayFromNumber, dayNumber, easternDay } from "@/lib/time";
import { dayName, lastWorkdayBefore } from "@/lib/todaySoFar";
import { MIN_FOR_MEDIAN } from "@/lib/wageStats";
import { monthDay } from "@convex/lib/months";

// The programs and the address value live in their own small module, so the picker in the browser carries no rules.
export { PROGRAM_VISA, programFromParam, programWords, SEASONAL_PROGRAMS, type SeasonalProgram } from "@/lib/seasonalPrograms";

export type FormRole = "application" | "wage" | "jobOrder";

/** What each of DOL's forms is to the board. Every form SEASONAL_FORMS names has a role (seasonalBoard.test.ts). */
export const FORM_ROLE: Readonly<Record<string, FormRole>> = {
  "H-300": "application",
  "H-400": "application",
  "C-500": "application",
  "P-400": "wage",
  "P-500": "wage",
  "JO-A-300": "jobOrder",
};

/**
 * The form a stored case number's first five characters name (the reads group by `substr(case_number, 1, 5)`):
 * "JO-A-" is the job order's JO-A-300. Null for anything else.
 */
export function formOfCode(code: string): { form: string; visa: SeasonalVisa; role: FormRole } | null {
  const form = code === "JO-A-" ? "JO-A-300" : code;
  const f = SEASONAL_FORMS[form];
  const role = FORM_ROLE[form];
  return f && role ? { form, visa: f.visa, role } : null;
}

/** Whether a form belongs to a program, and plays one of the roles asked for. */
export function counts(code: string, program: SeasonalProgram, roles: readonly FormRole[]): boolean {
  const f = formOfCode(code);
  if (!f || !roles.includes(f.role)) return false;
  return program === "all" || PROGRAM_VISA[program] === f.visa;
}

// ---------------------------------------------------------------------------------------------------------------
// The day a move is dated by
// ---------------------------------------------------------------------------------------------------------------

/** A move seen before this Eastern hour is the day before's work (see the header). */
export const SEASONAL_DAY_TURNS_HOUR = 12;

const EASTERN_HOUR = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" });

/** The day DOL decided a move our check saw at `ms`: the Eastern day before when seen in the morning, else that day. */
export function seasonalDayOf(ms: number): string {
  const day = easternDay(ms);
  return Number(EASTERN_HOUR.format(ms)) < SEASONAL_DAY_TURNS_HOUR ? dayFromNumber(dayNumber(day) - 1) : day;
}

// ---------------------------------------------------------------------------------------------------------------
// What a move means
// ---------------------------------------------------------------------------------------------------------------

export type SeasonalOutcome = "certified" | "wage" | "denied" | "withdrawn" | "other";

const WAGE_SET = /^(DETERMINATION ISSUED|REDETERMINATION (AFFIRMED|MODIFIED)|CENTER DIRECTOR REVIEW (AFFIRMED|MODIFIED) DETERMINATION)$/;

/**
 * What a move out of DOL's line was: a certification, a wage set, a denial (a rejection, NOR ISSUED, is one: DOL's
 * files print every NOR case as rejected), a withdrawal, or another end (returned unprocessed, a Board ruling). Null
 * when it wasn't a move out of the line: into a status still waiting, from a status already final (a certification
 * expiring, or withdrawn after it was granted), or a first sighting with no status before it.
 */
export function seasonalOutcome(from: string | null | undefined, to: string): SeasonalOutcome | null {
  const f = (from ?? "").trim().toUpperCase();
  const t = to.trim().toUpperCase();
  if (!f || SEASONAL_FINAL_STATUSES.has(f) || !SEASONAL_FINAL_STATUSES.has(t)) return null;
  if (t.includes("WITHDRAWN")) return "withdrawn";
  if (t === "DENIED" || t === "NOR ISSUED" || t.includes("REVOKED")) return "denied";
  if (t.startsWith("FULL CERTIFICATION") || t.startsWith("PARTIAL CERTIFICATION")) return "certified";
  if (WAGE_SET.test(t)) return "wage";
  return "other";
}

// ---------------------------------------------------------------------------------------------------------------
// Days
// ---------------------------------------------------------------------------------------------------------------

/** One group of the check's moves: when it was seen, the form code, the status before and after, the filing day, how many. */
export interface SeasonalMoveRow {
  t: number;
  code: string;
  from: string | null;
  to: string;
  /** The filing day of the cases moved, when known. */
  filed: string | null;
  n: number;
}

/** One day of a program's filings out of DOL's line, by what DOL did. `total` is all five. */
export interface SeasonalDay {
  date: string;
  total: number;
  certified: number;
  /** Wage requests with a wage set. */
  wage: number;
  denied: number;
  withdrawn: number;
  other: number;
}

const zeroDay = (date: string): SeasonalDay => ({ date, total: 0, certified: 0, wage: 0, denied: 0, withdrawn: 0, other: 0 });

/** A program's forms left out of a count, from a filing month on: our check's H-2A shortfall (h2aShortFrom). */
export interface LeftOut {
  /** The form code ("H-300"). */
  code: string;
  /** The first filing month left out, "YYYY-MM". */
  from: string;
}

const leftOutOf = (leftOut: readonly LeftOut[], code: string, filed: string | null) =>
  leftOut.some((l) => l.code === code && (filed === null || filed.slice(0, 7) >= l.from));

/**
 * A program's moves folded into days, every day from the first move's to `through` (the newest day the check holds).
 * The check reads every morning, weekends too, so a day with no move is a day nothing left the line: a zero, never a
 * gap. Job orders and the forms `leftOut` names are not counted.
 */
export function seasonalDays(
  rows: readonly SeasonalMoveRow[],
  program: SeasonalProgram,
  through: string | null,
  leftOut: readonly LeftOut[] = [],
): SeasonalDay[] {
  const byDay = new Map<string, SeasonalDay>();
  for (const r of rows) {
    const n = Number(r.n);
    if (!(n > 0) || !Number.isFinite(Number(r.t)) || !counts(r.code, program, ["application", "wage"])) continue;
    if (leftOutOf(leftOut, r.code, r.filed)) continue;
    const kind = seasonalOutcome(r.from, String(r.to ?? ""));
    if (!kind) continue;
    const date = seasonalDayOf(Number(r.t));
    const d = byDay.get(date) ?? zeroDay(date);
    d[kind] += n;
    d.total += n;
    byDay.set(date, d);
  }
  const seen = [...byDay.keys()].sort();
  const first = seen[0];
  if (!first) return [];
  const last = through && through > seen.at(-1)! ? through : seen.at(-1)!;
  const out: SeasonalDay[] = [];
  for (let n = dayNumber(first); n <= dayNumber(last); n++) {
    const date = dayFromNumber(n);
    out.push(byDay.get(date) ?? zeroDay(date));
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The newest day's reading
// ---------------------------------------------------------------------------------------------------------------

export interface SeasonalReading {
  /** The clock the reading was taken at, epoch ms. */
  now: number;
  /** The Eastern day of `now`. */
  day: string;
  /** When the newest pass of our check finished, epoch ms; null when none is on record. */
  asOf: number | null;
  /** The newest DOL working day the morning read holds whole; null when the record doesn't hold it. */
  last: SeasonalDay | null;
  /** The working day before it, to set beside it; null when the record doesn't hold it. */
  before: SeasonalDay | null;
}

/**
 * The newest working day our check has read: the day its newest morning pass is dated by, or the working day before
 * that when it fell on a weekend or a holiday. DOL's work on the day in progress reaches the check the next morning,
 * so there is no "so far today" for these forms, only the newest whole day and the time it was read.
 */
export function seasonalReading(days: readonly SeasonalDay[], asOf: number | null, now: number): SeasonalReading {
  const day = easternDay(now);
  const byDate = new Map(days.map((d) => [d.date, d]));
  const readDay = asOf !== null ? seasonalDayOf(asOf) : null;
  const want = readDay ? (isDolWorkday(readDay) ? readDay : lastWorkdayBefore(readDay)) : null;
  const last = want ? (byDate.get(want) ?? null) : null;
  const prior = last ? lastWorkdayBefore(last.date) : null;
  return { now, day, asOf, last, before: prior ? (byDate.get(prior) ?? null) : null };
}

/** The reading in words: its label, the number, the note under it, and the working day before to set beside it. */
export function seasonalReadingText(r: SeasonalReading): { label: string; value: string; note: string; before: string | null } {
  const last = r.last;
  if (!last) return { label: "Decided on DOL's last working day", value: "Not read yet", note: "Our check reads DOL each morning.", before: null };
  const read = r.asOf !== null ? `, read at ${clockLabel(r.asOf)}${easternDay(r.asOf) === r.day ? " today" : ` on ${dayName(easternDay(r.asOf))}`}` : "";
  const parts = [
    last.certified ? `${formatInt(last.certified)} certified` : null,
    last.wage ? `${formatInt(last.wage)} wage requests decided` : null,
  ].filter(Boolean);
  return {
    label: `Decided ${monthDay(last.date) ?? last.date}`,
    value: formatInt(last.total),
    note: `${parts.length ? parts.join(" and ") : "None certified"}${read}.`,
    before: r.before ? `${dayName(r.before.date)}: ${formatInt(r.before.total)}` : null,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Filing days and months
// ---------------------------------------------------------------------------------------------------------------

/** One group of filings: the filing day, the form code, how many. */
export interface FormDayRow {
  d: string;
  code: string;
  n: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A program's filing days for the roles asked, `[day, count]` oldest first, the forms `leftOut` names left out. */
export function programDays(
  rows: readonly FormDayRow[],
  program: SeasonalProgram,
  roles: readonly FormRole[],
  leftOut: readonly LeftOut[] = [],
): [string, number][] {
  const by = new Map<string, number>();
  for (const r of rows) {
    const n = Number(r.n);
    if (!DAY.test(String(r.d)) || !(n > 0) || !counts(r.code, program, roles) || leftOutOf(leftOut, r.code, r.d)) continue;
    by.set(r.d, (by.get(r.d) ?? 0) + n);
  }
  return [...by.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
}

/**
 * Filings still waiting at DOL: every form's open filings from the board's first filing day on. DOL's service still
 * reads IN PROCESS on H-2B applications filed years ago, whose seasons are long over, so those are counted apart. The
 * board and the badge both count through this.
 */
export function waitingSince(rows: readonly [string, number][], since: string | null): { waiting: number; older: number } {
  let waiting = 0;
  let older = 0;
  for (const [day, n] of rows) {
    if (since !== null && day >= since) waiting += n;
    else older += n;
  }
  return { waiting, older };
}

/** A program's filing months: filed and still waiting, for the board's filed bars (pwdFiledBars' shape). */
export function programMonths(
  filed: readonly FormDayRow[],
  inProcess: readonly FormDayRow[],
  program: SeasonalProgram,
  roles: readonly FormRole[],
  leftOut: readonly LeftOut[] = [],
): { month: string; total: number; pending: number }[] {
  const by = new Map<string, { month: string; total: number; pending: number }>();
  const add = (list: readonly FormDayRow[], key: "total" | "pending") => {
    for (const [d, n] of programDays(list, program, roles, leftOut)) {
      const month = d.slice(0, 7);
      const m = by.get(month) ?? { month, total: 0, pending: 0 };
      m[key] += n;
      by.set(month, m);
    }
  };
  add(filed, "total");
  add(inProcess, "pending");
  // A month the filed read doesn't reach (before its first day) holds only what's still waiting: leave it out.
  return [...by.values()].filter((m) => m.total > 0).sort((a, b) => (a.month < b.month ? -1 : 1));
}

/** A month needs at least this many job orders before its applications can be called short against them. */
export const SHORT_MIN_JOB_ORDERS = 100;

/**
 * The first filing month our check holds too few H-2A applications for, or null. Since October 2026 DOL numbers an
 * H-2A application with its job order's serial (H-300-26322-370019 and JO-A-300-26322-370019), and our check holds
 * the serial as the job order: of the H-2A applications DOL's SeasonalJobs feed listed from Nov 20 2026, 38 of 1,221
 * were in it, against 1,032 of 1,032 a year earlier. Before then a month's job orders were a few dozen against
 * thousands of applications; from then they outnumber them (3,026 job orders and 146 applications filed in November
 * 2026). So a month whose job orders outnumber its applications two to one, with at least SHORT_MIN_JOB_ORDERS of
 * them, is short, and so is every month after it. When the check holds the applications again, the rule finds no
 * such month and the months count again.
 */
export function h2aShortFrom(filed: readonly FormDayRow[]): string | null {
  const months = new Map<string, { apps: number; orders: number }>();
  for (const r of filed) {
    const f = formOfCode(r.code);
    if (!f || f.visa !== "H-2A" || !DAY.test(String(r.d))) continue;
    const m = months.get(r.d.slice(0, 7)) ?? { apps: 0, orders: 0 };
    if (f.role === "application") m.apps += Number(r.n) || 0;
    else if (f.role === "jobOrder") m.orders += Number(r.n) || 0;
    months.set(r.d.slice(0, 7), m);
  }
  return [...months.keys()].sort().find((k) => {
    const m = months.get(k)!;
    return m.orders >= SHORT_MIN_JOB_ORDERS && m.orders > 2 * m.apps;
  }) ?? null;
}

// ---------------------------------------------------------------------------------------------------------------
// The wait, and keeping up
// ---------------------------------------------------------------------------------------------------------------

/** How long the filings DOL decided on one day had waited, in calendar days from filing. */
export interface SeasonalWait {
  date: string;
  n: number;
  /** The middle filing day, and the filing days a tenth and nine tenths of the way through (decidedSpan's). */
  middle: string;
  from: string;
  to: string;
  /** Calendar days from the middle filing day to the day decided. */
  days: number;
}

/**
 * Each day's decisions of one kind (applications certified, or wage requests with a wage set) by how long they waited,
 * oldest day first. A day with fewer than SPAN_MIN_DECISIONS says nothing about the wait and is left out, so a small
 * program (CW-1) never gets a median from a handful.
 */
export function seasonalWaits(
  rows: readonly SeasonalMoveRow[],
  program: SeasonalProgram,
  kind: "certified" | "wage",
  leftOut: readonly LeftOut[] = [],
): SeasonalWait[] {
  const byDay = new Map<string, string[]>();
  for (const r of rows) {
    const n = Number(r.n);
    if (!(n > 0) || !r.filed || !DAY.test(r.filed) || !counts(r.code, program, ["application", "wage"])) continue;
    if (leftOutOf(leftOut, r.code, r.filed) || seasonalOutcome(r.from, String(r.to ?? "")) !== kind) continue;
    const date = seasonalDayOf(Number(r.t));
    const list = byDay.get(date) ?? [];
    for (let i = 0; i < n; i++) list.push(r.filed);
    byDay.set(date, list);
  }
  const out: SeasonalWait[] = [];
  for (const date of [...byDay.keys()].sort()) {
    // decidedSpan holds the floor: fewer than SPAN_MIN_DECISIONS on a day is no span.
    const span = decidedSpan(byDay.get(date)!);
    if (!span) continue;
    out.push({ date, n: span.n, middle: span.middle, from: span.from, to: span.to, days: dayNumber(date) - dayNumber(span.middle) });
  }
  return out;
}

/**
 * Is DOL keeping up: what left the line against what was filed, on the newest working day it decided any and over the
 * newest seven days the check holds, the wage request board's two spans (catchingUp in src/lib/pwdNow.ts). `filedByDay`
 * counts the same forms the days do. Days after `newest` (the newest day read) are left out: their filings are in, but
 * not what DOL decided on them.
 */
export function seasonalFlow(
  days: readonly SeasonalDay[],
  filedByDay: readonly (readonly [string, number])[],
  newest: string | null,
): { day: FlowSpan; week: FlowSpan } | null {
  const filed = new Map(filedByDay);
  const whole = days.filter((d) => newest !== null && d.date <= newest);
  const worked = [...whole].reverse().find((d) => d.total > 0 && isDolWorkday(d.date));
  if (!worked) return null;
  const span = (list: readonly SeasonalDay[]): FlowSpan => ({
    from: list[0]!.date,
    to: list.at(-1)!.date,
    out: list.reduce((a, d) => a + d.total, 0),
    issued: list.reduce((a, d) => a + d.certified + d.wage, 0),
    withdrawn: list.reduce((a, d) => a + d.withdrawn, 0),
    filed: list.reduce((a, d) => a + (filed.get(d.date) ?? 0), 0),
  });
  return { day: span([worked]), week: span(whole.slice(-7)) };
}

/**
 * The fewest cases a share, a median or a chart is drawn from on this board: the site's floor for a median
 * (MIN_FOR_MEDIAN), the same 30 its rates take. Below it the board prints the count alone: CW-1 is small.
 */
export const SEASONAL_FLOOR = MIN_FOR_MEDIAN;

// ---------------------------------------------------------------------------------------------------------------
// The period bars
// ---------------------------------------------------------------------------------------------------------------

/**
 * Filed lens: a program's applications by the period they were filed in, and how they stand now, from our check.
 * `wholeFrom` is the first month the check's read holds ("YYYY-MM"); the record is whole from long before it. With
 * `shortFrom` (h2aShortFrom), the H-2A applications from that month on are left out, and a period holding one is set
 * against nothing: a gap on the H-2A board, "H-2A applications" not counted on all three's.
 */
export function programFiledBars(
  filed: readonly FormDayRow[],
  inProcess: readonly FormDayRow[],
  program: SeasonalProgram,
  grain: BoardGrain,
  today: string,
  wholeFrom: string,
  shortFrom: string | null,
): BoardBar[] {
  const short = shortFrom && (program === "all" || program === "h-2a") ? shortFrom : null;
  const leftOut: LeftOut[] = short ? [{ code: "H-300", from: short }] : [];
  const months = programMonths(filed, inProcess, program, ["application"], leftOut);
  // The newest month the read holds any filing in: the short months run to it, left-out ones included.
  const last = filed.map((r) => String(r.d).slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)).sort().at(-1) ?? null;
  const shortMonths = new Set<string>();
  if (short && last) {
    for (let m = periodOf(`${short}-01`, "month"); m.start.slice(0, 7) <= last; m = shiftPeriod(m, 1)) shortMonths.add(m.start.slice(0, 7));
  }
  // A short month the read holds no application for still gets its frame.
  const all = [...months];
  for (const m of shortMonths) if (!all.some((x) => x.month === m)) all.push({ month: m, total: 0, pending: 0 });
  return pwdFiledBars(all, grain, null, today, {
    wholeFrom,
    ...(shortMonths.size ? { notCounted: { months: shortMonths, ...(program === "all" ? { label: "H-2A applications" } : {}) } } : {}),
  });
}

/** One visa's decided days from DOL's published files, and the files loaded (their names say what they cover). */
export interface FileSeries {
  visa: SeasonalVisa;
  days: readonly ActivityDay[];
  files: Readonly<Record<string, number>>;
}

/**
 * The decision days a visa's loaded files cover. Each of DOL's quarterly files holds its fiscal year to date, so
 * "H-2B_Disclosure_Data_FY2026_Q4.xlsx" covers Oct 1 2025 to Sep 30 2026 and "CW_Disclosure_Data_FY2025_Q3.xlsx" Oct
 * 1 2024 to Jun 30 2025: the CW-1 files loaded on Dec 2 2026 leave July to September 2025 uncovered, which a series
 * filled with zeros would draw as three months of nothing decided.
 */
export function fileCoverage(files: Readonly<Record<string, number>>): { start: string; end: string }[] {
  const QUARTER_END = ["12-31", "03-31", "06-30", "09-30"];
  const out: { start: string; end: string }[] = [];
  for (const name of Object.keys(files)) {
    const m = /FY(\d{4})_Q([1-4])/i.exec(name);
    if (!m) continue;
    const fy = Number(m[1]);
    const q = Number(m[2]);
    out.push({ start: `${fy - 1}-10-01`, end: `${q === 1 ? fy - 1 : fy}-${QUARTER_END[q - 1]}` });
  }
  return out.sort((a, b) => (a.start < b.start ? -1 : 1));
}

const covered = (spans: readonly { start: string; end: string }[], day: string) => spans.some((s) => day >= s.start && day <= s.end);

/**
 * Decided lens: the applications DOL decided each period, by its own decision date in its published files, by the
 * visas given (one, or all three summed), through the last day every file covers. A day a visa's files don't cover is
 * left out, never drawn as nothing decided, and a period holding one says which visa and months it lacks and is set
 * against nothing (nor anything against it). A period still running is set against the other period's first working
 * days (workdayRunning, src/lib/lcaBoard.ts): DOL decides these on working days only.
 */
export function fileDecidedBars(series: readonly FileSeries[], grain: BoardGrain): BoardBar[] {
  const spans = series.map((s) => {
    const own = fileCoverage(s.files);
    const dates = s.days.map((d) => d.date).sort();
    // No file names to read (the summary missing): the series' own first and last day.
    return own.length ? own : dates.length ? [{ start: dates[0]!, end: dates.at(-1)! }] : [];
  });
  const ends = spans.map((sp) => sp.at(-1)?.end).filter((e): e is string => !!e);
  const starts = spans.map((sp) => sp[0]?.start).filter((e): e is string => !!e);
  if (ends.length !== series.length || !ends.length) return [];
  const through = ends.sort()[0]!;
  const first = starts.sort()[0]!;
  const byVisa = series.map((s) => new Map(s.days.map((d) => [d.date, d])));
  const days: ActivityDay[] = [];
  const lacking = new Map<string, string[]>();
  for (let n = dayNumber(first); n <= dayNumber(through); n++) {
    const date = dayFromNumber(n);
    const d: ActivityDay = { date, total: 0, certified: 0, denied: 0, withdrawn: 0 };
    let any = false;
    series.forEach((s, i) => {
      if (!covered(spans[i]!, date)) {
        lacking.set(date, [...(lacking.get(date) ?? []), s.visa]);
        return;
      }
      any = true;
      const x = byVisa[i]!.get(date);
      if (!x) return;
      d.total += x.total;
      d.certified += x.certified;
      d.denied += x.denied;
      d.withdrawn += x.withdrawn;
    });
    if (any) days.push(d);
  }
  const bars = workdayRunning(decidedBars(days, grain, through), days, grain);
  // What a period lacks: each visa, and the months it lacks it in.
  const lacks = (p: Period) => {
    const out = new Map<string, Set<string>>();
    for (let n = dayNumber(p.start); n <= Math.min(dayNumber(p.end), dayNumber(through)); n++) {
      const date = dayFromNumber(n);
      for (const visa of lacking.get(date) ?? []) out.set(visa, (out.get(visa) ?? new Set()).add(periodLabel(periodOf(date, "month"))));
    }
    return out;
  };
  const whole = (p: Period) => lacks(p).size === 0;
  return bars.map((b) => {
    const p = periodOf(b.key, grain);
    const missing = lacks(p);
    if (missing.size === 0) {
      return { ...b, previous: b.previous && whole(shiftPeriod(p, -1)) ? b.previous : null, lastYear: b.lastYear && whole(sameTimeLastYear(p)) ? b.lastYear : null };
    }
    const named = [...missing].map(([visa, months]) => {
      const list = [...months];
      return `${visa} decisions, ${list.length > 1 ? `${list[0]} to ${list.at(-1)}` : list[0]}`;
    });
    const gap = missing.size === series.length && b.total === 0;
    return { ...b, ...(gap ? { gap: true } : {}), uncounted: named, previous: null, lastYear: null };
  });
}

/** The visas a program's decided lens reads: one, or all three. */
export function programVisas(program: SeasonalProgram): SeasonalVisa[] {
  return program === "all" ? ["H-2A", "H-2B", "CW-1"] : [PROGRAM_VISA[program]];
}

// ---------------------------------------------------------------------------------------------------------------
// The waiting filings, stage by stage
// ---------------------------------------------------------------------------------------------------------------

/** One form's open filings by DOL's status, largest first, and those filed before `sinceFy`, which are never a stage. */
export interface FormStages {
  stages: { status: string; n: number }[];
  older: number;
}

/**
 * A form's open filings by stage. Filings from before the fiscal year `sinceFy`, or with no filing day, are counted
 * apart: DOL's service still reads IN PROCESS on H-2B applications whose seasons ended years ago. The stages and
 * `older` add up to the form's waiting count.
 */
export function formStages(years: Readonly<Record<string, Readonly<Record<string, number>>>> | undefined, sinceFy: number): FormStages | null {
  if (!years) return null;
  const by = new Map<string, number>();
  let older = 0;
  for (const [fy, statuses] of Object.entries(years)) {
    for (const [status, n] of Object.entries(statuses)) {
      if (Number(fy) >= sinceFy) by.set(status, (by.get(status) ?? 0) + n);
      else older += n;
    }
  }
  const stages = [...by].filter(([, n]) => n > 0).map(([status, n]) => ({ status, n }));
  return { stages: stages.sort((a, b) => b.n - a.n || a.status.localeCompare(b.status)), older };
}
