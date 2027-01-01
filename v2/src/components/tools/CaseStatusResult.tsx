import { LiveTag } from "@/components/data/LiveTag";
import { DecidedPath, decidedSpan } from "@/components/tools/DecidedPath";
import { LinePicture } from "@/components/tools/LinePicture";
import { checkStamp } from "@/lib/live";
import { dolStatusSpec } from "@/lib/shareSpecs";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { SocCodeLink } from "@/components/soc/SocCodeLink";
import { DecidedTimeline } from "@/components/tools/DecidedTimeline";
import { DolRecheck } from "@/components/tools/DolRecheck";
import { canRecheck, DOL_RECHECK_OPEN } from "@/lib/dolRecheck";
import { StatusHistory } from "@/components/tools/StatusHistory";
import { ShareLine } from "@/components/updates/ShareLine";
import { SITE_URL } from "@/lib/constants/site";
import { seenStatusMove, type StatusEvent } from "@/lib/statusHistory";
import type { DecidedTimelineRead } from "@/lib/db/decidedTimeline";
import type { EmployerWageRequests as FoundWageRequests } from "@/lib/employerWageRequests";
import { EmployerWageRequests } from "@/components/tools/EmployerWageRequests";
import { FinePrint } from "@/components/data/FinePrint";
import { Fragment } from "react";
import {
  ArrowUUpLeftIcon,
  CalendarBlankIcon,
  CheckCircleIcon,
  CurrencyDollarIcon,
  FlagPennantIcon,
  MapPinIcon,
  QueueIcon,
  TimerIcon,
  WarningIcon,
  XCircleIcon,
} from "@phosphor-icons/react/ssr";

import { ChartTips } from "@/components/data/ChartTips";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { AnswerPanel } from "@/components/tools/Insight";
import { PageSection } from "@/components/data/PageSection";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { DecidedShare } from "@/components/data/FigureVisual";
import { Fold, FoldList } from "@/components/data/Fold";
import { buttonVariants } from "@/components/ui/button";
import { CaseMilestones } from "@/components/tools/CaseMilestones";
import { AnswerDate, AnswerNext, WATCH_ANCHOR } from "@/components/tools/AnswerNext";
import { CertifiedNextWatch } from "@/components/tools/CertifiedNextWatch";
import { RecordList, type RecordRow } from "@/components/data/RecordList";
import { AddToMyCases } from "@/components/tools/AddToMyCases";
import { LookupFollowBox } from "@/components/tools/LookupFollowBox";
import { LookupQuestion } from "@/components/tools/LookupQuestion";
import { cleanCarriedNumber } from "@/lib/carriedCase";
import type { PermCaseDetail } from "@/lib/db/permCaseDetail";
import { naicsTitle } from "@/lib/naicsTitles";
import {
  CaseEstimate,
  CaseEstimatePanel,
  type EstimateTrack,
  ESTIMATE_ANCHOR,
} from "@/components/tools/CaseEstimate";
import { CaseNumberPlate } from "@/components/tools/CaseNumberPlate";
import { LineAhead } from "@/components/tools/LineAhead";
import type { LineAheadRow } from "@/lib/queueAhead";
import { SameDayCases } from "@/components/tools/SameDayCases";
import { QuizDoorLink } from "@/components/tools/SkipTheWait";
import { QueueTape } from "@/components/tools/QueueTape";
import {
  CaseWall,
  CohortNeighbours,
  PastFrontNote,
} from "@/components/tools/CaseWall";
import {
  canQuoteCohortDuration,
  cohortMaturity,
  daysElapsed,
  statusCheckAge,
  type Wall,
  frontWords,
  biggestAhead,
} from "@/lib/casePosition";
import { formatAsOf, formatDay, formatMonth } from "@/lib/dolFormat";
import { PendingCensus } from "@/components/queue/PendingCensus";
import { StageBar, StageLegend } from "@/components/queue/StageBar";
import { groupByStage, prettyStatus } from "@/components/queue/stages";
import { daysPastBar, type LateBar, lateBarWords } from "@/lib/lateCases";
import { HOLD_STATUS } from "@/lib/employerStages";
import { estimateProgress, type EstimateProgress } from "@/lib/estimateProgress";
import { caseStatusTint, statusVerdict } from "@/lib/statusTone";
import { FRONT_DONE_PCT, type StatusCount } from "@/lib/liveQueue";
import { getStatusMeaning, KIND_LABEL } from "@/lib/permStatus";
import { likelyLead, permExpected } from "@convex/lib/expectedStage";
import { statusAnchor } from "@/lib/statusDictionary";
import { hasStagePage, stageSlug } from "@/components/rfi/stageMeta";
import { isApproval } from "@/lib/caseStatusVocabulary";
import { parseCaseNumber } from "@/lib/permCaseNumber";
import type { RangeCoverage, RfiClock } from "@/lib/perm";
import { buildCaseEstimate, type CaseEstimate as Estimate } from "@/lib/caseEstimate";
import { EstimateShown } from "@/components/analytics/EstimateShown";
import type { SameDay } from "@/lib/sameDay";
import type { CaseLookupResult } from "@/lib/db/caseLookup";
import type { CaseWageContext, CohortDuration } from "@/lib/db/caseContext";
import type { CohortMonth } from "@/lib/liveQueue";
import { cn } from "@/lib/utils";
import { DOL_CASE_STATUS_URL } from "@/components/queue/SourceNote";
import { formatApprovalRate, formatInt, formatShareOf } from "@/lib/format";
import { SeenDecision } from "./SeenDecision";
import { entityHref } from "@/lib/entityPayload";
import { CURRENT_FIRST_FY } from "@/lib/permEras";
import { planHref } from "@/components/tools/planner/planUrl";
import { statusCasesHref } from "@/components/queue/statusLinks";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * Everything this project can honestly say about one case, arranged.
 *
 * ORDERED BY CERTAINTY, top to bottom, and that ordering is the argument.
 * The record first, because it is a fact about this case. Then the position,
 * which is a measurement taken today over a named population. Then the
 * status decoded, which is regulation. Then the comparisons, which are
 * statistics about other people. Then, last and explicitly, the things this
 * page refuses to say. A reader who stops early stops on firmer ground.
 *
 * THE TWO REFUSALS ARE STRUCTURAL, NOT EDITORIAL. No decision date is
 * predicted for the case, and its odds are never scored. The status figure
 * is a scale (how many cases sit in this status now) and never a
 * transition probability, because the mirror holds one observation per case
 * and cannot see transitions. Both are stated on the page rather than merely
 * observed in the code, since a reader cannot audit what they cannot see.
 */

const money = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });

/** Below this many decided cases, a percentage is arithmetic on an anecdote. */
const MIN_RATE_SAMPLE = 20;


export interface CaseStatusResultProps {
  /** A decided case's own dates, wage request to decision (perm_cases joined to pwd_cases). */
  timeline?: DecidedTimelineRead | null;
  /** A case DOL's file doesn't hold yet: the employer's wage requests for the same job (EmployerWageRequests). */
  wageRequests?: FoundWageRequests | null;
  /** Every status change our checks saw for this case (perm_case_events). */
  history?: StatusEvent[] | null;
  result: CaseLookupResult;
  backlog: readonly CohortMonth[];
  cohortStatuses: readonly StatusCount[];
  wall: Wall | null;
  neighbours: readonly CohortMonth[];
  /** DOL's published analyst-review priority date, "YYYY-MM". */
  publishedFront: string | null;
  /** DOL's own as-of stamp for that position. */
  publishedAsOf: string | null;
  /** The month DOL is deciding by our daily check, "YYYY-MM", and the day it ran: the month the homepage and the
   * backlog page name, so the case page's "DOL is here" agrees with them. */
  deciding?: { month: string; asOf: string } | null;
  wage: CaseWageContext | null;
  duration: CohortDuration | null;
  /** Estimator data for the stage-aware estimate block. Null degrades to no block. */
  estimator: Parameters<typeof CaseEstimate>[0]["estimator"];
  /** Undecided cases filed before this one, or null when uncountable. */
  casesAhead?: number | null;
  /** The whole percent of DOL's line filed after this case (percentBehindDay). */
  percentBehind?: number | null;
  /** The same line split by filing month (lineAheadByMonth); drawn for a case in analyst review. */
  lineAhead?: LineAheadRow[] | null;
  /** DOL's measured decision rate, or null when unmeasurable. */
  decisionPace?: Parameters<typeof CaseEstimate>[0]["decisionPace"];
  sweepAgeDays?: number | null;
  stragglers?: Parameters<typeof CaseEstimate>[0]["stragglers"];
  /** The nightly backtest's measurement of the printed range, quoted under it. */
  rangeCoverage?: RangeCoverage | null;
  /** The scorecard's backtest of the queue estimate, for the line under a dated estimate. */
  estimateTrack?: EstimateTrack | null;
  /** The days 95 of every 100 recent first decisions took at most, for a case waiting past it. */
  lateBar?: LateBar | null;
  /** What our checks say about how long a hold lasts (stageStatsShape `holdLine`), for a case on hold. */
  holdNote?: string | null;
  /** Measured stage ages, so the estimate reads today's numbers not a table. */
  measuredStageAges?: ReadonlyMap<string, number>;
  /** What usually happens next at this case's stage, when measurable. */
  stageExit?: { to: string; share: number; observed: number } | null;
  /** Measured time at this stage, once the data supports a median. */
  stageDuration?: {
    p50: number;
    eligible: number;
    entered: number;
    windowDays: number;
  } | null;
  /** For a case at RFI ISSUED: its RFI day and the measured RFI clock. */
  rfi?: { enteredOn: string | null; clock: RfiClock | null } | null;
  /** The PERM cases filed the same day, or null when unknown. */
  sameDay?: SameDay | null;
  /** "YYYY-MM-DD", passed in so every elapsed figure shares one clock. */
  today: string;
  /** The job-level fields from DOL's file and its wage request's level and requirements (decided cases). */
  detail?: PermCaseDetail | null;
}

const daysAgo = (n: number): string => (n === 1 ? "1 day ago" : `${formatInt(n)} days ago`);

/**
 * Does DOL's disclosure record show a decision on this case?
 *
 * A decision is not the same as the case being OVER. A denial can be appealed
 * within 30 days (20 CFR 656.24(g)) and the case re-enters processing, which
 * is why this asks "is there a decision on the record" and not "is this case
 * finished". The two questions have different answers for six cases in the
 * corpus and the difference is the whole point of the banner it feeds.
 */
function isTerminalOnRecord(status: string): boolean {
  return ["certified", "denied", "withdrawn"].includes(status.toLowerCase());
}

export function CaseStatusResult({
  result,
  cohortStatuses,
  wall,
  neighbours,
  publishedFront,
  publishedAsOf,
  deciding = null,
  wage,
  duration,
  estimator,
  casesAhead = null,
  percentBehind = null,
  lineAhead = null,
  decisionPace = null,
  sweepAgeDays = null,
  stragglers = null,
  rangeCoverage = null,
  estimateTrack = null,
  lateBar = null,
  holdNote = null,
  measuredStageAges,
  stageExit,
  stageDuration,
  rfi = null,
  sameDay,
  timeline = null,
  wageRequests = null,
  history = null,
  detail = null,
  today,
}: CaseStatusResultProps) {
  const { live, decided, cohort, employer, statusOutlook } = result;

  // The live mirror knows about pending cases; DOL's disclosure files know
  // about decided ones and carry fields the mirror does not. Either can be
  // the only source present, so the status shown is whichever exists, with
  // the live one winning because it is the more current of the two.
  const status = live?.status ?? (decided ? decided.status.toUpperCase() : null);
  const meaning = status ? getStatusMeaning(status) : null;
  const isFinal = live ? live.isFinal : decided !== null;
  const filingDate = live?.filingDate ?? decided?.receivedDate ?? null;
  const parsed = parseCaseNumber(result.caseNumber);
  // What "Save it to my road" carries: the number as the road would hold it (src/lib/carriedCase.ts).
  const carried = cleanCarriedNumber(result.caseNumber);
  const check = statusCheckAge(live?.lastCheckedAt, today);
  const elapsed = daysElapsed(filingDate, today);
  // Built once: the answer card names its date and the panel below explains
  // it, so the two can never disagree.
  const estimate = buildCaseEstimate({
    filingDate,
    status,
    isFinal,
    estimator,
    casesAhead,
    decisionPace,
    sweepAgeDays,
    stragglers,
    rangeCoverage,
    measuredStageAges,
    stageExit,
    stageDuration,
    rfi,
    today,
  });
  // The days left and the share of the wait behind the case, read off that same estimate on the page's one clock,
  // so they can't disagree with the date beside them.
  const progress = estimate?.kind === "date" ? estimateProgress({ filingDate, estimatedDate: estimate.estimatedDate, today }) : null;

  const pastBar = daysPastBar({ status, filed: filingDate, isFinal }, lateBar, today);

  // 54 cases in 277,016 carry a live status that contradicts DOL's decided
  // record. It is 0.02% of the overlap and it is the whole ballgame when it
  // is YOUR case, so it gets said rather than resolved by picking a winner.
  //
  // THE `live.isFinal` REQUIREMENT MISSED A WHOLE CLASS. Six cases read
  // "denied" in DOL's disclosure file and "RECONSIDERATION APPEALS" in the
  // live mirror. Those are not a stale source: a denial is NOT terminal, and
  // 20 CFR 656.24(g) gives the employer 30 days to ask the Certifying Officer
  // to reconsider, which puts the case back into processing. The mirror is the
  // CORRECT one there and the page rightly shows the appeal - but it said
  // nothing about DOL's file recording a denial, so somebody whose employer
  // had appealed saw no sign that a denial existed at all.
  //
  // So the banner now covers both directions, and `reopened` distinguishes
  // them, because they need opposite wording: one is two sources disagreeing,
  // the other is one case that genuinely moved twice.
  const reopened =
    !!live && !!decided && !live.isFinal && isTerminalOnRecord(decided.status);
  const sourcesDisagree =
    !!live &&
    !!decided &&
    live.isFinal &&
    !live.status.toLowerCase().startsWith(decided.status.toLowerCase());

  // An action stage (an RFI, a NORD, an audit) carries a
  // clock and someone who has to act, so its meaning is shown in the open; any
  // other status is explained in a fold.
  const actionStage = meaning?.kind === "action";

  // The result as one line to share: the status and its day, never the case number. The decision's own day where DOL's
  // file dates the status shown, else the day DOL last showed it.
  const decidedDay = decided && !reopened && !sourcesDisagree ? decided.decisionDate?.slice(0, 10) : null;
  // When our check first saw a decision DOL hasn't dated: the one other day a decided case's page may give it.
  const seenFinal = isFinal && status && history ? seenStatusMove(history, status) : null;
  const shareDay = decidedDay ?? seenFinal?.day ?? check?.date ?? null;
  const shareLine =
    status && shareDay
      ? `A PERM case at DOL: ${prettyStatus(status)}, ${decidedDay ? "decided" : seenFinal ? "first seen by our check on" : "as DOL showed it on"} ${formatAsOf(shareDay)}. ${SITE_URL}/perm-case-status`
      : null;
  const shareSpec =
    status && shareDay
      ? dolStatusSpec({ kicker: "PERM case at DOL", status: prettyStatus(status), when: `${decidedDay ? "decided" : seenFinal ? "first seen by our check on" : "as DOL showed it on"} ${formatAsOf(shareDay)}` })
      : null;

  return (
    <div>
      <Answer
        caseNumber={result.caseNumber}
        status={status}
        isFinal={isFinal}
        meaning={meaning}
        filingDate={filingDate}
        elapsed={elapsed}
        wall={wall}
        decided={sourcesDisagree ? null : decided}
        check={check}
        publishedFront={publishedFront}
        publishedAsOf={publishedAsOf}
        deciding={deciding}
        casesAhead={casesAhead}
        estimate={estimate}
        progress={progress}
        today={today}
        seenFinal={seenFinal}
      />{" "}
      {DOL_RECHECK_OPEN && live && canRecheck(live.status) ? (
        <DolRecheck caseNumber={result.caseNumber} status={prettyStatus(live.status)} checkedOn={check ? formatAsOf(check.date) : null} />
      ) : null}{" "}
      <AddToMyCases
        record={{
          caseNumber: result.caseNumber,
          ...(live?.employerName || decided?.employerName ? { employer: (live?.employerName ?? decided?.employerName)! } : {}),
          ...(live?.jobTitle || decided?.jobTitle ? { title: (live?.jobTitle ?? decided?.jobTitle)! } : {}),
          ...(filingDate ? { filed: filingDate.slice(0, 10) } : {}),
          ...(decided?.decisionDate ? { decided: decided.decisionDate.slice(0, 10) } : {}),
          ...(status ? { outcome: status } : {}),
        }}
      />

      {check?.stale && !isFinal ? (
        <Notice title={`DOL showed this status ${check.ageDays} days ago`}>
          , on {formatAsOf(check.date)}, and hasn&apos;t been checked since. A recent change shows first on{" "}
          {/* DOL's case-status search, not its processing-times page, which can't show one case. */}
          <a target="_blank" href={DOL_CASE_STATUS_URL} rel="noopener noreferrer" className="link">
            flag.dol.gov
          </a>
          , DOL&apos;s own status page.
        </Notice>
      ) : null}

      {reopened && decided && live ? (
        <Notice title="DOL's file records a decision on this case, and the case is back in processing.">
          {" "}DOL&apos;s quarterly file shows it {decided.status.toLowerCase()}
          {decided.decisionDate ? <> on {formatAsOf(decided.decisionDate)}</> : null}. DOL&apos;s live status is now{" "}
          {prettyStatus(live.status).toLowerCase()}, which is current. That&apos;s normal: a denial can be appealed
          within 30 days under{" "}
          <a target="_blank" href="https://www.ecfr.gov/current/title-20/section-656.24" rel="noopener noreferrer" className="link">
            20 CFR 656.24(g)
          </a>
          .
        </Notice>
      ) : null}

      {sourcesDisagree && decided && live ? (
        <Notice title="The two federal sources disagree about this case.">
          {" "}DOL&apos;s quarterly disclosure file records it as {decided.status.toLowerCase()}, and the live status page
          shows {prettyStatus(live.status).toLowerCase()}. About one case in five thousand does this, usually after
          moving once the file closed. Both are shown below.
        </Notice>
      ) : null}

      {!isFinal && result.censusMissing ? (
        <Notice title="Some sections are missing today." tone="info">
          {" "}The count of every pending case, which places this one in its filing month, couldn&apos;t be
          read or is more than eight days old. The status above is current. Everything else comes back when the count is
          rewritten, usually the next morning.
        </Notice>
      ) : null}

      {holdNote && !isFinal && status?.trim().toUpperCase() === HOLD_STATUS ? (
        <Notice title="How long holds have lasted." tone="info">
          {" "}{holdNote}
        </Notice>
      ) : null}

      {pastBar !== null && lateBar ? (
        <Notice title={`This case has waited ${formatInt(pastBar)} days, longer than most.`} tone="info">
          {" "}{lateBarWords(lateBar)} DOL doesn&apos;t say why a case waits.
        </Notice>
      ) : null}

      {/* The line, then the estimate built on it: the question that brought
          most readers here. Each renders nothing when it can't be answered. */}
      {!isFinal && status?.trim().toUpperCase() === "ANALYST REVIEW" && lineAhead && lineAhead.length > 0 ? (
        <LineAhead rows={lineAhead} perDay={decisionPace?.pace ?? null} estimated={!!estimate} percentBehind={percentBehind} />
      ) : null}{" "}
      {estimate ? <CaseEstimatePanel est={estimate} dateShownAbove={!isFinal} track={estimateTrack} /> : null}{" "}
      {estimate ? (
        <EstimateShown
          model={estimate.kind === "date" ? estimate.modelId : "none"}
          dated={estimate.kind === "date"}
          source="case-page"
        />
      ) : null}

      {decided ? <TheDecision decided={decided} duration={duration} cohort={cohort} wage={wage} detail={detail} /> : null}{" "}
      {decided ? <DecidedTimeline read={timeline} /> : null}{" "}
      {!decided ? (
        <EmployerWageRequests found={wageRequests} employerName={result.live?.employerName ?? null} jobTitle={result.live?.jobTitle ?? null} />
      ) : null}{" "}
      <StatusHistory events={history} filedOn={filingDate} decided={decided?.decisionDate ? { day: decided.decisionDate.slice(0, 10), status: decided.status } : null} />

      {meaning && actionStage ? (
        <PageSection title={<>What &ldquo;{keepWhole(meaning.label)}&rdquo; means</>}>
          <StatusExplainer meaning={meaning} nowInStatus={statusOutlook?.nowInStatus ?? null} />
        </PageSection>
      ) : null}

      <TheRecord
        result={result}
        parsed={parsed}
        status={status}
        filingDate={filingDate}
        elapsed={elapsed}
        isFinal={isFinal}
        check={check}
      />

      {/* After DOL: the I-140 and I-485 have no federal per-case record, so
          this is the only trace of them, as labelled user reports. Rendered for
          decided cases too: a certified PERM is the case whose next stage
          people want to compare notes on. */}
      <CaseMilestones caseNumber={result.caseNumber} className="mt-12 sm:mt-16" />{" "}
      {sameDay ? <SameDayCases data={sameDay} className="mt-12 sm:mt-16" /> : null}

      <FoldList>
        {!isFinal && wall ? (
          <Fold title="Where this case sits in DOL's line" hint="Undecided cases by filing month, and how far back DOL still is">
            <Position wall={wall} cohort={cohort} publishedFront={publishedFront} publishedAsOf={publishedAsOf} />
          </Fold>
        ) : null}
        {meaning && !actionStage ? (
          <Fold title={<>What &ldquo;{keepWhole(meaning.label)}&rdquo; means</>} hint={KIND_LABEL[meaning.kind]}>
            <StatusExplainer meaning={meaning} nowInStatus={statusOutlook?.nowInStatus ?? null} />
          </Fold>
        ) : !meaning && status ? (
          <Fold title={<>What &ldquo;{prettyStatus(status)}&rdquo; means</>}>
            <UndecodedStatus />
          </Fold>
        ) : null}
        {!isFinal && cohort && groupByStage(cohortStatuses).pending > 0 ? (
          <Fold title={`Where the rest of ${formatMonth(cohort.month)} is`} hint="Analyst review, holds, RFIs and appeals">
            <CohortQueues counts={cohortStatuses} month={cohort.month} />
          </Fold>
        ) : null}
        {/* Pending only: on a decided case this read "0 of 15,330 still open". */}
        {!isFinal && neighbours.length > 1 && cohort ? (
          <Fold title="This filing month against the months around" hint="Two months either side">
            <Neighbours months={neighbours} month={cohort.month} />
          </Fold>
        ) : null}
        {employer ? (
          <Fold title="This employer's record" hint={`Every decided PERM case DOL published for ${employer.name}`}>
            <EmployerRecord employer={employer} />
          </Fold>
        ) : null}
        {!isFinal ? (
          <Fold title="A green card without this PERM" hint="The NIW and EB-1A need no employer">
            <p className="text-base leading-relaxed text-soft">
              Some people can petition for themselves, with no employer. Filing one doesn&apos;t stop this PERM.
            </p>{" "}
            <QuizDoorLink from="case" className="mt-4" />
          </Fold>
        ) : null}
        <Fold title="What this page won't tell you">
          <WontSay isFinal={isFinal} />
        </Fold>
      </FoldList>

      {shareLine && shareDay && shareSpec ? (
        <ShareLine
          quiet
          className="mt-10"
          event="lookup_line_shared"
          line={shareLine}
          day={shareDay}
          picture={<LinePicture spec={shareSpec} line={shareLine} file="perm-status" event="lookup_line_shared" day={shareDay} />}
        />
      ) : null}{" "}
      {/* One optional question, then the result's one box. */}
      <LookupQuestion source="perm-case" className="mt-10" />{" "}
      {/* The result ends with one box: an email when it moves, or the case on the person's road. A decided case has
          no email left to offer (its alert above is over), so its road stands alone. */}
      <LookupFollowBox
        kind="perm"
        carried={carried}
        road={carried !== null}
      />
    </div>
  );
}

/**
 * A note about the record itself, above anything it qualifies: a figure the
 * reader has already absorbed can't be un-absorbed by a note under it.
 */
function Notice({
  title,
  tone = "warn",
  children,
}: {
  title: string;
  tone?: "warn" | "info";
  children: React.ReactNode;
}) {
  return (
    <p
      className={cn(
        "mt-6 flex items-start gap-2 border-l-2 px-4 py-3 text-base leading-relaxed text-soft",
        tone === "warn" ? "border-data-warn-ink bg-data-warn/8" : "border-border bg-muted",
      )}
    >
      <WarningIcon
        className={cn("mt-1 size-4 shrink-0", tone === "warn" ? "text-data-warn-ink" : "text-muted-foreground")}
        weight="fill"
        aria-hidden="true"
      />{" "}
      <span>
        <b className="font-semibold text-foreground">{title}</b>
        {children}
      </span>
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* The answer, first: the status, the queue and the next step.         */
/* ------------------------------------------------------------------ */

function Answer({
  caseNumber,
  status,
  isFinal,
  meaning,
  filingDate,
  elapsed,
  wall,
  decided,
  check,
  publishedFront,
  publishedAsOf,
  deciding,
  casesAhead,
  estimate,
  progress,
  today,
  seenFinal = null,
}: {
  caseNumber: string;
  status: string | null;
  isFinal: boolean;
  meaning: ReturnType<typeof getStatusMeaning>;
  filingDate: string | null;
  elapsed: number | null;
  wall: Wall | null;
  /**
   * Cases in the normal queue filed before this one, counted to the DAY (the
   * estimate's own input). `wall.ahead` counts whole earlier months only, so
   * it leaves out cases filed earlier in this case's own month; this sentence
   * and the estimate below must give one number.
   */
  casesAhead: number | null;
  decided: CaseLookupResult["decided"];
  check: ReturnType<typeof statusCheckAge>;
  publishedFront: string | null;
  publishedAsOf: string | null;
  deciding: { month: string; asOf: string } | null;
  /** The estimate the panel below explains, built once by the caller. */
  estimate: Estimate | null;
  /** How far along the case is by that estimate, built with it. */
  progress: EstimateProgress | null;
  /** "YYYY-MM-DD", the page's one clock. */
  today: string;
  /** The day our check first saw a decided case in its final status, and the status it left (none when first seen decided). */
  seenFinal?: { day: string; from: string | null } | null;
}) {
  const finished = isFinal && status ? statusVerdict(status) : null;
  const verdict = finished ? finished.verdict : meaning ? KIND_LABEL[meaning.kind] : "Pending";

  /*
   * A DENIAL IS NOT GOOD NEWS.
   *
   * All four terminal statuses share `kind: "decided"` - CERTIFIED,
   * CERTIFIED - EXPIRED, DENIED and WITHDRAWN - so the kind alone cannot tell
   * an approval from a refusal. `isApproval` is a lookup against a set of
   * exactly one status rather than a substring test, so that CERTIFIED -
   * EXPIRED does not read as an approval on the strength of containing
   * "CERTIFIED". The badge carries DOL's own word in that word's colour.
   */
  const approved = status !== null && isApproval(status);
  const direction = finished ? finished.direction : meaning?.kind === "action" || meaning?.kind === "appeal" ? "warn" : "flat";

  // THE PICTURE: DOL's tape of filing months, its work front flagged and this
  // case's month marked, for a pending case DOL hasn't reached yet. The same
  // tape the homepage draws, so the two teach one picture.
  // Where DOL is deciding by our daily check first, as the homepage and the backlog page say it. The wall under it is
  // built from the same month (buildWall).
  const front = deciding?.month ?? publishedFront ?? wall?.frontMonth ?? null;
  const filedMonth = filingDate?.slice(0, 7) ?? null;
  const gap = front && filedMonth ? monthsBetween(front, filedMonth) : null;
  const tape =
    !isFinal && wall && !wall.isPastFront && front && filedMonth && gap !== null && gap > 0 && gap <= 16 ? (
      <QueueTape
        frontierMonth={front}
        selectedMonth={filedMonth}
        monthsBehind={1}
        monthsAhead={gap + 1}
        aheadLabel={casesAhead !== null ? `${formatInt(casesAhead)} cases ahead` : undefined}
      />
    ) : null;

  const span = isFinal && status ? decidedSpan(filingDate, decided?.decisionDate, seenFinal?.day) : null;
  const sourceBits = [
    // A decided case: DOL's own day is in the sentence above, or the day our check first saw it stands here.
    isFinal && decided?.decisionDate
      ? null
      : seenFinal
        ? span
          ? null
          : `Our check first saw this status on ${formatAsOf(seenFinal.day)}`
        : check
          ? `DOL showed this status on ${formatAsOf(check.date)}`
          : null,
    publishedAsOf ? `DOL's queue position as of ${formatAsOf(publishedAsOf)}` : null,
  ].filter(Boolean);

  return (
    <AnswerPanel
      verdict={verdict}
      direction={direction}
      label={<span translate="no">{caseNumber}</span>}
      source={
        sourceBits.length > 0 ? (
          <>
            {isFinal ? null : <LiveTag at={checkStamp(check?.date)} className="mr-2" />}
            {sourceBits.join(", ")}
          </>
        ) : undefined
      }
      lead={
        !isFinal && estimate?.kind === "no-date" && estimate.age.of === "this-case" && filingDate ? (
          <AnswerDate
            label="PERM decision"
            date={`Waiting since ${formatAsOf(filingDate) ?? filingDate}`}
            near={{ w: null, stage: "late", today }}
            note={`${formatInt(estimate.age.days)} days so far.`}
          />
        ) : !isFinal && estimate?.kind === "date" ? (
          <AnswerDate
            label={`${likelyLead(estimate)} decided around`}
            date={formatAsOf(estimate.estimatedDate) ?? estimate.estimatedDate}
            near={{ w: permExpected(estimate), today }}
            progress={progress}
            note={
              <a href={`#${ESTIMATE_ANCHOR}`} className="link inline-flex min-h-11 items-center">
                How this is worked out
              </a>
            }
          />
        ) : undefined
      }
      picture={span && status ? <DecidedPath span={span} status={span.own ? (decided?.status ?? status) : status} /> : tape}
      pictureFirst={span !== null}
      // A pending case's date and its email box come before the picture of the line: the email is what a
      // returning visitor can act on, and under the picture it was a screen down on a phone.
      actionsFirst={!isFinal}
      actions={
        isFinal ? (
          <DecidedNext status={status} approved={approved} filingDate={filingDate} decisionDate={decided?.decisionDate ?? null} />
        ) : (
          <AnswerNext
            caseNumber={caseNumber}
            program="perm"
            note={
              estimate?.kind === "no-date" ? (
                <>
                  No date can honestly be put on this case yet.{" "}
                  <a href={`#${ESTIMATE_ANCHOR}`} className="link">
                    Here&apos;s why
                  </a>
                </>
              ) : null
            }
          />
        )
      }
    >
      {/* The status is stated as a LABEL, never slotted into a clause. "This
          case is in Analyst Review" reads fine and "This case is in In
          Process", "in Certified", "in Withdrawn" do not: eleven of the
          sixteen live statuses are not nouns a preposition can govern. */}
      {status ? (
        <>
          DOL&apos;s status for this case is{" "}
          <b className="font-semibold" translate="no">
            {prettyStatus(status)}
          </b>
          .
        </>
      ) : (
        <>This case is in DOL&apos;s records.</>
      )}{" "}
      {filingDate && !span ? (
        <>
          It was filed {formatAsOf(filingDate)}
          {elapsed !== null && !isFinal ? <>, {daysAgo(elapsed)}</> : null}.
        </>
      ) : null}{" "}
      {isFinal && decided?.decisionDate && span ? null : isFinal && decided?.decisionDate ? (
        <>
          DOL decided it {formatAsOf(decided.decisionDate)}
          {decided.days !== null ? <>, {formatInt(decided.days)} days after filing</> : null}.
        </>
      ) : isFinal ? (
        // DECIDED IN DOL'S LIVE RECORD, NOT YET IN ITS QUARTERLY FILE. The file is where DOL's own decision date
        // comes from, and it runs up to three months behind. Until Nov 11 2026 a case in this gap fell through to
        // the sentence below and was told how many cases were "filed before this one" in a queue it had left.
        <SeenDecision status={status ?? ""} seen={seenFinal} filedOn={filingDate} drawn={span !== null} />
      ) : wall && !wall.isPastFront ? (
        <>
          {/* Our own daily check leads, the month every other page names; DOL's table, which can sit weeks old, stands
              in only without it. */}
          {deciding ? (
            <>
              DOL is deciding cases filed in {formatMonth(deciding.month)}
              {deciding.asOf === check?.date ? null : <>, by our check of {formatAsOf(deciding.asOf)}</>}.{" "}
            </>
          ) : publishedFront ? (
            <>
              DOL&apos;s own table says DOL is deciding cases filed in {formatMonth(publishedFront)}
              {publishedAsOf ? <>, as of {formatAsOf(publishedAsOf)}</> : null}.{" "}
            </>
          ) : null}
          <b className="font-semibold">{formatInt(casesAhead ?? wall.ahead)}</b>{" "}
          {(casesAhead ?? wall.ahead) === 1 ? "case filed before this one is" : "cases filed before this one are"} still
          waiting in DOL&apos;s line.
        </>
      ) : wall ? (
        <>DOL has already moved past this filing month, so filing order isn&apos;t the reason for the wait.</>
      ) : null}
    </AnswerPanel>
  );
}

/** Whole months from `from` to `to` ("YYYY-MM"); negative when `to` is earlier. */
function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  return ((ty ?? 0) - (fy ?? 0)) * 12 + ((tm ?? 1) - (fm ?? 1));
}

/**
 * The planner, filled in from a certified case: filed on its filing day and certified, on its decision day when DOL's
 * quarterly file has it. A case certified in DOL's live record before that file comes out is still certified.
 */
function planHrefFor(filingDate: string | null, decisionDate: string | null): string {
  return filingDate ? planHref({ permFiled: filingDate, permCertified: decisionDate, certified: true }) : "/tools/green-card-timeline";
}


/**
 * DOL's decision as an icon in the site's status colours: certified green, denied red, withdrawn purple
 * (`caseStatusTint`, the one rule for what a status means). The word beside it carries the meaning.
 */
function outcomeIcon(status: string) {
  const tint = caseStatusTint(status);
  if (tint === "good") return <CheckCircleIcon weight="bold" className="text-data-good-ink" />;
  if (tint === "bad") return <XCircleIcon weight="bold" className="text-data-bad-ink" />;
  if (tint === "withdrawn") return <ArrowUUpLeftIcon weight="bold" className="text-data-purple-ink" />;
  return <CheckCircleIcon weight="bold" className="text-muted-foreground" />;
}

/** A decided case's next step: what comes after PERM, or what a denial means. */
function DecidedNext({
  status,
  approved,
  filingDate,
  decisionDate,
}: {
  status: string | null;
  approved: boolean;
  filingDate: string | null;
  decisionDate: string | null;
}) {
  const denied = status?.trim().toUpperCase().startsWith("DENIED") ?? false;
  const next = approved
    ? { href: planHrefFor(filingDate, decisionDate), label: "Plan the rest of the green card", note: "The I-140, the bulletin and the I-485, dated from this case." }
    : denied
      ? { href: "/guides/perm-denied-what-happens-next", label: "What happens after a denial", note: "Reconsideration, appeal and refiling, and their deadlines." }
      : null;
  if (!next) return null;
  return (
    <div className="mt-6 border-t border-foreground/10 pt-6">
      {approved ? (
        <CertifiedNextWatch anchorId={WATCH_ANCHOR} filingDate={filingDate} />
      ) : null}{" "}
      <Link href={next.href} className={buttonVariants({ variant: "outline", size: "lg" })}>
        {keepWhole(next.label)}
      </Link>{" "}
      <p className="mt-2 text-sm text-muted-foreground">{keepWhole(next.note)}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The record: the facts, with nothing derived.                        */
/* ------------------------------------------------------------------ */

function TheRecord({
  result,
  parsed,
  status,
  filingDate,
  elapsed,
  isFinal,
  check,
}: {
  result: CaseLookupResult;
  parsed: ReturnType<typeof parseCaseNumber>;
  status: string | null;
  filingDate: string | null;
  elapsed: number | null;
  isFinal: boolean;
  check: ReturnType<typeof statusCheckAge>;
}) {
  const { live, decided } = result;
  const employerName = live?.employerName ?? decided?.employerName ?? null;
  const jobTitle = live?.jobTitle ?? decided?.jobTitle ?? null;

  const rows: RecordRow[] = [
    { label: "Status", value: status ? prettyStatus(status) : "Not recorded", raw: !!status },
    { label: "Case number", value: result.caseNumber, raw: true, mono: true },
    {
      label: "Filed",
      value: filingDate
        ? `${formatAsOf(filingDate)}${elapsed !== null && !isFinal ? ` (${daysAgo(elapsed)})` : ""}`
        : "Not recorded",
    },
    { label: "Employer", value: employerName ?? "Not recorded", raw: !!employerName },
    { label: "Job title", value: jobTitle ?? "Not recorded", raw: !!jobTitle },
    {
      label: "Checked against DOL",
      value: check
        ? `${formatAsOf(check.date)} (${check.ageDays === 0 ? "today" : daysAgo(check.ageDays)})`
        : "Not recorded",
    },
  ];

  return (
    <PageSection title="The record" lede="As DOL shows the case, with nothing worked out.">
      <RecordList rows={rows} />{" "}
      {parsed ? (
        <FinePrint summary="What the case number says" className="mt-3">
          <CaseNumberPlate parsed={parsed} recordedFilingDate={filingDate} />
        </FinePrint>
      ) : null}
    </PageSection>
  );
}

/* ------------------------------------------------------------------ */
/* Where it sits.                                                      */
/* ------------------------------------------------------------------ */

function Position({
  wall,
  cohort,
  publishedFront,
  publishedAsOf,
}: {
  wall: Wall;
  cohort: CaseLookupResult["cohort"];
  publishedFront: string | null;
  publishedAsOf: string | null;
}) {
  const maturity = cohort ? cohortMaturity({ ...cohort, decidedPct: cohort.decidedPct }) : "unknown";
  const biggest = biggestAhead(wall);

  return (
    <div>
      <p className="max-w-2xl text-base leading-relaxed text-soft">
        Counts from DOL&apos;s live status of every pending case, by filing month.
      </p>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
        {wall.frontIs === "deciding"
          ? `DOL is deciding cases filed in ${formatMonth(wall.frontMonth)}.`
          : `The oldest month where more than ${100 - FRONT_DONE_PCT}% of the cases are still open is ${formatMonth(wall.frontMonth)}.`}
      </p>{" "}

      {/* The one drawing that carries the whole mental model: DOL's tape of
          filing months with its work front, and this case's month marked on
          it. Same component the data hub draws, so the two surfaces teach
          the same picture. */}
      {cohort ? (
        <QueueTape
          frontierMonth={wall.frontMonth}
          selectedMonth={cohort.month}
          className="mt-6"
        />
      ) : null}

      <FigureRow className="mt-6">
        {/* The cases ahead of this one are the reader's own figure, so it takes the lime card. */}
        <Figure kind="measured"
          tone="lime"
          label="Filed in earlier months"
          icon={<QueueIcon weight="bold" />}
          value={formatInt(wall.ahead)}
          note="at least this many are still open ahead of yours, from months before this one"
        />
        <Figure kind="measured"
          label="Filed the same month"
          icon={<CalendarBlankIcon weight="bold" className="text-primary-text" />}
          value={formatInt(wall.sameMonth)}
          visual={
            wall.subject.decided + wall.subject.pending > 0 ? (
              <DecidedShare monthName={formatMonth(wall.subject.month) ?? wall.subject.month} decided={wall.subject.decided} pending={wall.subject.pending} />
            ) : undefined
          }
          note={
            wall.sameMonthOutside > 0
              ? `still waiting, this case among them. ${formatInt(wall.sameMonthOutside)} of them ${wall.sameMonthOutside === 1 ? "is" : "are"} outside DOL's line: on hold, in an audit or on appeal`
              : "still waiting, this case among them"
          }
        />
        <Figure kind="measured"
          label={wall.isPastFront ? "Older than that month" : "Behind that month"}
          icon={<FlagPennantIcon weight="bold" className="text-primary-text" />}
          value={
            wall.isPastFront
              ? `${Math.abs(wall.monthsBehindFront)} ${Math.abs(wall.monthsBehindFront) === 1 ? "month" : "months"}`
              : `${wall.monthsBehindFront} ${wall.monthsBehindFront === 1 ? "month" : "months"}`
          }
          note={`${wall.isPastFront ? "than " : ""}${formatMonth(wall.frontMonth)}, ${frontWords(wall)}`}
        />
      </FigureRow>

      {wall.isPastFront ? (
        <div className="mt-6 border-2 shadow-hard p-6 sm:p-8 bg-card border-border">
          <PastFrontNote wall={wall} />
        </div>
      ) : (
        <FigurePlate
          title="Cases still open ahead of this one"
          subject="Undecided cases by filing month"
          className="mt-6"
          caption={
            biggest
              ? `${formatMonth(biggest.month)} is the biggest month in front, with ${formatInt(biggest.pending)} cases in DOL's line. A big month takes DOL longer, so the month DOL is deciding can stay the same for weeks and then move.`
              : undefined
          }
          source={
            publishedAsOf
              ? `Per-case statuses from DOL's own case status system, DOL queue position as of ${formatAsOf(publishedAsOf)}`
              : "Per-case statuses from DOL's own case status system"
          }
        >
          <CaseWall wall={wall} publishedFront={publishedFront} />
        </FigurePlate>
      )}

      {cohort ? (
        <p className="mt-5 max-w-3xl text-base leading-relaxed text-muted-foreground">
          {formatInt(cohort.total)} cases were filed in {formatMonth(cohort.month)}.{" "}
          <b className="font-bold text-foreground">
            {formatInt(cohort.decided)} of them have been decided
          </b>{" "}
          so far, which is {formatShareOf(cohort.decided, cohort.total)} of the month.
          {maturity === "untouched" ? (
            <>
              {" "}
              That&apos;s early enough that the decided cases are almost entirely
              withdrawals, so no duration is quoted for this month.
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Decided: DOL's own record.                                          */
/* ------------------------------------------------------------------ */

function TheDecision({
  detail = null,
  decided,
  duration,
  cohort,
  wage,
}: {
  detail?: PermCaseDetail | null;
  decided: NonNullable<CaseLookupResult["decided"]>;
  duration: CohortDuration | null;
  cohort: CaseLookupResult["cohort"];
  wage: CaseWageContext | null;
}) {
  const quotable =
    duration !== null &&
    cohort !== null &&
    canQuoteCohortDuration(duration.n, cohort.total);

  return (
    <PageSection
      title="What DOL recorded with the decision"
      lede="From the quarterly disclosure file, which carries fields the live status page doesn't."
    >
      <FigureRow>
        <Figure kind="official"
          label="Outcome"
          icon={outcomeIcon(decided.status)}
          value={prettyStatus(decided.status)}
          note={decided.decisionDate ? formatAsOf(decided.decisionDate) ?? "" : ""}
        />
        {decided.days !== null ? (
          <Figure kind="official"
            label="Days taken"
            icon={<TimerIcon weight="bold" className="text-primary-text" />}
            value={formatInt(decided.days)}
            note="from receipt to determination"
          />
        ) : null}
        {decided.wage !== null ? (
          <Figure kind="official"
            label="Offered wage"
            icon={<CurrencyDollarIcon weight="bold" className="text-primary-text" />}
            value={money(decided.wage)}
            note={
              decided.socCode ? (
                <>
                  {decided.socTitle ? `${decided.socTitle}, ` : ""}
                  <SocCodeLink code={decided.socCode} className="font-mono" />
                </>
              ) : (
                (decided.socTitle ?? "as filed")
              )
            }
          />
        ) : null}
        {decided.state ? (
          <Figure kind="official" label="Worksite state" icon={<MapPinIcon weight="bold" className="text-primary-text" />} value={decided.state} note="as filed" />
        ) : null}
      </FigureRow>

      {quotable && duration && cohort && decided.days !== null ? (
        <p className="mt-6 max-w-3xl text-base leading-relaxed text-soft border-2 shadow-hard p-5 bg-card border-border">
          Across {formatInt(duration.n)} decided cases filed in{" "}
          {formatMonth(cohort.month)}, the middle one took{" "}
          <b className="font-semibold text-foreground">
            {formatInt(duration.medianDays ?? 0)} days
          </b>
          , and half of them landed between {formatInt(duration.p25Days ?? 0)} and{" "}
          {formatInt(duration.p75Days ?? 0)}. This one took {formatInt(decided.days)}
          {duration.medianDays !== null
            ? decided.days > duration.medianDays
              ? `, which is ${formatInt(decided.days - duration.medianDays)} days longer than the middle of the same month.`
              : decided.days < duration.medianDays
                ? `, which is ${formatInt(duration.medianDays - decided.days)} days quicker than the middle of the same month.`
                : ", exactly the middle of the same month."
            : "."}
        </p>
      ) : null}

      {detail ? <PermJobRecord detail={detail} state={decided.state} /> : null}{" "}
      {wage ? <WageLadder wage={wage} /> : null}
    </PageSection>
  );
}

/**
 * Where one offered wage sits against its occupation's ladder.
 *
 * EVERY MARK IS AT ITS OWN COORDINATE. The first version laid the percentile
 * labels out with `justify-between`, which spaces five labels EVENLY across a
 * rail whose values are not evenly spaced: the 25th percentile label sat at
 * 25% of the width while its value sat at 38% of the range. That is the same
 * defect this codebase already carries a post-mortem for, where a diagram's
 * right-hand rail label was drawn 204 units from the date it named. A label
 * and the thing it names share one coordinate or the drawing is fiction.
 *
 * THE FILL CARRIES THE MIDDLE HALF. A flat tinted track behind a marker is
 * decoration, and a filled progress track is a dashboard tell. Filling only
 * p25 to p75 makes the shaded part mean something a reader can use: this is
 * the band half of these jobs pay in.
 */
function WageLadder({ wage }: { wage: CaseWageContext }) {
  const row = wage.inState ?? wage.occupation;
  // An older case's peers are its own fiscal year's: the label says so wherever it names them.
  const year = wage.fiscalYear ? `, FY${wage.fiscalYear}` : "";
  const scope = wage.inState
    ? `${wage.socTitle ?? wage.socCode} in ${wage.state}${year}`
    : `${wage.socTitle ?? wage.socCode}${year}`;

  const { p5, p25, p50, p75, p95 } = row;
  // The rail needs both ends and a middle. Without them there is no axis to
  // place anything on, and half a ladder would misplace every mark on it.
  if (p5 === null || p95 === null || p50 === null || p95 <= p5) return null;

  const span = p95 - p5;
  const at = (v: number) => ((v - p5) / span) * 100;
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const subject = clamp(at(wage.wage));
  const bandFrom = p25 !== null ? clamp(at(p25)) : null;
  const bandTo = p75 !== null ? clamp(at(p75)) : null;

  return (
    <FigurePlate
      title="Where this wage sits"
      subject={scope}
      className="mt-6"
      caption={
        <>
          The shaded band holds half
          {p25 !== null && p75 !== null ? (
            <>
              , {money(p25)} to {money(p75)}
            </>
          ) : null}
          . Certified cases only: a denied application&apos;s offered wage was
          never agreed to by anybody, so putting that wage in the ladder would price
          the job at a figure no employer had to pay.
          {wage.fiscalYear ? (
            <>
              {" "}
              The cases are the ones DOL certified in FY{wage.fiscalYear}, the year DOL decided this one, so their pay and
              their occupation codes are that year&apos;s.
            </>
          ) : null}
        </>
      }
      source={
        wage.fiscalYear
          ? `DOL's FY${wage.fiscalYear} disclosure file, ${formatInt(row.n)} certified cases decided in FY${wage.fiscalYear}`
          : `DOL quarterly disclosure files, ${formatInt(row.n)} certified cases`
      }
    >
      <ChartTips label={`Where this wage sits among certified ${scope} wages`} className="pb-9 pt-9">
        {/* The subject rides above the rail so a wage at either end is never
            clipped by it, and it is translated by its own half-width rather
            than nudged, so the point of the marker is the coordinate.

            DELIBERATELY `bg-primary` AND NOT THE -ink VARIANT, unlike the
            rail tick below. This chip carries text, and no fixed text colour
            clears 4.5:1 on `--data-good-ink` in BOTH themes: it is #1D8229 in
            light and #2ECC40 in dark, so black fails light and white fails
            dark. `--primary` is lime in both, `--primary-foreground` is #000
            in both, and the pair measures 9.83:1 either way. The shape itself
            is delimited by a 2px near-black border, so the fill is not the
            only thing carrying it. */}
        <span
          className="absolute top-0 -translate-x-1/2 whitespace-nowrap border-2 border-foreground bg-primary px-2 py-0.5 font-mono text-sm font-bold tabular-nums text-primary-foreground"
          style={{ left: `${subject}%` }}
        >
          {money(wage.wage)}
        </span>

        <div
          className="relative h-4 border-input bg-background border"
          data-tip={[
            scope,
            `This case: ${money(wage.wage)}`,
            `1 in 20 paid under ${money(p5)}`,
            p25 !== null ? `1 in 4 paid under ${money(p25)}` : null,
            `Typical: ${money(p50)}`,
            p75 !== null ? `1 in 4 paid over ${money(p75)}` : null,
            `1 in 20 paid over ${money(p95)}`,
            `${formatInt(row.n)} certified cases`,
          ]
            .filter(Boolean)
            .join("\n")}
        >
          {bandFrom !== null && bandTo !== null && bandTo > bandFrom ? (
            <span
              aria-hidden="true"
              className="absolute inset-y-0 bg-chart-blue"
              style={{ left: `${bandFrom}%`, width: `${bandTo - bandFrom}%` }}
            />
          ) : null}
          <span
            aria-hidden="true"
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground"
            style={{ left: `${clamp(at(p50))}%` }}
          />
          {/* The subject's own tick, on the rail rather than only above it.
              -ink for the same reason the wall bars use it: a 2px mark
              carrying meaning at 2.05:1 is not perceivable on paper. */}
          <span
            aria-hidden="true"
            className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-data-good-ink"
            style={{ left: `${subject}%` }}
          />
        </div>

        {/* Three labels, each at its own coordinate. Five would collide at
            their true positions, and the two that go are the ones the caption
            states in prose instead. */}
        {/* The three labels are absolutely positioned, so they are visually
            separate and textually adjacent: without these spaces an extractor
            reads "$63,695$109,283 median$158,683". The rendered glue detector
            misses this one because it requires a word character on both sides
            and "$" is not one; the source gate is what caught it. */}
        <p className="absolute bottom-0 left-0 font-mono text-sm tabular-nums text-muted-foreground">
          {money(p5)}
        </p>{" "}
        <p
          className="absolute bottom-0 -translate-x-1/2 whitespace-nowrap font-mono text-sm font-bold tabular-nums"
          style={{ left: `${clamp(at(p50))}%` }}
        >
          {money(p50)} median
        </p>{" "}
        <p className="absolute bottom-0 right-0 font-mono text-sm tabular-nums text-muted-foreground">
          {money(p95)}
        </p>
      </ChartTips>
    </FigurePlate>
  );
}

/* ------------------------------------------------------------------ */
/* What the status means.                                              */
/* ------------------------------------------------------------------ */

function StatusExplainer({
  meaning,
  nowInStatus,
}: {
  meaning: NonNullable<ReturnType<typeof getStatusMeaning>>;
  nowInStatus: number | null;
}) {
  return (
    <div>
      <p className="text-base leading-relaxed text-soft">{keepWhole(meaning.summary)}</p>{" "}
      {meaning.deadline ? (
        <p className="mt-4 border-l-2 border-data-warn-ink bg-data-warn/8 px-4 py-3 text-base leading-relaxed text-soft">
          <b className="font-semibold text-foreground">The clock:</b> {meaning.deadline}
        </p>
      ) : null}{" "}
      {meaning.action ? (
        <p className="mt-4 text-base leading-relaxed text-soft">
          <b className="font-semibold text-foreground">Who acts:</b> {meaning.action}
        </p>
      ) : null}{" "}
      {nowInStatus !== null ? (
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          <b className="font-semibold text-foreground">{formatInt(nowInStatus)} cases</b> are in this status right
          now, across every filing month. That shows how common the status is, and nothing about how likely this case is to move on. Status changes
          have only been recorded since August 2026, too short a record to price those odds.
        </p>
      ) : null}{" "}
      {/* The standalone links under the meaning: each a 44px target (they measured 20px on a phone). The stage page
          shows every case at this status, how long they've waited and where those that left went. */}
      <p className="mt-4 flex flex-wrap gap-x-6 text-sm">
        {meaning.cite ? (
          <a target="_blank" href={meaning.cite.href} rel="noopener noreferrer" className={cn("inline-flex min-h-11 items-center font-mono", "link")}>
            {keepWhole(meaning.cite.label)}
          </a>
        ) : (
          <span className="inline-flex min-h-11 items-center text-muted-foreground">No published definition</span>
        )}{" "}
        {hasStagePage(meaning.status) ? (
          <IntentLink href={`/perm-rfi-audit/${stageSlug(meaning.status)}`} className="link inline-flex min-h-11 items-center">
            How long cases wait at this status
          </IntentLink>
        ) : null}{" "}
        <IntentLink href={`/perm-case-statuses#${statusAnchor(meaning.status)}`} className="link inline-flex min-h-11 items-center">
          Every status, side by side
        </IntentLink>
      </p>
    </div>
  );
}

function UndecodedStatus() {
  return (
    <p className="max-w-3xl text-base leading-relaxed text-soft">
      Not written up here yet, and DOL publishes no glossary, so this page won&apos;t guess. The notice DOL sent the employer explains the status, and their attorney has a copy.
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Which queue the rest of the month is in.                            */
/* ------------------------------------------------------------------ */

function CohortQueues({
  counts,
  month,
}: {
  counts: readonly StatusCount[];
  month: string;
}) {
  const split = groupByStage(counts);
  if (split.pending === 0) return null;
  const label = formatMonth(month) ?? month;

  return (
    <div>
      <p className="max-w-2xl text-base leading-relaxed text-soft">
        <b className="font-semibold text-foreground">{formatInt(split.ordinary)}</b> of the{" "}
        {formatInt(split.pending)} still open are in DOL&apos;s line (analyst review), which moves in filing order. A hold, an RFI, an audit or an appeal takes a case out of that line.
      </p>
      {/* The same drawing the month pages use, on the same data, so a reader
          arriving from /perm-queue/<month> isn't asked to learn a second chart. */}
      <ChartTips label={`Pending cases filed in ${label}, by stage`} className="mt-6">
        <StageBar stages={split.stages} scale="composition" tipHeading={`Filed in ${label}`} />
      </ChartTips>
      <StageLegend stages={split.stages} className="mt-4" />
      <FinePrint summary={`Every DOL status in ${label}`} className="mt-6">
        <PendingCensus
          stages={split.stages}
          caption={`Every DOL status a pending case filed in ${label} is currently in, grouped by queue`}
          hrefFor={(status) => statusCasesHref(status, month)}
        />
      </FinePrint>
      <p className="mt-4 text-sm">
        <IntentLink href={`/perm-queue/${month}`} className="link inline-flex min-h-11 items-center"><span>The full split for {label}</span></IntentLink>
      </p>
    </div>
  );
}

/** The filing month beside two months either side of it. */
function Neighbours({ months, month }: { months: readonly CohortMonth[]; month: string }) {
  return (
    <div>
      <p className="max-w-2xl text-base leading-relaxed text-soft">
        A month isn&apos;t slow or fast on its own. Two either side is enough to see whether{" "}
        {formatMonth(month)} is ordinary.
      </p>{" "}
      <CohortNeighbours months={months} subjectMonth={month} className="mt-5" />{" "}
      <p className="mt-4 text-sm">
        <IntentLink href="/perm-queue" className="link inline-flex min-h-11 items-center">
          Every filing month
        </IntentLink>
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The employer's own record.                                          */
/* ------------------------------------------------------------------ */

/**
 * The employer's record, as a run of figures rather than a second stat grid.
 *
 * WHY NOT THE SAME CELLS AS "WHERE IT SITS". Two identical modules on one
 * page is the lazy answer, and these two blocks are not carrying the same
 * shape of information. The position figures are the page's own subject and
 * earn full-size cells. This is a short secondary record whose real job is to
 * hand the reader off to the entity page, so it reads as one dense line with
 * the numbers in it. Density 7 wants figures separated by hairlines, not
 * boxed one per card.
 */
/**
 * The years the employer's figures cover, said where they're printed: the counts reach back to FY2008 from the
 * yearly table, while the typical days come from the current files alone.
 */
export function employerYearsWords(employer: NonNullable<CaseLookupResult["employer"]>): string {
  const counts =
    employer.fyFrom !== null && employer.fyTo !== null
      ? employer.fyFrom === employer.fyTo
        ? `In FY${employer.fyFrom}`
        : `Across FY${employer.fyFrom} to FY${employer.fyTo}`
      : `Since FY${CURRENT_FIRST_FY}`;
  const medianOwnYears = employer.medianDays !== null && (employer.fyFrom === null || employer.fyFrom < CURRENT_FIRST_FY);
  return medianOwnYears && employer.fyFrom !== null ? `${counts}, and the typical days since FY${CURRENT_FIRST_FY}.` : `${counts}.`;
}

function EmployerRecord({
  employer,
}: {
  employer: NonNullable<CaseLookupResult["employer"]>;
}) {
  const thin = employer.decided < MIN_RATE_SAMPLE;
  const figures: { value: string; label: string }[] = [
    { value: formatInt(employer.decided), label: "decided cases" },
    { value: formatInt(employer.certified), label: "certified" },
    ...(employer.denied > 0
      ? [{ value: formatInt(employer.denied), label: "denied" }]
      : []),
    ...(employer.medianDays !== null
      ? [
          {
            value: formatInt(Math.round(employer.medianDays)),
            label: "typical days",
          },
        ]
      : []),
    ...(thin
      ? []
      : [{ value: formatApprovalRate(employer.approvalRate / 100), label: "certified" }]),
  ];

  return (
    <div>
      <p className="max-w-2xl text-base leading-relaxed text-soft">
        {employerYearsWords(employer)} This describes the employer&apos;s filings as a whole, and says nothing about this one case.
      </p>{" "}
      <div className="mt-5 border-2 shadow-hard p-5 sm:p-6 bg-card border-border">
        <dl className="flex flex-wrap items-baseline gap-x-8 gap-y-4">
          {figures.map((f) => (
            <Fragment key={f.label + f.value}>{" "}
            {/* One visible <dt>, not an sr-only label plus an aria-hidden
                twin. The twin version rendered every label TWICE into
                textContent, which is what Google reads. */}
            <div className="flex min-w-0 flex-row-reverse items-baseline justify-end gap-2">
              <dt className="text-sm text-muted-foreground">
                {keepWhole(f.label)}
              </dt>{" "}
              <dd className="font-heading text-3xl font-bold leading-none tabular-nums">
                {f.value}
              </dd>
            </div>
            </Fragment>
          ))}
        </dl>

        <p className="mt-5 max-w-3xl text-base leading-relaxed text-soft border-t-2 border-border">
          {thin ? (
            employer.denied === 0 && employer.decided > 0 ? (
              <>
                A clean record over {formatInt(employer.decided)} cases is worth knowing, but too few for a rate. At this volume one denial would move the
                figure by tens of percentage points, so the counts are here and
                the percentage isn&apos;t.
              </>
            ) : (
              <>
                At {formatInt(employer.decided)} decided cases this is too small a
                sample to carry a percentage, so the counts are here and the
                rate isn&apos;t.
              </>
            )
          ) : (
            <>
              {formatApprovalRate(employer.approvalRate / 100)} of {formatInt(employer.decided)}{" "}
              decided cases were certified. That describes what DOL did with
              this sponsor&apos;s past filings and carries no claim about this
              one.
            </>
          )}{" "}
          <IntentLink
            href={entityHref("employer", employer.slug)}
            className="link"
          >
            Everything published about {employer.name}
          </IntentLink>
          .
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The refusals, said out loud.                                        */
/* ------------------------------------------------------------------ */

export function WontSay({ isFinal }: { isFinal: boolean }) {
  return (
    <ul className="max-w-3xl space-y-4 text-base leading-relaxed text-soft">
      {!isFinal ? (
        <>
          <li>
            <b className="font-semibold text-foreground">A guaranteed decision date.</b> The estimate is a
            statistic, and audits and appeals take cases out of order. Every model side by side is on
            the{" "}
            <IntentLink href="/tools/perm-timeline-calculator" className="link">
              processing time calculator
            </IntentLink>
            .
          </li>{" "}
          <li>
            <b className="font-semibold text-foreground">How likely this case is to be certified.</b> One odds
            figure would claim more than the data can support. The measured rates, factor by factor, are on the{" "}
            <IntentLink href="/perm-denial-risk" className="link">
              denial-rate page
            </IntentLink>
            .
          </li>
        </>
      ) : (
        <li>
          <b className="font-semibold text-foreground">What happens next for this case.</b> PERM is the first of
          three stages, and DOL publishes nothing about the next two against a case number. The{" "}
          <IntentLink href="/tools/green-card-timeline" className="link">
            green card timeline
          </IntentLink>{" "}
          covers the stages after this one.
        </li>
      )}{" "}
      <li>
        <b className="font-semibold text-foreground">Anything about the worker.</b> DOL&apos;s files name
        employers, job titles and case numbers, never the person, and neither does this site.
      </li>
    </ul>
  );
}


/** The job as DOL's PERM file prints it, and the wage request it names with that determination's level and needs. */
export function PermJobRecord({ detail, state }: { detail: PermCaseDetail; state: string | null }) {
  const industry = naicsTitle(detail.naics);
  const pwd = detail.pwd;
  // An older case's own wage request, as its file printed it. Its number is in DOL's older form, which the case
  // lookup doesn't know, so it's shown, never linked.
  const older = detail.olderPwd;
  const olderLevel = older?.level ? (/^level\b/i.test(older.level) ? older.level : `Level ${older.level}`) : null;
  const olderDates = older?.determined
    ? [`Made ${formatDay(older.determined)}`, older.expires ? `valid until ${formatDay(older.expires)}` : null]
        .filter(Boolean)
        .join(", ")
    : older?.expires
      ? `Valid until ${formatDay(older.expires)}`
      : null;
  const need = pwd
    ? [pwd.education && pwd.education.toLowerCase() !== "none" ? pwd.education : null, pwd.experienceMonths ? `${pwd.experienceMonths} months of experience` : null]
        .filter(Boolean)
        .join(", ")
    : "";
  const rows: RecordRow[] = [
    ...(detail.pwdNumber
      ? [
          {
            label: "The wage request",
            raw: true,
            value: (
              <IntentLink href={`/perm-case-status?case=${encodeURIComponent(detail.pwdNumber)}`} className="link font-mono">
                {detail.pwdNumber}
              </IntentLink>
            ),
          },
        ]
      : []),
    ...(older?.number ? [{ label: "The wage request", raw: true, value: <span className="font-mono">{older.number}</span> }] : []),
    ...(older?.wage ? [{ label: "Prevailing wage DOL set", value: `$${formatInt(Math.round(older.wage))} a year` }] : []),
    ...(olderLevel ? [{ label: "Wage level DOL set", value: olderLevel }] : []),
    ...(olderDates ? [{ label: "Wage determination", value: olderDates }] : []),
    ...(pwd?.level ? [{ label: "Wage level DOL set", value: `Level ${pwd.level}` }] : []),
    ...(need ? [{ label: "What the job requires", value: need }] : []),
    ...(detail.jobEducation && !need ? [{ label: "Education the job requires", value: detail.jobEducation }] : []),
    ...(detail.worksiteCity || state ? [{ label: "Worksite", value: [detail.worksiteCity, state].filter(Boolean).join(", ") }] : []),
    ...(industry ? [{ label: "Industry", value: `${industry.title} (NAICS ${industry.code})` }] : []),
    ...(detail.attorneyName
      ? [
          {
            label: "Law firm",
            raw: true,
            value: detail.attorneySlug ? (
              <IntentLink href={`/perm-attorneys/${detail.attorneySlug}`} className="link">
                {detail.attorneyName}
              </IntentLink>
            ) : (
              detail.attorneyName
            ),
          },
        ]
      : []),
    ...(detail.layoff !== null ? [{ label: "Layoffs in the occupation", value: detail.layoff ? "The employer reported some in the six months before filing" : "None reported" }] : []),
    ...(detail.supervised !== null ? [{ label: "Supervised recruitment", value: detail.supervised ? "DOL required this" : "Not required" }] : []),
  ];
  return rows.length ? <RecordList className="mt-6" rows={rows} /> : null;
}
