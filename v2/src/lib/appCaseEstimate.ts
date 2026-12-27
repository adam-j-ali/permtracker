/**
 * One saved case plus the shared corpus, turned into its decision estimate.
 *
 * Pure (no `server-only`, no I/O), so it runs in a client component with the
 * corpus handed down from the server (`src/lib/db/appCaseCorpus.ts`) and the
 * case's own dates and live status from Convex. It is the exact composition the
 * public case page does inline, factored so the app and the public page cannot
 * drift: `caseEstimateInputs` + the pure stage transforms + `buildCaseEstimate`.
 *
 * The RFI day comes from the saved case (`rfiDayOf` in caseStepEstimate.ts): the
 * sighting of the move the public page reads, so an RFI case is dated by the
 * RFI clock on both, or the open request saved on the case. An RFI with neither
 * has no known start, and falls back to the stage-based reading, as the public
 * page does.
 *
 * @module
 */

import { buildCaseEstimate, type CaseEstimate } from "@/lib/caseEstimate";
import { caseEstimateInputs } from "@/lib/caseEstimateInputs";
import { ageByStatusFrom, exitMixFor, stageDurationFor } from "@/lib/stageStatsShape";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import type { RfiDay } from "@/lib/perm";
import type { LineAheadRow } from "@/lib/queueAhead";

export interface AppCaseEstimateInput {
  corpus: AppCaseCorpus;
  /** The case's filing date, `YYYY-MM-DD`, or null when unknown. */
  filingDate: string | null;
  /** Where the case stands at DOL, or null when neither DOL's record nor the case says. */
  status: string | null;
  /** Whether that is a final DOL decision. */
  isFinal: boolean;
  /** `YYYY-MM-DD`. Injected so this stays pure. */
  today: string;
  /** The day the case entered RFI, when known. */
  rfiDay?: RfiDay | null;
}

export interface AppCaseEstimateResult {
  estimate: CaseEstimate | null;
  lineAhead: LineAheadRow[] | null;
  casesAhead: number | null;
  /** The whole percent of DOL's line filed after this case (percentBehindDay). */
  percentBehind: number | null;
}

/** Compose the estimate for one saved case from the shared corpus. */
export function appCaseEstimate({
  corpus,
  filingDate,
  status,
  isFinal,
  today,
  rfiDay = null,
}: AppCaseEstimateInput): AppCaseEstimateResult {
  const { casesAhead, sweepAgeDays, lineAhead, percentBehind } = caseEstimateInputs({
    backlog: corpus.backlog,
    filingDate,
    sweepFinishedOn: corpus.sweepFinishedOn,
    today,
    byDay: corpus.byDay,
  });

  const estimate = buildCaseEstimate({
    measuredStageAges: ageByStatusFrom(corpus.stageStats),
    stageExit: exitMixFor(corpus.stageStats, status ?? ""),
    stageDuration: stageDurationFor(corpus.stageStats, status ?? ""),
    filingDate,
    status,
    isFinal,
    estimator: corpus.estimator,
    casesAhead,
    decisionPace: corpus.decisionPace,
    sweepAgeDays,
    stragglers: corpus.stragglers,
    rangeCoverage: corpus.rangeCoverage,
    rfi: rfiDay && { enteredOn: rfiDay.on, from: rfiDay.from, clock: corpus.rfiClock },
    today,
  });

  return { estimate, lineAhead, casesAhead, percentBehind };
}
