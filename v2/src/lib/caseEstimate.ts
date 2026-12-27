/**
 * The per-case decision estimate: cohort models, adjusted for the stage the
 * case is actually at.
 *
 * COMPOSITION, NOT A NEW MODEL. The models come from the canonical
 * `estimateQueueDecision` (the same composite the timeline calculator
 * renders); the stage placement comes from `queueForecast`'s measured
 * percentile table (RFI sits at its cohort's p90, a hold at p75, appeals get
 * no percentile at all). This file only decides which piece speaks for one
 * concrete case, and where the honest answer is a refusal.
 *
 * THE ESTIMATE IS LABELED AS AN ESTIMATE, EVERYWHERE IT RENDERS. The case
 * page's first block is still the federal record; this is the block after
 * it, and it never upgrades a cohort statistic into a promise about the
 * case. The page's remaining structural refusal - no odds scoring - stands:
 * a date window from a named model is checkable, "87% chance of approval"
 * is not.
 */

import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns";

import {
  boundISO,
  estimateQueueDecision,
  estimateRfiCase,
  MAX_BAND_DAYS,
  RFI_STATUS,
  type EstimateModelId,
  type MeasuredPace,
  type PassedRange,
  type RangeCoverage,
  type RfiClock,
  type RfiDay,
} from "@/lib/perm";
import {
  COHORT_PERCENTILE_FACTOR,
  placeCaseInCohort,
} from "@/lib/queueForecast";
import { PERM_PASSED_AHEAD } from "@convex/lib/expectedStage";
import { passedRangeText } from "@/lib/rangeCoverage";
import type { StragglerRates } from "@/lib/stragglerRates";
import type { EstimatorData } from "@/lib/db/estimate";

export interface CaseEstimateInput {
  /**
   * Measured stage ages from `stage_stats`, keyed by status. Optional: absent,
   * `placeCaseInCohort` falls back to its own table, which is what shipped
   * before this existed.
   */
  measuredStageAges?: ReadonlyMap<string, number>;
  /**
   * Where cases at this status have actually been observed to go next, as a
   * share of the exits we watched. Optional and often absent.
   */
  stageExit?: { to: string; share: number; observed: number } | null;
  /**
   * How long this stage has actually been taking, or null while too few of the
   * cases we watched enter it have left for the median to be observed. Turns
   * itself on when the data supports it; nothing here needs a flag.
   */
  stageDuration?: {
    p50: number;
    eligible: number;
    entered: number;
    windowDays: number;
  } | null;
  /** The case's filing date, `YYYY-MM-DD`, or null when unknown. */
  filingDate: string | null;
  /** Live DOL status, or null. */
  status: string | null;
  isFinal: boolean;
  estimator: Pick<
    EstimatorData,
    "frontier" | "cohorts" | "frontierAdvance"
  > | null;
  /**
   * Undecided cases filed before this one, from the live census, or null.
   *
   * With it the decision-pace model runs and leads; without it the estimate
   * falls back to the month-granular models exactly as it did before. Never
   * approximated here - the census is the only thing that can count it.
   */
  casesAhead?: number | null;
  /**
   * DOL's measured decision rate and how long ago we measured it.
   *
   * `sweepAgeDays` is passed through rather than checked here because the
   * calculator's own refusal ladder owns that decision, and duplicating it
   * is how two surfaces end up disagreeing about whether a case is datable.
   */
  decisionPace?: MeasuredPace | null;
  sweepAgeDays?: number | null;
  /**
   * How fast DOL is deciding the in-line cases its queue has passed, measured
   * nightly, or null when that measurement is stale or thin. A case in analyst
   * review behind the queue uses it, and one with no status known while DOL's
   * average still names a day ahead for it.
   */
  stragglers?: StragglerRates | null;
  /** The nightly backtest's measurement of the printed range, quoted in its caveat. */
  rangeCoverage?: RangeCoverage | null;
  /**
   * For a case at RFI ISSUED: the day it entered RFI, who says so (our sweep,
   * unless named), and the RFI clock the nightly backtest measures. With the
   * day and the clock, the case is dated from its own RFI day
   * (estimateRfiCase); without either, it gets what it got before.
   */
  rfi?: { enteredOn: string | null; from?: RfiDay["from"]; clock: RfiClock | null } | null;
  /** `YYYY-MM-DD`, injected so the function stays pure. */
  today: string;
}

export type CaseEstimate =
  | {
      kind: "date";
      /**
       * WHICH model produced the date and band.
       *
       * The UI needs it because a band's MEANING comes from its model, and
       * these are not the same kind of claim. `decision-pace` gives either
       * a range the nightly backtest measured for that distance or, where
       * none is measured yet, a pace scenario that held for under half of
       * real decisions; its caveat quotes which and how often it held.
       * `queue-advance` gives the spread of DOL's own observed frontier
       * movement. Labelling them the same way is how a scenario gets read as
       * a confidence interval.
       */
      modelId: EstimateModelId;
      /** decision-pace only: whether the range was measured or the pace rule's. */
      rangeFrom?: "measured" | "pace";
      /** Stage-adjusted central estimate, `YYYY-MM-DD`. */
      estimatedDate: string;
      /** The unadjusted model date, for the delta line. */
      modelDate: string;
      earliestDate: string | null;
      latestDate: string | null;
      /** A case in review that DOL's queue has passed only: how often the range has held for one, once checked. */
      held?: PassedRange;
      /**
       * Its near words' first day (convex/lib/expectedStage.ts), only on a date tested near its day: a case in line
       * dated by DOL's pace, or one answering a request. A hold's and a cohort's date carry none.
       */
      opens?: string | null;
      /** DOL's queue has passed this case. */
      passed?: boolean;
      /** Stage-adjusted calendar days from filing. */
      totalDays: number;
      /**
       * decision-pace only: the days of the wait that come from DOL's calendar, counted by the model as it walks
       * it (closed on federal holidays, slower around Thanksgiving and the year's end). Absent when there are none.
       */
      holidayDays?: number;
      /** Which model produced the base figure. */
      modelLabel: string;
      basis: string;
      source: string;
      /** Null when the status is unmeasured and the estimate is unadjusted. */
      stage: { percentile: number; note: string } | null;
      caveats: string[];
    }
  | {
      kind: "no-date";
      /** Why no date exists for this case, in one sentence. */
      note: string;
      /** The note names a day that, once saved on the case, would date it. */
      asks?: true;
      /**
       * A measured waiting time, and WHOSE it is.
       *
       * Two producers mean different things: the stage branch carries the
       * measured population mean for the stage (170 to 714 days, from
       * queueForecast), and the overdue branch carries `today - this case's
       * filing date`. One sentence for both ("Cases at this stage have been
       * pending a measured average of N days") would present one case's own
       * wait as a population average, and nobody would notice, because both
       * numbers are in the same range and both look plausible. The
       * discriminator is here so the copy cannot claim more than the number
       * is.
       */
      age:
        | { of: "stage"; days: number }
        | { of: "this-case"; days: number };
      /**
       * What usually happens NEXT at this stage, when we have watched enough
       * exits to say. This is the most useful true thing available to a reader
       * whose case has no date: of the RFI exits observed, about nine in ten
       * return to ANALYST REVIEW rather than to a decision, so an RFI is a
       * detour back into the ordinary queue and not an endpoint.
       *
       * Destinations only. The event log cannot see an entry from before it
       * opened, so it can say WHERE a case goes and nothing about how
       * long it takes to get there.
       */
      nextStep?: { to: string; share: number; observed: number } | null;
      /** Measured time at this stage, once enough watched entrants have left. */
      stageDuration?: {
        p50: number;
        eligible: number;
        entered: number;
        windowDays: number;
      } | null;
    };

/**
 * Build the estimate for one case, or null when nothing defensible exists.
 *
 * Null - never a guess - for: a decided case (nothing left to estimate), a
 * case with no filing date (A- numbers cannot be date-decoded), missing
 * estimator data (deploy skew), or a month no model can speak to.
 */
export function buildCaseEstimate(input: CaseEstimateInput): CaseEstimate | null {
  if (input.isFinal) return null;
  if (!input.filingDate || !/^\d{4}-\d{2}-\d{2}$/.test(input.filingDate)) return null;

  // A decision already EXISTS for this case - the outcome just hasn't
  // settled into the live status yet. Offering "when could this be decided"
  // here would estimate an event that has already happened, which is the
  // most checkably-wrong sentence this page could print. Caught on the first
  // rendered QA pass against a real case in exactly this state.
  const canon = input.status?.trim().toUpperCase().replace(/\s+/g, " ");
  if (canon === "DETERMINATION ISSUED") return null;

  // AN RFI IS DATED FROM ITS OWN DAY (Oct 8 2026). It isn't in filing order,
  // so the cases-ahead date doesn't apply; the record does. Of the RFIs our
  // sweep followed from their first day, nearly all moved on day 31 of our
  // record (the 30-day response window, seen a day late), most went back to
  // analyst review, and DOL decided those a few days later.
  const clock = input.rfi?.clock ?? null;
  if (canon === RFI_STATUS && clock && input.rfi?.enteredOn) {
    const { enteredOn, from = "record" } = input.rfi;
    const r = estimateRfiCase({ enteredOn, from, today: input.today, clock });
    if (r.kind === "estimate") {
      const began = format(parseISO(enteredOn), "MMMM d, yyyy");
      const caveats = [
        clock.slowEndFrom === "measured"
          ? `The late end allows ${clock.slowEndDays} days after the 30, the slowest tenth of the RFIs we've followed.`
          : `The late end allows ${clock.slowEndDays} days after the 30, an immigration attorney's estimate, until our record has followed enough RFIs that long to measure it.`,
        "An employer can ask for more time, and DOL can ask a second time. Either moves the date" + (from === "record" ? ", and the status above will show it." : "."),
      ];
      if (clock.test && clock.test.decided >= 30 && clock.test.typicalMissDays !== null) {
        caveats.push(
          `Tested on ${clock.test.judged.toLocaleString("en-US")} RFIs from days it wasn't drawn from, the date was typically ${clock.test.typicalMissDays} ${clock.test.typicalMissDays === 1 ? "day" : "days"} off and ${Math.round(clock.test.insideShare * 100)}% were decided inside the range.`,
        );
      }
      return {
        kind: "date",
        modelId: "rfi-clock",
        estimatedDate: r.date,
        modelDate: r.date,
        earliestDate: r.earliest,
        latestDate: r.latest,
        opens: r.earliest,
        totalDays: differenceInCalendarDays(parseISO(r.date), parseISO(input.filingDate)),
        modelLabel: "Request for information",
        basis:
          (from === "record"
            ? `By our check of DOL's case status, DOL asked for information on this case on ${began}. `
            : `The request for information saved on this case came on ${began}, and it has no answer saved yet. `) +
          `Of the ${clock.watched.toLocaleString("en-US")} requests we've followed from their first day, nearly all moved on by day ${clock.leaveDays.p50} ` +
          `(the employer has 30 days to answer, and DOL's status shows the move a day later), most went back to analyst review, ` +
          `and DOL decided those a median ${clock.afterLeaveDays.p50} days later.`,
        source: "PERM Tracker, from DOL's status for every pending PERM case",
        stage: null,
        caveats,
      };
    }
    if (r.reason === "past-window") {
      return {
        kind: "no-date",
        note: r.detail,
        ...(from === "case" ? { asks: true } : {}),
        age: { of: "this-case", days: differenceInCalendarDays(parseISO(input.today), parseISO(input.filingDate)) },
        nextStep: input.stageExit ?? null,
        stageDuration: input.stageDuration ?? null,
      };
    }
  }

  // Appeals first: they are a different proceeding, and even a perfect cohort
  // model has no standing to date them. The measured age is the honest read.
  const place = placeCaseInCohort(input.status, input.measuredStageAges);
  if (place && place.percentile === null) {
    return {
      kind: "no-date",
      note: place.note,
      age: { of: "stage", days: place.observedAgeDays },
      nextStep: input.stageExit ?? null,
      stageDuration: input.stageDuration ?? null,
    };
  }

  if (!input.estimator) return null;

  const est = estimateQueueDecision({
    filingDate: input.filingDate,
    today: input.today,
    frontier: input.estimator.frontier,
    cohorts: input.estimator.cohorts,
    frontierAdvanceRate: input.estimator.frontierAdvance
      ? input.estimator.frontierAdvance.rate
      : null,
    casesAhead: input.casesAhead ?? null,
    decisionPace: input.decisionPace ?? null,
    sweepAgeDays: input.sweepAgeDays ?? null,
    rangeCoverage: input.rangeCoverage ?? null,
    frontierAdvanceRange:
      input.estimator.frontierAdvance &&
      input.estimator.frontierAdvance.slowest &&
      input.estimator.frontierAdvance.fastest
        ? {
            slowest: input.estimator.frontierAdvance.slowest,
            fastest: input.estimator.frontierAdvance.fastest,
          }
        : null,
  });

  // A CASE STILL IN LINE BEHIND THE QUEUE IS DATED BY THE RATE DOL IS
  // DECIDING EXACTLY THAT GROUP AT, even while DOL's published average would
  // still name a future day (Oct 7 2026). That average is filed + ~336 days,
  // a mean dragged out by audits, and on the day DOL moved past November 2025
  // it dated the 3,194 November cases still in analyst review typically 29
  // days late; the measured rate was typically 6 days off, and level or best
  // on every origin tested. scripts/backtest_queue.py re-measures it nightly
  // (its "passed" section).
  //
  // A CASE WITH NO STATUS KNOWN (saved without its DOL number) takes the same
  // date while DOL's average still names a day ahead for it. Replayed over the
  // cases DOL had passed on nine weekly start days, Sep 28 to Nov 23 2026,
  // whatever their status: the rate was typically 9 days off and the average
  // 32, and 62% were decided by the rate's date. Once the average's own day is
  // behind it, most of what's left of the month is at a hold, an RFI or an
  // appeal (9% decided by the rate's date), so it gets no date.
  //
  // ITS RANGE IS THE WIDEST THE SITE PRINTS, the next MAX_BAND_DAYS days (Dec 27 2026), with the share of such cases
  // decided inside it counted every night. The rate's own last day, "eight in ten within 20 days", held 62% of 15,332:
  // the rate treats every case alike, and the ones left behind are slower. A date past those days gets no range.
  const s = input.stragglers;
  const passed = est.position === "overdue" && (input.casesAhead ?? 0) <= PERM_PASSED_AHEAD;
  const inReview = canon === "ANALYST REVIEW";
  if (est.position === "overdue" && s && (inReview || (!canon && est.models.length > 0))) {
    const today = parseISO(input.today);
    const at = (n: number) => format(addDays(today, n), "yyyy-MM-dd");
    const passedBy =
      est.monthsBehindFrontier !== null ? Math.abs(est.monthsBehindFrontier) : null;
    const inRange = s.medianDays <= MAX_BAND_DAYS;
    // Counted on cases known to be in review, so it's said of those alone.
    const held = inRange && inReview ? input.rangeCoverage?.passed : undefined;
    return {
      kind: "date",
      modelId: "stragglers",
      estimatedDate: at(s.medianDays),
      modelDate: at(s.medianDays),
      earliestDate: inRange ? at(1) : null,
      latestDate: inRange ? at(MAX_BAND_DAYS) : null,
      held,
      // Near words were tested on cases known to be in review.
      ...(inReview ? { opens: at(1) } : {}),
      passed,
      totalDays: differenceInCalendarDays(addDays(today, s.medianDays), parseISO(input.filingDate)),
      modelLabel: "Behind DOL's queue",
      basis:
        `DOL's queue ${passedBy ? `passed this filing month ${passedBy} month${passedBy === 1 ? "" : "s"} ago` : "has passed this filing month"}` +
        `${inReview ? ", and this case is still in analyst review" : ". This date is for a case still in analyst review"}. Over the last ${s.windowDays} days DOL decided ` +
        `${s.decided.toLocaleString("en-US")} of the ${s.pool.toLocaleString("en-US")} cases in the same spot, ` +
        `about ${Math.round(s.dailyRate * 100)}% a day. The date is when that pace would reach half of them.`,
      source: "PERM Tracker, from DOL's status for every pending PERM case",
      stage: null,
      caveats: [
        ...(held ? [passedRangeText(held)] : []),
        inReview
          ? "A case can still leave the line for an audit, a request for information or a hold, and a rate can't see that coming. If the status above changes, this estimate does too."
          : "Without DOL's status for this case, we can't tell whether it's at an audit, a request for information or a hold. Any of them takes longer.",
      ],
    };
  }
  // Models arrive most-defensible-first; the head is the one the timeline
  // page leads with too. No models means no answer, not a made-up one -
  // except the overdue case, where the absence IS the answer: the calculator
  // withholds every filing-anchored model once the frontier has passed the
  // month (their dates have already elapsed), and what remains true is that
  // a case still pending here is out of filing order.
  const model = est.models[0];
  if (!model) {
    if (est.position === "overdue") {
      const passedBy =
        est.monthsBehindFrontier !== null
          ? Math.abs(est.monthsBehindFrontier)
          : null;
      return {
        kind: "no-date",
        nextStep: input.stageExit ?? null,
        stageDuration: input.stageDuration ?? null,
        note:
          `DOL's queue ${passedBy ? `passed this filing month ${passedBy} month${passedBy === 1 ? "" : "s"} ago` : "has passed this filing month"}. ` +
          "A case still pending at that point has usually been taken out of filing order by an audit, a request for information, or a hold, and none of those can be dated from the filing month. DOL's live status for the case is the accurate read.",
        // THIS case's own wait, not a population statistic. The overdue
        // branch has no measured stage to average over - that is what makes
        // it the overdue branch.
        age: {
          of: "this-case",
          days: differenceInCalendarDays(
            parseISO(input.today),
            parseISO(input.filingDate),
          ),
        },
      };
    }
    return null;
  }

  const factor =
    place && place.percentile !== null
      ? (COHORT_PERCENTILE_FACTOR[place.percentile] ?? 1)
      : 1;

  // On the ordinary path: in line, or no status given to say otherwise.
  const ordinary = place ? factor === 1 : !input.status;

  const filing = parseISO(input.filingDate);
  const shiftDate = (iso: string | null): string | null => {
    if (!iso) return null;
    const days = differenceInCalendarDays(parseISO(iso), filing);
    return format(addDays(filing, Math.round(days * factor)), "yyyy-MM-dd");
  };

  const totalDays = Math.round(model.totalDays * factor);
  const caveats = [...est.caveats];
  if (!place && input.status) {
    caveats.push(
      "This status hasn't been measured against its filing month, so the estimate reads the middle of the month rather than adjusting for the stage.",
    );
  }

  const holidayDays = model.facts && model.facts.id === "decision-pace" ? model.facts.holidayDays || 0 : 0;

  const estimatedDate = format(addDays(filing, totalDays), "yyyy-MM-dd");
  // The stage stretches the range with the date, so the width limit is applied to what's printed.
  const [earliestDate, latestDate] = boundISO(estimatedDate, shiftDate(model.earliestDate), shiftDate(model.latestDate), input.today);

  return {
    kind: "date",
    modelId: model.id,
    ...(model.rangeFrom ? { rangeFrom: model.rangeFrom } : {}),
    estimatedDate,
    modelDate: model.estimatedDate,
    earliestDate,
    latestDate,
    ...(model.id === "decision-pace" && ordinary ? { opens: earliestDate } : {}),
    ...(passed && ordinary ? { passed } : {}),
    totalDays,
    ...(holidayDays > 0 ? { holidayDays } : {}),
    modelLabel: model.label,
    basis: model.basis,
    source: model.source,
    stage:
      place && place.percentile !== null
        ? { percentile: place.percentile, note: place.note }
        : null,
    caveats,
  };
}

/**
 * The one line that answers "does the date count the holidays?", or null when the wait doesn't reach late December
 * (or another model dated the case). The window's own holidays are already in the pace; late December's slowdown
 * is the one season added (LATE_DECEMBER). The public estimate and the app's card print the same words.
 */
export function holidayLine(est: { holidayDays?: number }): string | null {
  const n = est.holidayDays || 0;
  if (n <= 0) return null;
  return `It allows ${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"} for late December, when DOL decides about a third fewer cases each working day.`;
}
