/**
 * Every measurement typed into the code rather than read from data, with where it came from and the day it must be
 * measured again (plan item A23, Batch 11). `typedMeasurements.test.ts` fails once a recheck day has passed, and fails
 * an entry whose constant has left its file, so a typed figure can't quietly outlive its source. A figure typed into
 * page copy is held by the staleness audit instead (scripts/audit_passed_deadlines.py and the dated-figure checks).
 *
 * The same test sweeps src/lib, src/components and convex/lib for any named numeric constant whose comment says it was
 * measured (measured, a backtest, a median, percentiles, calibrated, observed, over N cases) or whose name says it's a
 * share, a rate or a typical value. Each one is registered here with its source and recheck day, or listed in
 * NOT_MEASUREMENTS with the reason it isn't a measurement, so a new one can't arrive unregistered.
 */
export interface TypedMeasurement {
  /** The constant. */
  name: string;
  /** The file that defines it, from v2/. */
  file: string;
  /** What it was measured from, and when. */
  source: string;
  /** The Eastern day by which it's measured again: the next publication of its source, or the batch replacing it. */
  recheckBy: string;
  /** What to do on that day. */
  next: string;
}

export const TYPED_MEASUREMENTS: readonly TypedMeasurement[] = [
  {
    name: "QUEUED_READ_MINUTES",
    file: "src/lib/uscisSample.ts",
    source: "how long typed receipts waited to be read, before Nov 29 2026: a median of 17 minutes, 26 at the 90th percentile",
    recheckBy: "2027-02-28",
    next: "time typed receipts again from the sample's queue and round up",
  },
  {
    name: "PERM_DAYS_BY_DECISION_QUARTER",
    file: "src/lib/greenCardLine.ts",
    source: "medians over perm_cases by decision quarter, FY2024 Q1 to FY2026 Q4, recomputed Nov 25 2026",
    recheckBy: "2027-02-28",
    next: "add FY2027 Q1 from DOL's next disclosure file (due about February 2027)",
  },
  {
    name: "FAMILY_SIZE",
    file: "src/lib/greenCardLine.ts",
    source: "DHS Yearbook of Immigration Statistics, Table 7, FY2023 and FY2024; FY2025's wasn't out when looked for on Dec 25 2026",
    recheckBy: "2027-06-30",
    next: "check ohss.dhs.gov for the FY2025 Yearbook's Table 7 (FY2024's file is dated June 4 2026) and widen the range with it",
  },
  {
    name: "ADJUSTMENT_SHARE",
    file: "src/lib/greenCardLine.ts",
    source: "DHS Yearbook of Immigration Statistics, Table 7, FY2023 and FY2024; FY2025's wasn't out when looked for on Dec 25 2026",
    recheckBy: "2027-06-30",
    next: "check ohss.dhs.gov for the FY2025 Yearbook's Table 7 (FY2024's file is dated June 4 2026) and widen the range with it",
  },
  {
    name: "ESTIMATE_ACCURACY",
    file: "src/lib/wageLevelEstimate.ts",
    source: "the wage-level steps scored on 68,116 DOL decisions, April to September 2026",
    recheckBy: "2027-04-30",
    next: "score the steps again on October 2026 to March 2027 and update the four figures",
  },
  {
    name: "I140_PREP_DAYS_ASSUMED",
    file: "convex/lib/perm/calculators/greenCardPlan.ts",
    source: "a fallback (30 days): the planner uses the reported step cert-to-i140 whenever it holds a median (Dec 15 2026: 24 people, median 32 days, middle half 19 to 50, last 183 days)",
    recheckBy: "2027-03-15",
    next: "kept as the fallback for an unreadable summary; check the reported step still holds a median",
  },
  {
    name: "CONSULAR_INTERVIEW_DAYS_ASSUMED",
    file: "convex/lib/perm/calculators/greenCardPlan.ts",
    source: "an assumption (30, 90 and 180 days), stated on the planner; the planner uses nvc-interview-eb once it holds a median (Dec 15 2026: 2 employment reports, no median; the plain step's 59 are Ciudad Juarez family cases)",
    recheckBy: "2027-03-15",
    next: "measure it from employment cases only once nvc-interview-eb holds a median",
  },
  {
    name: "COHORT_SHARE",
    file: "src/lib/queueForecast.ts",
    source:
      "the front filing month's median share of DOL's daily output, measured over 36 cohorts (23 to 105%); the forecast " +
      "built on it was backtested on 40 cohort pairs, 2024-01 to 2026-01, over 373,939 decided cases " +
      "(scripts/backtest_pace.py); in the code since Aug 27 2026",
    recheckBy: "2027-02-28",
    next: "run scripts/backtest_pace.py over the cohorts matured since, with DOL's FY2027 Q1 file, and move the share if its median moved",
  },
  {
    name: "MIN_PENDING_FOR_FORECAST",
    file: "src/lib/queueForecast.ts",
    source: "the same backtest (Aug 2026): every miss over 40 days sat under 1,000 pending cases",
    recheckBy: "2027-02-28",
    next: "check the misses of the rerun backtest still sit under it",
  },
  {
    name: "PACE_WINDOW_DAYS",
    file: "src/lib/queueForecast.ts",
    source: "the same backtest (Aug 2026): a 56-day window beat 28 days slightly and 7 days by far",
    recheckBy: "2027-02-28",
    next: "compare the windows again in the rerun backtest",
  },
  {
    name: "TYPICAL_GAP_DAYS",
    file: "src/lib/wageLink.ts",
    source:
      "the median days from a wage determination to the PERM filed on it, over 339,604 decided cases " +
      "(scripts/backtest_wage_links.ts, Nov 24 2026)",
    recheckBy: "2027-02-28",
    next: "rerun scripts/backtest_wage_links.ts once DOL's FY2027 Q1 file is loaded and update the median",
  },
  {
    name: "MOST_LIKELY_MAX_LEFT",
    file: "src/lib/wageLink.ts",
    source:
      "the backtest of Nov 24 2026 (scripts/backtest_wage_links.ts, strict cutoff, 339,604 decided cases): with one " +
      "request left the top was the case's own 99.3% of the time, with two 60.7%; only one clears MOST_LIKELY_MIN_RATE",
    recheckBy: "2027-02-28",
    next: "rerun the backtest and keep the largest count of requests left whose rate still clears the bar",
  },
  {
    name: "MEASURED",
    file: "src/lib/wageLink.ts",
    source: "the same backtest's rates by requests left (Nov 24 2026), printed on the page",
    recheckBy: "2027-02-28",
    next: "replace with the rerun backtest's rates and its day",
  },
  {
    name: "LATE_DECEMBER",
    file: "convex/lib/perm/calculators/decisionPace.ts",
    source:
      "the median of the ten seasons 2015 to 2024 in DOL's disclosure files (daily_decisions), against the five weeks " +
      "before Thanksgiving; the one season kept when the walk was replayed Dec 14 2026 (scripts/lib_pace_walk.py is the twin)",
    recheckBy: "2027-02-28",
    next:
      "grade the frozen predictions recorded Dec 1 to 20 2026 against the flat pace alone once they're decided, and add " +
      "the 2026 season once DOL's FY2027 Q1 file is loaded, here and in scripts/lib_pace_walk.py",
  },
  {
    name: "MIN_BAND_FRACTION",
    file: "convex/lib/perm/calculators/decisionPace.ts",
    source:
      "swept on the decision-pace backtest when the estimator was ported (Sep 13 2026): 0.55 kept the widest band under " +
      "90 days, 0.70 bought 8 points of coverage for 21 days of width",
    recheckBy: "2027-02-28",
    next: "sweep it again on the scorecard's graded PERM dates and keep the floor that holds coverage",
  },
  {
    name: "COHORT_SETTLED_MONTHS",
    file: "convex/lib/perm/calculators/queueEstimate.ts",
    source:
      "calibrated on the FY2025 and FY2026 disclosure files (259,489 cases, Aug 2026): decided volume fell off a cliff " +
      "three months behind DOL's frontier, flat from four",
    recheckBy: "2027-02-28",
    next: "check where the cliff sits with DOL's FY2027 Q1 file",
  },
  {
    name: "COHORT_SHAPE",
    file: "convex/lib/perm/calculators/queueEstimate.ts",
    source:
      "each percentile's factor to the cohort median, measured Aug 28 2026 and re-checked Nov 25 2026 on 10 held-out " +
      "cohorts (p25 recovered the true median with a 1.2-day median error)",
    recheckBy: "2027-02-28",
    next: "re-check the factors on the cohorts matured since, with DOL's FY2027 Q1 file",
  },
  {
    name: "SETTLED_MONTH_LAG",
    file: "src/lib/queueAhead.ts",
    source:
      "measured over one week of the sweep (Sep 2026): the newest filing month grew about 16%, the two before it about " +
      "5% and under 1%",
    recheckBy: "2027-03-31",
    next: "measure a week's growth by filing month again and keep the lag where growth falls under 1%",
  },
  {
    name: "FALLBACK_BASELINE_DENIAL_PCT",
    file: "src/lib/entityPage.ts",
    source:
      "13,090 denied of 412,112 decided in perm_cases, Oct 1 2023 to Sep 30 2026, counted Dec 25 2026 and equal to the " +
      "disclosure document's risk.baseline that day; shown only when that document can't be read",
    recheckBy: "2027-02-28",
    next: "type risk.baseline again once DOL's FY2027 Q1 file is loaded (due about February 2027), with its period",
  },
  {
    name: "WAGE_STEPS",
    file: "src/lib/sponsorFinder.ts",
    source:
      "sponsors' median offered wages, measured Oct 18 2026 over sponsors with 20 or more filings: a quarter at $44,408 " +
      "or less, half at $113,318, three quarters at $139,464",
    recheckBy: "2027-04-18",
    next: "measure the quartiles again and move the steps if the middle of the field moved",
  },
  {
    name: "MONTH_STEPS",
    file: "src/lib/sponsorFinder.ts",
    source:
      "sponsors' median days from receipt to decision, measured Oct 18 2026: 395 days at a tenth of sponsors, 495 at " +
      "nine tenths",
    recheckBy: "2027-04-18",
    next: "measure the spread again and move the month steps across it",
  },
  {
    name: "QUARTERLY_FILE_MAX_AGE_DAYS",
    file: "src/lib/freshnessBudget.ts",
    source:
      "DOL posts a quarter's file 62 to 125 days after the quarter ends (scripts/lib_db.py, the Python twin, Nov 17 2026)",
    recheckBy: "2027-03-31",
    next: "check the lag of DOL's FY2027 Q1 file against 125 days, here and in scripts/lib_db.py",
  },
];

/** Why a constant that reads like a measurement isn't one: the reasons NOT_MEASUREMENTS gives. */
const FLOOR = "a sample floor: the fewest cases a figure is shown from, a choice of how sure to be, not a figure about cases";
const CUT_OFF = "a cut-off chosen and stated where it's used (when to call a line level, a cohort settled, a share most), not measured";
const WINDOW = "how far back a reading looks or how many readings it takes: a setting of the reader, not a measured figure";
const DESIGN = "a size, a share of a drawing, a font's width or a timing on screen: design, not data";
const OUR_WORK =
  "a limit on our own work (rows, pages, milliseconds, a rate limit, an alarm), set from a timing or a load on our own " +
  "server or browser, not a figure about cases";
const STALE = "how old a reading may be before a page stops calling it today's: a freshness budget of our own, not a figure about cases";
const UNIT = "a unit conversion, the calendar's own arithmetic (365.25 days over 12 months), not a measured figure";

/** A constant that reads like a measurement but isn't one, and why. */
export interface NotAMeasurement {
  name: string;
  file: string;
  why: string;
}

const not = (file: string, why: string, ...names: string[]): NotAMeasurement[] => names.map((name) => ({ name, file, why }));

export const NOT_MEASUREMENTS: readonly NotAMeasurement[] = [
  ...not("src/lib/api/sandbox.ts", "the sandbox's made-up sample answer, labelled a sample wherever it's shown", "SAMPLE_SPREAD"),
  ...not("src/lib/api/employerLookup.ts", FLOOR, "MIN_DECIDED_FOR_SHARE"),
  ...not("src/lib/layoffTwoYears.ts", FLOOR, "COMPARED_FROM"),
  ...not("src/components/wages/JobAsks.tsx", FLOOR, "MIN_FOR_SHARE"),
  ...not("src/components/data/SeriesLines.tsx", DESIGN, "PHONE_PLOT"),
  ...not("src/lib/placeInLine.ts", DESIGN, "LEAD_SHARE"),
  ...not("src/components/board/perm/PermBoard.tsx", WINDOW, "PACE_MONTHS"),
  ...not("src/components/onboarding/OnboardingTour.tsx", DESIGN, "USUAL_CARD", "PHONE"),
  ...not("src/lib/employerStarts.ts", WINDOW, "PACE_MAX_MONTHS"),
  ...not("src/lib/filedWithYou.ts", WINDOW, "SHARE_MONTHS"),
  ...not("src/lib/visaRefusals.ts", CUT_OFF, "RING_SHARE"),
  ...not("src/lib/uscisWeeks.ts", CUT_OFF, "LEVEL_PCT"),
  ...not("src/lib/airportDates.ts", CUT_OFF, "USUAL_SHARE"),
  ...not("src/lib/uscis/formEndings.ts", CUT_OFF, "DENIED_SEEN_SHARE"),
  ...not("src/lib/uscisMonthPace.ts", CUT_OFF, "SETTLING_DAYS", "PACE_MIN_WORKDAYS", "PACE_MIN_APPROVED"),
  ...not("src/lib/board.ts", CUT_OFF, "LEVEL_SHARE"),
  ...not("src/lib/capExempt.ts", CUT_OFF, "CAP_EXEMPT_SHARE"),
  ...not("convex/lib/signupQuiet.ts", WINDOW, "PACE_DAYS"),
  ...not("convex/lib/signupQuiet.ts", FLOOR, "PACE_MIN"),
  ...not("src/lib/seasonalTiming.ts", CUT_OFF, "SUPPORTED_SHARE"),
  ...not("src/lib/search/covers.ts", CUT_OFF, "FULL_SHARE"),
  ...not("src/lib/nvcTimes.ts", WINDOW, "PACE_WEEKS"),
  ...not("src/lib/uscisMoves.ts", CUT_OFF, "PAPER_DAY_SHARE"),
  ...not("convex/lib/pipelineMatchReads.ts", OUR_WORK, "NAMED_READ"),
  ...not("src/lib/caseFinder.ts", OUR_WORK, "WINDOW_MAX_DAYS"),
  ...not("src/lib/casePosition.ts", CUT_OFF, "MATURE_PCT", "UNTOUCHED_PCT"),
  ...not("src/lib/eoirJudges.ts", FLOOR, "MIN_SHARE_DECISIONS"),
  ...not("src/lib/reportedSummary.ts", FLOOR, "SHARE_MIN_PEOPLE"),
  ...not("src/lib/search/find.ts", CUT_OFF, "ONE_NAME_SHARE"),
  ...not("src/lib/socFinder.ts", CUT_OFF, "NEIGHBOUR_MIN_SHARE"),
  ...not("src/lib/consular/interviewEstimate.ts", WINDOW, "PACE_WINDOWS", "PACE_MIN_SPAN"),
  ...not("src/lib/db/caseContext.ts", FLOOR, "MIN_WAGE_SAMPLE", "MIN_DURATION_SAMPLE"),
  ...not("src/lib/db/caseSearchReads.ts", OUR_WORK, "SLICE_CAP"),
  ...not("src/lib/db/cases.ts", OUR_WORK, "MAX_OFFSET"),
  ...not(
    "src/lib/db/changes.ts",
    "a limit that sorts our own writes: a catch-up sweep writes thousands under one stamp, and 5,000 sits well above DOL's " +
      "heaviest day in the corpus (under 2,000 decisions); nothing shown is computed from it",
    "BULK_WRITE_ROWS",
  ),
  ...not("src/lib/db/entityBrowse.ts", OUR_WORK, "BROWSE_MAX"),
  ...not("src/lib/db/estimate.ts", WINDOW, "FRONTIER_WINDOW_POINTS"),
  ...not("src/lib/db/flagCases.ts", OUR_WORK, "BROAD_NAME_ROWS"),
  ...not("src/lib/db/readCosts.ts", OUR_WORK, "NEWEST_SHARE"),
  ...not(
    "src/lib/db/reference.ts",
    "a cut-off between two measured extremes of closed files (no hourly level over $807, no yearly one under $15,080 in " +
      "DOL's 2021-22 and 2022-23 files), which no new file can move",
    "YEARLY_FLOOR",
  ),
  ...not("src/lib/caseStepEstimates.ts", FLOOR, "OWN_H1B_FLOOR"),
  ...not("src/lib/caseStepEstimates.ts", CUT_OFF, "PREMIUM_WITH_FILING_DAYS"),
  ...not("src/lib/db/rfi.ts", FLOOR, "MIN_BAND_N"),
  ...not("src/lib/db/rfi.ts", OUR_WORK, "LISTABLE_STAGE_MAX"),
  ...not("src/lib/employerPrograms.ts", FLOOR, "WAGE_FLOOR"),
  ...not("src/lib/entityPayload.ts", FLOOR, "MIN_DECIDED_FOR_RATE", "MIN_DECIDED_FOR_MEDIAN"),
  ...not("src/lib/h1bRanks.ts", "how many of the top places a share is taken over (the top 10): a choice of what to show", "TOP_SHARE"),
  ...not("src/lib/liveQueue.ts", CUT_OFF, "FRONT_DONE_PCT"),
  ...not("src/lib/monthShareImage.tsx", DESIGN, "MONTH_SHARE_SIZE"),
  ...not("src/lib/monthStart.ts", WINDOW, "PACE_DAYS", "PACE_MIN_DAYS"),
  ...not("src/lib/net/deepPaging.ts", OUR_WORK, "LIST_ROWS"),
  ...not("src/lib/queueAhead.ts", CUT_OFF, "ANOMALY_RATIO"),
  ...not("src/lib/reportedCases.ts", FLOOR, "MEDIAN_FROM"),
  ...not("src/lib/scorecard/alarms.ts", OUR_WORK, "BACKTEST_DAYS"),
  ...not("src/lib/scorecard/score.ts", CUT_OFF, "MAX_OPEN_SHARE"),
  ...not("src/lib/sponsorFinder.ts", "the approval-rate choices a search offers (90, 95 and 99%): a picker's steps", "RATE_STEPS"),
  ...not("src/lib/sponsorFinder.ts", CUT_OFF, "TRANSFER_SHARE", "SENIOR_SHARE"),
  ...not("src/lib/sponsorProfile.ts", FLOOR, "SPONSOR_SHARE_MIN"),
  ...not("src/lib/stageMoves.ts", CUT_OFF, "MINOR_SHARE"),
  ...not("src/lib/stageStatsShape.ts", FLOOR, "MIN_ENTRANTS"),
  ...not("src/lib/stragglerRates.ts", STALE, "MAX_AGE_DAYS"),
  ...not("src/lib/uscisH1b.ts", FLOOR, "RATE_FLOOR"),
  ...not("src/lib/rfeSample.ts", CUT_OFF, "DECIDED_FOR_SHARE"),
  ...not("src/lib/wageLadder.ts", FLOOR, "MIN_DECIDED_FOR_BAND_RATE"),
  ...not(
    "src/lib/wageLink.ts",
    "the bar a backtest must clear before a page says most likely (80%): a choice of how sure to be; the backtest's own " +
      "figures are MEASURED and MOST_LIKELY_MAX_LEFT, registered above",
    "MOST_LIKELY_MIN_RATE",
  ),
  ...not(
    "src/lib/wageProposal.ts",
    "a rule's figures: the percentile each wage level stands for under DOL's rule today and under the final rule, read " +
      "from those documents, with the page's own source line",
    "LEVEL_PERCENTILES",
  ),
  ...not("src/lib/wageStats.ts", FLOOR, "MIN_FOR_MEDIAN", "MIN_FOR_TAILS"),
  ...not("src/lib/queueAhead.ts", FLOOR, "LINE_SHARE_MIN"),
  ...not("src/lib/waitSummary.ts", FLOOR, "EMPLOYER_MIN_DECISIONS"),
  ...not("src/lib/greenCard/window.ts", DESIGN, "PAST_SHARE"),
  ...not("convex/lib/uptime.ts", DESIGN, "CHECKED_SHARE", "PERCENT_FROM_DAYS"),
  ...not("src/components/uscis/WaiverFigures.tsx", FLOOR, "SHARE_MIN_DECIDED"),
  ...not("src/components/content/JourneyNow.tsx", DESIGN, "VISA_SHARE", "UNREAD_SHARE"),
  ...not("src/components/settings/CalendarSyncSection.tsx", OUR_WORK, "SYNC_MS_PER_CASE", "CLEAR_MS_PER_EVENT", "CLEAR_MIN_MS"),
  ...not("src/components/tools/CaseStatusResult.tsx", FLOOR, "MIN_RATE_SAMPLE"),
  ...not("src/components/tools/QueueMonthChart.tsx", DESIGN, "DONE_PCT"),
  ...not("src/components/tools/QueueTape.tsx", DESIGN, "PHONE_AHEAD_LABEL_MIN_SHARE"),
  ...not("src/components/tools/RateBars.tsx", FLOOR, "RATE_FLOORS", "DEFAULT_RATE_FLOOR"),
  ...not("src/components/cases/detail/recruitmentGuide/FilingDays.tsx", DESIGN, "MIN_BAR_PERCENT"),
  ...not("src/components/tools/planner/PlanTimeline.tsx", DESIGN, "MIN_BAR_PCT", "TODAY_CLEARANCE_PCT", "TODAY_AT_EDGE_PCT", "TODAY_EDGE_CLEARANCE_PCT"),
  ...not("src/components/ui/refresh-when-stale.tsx", STALE, "STALE_AFTER_MS"),
  ...not("src/components/wages/PayByYear.tsx", CUT_OFF, "COMPOSITION_RATIO"),
  ...not("src/components/wages/SplitLadderNote.tsx", CUT_OFF, "SPLIT_RATIO"),
  ...not("convex/lib/communityTimeline.ts", FLOOR, "METRIC_MIN_N"),
  ...not("convex/lib/uscisWatch.ts", OUR_WORK, "MAX_RECEIPTS_ON_SAVED_CASES"),
  ...not("src/lib/db/officialHeadlines.ts", UNIT, "DAYS_A_MONTH"),
  ...not("convex/lib/fuzzy.ts", "a search index's tuning: a letter triplet in more than this share of names says little about which one", "COMMON_GRAM_SHARE"),
  ...not("convex/lib/perm/calculators/decisionPace.ts", CUT_OFF, "COLLAPSE_FRACTION"),
  ...not(
    "convex/lib/perm/calculators/decisionPace.ts",
    "the owner's rule (Oct 8 2026): no PERM range is wider than 60 days, whatever the spread",
    "MAX_BAND_DAYS",
  ),
  ...not("convex/lib/perm/calculators/queueEstimate.ts", CUT_OFF, "TAIL_MARGIN"),
  ...not("convex/lib/rateLimit.ts", OUR_WORK, "RATE_LIMITS"),
  ...not("convex/lib/serverWatch.ts", OUR_WORK, "DISK_PCT"),
  ...not("convex/lib/shareToken.ts", "a token's length in characters: encoding, not data", "SHARE_TOKEN_LENGTH"),
  ...not("src/components/tools/CspaAgeBar.tsx", UNIT, "DAYS_A_YEAR"),
];
