/**
 * How fast DOL is deciding, and what that implies for one case.
 *
 *   day   = today + (cases ahead / calendar pace over the window) + late December's slower days
 *   band  = cases ahead / {p90, p10} weekday pace, floored, late-heavy
 *
 * It was backtested across ~88,000 predictions before being written down,
 * and it has ZERO fitted parameters: a count divided by a measured rate, with
 * a band from that rate's own spread. Every number in it can be pointed at in
 * the data.
 *
 * THE BAND IS A PACE SCENARIO, NOT A CONFIDENCE INTERVAL. Its measured
 * coverage is well under 80% (the nightly backtest measures it, and the caveat
 * quotes that figure: see `rangeCaveat` in queueEstimate.ts).
 * Any surface rendering it must say so; calling it "80% confident" is the
 * single most checkable false claim a queue estimator can make.
 *
 * WHERE `days` COMES FROM. The backtest fed it from DOL's own
 * `decision_date` in the quarterly disclosure files, which end at the last
 * published quarter, so "the last 28 days" never exists in them. Production
 * feeds it from the sweep's observed decisions, dated by when OUR SWEEP SAW a
 * case become final. The two ranges do not overlap, so the substitution is
 * checked against an independent published daily series instead (see
 * `estimateQueueDecision`), and against outcomes once DOL publishes a
 * quarter the event log covers.
 */

import { dayFromNumber, dayNumber } from '../../time';

/** Below this many usable weekdays the pace is not measurable. */
export const MIN_WEEKDAYS = 6;

/*
 * ONE RULE, MEASURED THREE WAYS (Dec 14 2026). The date is the cases ahead over the calendar pace the window
 * measured, holidays and all, plus the days late December's slowdown adds. Nothing else is walked.
 *
 * From Nov 4 to Dec 14 2026 the site walked DOL's calendar instead: a federal holiday as a closed day, the Friday
 * after Thanksgiving at 0.43, December 21 to 31 and January 2 to 5 at 0.67. Replayed on the scorecard's own frozen
 * predictions (estimate_predictions, the cases-ahead count each was recorded with, normal cases only), the flat
 * pace was closer on the same cases: from Nov 4, 194 graded, typically 4.5 days off against 6, 80% within a week
 * against 72%, its dates 4 days after DOL's decisions in the middle case against 5; over all 692 graded since Sep 26, 0.4 days closer on average (95%
 * interval 0.13 to 0.67, resampled by record day). The nightly backtest's start days agreed (the flat pace closer on
 * six of twelve, the walk on three). Shorter windows (14, 21, 28 days) and recency weighting (half-lives of 7 and
 * 14 days) gained nothing.
 *
 * On DOL's own ten seasons, 2015 to 2024 (dol-disclosure, each season scored with the shares of the other nine, 540
 * starts of 10 to 90 days' work), walking the holidays alone gained nothing over the flat pace (9.3 against 9.4 days
 * off on average); the whole gain was late December's: typically 6 days off against 7, and from Nov 20 starts 5
 * against 7. The Friday after Thanksgiving lost on our own predictions, and January 2 to 5 gained nothing in DOL's
 * files (three seasons of ten ran above a normal day). So December 21 to 31 is the one season kept.
 *
 * scripts/lib_pace_walk.py is the twin; scripts/fixtures/pace_walk.json holds both to the same answers.
 */
/**
 * A weekday from December 21 to 31 decides this share of a normal one's cases: the median of the ten seasons 2015
 * to 2024 in DOL's own disclosure files, against the working days of the five weeks before Thanksgiving. Nine of
 * the ten ran at 0.72 or less.
 */
export const LATE_DECEMBER = 0.67;

const MS_PER_DAY = 86_400_000;

/** A weekday's share of a normal one's decisions on a day number: LATE_DECEMBER from December 21 to 31, else 1. */
function shareOfDay(day: number): number {
  const d = new Date(day * MS_PER_DAY);
  const dow = d.getUTCDay();
  return d.getUTCMonth() === 11 && d.getUTCDate() >= 21 && dow !== 0 && dow !== 6 ? LATE_DECEMBER : 1;
}

/** A weekday's share of a normal one's decisions on an ISO date (a weekend day is always 1). */
export function seasonFactor(iso: string): number {
  return shareOfDay(dayNumber(iso));
}

/**
 * The days late December's slowdown adds to `cases` of work at `rate` a calendar day, starting the day after
 * `today` (a day number): the day the work clears with each December 21 to 31 weekday at its share, less the day it
 * clears without. Zero when the work clears before December 21, or past the horizon.
 */
export function yearEndDays(today: number, cases: number, rate: number): number {
  if (!(rate > 0) || !(cases > 0)) return 0;
  let plainLeft = cases;
  let slowLeft = cases;
  let plain = 0;
  for (let i = 1; i <= MAX_HORIZON_DAYS; i++) {
    if (plain === 0) {
      plainLeft -= rate;
      if (plainLeft <= 0) plain = i;
    }
    slowLeft -= rate * shareOfDay(today + i);
    // A share is never above 1, so the slowed work never clears before the plain work.
    if (slowLeft <= 0) return i - plain;
  }
  return 0;
}

/** A day under this share of the weekday median is a holiday or a shutdown. */
export const COLLAPSE_FRACTION = 0.15;

/** Beyond this many days out we refuse rather than pretend. */
export const MAX_HORIZON_DAYS = 1400;

/**
 * The band may never be narrower than this share of the predicted horizon.
 *
 * WHY A FLOOR AT ALL. The band is built from the spread of DOL's recent daily
 * pace, so a fortnight where DOL ran at a metronome produces fast == slow and
 * the band collapses - one day wide at four months out. Stable recent pace is
 * not a certain forecast, and taking the FULL observed range of daily pace
 * still only reaches 44-72% coverage, because queue movement, audits and DOL
 * behaviour are not in the pace at all.
 *
 * Swept against ~82,000 backtest predictions rather than picked:
 *
 *   fraction   0-2mo  2-4mo  4-6mo   overall   widest band
 *     0.25      38%    47%    48%      48%        78d
 *     0.40      39%    50%    51%      51%        78d
 *     0.55      41%    53%    57%      56%        89d   <- chosen
 *     0.70      46%    60%    70%      64%       110d
 *
 * 0.55 is the most coverage available while the widest band stays under 90
 * days. Going to 0.70 buys 8 points and costs 21 days of width.
 *
 * AND AT 0.55 THE FLOOR BINDS AT EVERY HORIZON, so read the first paragraph
 * carefully: the band is in practice `0.55 x horizon` grown late-heavy, and
 * the p10/p90 spread decides only how that growth splits, not how wide it is.
 * The measured spread runs 35-52% of the horizon, entirely below the floor -
 * verified against production, where a 110-day horizon gave 37
 * days from the spread and 61 from the floor. That is a defensible choice
 * because 0.55 was swept rather than picked, but it is a constant fraction
 * with a measured justification, not a live measurement, and it must not be
 * described to a reader as the latter.
 */
export const MIN_BAND_FRACTION = 0.55;

/** A band narrower than a week is noise whatever the horizon. */
export const MIN_BAND_DAYS = 7;

/**
 * No range is wider than this (owner's call, Oct 8 2026: as accurate as can be
 * measured, and bounded). Wider is cut to a third before the date and two
 * thirds after, the split the measured ranges show. Before the cap the pace
 * rule gave a case filed this week about 76 days.
 */
export const MAX_BAND_DAYS = 60;

/** Cut a range to MAX_BAND_DAYS around its date, never opening before `floor`. */
export function boundRange(day: number, early: number, late: number, floor: number): [number, number] {
  let e = Math.min(day, Math.max(floor, early));
  let l = Math.max(day, late);
  if (l - e > MAX_BAND_DAYS) {
    const before = Math.min(day - e, Math.round(MAX_BAND_DAYS / 3));
    e = day - before;
    l = Math.min(l, day + (MAX_BAND_DAYS - before));
  }
  return [e, l];
}

/**
 * boundRange over ISO days: the range around `date` as printed, no wider than MAX_BAND_DAYS and never opening before
 * tomorrow. A model that gives no range, or one end of it, keeps what it gave.
 */
export function boundISO(date: string, earliest: string | null, latest: string | null, today: string): [string | null, string | null] {
  if (!earliest || !latest) return [earliest, latest];
  const [e, l] = boundRange(dayNumber(date), dayNumber(earliest), dayNumber(latest), dayNumber(today) + 1);
  return [dayFromNumber(e), dayFromNumber(l)];
}

/**
 * One calendar day of decisions.
 *
 * `dayOfWeek` is 0 = Sunday through 6 = Saturday, matching `Date#getUTCDay`.
 * Pass every calendar day in the window INCLUDING zeros; a missing day and a
 * day with no decisions are different facts and only the caller knows which.
 */
export interface DecisionDay {
  dayOfWeek: number;
  n: number;
  /**
   * The ISO date. With it a December 21 to 31 weekday is counted back to a normal day's (LATE_DECEMBER), so a window
   * holding the slowdown doesn't lower the pace January's dates are divided by; without it, every day counts as is.
   */
  date?: string;
}

export interface MeasuredPace {
  /** Decisions per CALENDAR day - the rate a horizon is divided by. */
  pace: number;
  /** p90 weekday rate, scaled onto the calendar rate. The optimistic edge. */
  fast: number;
  /** p10 weekday rate, scaled onto the calendar rate. The pessimistic edge. */
  slow: number;
  weekdayMean: number;
  weekendMean: number;
  weekdaysUsed: number;
  daysUsed: number;
}

/**
 * Measure DOL's recent decision rate, or refuse.
 *
 * Returns null whenever the window cannot support a rate. Refusing is the
 * point: a fabricated pace propagates into a date a person plans around.
 */
export function measurePace(days: readonly DecisionDay[]): MeasuredPace | null {
  const weekdays: number[] = [];
  for (const d of days) {
    if (d.dayOfWeek !== 0 && d.dayOfWeek !== 6) weekdays.push(d.n);
  }
  if (weekdays.length < MIN_WEEKDAYS) return null;
  const sorted = [...weekdays].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  if (!(median > 0)) return null;

  /*
   * THE CENTRAL RATE IS A PLAIN CALENDAR MEAN OVER EVERY OBSERVED DAY.
   *
   * Not (weekdayMean * 5 + weekendMean * 2) / 7 from a weekday mean that
   * EXCLUDES collapsed days: that reads 11% high, and the error is
   * structural rather than small. Dropping Labor Day from the weekday
   * average produces "a typical working weekday", and projecting five of
   * those into every future week silently assumes no future week contains a
   * holiday. Against an independent published daily series over 16
   * overlapping days, the raw counts agree to within 1% while that
   * reconstruction reads 11% high: the data is right, the projection is not.
   *
   * Federal holidays are a normal part of the calendar and belong in a
   * calendar rate. Only a SUSTAINED collapse - three or more consecutive
   * near-dead days, i.e. a shutdown - is excluded, because that is not a
   * rate at all.
   */
  const runLen: number[] = [];
  let run = 0;
  for (const d of days) {
    if (d.n < median * COLLAPSE_FRACTION) run++;
    else run = 0;
    runLen.push(run);
  }
  // Walk back so every day of a collapse carries the run's full length, not
  // just its position within it: a run is only recognisable from its end.
  for (let i = days.length - 2; i >= 0; i--) {
    const here = runLen[i] ?? 0;
    const next = runLen[i + 1] ?? 0;
    if (next > here && here > 0) runLen[i] = next;
  }
  const kept = days.filter((_, i) => (runLen[i] ?? 0) < 3);
  const keptWd = kept.filter((d) => d.dayOfWeek !== 0 && d.dayOfWeek !== 6);
  const keptWe = kept.filter((d) => d.dayOfWeek === 0 || d.dayOfWeek === 6);
  if (keptWd.length < MIN_WEEKDAYS) return null;
  // A window with no weekend day in it means the feed is broken, not that DOL
  // worked every weekend. Refuse rather than project a weekday rate across
  // calendar days that include weekends.
  if (keptWe.length < 2) return null;

  // A dated December 21 to 31 weekday counts as the normal day it stands for: the slowdown is added where a date
  // crosses it (yearEndDays), so it must not also lower the pace measured over it.
  const wdAll = keptWd.reduce((a, d) => a + (d.date ? d.n / seasonFactor(d.date) : d.n), 0) / keptWd.length;
  const weAll = keptWe.reduce((a, d) => a + d.n, 0) / keptWe.length;
  // The 5:2 mix, not the window's own mix, so an unbalanced window cannot
  // tilt the rate. Holidays stay IN the weekday population on purpose: the
  // window's holidays stand for the ones ahead (Dec 14 2026: walking each
  // holiday as a closed day measured no better on DOL's own ten seasons and
  // worse on our frozen predictions).
  const pace = (wdAll * 5 + weAll * 2) / 7;

  /*
   * The band comes from the WEEKDAY spread, because that is where DOL's
   * variation lives - a weekend is quiet by definition, not by effort. Each
   * weekday quantile is converted onto the calendar rate by the same ratio
   * the central rate carries, so fast/slow stay on one scale with `pace`.
   */
  const activeWd = sorted.filter((x) => x >= median * COLLAPSE_FRACTION);
  if (activeWd.length < MIN_WEEKDAYS) return null;
  const wdMean = activeWd.reduce((a, b) => a + b, 0) / activeWd.length;
  const q = (p: number): number =>
    activeWd[Math.floor(p * (activeWd.length - 1))] ?? 0;
  const scale = pace / wdMean;

  return {
    pace,
    fast: q(0.9) * scale,
    slow: q(0.1) * scale,
    weekdayMean: wdMean,
    weekendMean: weAll,
    weekdaysUsed: activeWd.length,
    daysUsed: kept.length,
  };
}

export type PaceRefusal =
  | "stale-data"
  | "side-queue"
  | "overdue"
  | "unknown-case"
  | "pace-unmeasurable"
  | "beyond-horizon";

/**
 * A range the nightly backtest measured for one distance from today
 * (scripts/backtest_queue.py, perm_docs['estimator_backtest'].rangeModel):
 * the middle 80% of how far real decisions landed from our date, for dates
 * between `fromDays` and `toDays` out. Only measured distances are passed in;
 * every other distance keeps the pace rule below.
 */
export interface MeasuredRangeRow {
  fromDays: number;
  toDays: number;
  /** Days before the date the range opens, zero or negative. */
  earlyDays: number;
  /** Days after the date the range closes, zero or positive. */
  lateDays: number;
}

export interface PaceEstimateInput {
  /** Days since the epoch. Day numbers, never Date objects. */
  today: number;
  /** Undecided cases filed before this one, or null when unknown. */
  casesAhead: number | null;
  pace: MeasuredPace | null;
  /** The case's current DOL status, uppercased as DOL spells it. */
  status: string;
  /** Positive = behind the frontier, negative = the queue has passed it. */
  monthsBehindFrontier: number | null;
  /** How long ago our sweep last read DOL, in days. */
  sweepAgeDays: number;
  /** Measured ranges by distance; a distance not listed uses the pace rule. */
  measuredRange?: readonly MeasuredRangeRow[] | null;
}

export type PaceEstimate =
  | { kind: "refused"; reason: PaceRefusal; detail?: string; status?: string; rawDays?: number }
  | {
      kind: "queue-clear";
      casesAhead: number;
      pace: number;
      medianDays: number;
      p75Days: number;
      p90Days: number;
      detail: string;
    }
  | {
      kind: "estimate";
      /** Days since the epoch. */
      day: number;
      early: number;
      late: number;
      casesAhead: number;
      rawDays: number;
      pace: number;
      /** Where the range came from: a measured distance, or the pace rule. */
      rangeFrom: "measured" | "pace";
      /** Of `rawDays`, the days late December's slowdown adds (yearEndDays). Zero for a wait that ends before Dec 21. */
      holidayDays: number;
    };

/**
 * Turn a measured pace and a queue position into a day, a band, or a refusal.
 *
 * The refusals come first and in the order a reader would ask them, because
 * every one of them is a case where a date would be actively misleading
 * rather than merely uncertain.
 */
export function estimateByPace(input: PaceEstimateInput): PaceEstimate {
  const { today, casesAhead, pace, status, monthsBehindFrontier, sweepAgeDays } =
    input;

  if (sweepAgeDays > 3) {
    return {
      kind: "refused",
      reason: "stale-data",
      detail: `Our newest reading of DOL is ${sweepAgeDays} days old.`,
    };
  }
  if (status && status !== "ANALYST REVIEW") {
    return {
      kind: "refused",
      reason: "side-queue",
      status,
      detail: `A case in ${status} is not in filing order; DOL publishes a separate queue for it.`,
    };
  }
  if (monthsBehindFrontier !== null && monthsBehindFrontier < 0) {
    return {
      kind: "refused",
      reason: "overdue",
      detail: `DOL's queue passed your filing month about ${Math.abs(monthsBehindFrontier)} month(s) ago.`,
    };
  }
  if (casesAhead === null) return { kind: "refused", reason: "unknown-case" };
  if (!pace) {
    return {
      kind: "refused",
      reason: "pace-unmeasurable",
      detail: "Too few working days observed to measure DOL's pace.",
    };
  }

  /*
   * A case with almost nothing ahead of it is NOT about to be decided.
   * Actual days to decision, by how much work sits ahead (31 origins, real
   * outcomes):
   *
   *   queue ahead      n       p25   MEDIAN    p75    p90
   *   <1 day          708       12      34      81    149
   *   1-3 days      1,504        6      18      44     99
   *   3-10 days     5,057        5      12      26     52
   *   10-30 days   14,201       13      23      37     60
   *
   * The relationship is U-shaped. A case with LESS than a day's work ahead
   * waits LONGER (median 34) than one with three to ten days (median 12),
   * because "nothing ahead and still pending" is what being stuck looks
   * like: an audit, an RFI, something outside filing order the queue cannot
   * see. The branch is named for what is true (the queue is clear) rather
   * than for what is not (a decision is imminent).
   *
   * Compare against `pace.pace`, never the pace object: an object coerces to
   * NaN and the branch would never run.
   */
  if (casesAhead <= pace.pace) {
    return {
      kind: "queue-clear",
      casesAhead,
      pace: pace.pace,
      medianDays: 34,
      p75Days: 81,
      p90Days: 149,
      detail:
        "DOL has essentially cleared the filing queue ahead of you. Cases " +
        "in this position were decided in a median of 34 days, though a " +
        "quarter took more than 81 - a case that reaches the front and " +
        "stays pending is usually held by something outside filing order.",
    };
  }

  // THE ONE RULE (see LATE_DECEMBER): the cases ahead over the calendar pace, plus the days late December's
  // slowdown adds when the wait crosses it. The page's "N decisions a day" is the very rate divided by.
  const holidayDays = yearEndDays(today, casesAhead, pace.pace);
  const rawDays = Math.round(casesAhead / pace.pace) + holidayDays;
  /** The day an edge's rate (a calendar rate, like `pace.fast`) clears the queue, by the same rule. */
  const edge = (rate: number): number => today + Math.round(casesAhead / rate) + yearEndDays(today, casesAhead, rate);
  if (rawDays > MAX_HORIZON_DAYS) {
    return {
      kind: "refused",
      reason: "beyond-horizon",
      rawDays,
      detail: "The queue ahead is longer than anything we can measure against.",
    };
  }

  const day = today + rawDays;
  /*
   * A MEASURED RANGE WINS where one exists. The pace rule below held for
   * under half of real decisions near the front (the nightly backtest), and
   * the measured one is where DOL's recent decisions at this distance landed.
   */
  const row = input.measuredRange?.find((r) => r.fromDays <= rawDays && rawDays <= r.toDays);
  if (row) {
    const [early, late] = boundRange(day, day + Math.min(0, row.earlyDays), day + Math.max(0, row.lateDays), today + 1);
    return { kind: "estimate", day, early, late, casesAhead, rawDays, pace: pace.pace, rangeFrom: "measured", holidayDays };
  }
  let early = edge(pace.fast);
  let late = edge(pace.slow);
  const floor = Math.max(MIN_BAND_DAYS, Math.round(rawDays * MIN_BAND_FRACTION));
  if (late - early < floor) {
    /*
     * GROW LATE-HEAVY. Measured over 82,000 backtest predictions the misses
     * are consistently more often late than early (23% vs 35% at the near
     * horizon): a case gets delayed by an audit or an RFI, it is never
     * decided sooner than the queue allows. A symmetric floor therefore
     * spends half its width on the side the truth rarely lands. One third
     * early, two thirds late.
     */
    const grow = floor - (late - early);
    early -= Math.round(grow / 3);
    late += Math.round((grow * 2) / 3);
  }
  // A pending case cannot be decided in the past, the band must bracket the
  // estimate even when a clip moved an edge, and no band passes the cap.
  [early, late] = boundRange(day, early, late, today + 1);

  return {
    kind: "estimate",
    day,
    early,
    late,
    casesAhead,
    rawDays,
    pace: pace.pace,
    rangeFrom: "pace",
    holidayDays,
  };
}
