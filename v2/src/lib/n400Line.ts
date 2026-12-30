/**
 * When a civilian N-400 filed on one day at one field office is decided, at three speeds the office has really worked at.
 *
 * USCIS decides N-400s close to the order they were filed, and our own checks say how close: the share decided falls from
 * nearly all of an old filing month to almost none of a new one, across about half a year of filings. That falling curve
 * is the answer's shape. Three counts of USCIS's place it and move it: the months it received and decided for the whole
 * country (its monthly report), and each office's received, decided and waiting by quarter. The curve sits where the
 * office's waiting count puts it, then slides along the line as the office decides cases.
 *
 * Two checks on Dec 29 2026: the waiting share of each month times USCIS's receipts came to 897,642 against USCIS's own
 * 898,828 pending; and the filing month each office has half finished, worked out from its counts alone, sat a median
 * 14.75 months back against the 15.25 USCIS posts for the median office.
 *
 * It's never one date: an office's speed changes, and `replay` says how far off the same sum was from an earlier day.
 *
 * Plain module.
 */

import { ISO_MONTH_RE, monthFromIndex, monthIndex } from "@convex/lib/months";

/** One office's civilian counts for one quarter; a cell USCIS withholds is null. */
export interface N400Quarter {
  /** The quarter's last day. */
  end: string;
  received: number | null;
  decided: number | null;
  pending: number | null;
}

/** The whole country's N-400s in one month, and the share of that month's filings decided by now (our checks). */
export interface CountryMonth {
  month: string;
  received: number;
  decided: number;
  done: number;
}

export type SpeedKey = "now" | "year" | "before";

export interface LineSpeed {
  key: SpeedKey;
  /** Decisions a month, and the first and last month they were counted over. */
  perMonth: number;
  from: string;
  to: string;
  /** The month a quarter, half and four in five of those still waiting from the filing day are decided by; null past the sum's reach. */
  quarter: string | null;
  half: string | null;
  most: string | null;
}

export interface N400Line {
  /** Cases filed before the day and still waiting at the end of `countedTo`. */
  ahead: number;
  /** Every civilian case waiting here then. */
  waiting: number;
  /** The filing month this office has half finished. */
  front: string;
  /** Of the cases filed here that day, the share decided already. */
  done: number;
  quarterEnd: string;
  /** The last month counted: USCIS's newest monthly report. */
  countedTo: string;
  /** Cases received a month over the last 12 counted. */
  arriving: number;
  /** Soonest first. */
  speeds: LineSpeed[];
}

const YEAR = 12;
/** Past this the sum says nothing: no office's speed holds for ten years. */
const REACH_MONTHS = 120;
export const QUARTER_MONTHS = 3;

const daysIn = (month: string): number => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
const total = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0);
const mean = (xs: readonly number[]): number => total(xs) / xs.length;

/** The office month by month over the country's months, and the count waiting at the end of the last one. */
interface OfficeMonths {
  first: number;
  received: number[];
  decided: number[];
  done: readonly number[];
  waiting: number;
  newest: string;
}

/** The smallest or largest x in [lo, hi] where the rising `f` reaches `want`. */
function solve(f: (x: number) => number, want: number, lo: number, hi: number): number {
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < want) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Each quarter shared into its months as the country's were, because filings bunch: 169,159 people filed in October 2025
 * and 41,478 in November. A quarter USCIS withholds, and the months outside the office's quarters, take the nearest
 * printed quarter's share of the country. Null when the newest four quarters aren't all printed.
 */
function officeMonths(quarters: readonly N400Quarter[], country: readonly CountryMonth[]): OfficeMonths | null {
  const months = [...country].sort((a, b) => a.month.localeCompare(b.month));
  const ordered = [...quarters].sort((a, b) => a.end.localeCompare(b.end));
  const newest = ordered[ordered.length - 1];
  if (!newest || newest.pending === null || months.length < YEAR || !months.every((m) => ISO_MONTH_RE.test(m.month))) return null;
  const first = monthIndex(months[0]!.month);
  if (months.some((m, i) => monthIndex(m.month) !== first + i)) return null;
  const at = (end: string) => monthIndex(end) - first;

  const shares = ordered.flatMap((q) => {
    const last = at(q.end);
    // USCIS's office files go back past its monthly report: a quarter the report doesn't cover whole says nothing here.
    const start = last - QUARTER_MONTHS + 1;
    const span = start < 0 ? [] : months.slice(start, last + 1);
    if (q.received === null || q.decided === null || span.length < QUARTER_MONTHS) return [];
    const [received, decided] = [total(span.map((m) => m.received)), total(span.map((m) => m.decided))];
    return received > 0 && decided > 0 ? [{ last, received: q.received / received, decided: q.decided / decided }] : [];
  });
  const lastFour = Array.from({ length: YEAR / QUARTER_MONTHS }, (_, i) => at(newest.end) - i * QUARTER_MONTHS);
  if (!lastFour.every((last) => shares.some((s) => s.last === last))) return null;

  const shareAt = (i: number) => shares.find((s) => s.last >= i) ?? shares[shares.length - 1]!;
  const received = months.map((m, i) => m.received * shareAt(i).received);
  const decided = months.map((m, i) => m.decided * shareAt(i).decided);
  const since = at(newest.end) + 1;
  return {
    first,
    received,
    decided,
    done: months.map((m) => m.done),
    waiting: newest.pending + total(received.slice(since)) - total(decided.slice(since)),
    newest: newest.end,
  };
}

/** The curve over the office's own months: the share decided `at` a point of the line, once it has slid by `shift` months. */
class Curve {
  private readonly falling: number[];
  constructor(private readonly o: OfficeMonths) {
    // Kept falling: a month whose sample is a little ahead of the one before it doesn't turn the line round.
    let low = 1;
    this.falling = o.done.map((d) => (low = Math.min(low, d)));
  }

  private get last() {
    return this.falling.length - 1;
  }

  at(x: number): number {
    if (x <= 0) return this.falling[0]!;
    // A month nobody has filed in yet: nothing is decided a month past the newest.
    if (x >= this.last) return this.falling[this.last]! * Math.max(0, this.last + 1 - x);
    const i = Math.floor(x);
    return this.falling[i]! + (this.falling[i + 1]! - this.falling[i]!) * (x - i);
  }

  /** Where on the line the share decided is `share`; null when no part of it is that far along. */
  where(share: number): number | null {
    if (share > this.falling[0]!) return null;
    return solve((x) => -this.at(x), -share, 0, this.last + 1);
  }

  /** Cases waiting here once the curve has slid by `shift`: more, the further back it sits. */
  waiting(shift: number): number {
    return total(this.o.received.map((r, i) => r * (1 - this.at(i + shift))));
  }

  /** Cases that join the line in a month, by the last year. */
  get arriving(): number {
    return mean(this.o.received.slice(-YEAR));
  }

  /** Decisions that go to people who file later, over `months`, while the front reaches this far. */
  toLater(shift: number, months: number): number {
    let sum = 0;
    for (let j = 1; j <= Math.min(months, -shift); j++) sum += this.arriving * this.at(this.last + j + shift);
    return sum;
  }
}

/** Months until the front has moved from `now` to `then`, given the months the office's decisions take to reach a count. */
function monthsUntil(curve: Curve, waiting: number, then: number, monthsFor: (decisions: number) => number | null): number | null {
  let months: number | null = monthsFor(Math.max(0, waiting - curve.waiting(then)));
  // Later filers take a small share of each month, which lengthens it, which lets in a few more.
  for (let i = 0; i < 8 && months !== null; i++) months = monthsFor(Math.max(0, waiting - curve.waiting(then)) + curve.toLater(then, months));
  return months;
}

/** The filing day as a point on the line: a month's middle is its whole number. */
const pointOf = (o: OfficeMonths, filed: string): number =>
  monthIndex(filed) - o.first + (Number(filed.slice(8, 10)) - 0.5) / daysIn(filed) - 0.5;

/** Null when the office's last year isn't all printed or there's no year of the country's months. */
export function estimateN400Line(quarters: readonly N400Quarter[], country: readonly CountryMonth[], filed: string): N400Line | null {
  const o = officeMonths(quarters, country);
  return o ? lineFrom(o, filed) : null;
}

/**
 * The office as it stood on a past quarter's end: the counts up to that day and none after. The falling curve is today's
 * shape stood on that day, because it's the one we've measured (our checks began in November 2026).
 */
function standingOn(quarters: readonly N400Quarter[], country: readonly CountryMonth[], on: string): OfficeMonths | null {
  const known = country.filter((m) => m.month <= on.slice(0, 7));
  const o = known[known.length - 1]?.month === on.slice(0, 7) ? officeMonths(quarters.filter((q) => q.end <= on), known) : null;
  if (!o || o.newest !== on) return null;
  const today = [...country].sort((a, b) => a.month.localeCompare(b.month)).map((m) => m.done);
  return { ...o, done: today.slice(-o.received.length) };
}

function lineFrom(o: OfficeMonths, filed: string): N400Line | null {
  if (o.waiting <= 0) return null;
  const curve = new Curve(o);
  const lastIndex = o.received.length - 1;
  const shift = solve((s) => curve.waiting(s), o.waiting, -lastIndex, lastIndex);
  const x = pointOf(o, filed);
  const done = curve.at(x + shift);
  const middle = curve.where(0.5);

  const reached = (share: number, perMonth: number): string | null => {
    const at = curve.where(done + (1 - done) * share);
    const months = at === null ? null : monthsUntil(curve, o.waiting, at - x, (n) => n / perMonth);
    return months === null || months > REACH_MONTHS ? null : monthFromIndex(o.first + lastIndex + Math.ceil(months));
  };
  const speed = (key: SpeedKey, from: number, to: number): LineSpeed[] => {
    const over = o.decided.slice(Math.max(0, from), to);
    if (from < 0 || over.length === 0) return [];
    const perMonth = mean(over);
    if (perMonth <= 0) return [];
    return [{
      key, perMonth, from: monthFromIndex(o.first + from), to: monthFromIndex(o.first + to - 1),
      quarter: reached(0.25, perMonth), half: reached(0.5, perMonth), most: reached(0.8, perMonth),
    }];
  };
  const end = lastIndex + 1;
  const quarterTo = monthIndex(o.newest) - o.first + 1;
  const before = total(o.received.map((r, i) => {
    const share = Math.min(1, Math.max(0, x + 0.5 - i));
    return r * share * (1 - curve.at(i + shift));
  }));
  return {
    ahead: Math.round(before),
    waiting: Math.round(o.waiting),
    front: monthFromIndex(o.first + Math.round((middle ?? 0) - shift)),
    done,
    quarterEnd: o.newest,
    countedTo: monthFromIndex(o.first + lastIndex),
    arriving: curve.arriving,
    speeds: [
      ...speed("now", quarterTo - QUARTER_MONTHS, quarterTo),
      ...speed("year", end - YEAR, end),
      ...speed("before", end - 2 * YEAR, end - YEAR),
    ].sort((a, b) => b.perMonth - a.perMonth),
  };
}

/** One month at an office: what came in, what was decided, and what was waiting when it ended. */
export interface OfficeMonth {
  month: string;
  received: number;
  decided: number;
  waiting: number;
}

/**
 * The office month by month: each printed quarter shared into its months as the country's were, and the months counted
 * since at the office's usual share. What was waiting is USCIS's own count at each quarter's end, and between two of them
 * follows what came in and went out; the little the two counts don't explain (cases moved between offices) is spread
 * evenly. Starts at the first run of printed quarters with none withheld since. Empty when the newest four aren't printed.
 */
export function officeMonthly(quarters: readonly N400Quarter[], country: readonly CountryMonth[]): OfficeMonth[] {
  const o = officeMonths(quarters, country);
  if (!o) return [];
  const pendingAt = new Map(quarters.flatMap((q) => (q.pending === null || q.received === null || q.decided === null ? [] : [[monthIndex(q.end) - o.first, q.pending] as const])));
  const newest = monthIndex(o.newest) - o.first;
  let start = newest;
  while (start - QUARTER_MONTHS >= -1 && pendingAt.has(start - QUARTER_MONTHS)) start -= QUARTER_MONTHS;
  const out: OfficeMonth[] = [];
  let waiting = pendingAt.get(start)!;
  for (let i = start + 1; i < o.received.length; i++) {
    const end = i + ((((newest - i) % QUARTER_MONTHS) + QUARTER_MONTHS) % QUARTER_MONTHS);
    const span = Array.from({ length: QUARTER_MONTHS }, (_, k) => end - k);
    // Past the newest quarter there's no count to meet, so the flow stands as it is.
    const apart = i > newest ? 0 : pendingAt.get(end)! - pendingAt.get(end - QUARTER_MONTHS)! - total(span.map((k) => o.received[k]! - o.decided[k]!));
    waiting += o.received[i]! - o.decided[i]! + apart / QUARTER_MONTHS;
    out.push({ month: monthFromIndex(o.first + i), received: Math.round(o.received[i]!), decided: Math.round(o.decided[i]!), waiting: Math.round(waiting) });
  }
  return out;
}

/** How many more, or fewer, are waiting after a month of the last year's receipts at one speed, in whole cases. */
const monthlyChange = (line: N400Line, speed: LineSpeed): number => Math.round(line.arriving - speed.perMonth);

/** What would be waiting at the end of each of the next 12 months, at one of the line's speeds and the last year's receipts. */
export function waitingAhead(line: N400Line, key: SpeedKey): { month: string; waiting: number }[] {
  const speed = line.speeds.find((s) => s.key === key);
  if (!speed) return [];
  const change = monthlyChange(line, speed);
  return Array.from({ length: YEAR }, (_, i) => ({
    month: monthFromIndex(monthIndex(line.countedTo) + i + 1),
    waiting: Math.max(0, line.waiting + change * (i + 1)),
  }));
}

/** The line's speed over the last 12 counted months, the one an answer leads with. */
export const yearSpeed = (line: N400Line): LineSpeed | null => line.speeds.find((s) => s.key === "year") ?? null;

/** Months from the last counted month until half of `line`'s filers are decided, at the last year's speed. */
export function monthsToHalf(line: N400Line): number | null {
  const half = yearSpeed(line)?.half;
  return half ? monthIndex(half) - monthIndex(line.countedTo) : null;
}

/** What a year at the last year's receipts and decisions does to the line: how many more, or fewer, are waiting then. */
export function yearAhead(line: N400Line): { received: number; decided: number; change: number; waiting: number; by: string } | null {
  const speed = yearSpeed(line);
  if (!speed) return null;
  const end = waitingAhead(line, speed.key)[YEAR - 1]!;
  return {
    received: Math.round(line.arriving),
    decided: Math.round(speed.perMonth),
    change: monthlyChange(line, speed),
    waiting: end.waiting,
    by: end.month,
  };
}

export interface LineReplay {
  /** A past quarter's last day, for someone who filed that day. */
  on: string;
  /** Months until half of those people were decided, as the speed of the year before said. */
  said: number;
  /** Months it took; null when it still hadn't happened by the last counted month. */
  took: number | null;
  /** Months between that day and the last counted one. */
  since: number;
}

/** The same sum from the quarter ending `on`, beside what the office's own decisions did afterwards. */
export function replay(quarters: readonly N400Quarter[], country: readonly CountryMonth[], on: string): LineReplay | null {
  const whole = officeMonths(quarters, country);
  const o = standingOn(quarters, country, on);
  if (!whole || !o) return null;
  const cut = o.received.length;
  const curve = new Curve(o);
  const middle = curve.where(0.5);
  if (middle === null) return null;
  const pace = mean(o.decided.slice(-YEAR));
  const after = whole.decided.slice(cut);
  const real = (n: number): number | null => {
    let left = n;
    for (const [i, d] of after.entries()) {
      if (d >= left) return i + left / d;
      left -= d;
    }
    return null;
  };
  const target = middle - (cut - 0.5);
  const said = pace > 0 ? monthsUntil(curve, o.waiting, target, (n) => n / pace) : null;
  return said === null ? null : { on, said, took: monthsUntil(curve, o.waiting, target, real), since: after.length };
}

/** How many past quarter ends an answer is shown at. */
const PAST_ANSWERS = 6;

export interface PastAnswer {
  /** The last day counted. */
  on: string;
  /** The month half of those still waiting from the filing day were decided by, at the speed of the 12 months before. */
  half: string;
}

/**
 * How the answer for one filing day has moved: the same sum from the counts as they stood at each past quarter's end,
 * oldest first, then from all of them. A quarter's end before the filing day, or one whose counts can't say, is left
 * out. Empty without today's answer.
 */
export function movedAnswer(quarters: readonly N400Quarter[], country: readonly CountryMonth[], filed: string): PastAnswer[] {
  const line = estimateN400Line(quarters, country, filed);
  const now = line && yearSpeed(line)?.half;
  if (!line || !now) return [];
  const newest = { on: `${line.countedTo}-${daysIn(line.countedTo)}`, half: now };
  const past = quarters
    .map((q) => q.end)
    .filter((end) => end >= filed && end < newest.on)
    .sort()
    .flatMap((end) => {
      const o = standingOn(quarters, country, end);
      const then = o && lineFrom(o, filed);
      const half = then && yearSpeed(then)?.half;
      return half ? [{ on: end, half }] : [];
    });
  return [...past.slice(-PAST_ANSWERS), newest];
}
