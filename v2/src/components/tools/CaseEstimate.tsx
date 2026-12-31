import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { FinePrint } from "@/components/data/FinePrint";
import { formatShareOf } from "@/lib/format";
import { PageSection } from "@/components/data/PageSection";
import {
  buildCaseEstimate,
  holidayLine,
  type CaseEstimate as Estimate,
  type CaseEstimateInput,
} from "@/lib/caseEstimate";
import { passedRangeHeld } from "@/lib/rangeCoverage";
import { formatAsOf } from "@/lib/dolFormat";
import { daysBetween } from "@convex/lib/time";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * The estimate block on the case-status page: when could THIS case be
 * decided, given the stage it is actually at.
 *
 * NEVER FIRST. DOL's status leads the case page, because a fact about the
 * case outranks a statistic about its cohort. The answer panel above names
 * this estimate's date and holds the alert form (most visitors came for that
 * date); this section carries the window, the model and its basis.
 *
 * The stage adjustment is the point: a case at RFI reads its cohort's p90,
 * not the median (measured over 18 matured cohorts; see lib/queueForecast).
 * Appeals get the measured age and an honest "different proceeding" instead
 * of a date.
 */

const fmtDate = (iso: string) => formatAsOf(iso) ?? iso;

export function CaseEstimate(props: CaseEstimateInput) {
  const est = buildCaseEstimate(props);
  return est ? <CaseEstimatePanel est={est} /> : null;
}

/** The anchor the case page's answer card links to. */
export const ESTIMATE_ANCHOR = "estimate";

/**
 * The panel itself, for a caller that already built the estimate: the case
 * page builds it once and shows its date in the answer card too, so the two
 * can never name different days.
 */
/** How the queue estimate has done on real decisions (the scorecard's backtest), for the line under the date. */
export interface EstimateTrack {
  /** Share of the backtest's decided cases DOL decided within a week of their date, 0 to 1. */
  within7Share: number;
  decided: number;
  from: string;
  to: string;
}

/** Whether a date sits further ahead than the check looked: it only saw cases decided between its own two days. */
export function pastTrack(date: string, track: Pick<EstimateTrack, "from" | "to">): boolean {
  return daysBetween(track.to, date) > daysBetween(track.from, track.to);
}

export function CaseEstimatePanel({
  est,
  dateShownAbove = false,
  track = null,
}: {
  est: Estimate;
  /** Shown only under a date from the method it tested, DOL's pace: the scorecard's own figure, dated, linked to how it's checked. */
  track?: EstimateTrack | null;
  /**
   * The answer card above already names the date in large type, so the
   * panel leads with the window instead of printing the same day twice.
   */
  dateShownAbove?: boolean;
}) {
  if (est.kind === "no-date") {
    return (
      <PageSection id={ESTIMATE_ANCHOR} title="No date can honestly be put on this case" lede={est.note}>
        {/* ONE SENTENCE PER MEANING. This block said "Cases at this stage
            have been pending a measured average of N days" for BOTH shapes,
            and in the overdue case N is this case's own wait, not an average
            of anything. Both numbers sit in the same range, so it read as
            true. */}
        <p className="text-sm text-muted-foreground">
          {est.age.of === "stage" ? (
            <>
              Cases at this stage have been pending a measured average of{" "}
              <b className="font-semibold text-foreground">
                {est.age.days.toLocaleString("en-US")} days
              </b>{" "}
              since filing.
            </>
          ) : (
            <>
              This case has been pending{" "}
              <b className="font-semibold text-foreground">
                {est.age.days.toLocaleString("en-US")} days
              </b>{" "}
              since it was filed.
            </>
          )}
        </p>{" "}
        {/* THE MOST USEFUL TRUE THING WE HAVE FOR A CASE WITH NO DATE. An RFI
            is not an endpoint: of the exits we have watched, about nine in ten
            return to ANALYST REVIEW, which means the case rejoins the ordinary
            queue and the published queue position applies to it again. Nobody
            tells these readers that. Destinations only - the event log cannot
            say how long the detour lasts. */}
        {/* HOW LONG THE STAGE TAKES, once the data can answer. Absent until
            more than half the cases we watched ENTER this stage have been
            watched leaving it - before that the median has not been observed
            and any number would be extrapolation. It appears on its own, with
            no code change and no flag, the first time a stage crosses that
            line. RFI ISSUED crossed it by Oct 8 2026: of the 324 RFIs watched
            for 30 days, 276 had left on day 30, so its median reads 30. */}
        {est.stageDuration ? (
          <p className="mt-3 text-base leading-relaxed text-soft">
            Cases that reach this stage leave it after{" "}
            <b className="font-semibold text-foreground">
              about {est.stageDuration.p50.toLocaleString("en-US")} days
            </b>
            {" "}(the typical one).{" "}
            <span className="text-muted-foreground">
              Measured over {est.stageDuration.eligible.toLocaleString("en-US")} cases followed from arrival: time
              at this stage. It isn&apos;t time to a decision.
            </span>
          </p>
        ) : null}{" "}
        {est.nextStep ? (
          <p className="mt-4 border-l-4 border-primary bg-muted px-4 py-3 text-base leading-relaxed text-soft">
            What usually happens next:{" "}
            <b className="font-semibold text-foreground">
              {formatShareOf(est.nextStep.share, 1)}
            </b>{" "}
            of the {est.nextStep.observed.toLocaleString("en-US")} cases we&apos;ve
            watched leave this stage went to{" "}
            <b className="font-semibold text-foreground">
              {est.nextStep.to.toLowerCase()}
            </b>
            {est.nextStep.to.toUpperCase() === "ANALYST REVIEW"
              ? ", back into DOL's line, where its place in line counts again."
              : "."}{" "}
            <span className="text-muted-foreground">
              We can&apos;t measure how long that takes yet.
            </span>
          </p>
        ) : null}
      </PageSection>
    );
  }

  // The date first, its window under it at a size that can't be missed, and
  // everything about how it's worked out folded below. The window isn't a
  // confidence interval, so each model words it for what it is.
  return (
    <PageSection id={ESTIMATE_ANCHOR} title="When this case could be decided">
      {dateShownAbove ? null : (
        <p className="font-heading text-3xl font-bold">Around {fmtDate(est.estimatedDate)}</p>
      )}{" "}
      <p className={dateShownAbove ? "max-w-2xl text-base leading-relaxed text-soft" : "mt-1 max-w-2xl text-base leading-relaxed text-soft"}>
        {est.earliestDate && est.latestDate ? (
          <>
            {est.modelId === "decision-pace"
              ? est.rangeFrom === "measured"
                ? "Going by how far recent decisions landed from their dates, between "
                : "If DOL keeps its recent pace, between "
              : est.modelId === "queue-advance"
                ? "At the fastest and slowest the queue has moved, between "
                : est.modelId === "rfi-clock"
                  ? "Going by how RFIs have gone, between "
                : est.modelId === "stragglers"
                  ? `DOL has already passed this filing month. ${passedRangeHeld(est.held)}: between `
                  : "Between "}
            <b>{fmtDate(est.earliestDate)}</b> and <b>{fmtDate(est.latestDate)}</b>.{" "}
          </>
        ) : null}
        {est.totalDays.toLocaleString("en-US")} days from filing. It&apos;s an estimate. It isn&apos;t a promise.
        {holidayLine(est) ? (
          <>
            {" "}
            {holidayLine(est)}
          </>
        ) : null}
      </p>{" "}
      {est.stage ? (
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">{keepWhole(est.stage.note)}</p>
      ) : null}{" "}
      {track && est.modelId === "decision-pace" ? (
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-soft">
          {`How these dates have done: in a test on ${track.decided.toLocaleString("en-US")} cases DOL decided between ${fmtDate(track.from)} and ${fmtDate(track.to)}, ${formatShareOf(track.within7Share, 1)} were decided within a week of the date this method gave them.`}{" "}
          {pastTrack(est.estimatedDate, track) ? "This date is further ahead than any of those, so that check can't say how close it will be. " : null}
          <IntentLink href="/estimate-scorecard" className="link">
            How we check
          </IntentLink>
        </p>
      ) : null}{" "}
      <FinePrint summary="How this is worked out" className="mt-4">
        <p>
          {est.modelLabel}: {est.basis} Source: {est.source}
        </p>{" "}
        {est.stage ? (
          <p>Adjusted for the case&apos;s stage: it&apos;s the day by which {est.stage.percentile} in 100 cases from its filing month are decided.</p>
        ) : null}{" "}
        {est.caveats.map((c) => (
          <Fragment key={c}>
            {" "}
            <p>{c}</p>
          </Fragment>
        ))}{" "}
        <p>
          Every model and its spread, side by side, is on{" "}
          <IntentLink href="/tools/perm-timeline-calculator">the processing time calculator</IntentLink>, and how each
          is computed on <IntentLink href="/methodology">the methodology page</IntentLink>.
        </p>
      </FinePrint>
    </PageSection>
  );
}
