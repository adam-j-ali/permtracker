/**
 * How many of everyone who filed the month the reader did USCIS will have decided three, six and twelve months from
 * now, at the pace it has just worked at. Next month a filing month stands where the one filed a month before it stands
 * today, so each step takes the share of that older month's waiting cases decided in the last weeks ('uscis_open_odds').
 *
 * It's shown only where the sum holds: it's worked out for the newest filing months and set against where the months
 * filed that much earlier stand today, and a form it misses by too much shows nothing. That leaves out by itself a form
 * USCIS speeds up or slows down between one filing month and the next. The N-400 goes in filing order and has its own
 * line (n400Line.ts). An I-485 is also worked out by the petition filed with it (i485FiledWith.ts), each kind by its
 * own months, pace and check.
 */
import { meetsFloor } from "@/lib/floors";
import { FILED_WITH, FILED_WITH_WORDS, oddsOfKind, sampleOfKind, type FiledWith } from "@/lib/i485FiledWith";
import { spanDays, type OpenOddsDoc } from "@/lib/openOdds";
import { monthProgress, type SampleMonthsDoc } from "@/lib/uscisSample";
import { formatInt } from "@convex/lib/format";
import { monthFromIndex, monthIndex, monthYear, shiftMonth } from "@convex/lib/months";

/** How far ahead each answer looks, and the most the sum may miss by there, in cases of 100, to be shown. */
const HORIZONS = [
  { months: 3, most: 7 },
  { months: 6, most: 8 },
  { months: 12, most: 10 },
] as const;
/** The horizons a form has to pass: without them there's no answer at all. */
const NEEDED = [3, 6];
/** The filing months the sum is checked on, newest first, and the fewest of them that must be there to check. */
const CHECKED_ON = 12;
const CHECKED_LEAST = 10;
/** Waiting cases a step's share needs, pooled over three filing months so a small one can't lead. */
const WAITING_MIN = 100;
/** The filing months a reader picks from. */
const MONTHS_KEPT = 30;
/** Past this no pace holds, so "half by" isn't said. */
const HALF_REACH = 24;
/** What `half` says when the pace is known two years out and half still aren't decided. */
export const HALF_LATER = "later";
const MONTH_DAYS = 30.44;
/** Forms with a sum of their own. */
const OWN_LINE: readonly string[] = ["N-400"];

export interface MonthOutlook {
  /** The month filed. */
  month: string;
  /** Decided so far, of 100. */
  now: number;
  /** Decided by each of the form's horizons, of 100; null past the months the pace is known for. */
  by: (number | null)[];
  /** The month half are decided, or "later" when that's past `HALF_REACH`; null when they already are, or when the pace isn't known that far. */
  half: string | null;
}

export interface FormOutlook {
  form: string;
  /** Set when the figures are one kind of I-485's. */
  filedWith?: FiledWith;
  /** The month the figures stand in, `YYYY-MM`. */
  asOf: string;
  /** The days the pace was counted over. */
  days: number;
  /** Months ahead, and how far off the sum was there on average, in cases of 100. */
  horizons: { months: number; missed: number }[];
  /** Newest first. */
  months: MonthOutlook[];
}

const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Null for a form with too little to go on, or whose sum doesn't hold. `filedWith` asks for one kind of I-485, worked
 * out from that kind alone; before a load has written the kinds it's ignored, and the answer is every I-485's.
 */
export function estimateMonthsAhead(odds: OpenOddsDoc | null, sample: SampleMonthsDoc | null, form: string, filedWith?: FiledWith | null): FormOutlook | null {
  if (filedWith && form === "I-485") {
    const [kindOdds, kindSample] = [oddsOfKind(odds, filedWith), sampleOfKind(sample, filedWith)];
    if (kindOdds && kindSample) {
      const own = estimateMonthsAhead(kindOdds, kindSample, form);
      return own && { ...own, filedWith };
    }
  }
  if (!odds?.forms[form] || !sample || OWN_LINE.includes(form)) return null;
  const days = spanDays(odds);
  const waiting = new Map(odds.forms[form].map(([m, n, approved, ended]) => [monthIndex(m), { n, left: approved + ended }]));
  const open = new Map(monthProgress(sample, form, Number.POSITIVE_INFINITY).flatMap((r) => (meetsFloor("share", r.counted) ? [[monthIndex(r.month), r.open] as const] : [])));

  /** The share of a filing month's waiting cases decided in one month, at the pace of the last weeks. */
  const leaves = (at: number): number | null => {
    const three = [at - 1, at, at + 1].flatMap((i) => waiting.get(i) ?? []);
    const n = three.reduce((s, r) => s + r.n, 0);
    return n < WAITING_MIN ? null : 1 - (1 - three.reduce((s, r) => s + r.left, 0) / n) ** (MONTH_DAYS / days);
  };
  /** Of the cases still open in a filing month, the share still open `ahead` months on. */
  const stays = (at: number, ahead: number): number | null => {
    let left = 1;
    for (let i = 1; i <= ahead; i++) {
      const gone = leaves(at - i);
      if (gone === null) return null;
      left *= 1 - gone;
    }
    return left;
  };

  const filed = [...open.keys()].sort((a, b) => b - a);
  const newest = filed.filter((at) => stays(at, 1) !== null).slice(0, CHECKED_ON);
  const horizons = HORIZONS.flatMap(({ months, most }) => {
    const off = newest.flatMap((at) => {
      const [left, older] = [stays(at, months), open.get(at - months)];
      return left === null || older === undefined ? [] : [100 * Math.abs(open.get(at)! * left - older)];
    });
    return off.length >= CHECKED_LEAST && mean(off) <= most ? [{ months, missed: Math.max(1, Math.round(mean(off))) }] : [];
  });
  if (!NEEDED.every((n) => horizons.some((h) => h.months === n))) return null;

  const asOf = sample.as_of.slice(0, 7);
  const halfBy = (at: number): string | null => {
    if (open.get(at)! <= 0.5) return null;
    for (let i = 1; i <= HALF_REACH; i++) {
      const left = stays(at, i);
      if (left === null) return null;
      if (open.get(at)! * left <= 0.5) return monthFromIndex(monthIndex(asOf) + i);
    }
    return HALF_LATER;
  };
  const months = filed.slice(0, MONTHS_KEPT).flatMap((at) => {
    const by = horizons.map(({ months: ahead }) => {
      const left = stays(at, ahead);
      return left === null ? null : Math.round(100 * (1 - open.get(at)! * left));
    });
    return by[0] === null ? [] : [{ month: monthFromIndex(at), now: Math.round(100 * (1 - open.get(at)!)), by, half: halfBy(at) }];
  });
  return months.length > 0 ? { form, asOf, days, horizons, months } : null;
}

/** A form's answer for every case, and for an I-485 each kind's beside it; `byKind` is null until the kinds are held. */
export interface OutlookSet {
  all: FormOutlook | null;
  byKind: Readonly<Record<FiledWith, FormOutlook | null>> | null;
  /** The filing months a kind has no answer ahead for, with how many are decided so far, of 100. */
  soFar?: Readonly<Record<FiledWith, Readonly<Record<string, number>>>>;
}

/** Every filing month's share decided so far, of 100, newest first, where enough were counted. */
const decidedShares = (sample: SampleMonthsDoc | null, form: string): [string, number][] =>
  (sample ? monthProgress(sample, form, Number.POSITIVE_INFINITY) : [])
    .filter((r) => meetsFloor("share", r.counted))
    .sort((a, b) => monthIndex(b.month) - monthIndex(a.month))
    .slice(0, MONTHS_KEPT)
    .map((r) => [r.month, Math.round(100 * (1 - r.open))]);

const perKind = <T,>(of: (kind: FiledWith) => T) => Object.fromEntries(FILED_WITH.map((k) => [k, of(k)])) as Record<FiledWith, T>;

export function outlookSet(odds: OpenOddsDoc | null, sample: SampleMonthsDoc | null, form: string): OutlookSet {
  const all = estimateMonthsAhead(odds, sample, form);
  if (form !== "I-485" || !odds?.kinds?.[form] || !sample?.kinds?.[form]) return { all, byKind: null };
  const byKind = perKind((k) => estimateMonthsAhead(odds, sample, form, k));
  const soFar = perKind((k) => {
    const ahead = new Set(byKind[k]?.months.map((m) => m.month));
    return Object.fromEntries(decidedShares(sampleOfKind(sample, k), form).filter(([month]) => !ahead.has(month)));
  });
  return { all, byKind, soFar };
}

/** Past this many of 100 decided there's nothing left to say about the rest. */
const NEARLY_ALL = 95;

/** A share of 100 filed, never a clean 0 or 100 the counts don't have. */
const of100 = (n: number) => (n <= 0 ? "Under 1 of 100" : n >= 99 ? "Nearly all" : `${n} of 100`);

export interface OutlookView {
  headline: string;
  /** The words naming the kind the figures are for, when they're one kind's: "filed with an I-130". */
  kind?: string;
  /** Decided now, then at each horizon. */
  bars: { key: string; when: string; share: number; text: string; now: boolean }[];
  /** What the figures assume, and how far off the sum has been. */
  basis: string;
}

/** One filing month's answer in words, or null when the form's months don't hold it or nearly all are decided. */
export function outlookView(outlook: FormOutlook, month: string): OutlookView | null {
  const row = outlook.months.find((m) => m.month === month);
  if (!row || row.now >= NEARLY_ALL) return null;
  const name = (m: string) => monthYear(m) ?? m;
  const ahead = outlook.horizons.flatMap(({ months, missed }, i) => {
    const share = row.by[i];
    return share == null ? [] : [{ months, missed, share, when: name(shiftMonth(outlook.asOf, months)) }];
  });
  const [first, last] = [ahead[0]!, ahead[ahead.length - 1]!];
  const kind = outlook.filedWith && FILED_WITH_WORDS[outlook.filedWith];
  const those = kind ? ` of those ${kind}` : "";
  const headline = row.half === null
    ? `${of100(last.share)}${kind ? ` ${kind}` : ""} are decided by ${last.when}, at this pace.`
    : row.half === HALF_LATER
      ? `Half${those} aren't decided within two years, at this pace.`
      : `Half${those} are decided by about ${name(row.half)}.`;
  const off = [...new Set([first, last])].map((a) => `${a.missed} at ${a.months} months`);
  return {
    headline,
    ...(kind ? { kind } : {}),
    bars: [
      { key: "now", when: "Now", share: row.now, text: of100(row.now), now: true },
      ...ahead.map((a) => ({ key: `${a.months}`, when: `By ${a.when}`, share: a.share, text: of100(a.share), now: false })),
    ],
    basis: `If USCIS keeps the pace of the last ${formatInt(outlook.days)} days. We work out the same sum for the newest filing months and set it against where the older ones stand today: it's off by about ${off.join(" and ")}, of every 100.`,
  };
}

/** What's certain about one kind's filing month when there's no answer ahead: how many are decided so far. Null when too few were counted. */
export function kindSoFar(set: OutlookSet, kind: FiledWith, month: string): { line: string; rest: string | null } | null {
  const share = set.soFar?.[kind][month] ?? set.byKind?.[kind]?.months.find((m) => m.month === month)?.now;
  if (share === undefined) return null;
  return {
    line: `${of100(share)} I-485s ${FILED_WITH_WORDS[kind]} in ${monthYear(month) ?? month} are decided so far.`,
    rest: share >= NEARLY_ALL ? null : "We can't say yet when the rest will be: our estimates for these haven't held up.",
  };
}
