import { IntentLink } from "@/components/ui/intent-link";
import { joinHeld, type HeldFrames } from "@/lib/stepTimes";
import type { ReactNode } from "react";

import { Sparkline } from "@/components/data/Sparkline";
import { readTrend } from "@/lib/figureTrend";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { ShareFirstGate } from "@/components/community/ShareFirst";
import { ReportedStepRows } from "@/components/community/ReportedStepRows";
import { SourceSwitch } from "@/components/community/SourceSwitch";
import { StepFigures, WaitingSteps } from "@/components/community/StepFigures";
import { waitingLine } from "@/lib/stepStages";
import { FramedSteps, StepFrame } from "@/components/community/FramedSteps";
import { stepNames } from "@/lib/stepTimes";
import { getOfficialHeadlines, type OfficialHeadline } from "@/lib/db/officialHeadlines";
import { getStepMarks } from "@/lib/db/stepMarks";
import { getReportedSummary, stepHeld } from "@/lib/db/reportedSummary";
import { getNewestReportedSteps } from "@/lib/db/communityReports";
import { softFail } from "@/lib/softRead";
import { cn } from "@/lib/utils";
import { stepsIn, type ReportedSummary, type StepGroup } from "@/lib/reportedSummary";
import { kindsOf, type SourceKind } from "@/lib/sourceKind";
import { STEP_GROUP_NAMES, figuresLinkText, sourcesLede } from "@/lib/stepSources";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import { shortDate } from "@convex/lib/months";
import { shareTimelineHref } from "@convex/lib/timelineShareRoads";
import reportedSteps from "../../../scripts/data/reported_steps.json";

/** The rows that travel with a step page; the link under them leads to all of them. */
const SHOWN_ROWS = 10;

/**
 * Both sources for a step, on every page about it: the step's headline figure (the agency's own, or our count
 * of its records, each marked with its kind and dated and linked to its page) beside how long people's own cases
 * took (the hourly summary of every reported case, src/lib/db/reportedSummary.ts). Every step before, during and
 * after PERM shows both (the owner's call, Nov 20 2026), and scripts and tests hold every step page to it
 * (src/lib/stepSources.ts, STEP_PAGES).
 *
 * Picture first (Dec 1 2026): each step group is one pair, the agency's figure card beside people's steps drawn as
 * bars on one scale of days (StepFigures). Where the agency's figure is itself a wait for the same span (USCIS's
 * median for the I-140), or we measured it ourselves, it's a named bar under theirs (getStepMarks), so
 * every source compares by eye on one scale. The card shows its figure and its date. The sentence behind that figure sits in the card's fold.
 *
 * Each side reads on its own: a failed read loses only its side and says so. A step people rarely report (the wage
 * request) shows the headline figure and a hatched row with its count, never a 0 that reads as a measurement.
 */

/** The agency's figure as a card: the figure and its date, the sentence behind it in a fold, and its page. */
export function AgencyFigure({ g, h, here, linkText }: { g?: StepGroup; h: OfficialHeadline; here?: string; linkText?: string }) {
  const link = linkText ?? (g ? figuresLinkText(g, h.kind) : null);
  // The figure's recent history, where the step's reader keeps one: the move in words, the line under the number.
  const moved = h.trend ? readTrend(h.trend) : null;
  return (
    <Figure
      label={h.label}
      value={h.value}
      kind={h.kind}
      trend={moved ? { text: moved.text, dir: moved.dir, tone: moved.tone } : undefined}
      visual={moved && h.trend ? <Sparkline points={h.trend.points} label={h.label} tips={h.trend.tips} tone={moved.tone} className="mt-2" /> : undefined}
      note={
        <>
          {keepWhole(h.when)}{" "}
          {h.href === here ? null : (
            <>
              <br />
              <IntentLink href={h.href} className="link">
                <KeepWhole>{link ?? h.label}</KeepWhole>
              </IntentLink>
            </>
          )}
        </>
      }
      more={
        <FinePrint summary="How we count this">
          <p>
            <KeepWhole>{h.note}</KeepWhole>
          </p>
        </FinePrint>
      }
    />
  );
}

const NO_FIGURE = "This step's figures can't be read right now.";
/** Under a step people rarely report, in its fold: which figure to read until they do. */
const GO_BY_THE_CARD = "Until then, go by the figure in the card: it covers every case.";

function Days({ gate, ask, children }: { gate: boolean; ask: boolean; children: ReactNode }) {
  return gate ? <ShareFirstGate shareHref={shareTimelineHref()} ask={ask}>{children}</ShareFirstGate> : children;
}

export async function StepBothSources({
  groups,
  reported: withReported = true,
  title = "How long this step is taking, from both sides",
  id = "both-sources",
  here,
  lede: ledeOverride,
  gate = false,
  foldOnPhone = false,
  foldOnWide = false,
}: {
  groups: readonly StepGroup[];
  /** The page's own path: a figure whose page this is links nowhere. */
  here?: string;
  /** False on a page that shows people's reported steps itself: the section adds only the headline figures. */
  reported?: boolean;
  title?: string;
  id?: string;
  /** The words under the title, for a page whose own words differ (the homepage shows no reported steps beside it). */
  lede?: string;
  /** Ask for the reader's own dates before people's reported days (ShareFirstGate); the agency's figure stays open. */
  gate?: boolean;
  /** On a phone the heading opens the part: for a page where these figures sit below its answer. */
  foldOnPhone?: boolean;
  /** With `foldOnPhone`: shut on a computer too, where it's detail under the page's answer. */
  foldOnWide?: boolean;
}) {
  const [official, summary] = await Promise.all([
    getOfficialHeadlines(groups),
    withReported ? getReportedSummary().catch(softFail<ReportedSummary | null>("StepBothSources.summary", null)) : null,
  ]);
  const officials = groups.flatMap((g) => (official[g] ? [{ g, h: official[g]! }] : []));
  // The kinds the box holds, for the sources switch: each figure's own, and people's reports where the box shows them.
  const kinds = [...new Set<SourceKind>([...officials.flatMap(({ h }) => kindsOf(h.kind)), ...(withReported ? (["community"] as const) : [])])];
  const lede = ledeOverride ?? sourcesLede(officials.length ? officials.map(({ h }) => h.kind) : ["official"], withReported);

  // The agency's figures alone: a page that draws people's steps itself, or a summary that couldn't be read.
  if (!withReported || summary === null) {
    return (
      <PageSection id={id} title={title} lede={lede}>
        <SourceSwitch kinds={kinds}>
          {officials.length ? (
            <FigureRow>
              {officials.map(({ g, h }) => (
                <AgencyFigure key={g} g={g} h={h} here={here} />
              ))}
            </FigureRow>
          ) : (
            <p className="text-base text-muted-foreground">{NO_FIGURE}</p>
          )}{" "}
          {withReported ? (
            <p data-source-kind="community" className="mt-6 text-base text-muted-foreground">
              The cases people reported can&apos;t be read right now.
            </p>
          ) : null}
        </SourceSwitch>
      </PageSection>
    );
  }

  const measuredAll = groups.flatMap((g) => stepsIn(summary.steps, g)).filter((s) => s.median !== null);
  // Why the median comes first is said once, under the first group that draws any.
  const keyed = groups.find((g) => measuredAll.some((s) => s.group === g));
  // The cases behind these figures, newest first, and the search's filter for all like them: one form's where the
  // steps share one, else the whole reported list. A failed read loses only the table.
  const ids = groups.flatMap((g) => stepsIn(summary.steps, g).map((s) => s.id));
  // The I-130's steps are family cases; every other group's are employment-based.
  const basisOf = (g: StepGroup) => (g === "i130" ? "family" : "employment");
  const held = await Promise.all(
    (["employment", "family"] as const).map((basis) => stepHeld(groups.filter((g) => basisOf(g) === basis).flatMap((g) => stepsIn(summary.steps, g).map((s) => s.id)), basis)),
  );
  const forms = [...new Set(reportedSteps.steps.filter((s) => ids.includes(s.id)).map((s) => s.form))];
  const [marks, newest] = await Promise.all([
    getStepMarks(groups, official),
    getNewestReportedSteps(ids, { family: groups.includes("i130") }).catch(softFail("StepBothSources.newest", [])),
  ]);

  return (
    <PageSection
      id={id}
      title={title}
      lede={lede}
      foldOnPhone={foldOnPhone}
      foldOnWide={foldOnWide}
      foldLine={`${measuredAll.length} ${measuredAll.length === 1 ? "step" : "steps"} timed from people's cases, beside each agency's figure.`}
    >
      <SourceSwitch kinds={kinds}>
        <StepFrame today={summary.today} held={held.every((h) => h !== undefined) ? joinHeld(held as HeldFrames[]) : undefined}>
        <div className="@container grid grid-cols-1 gap-10">
          {groups.map((g) => {
            const h = official[g];
            const steps = stepsIn(summary.steps, g);
            const measured = steps.filter((s) => s.median !== null);
            const waiting = steps.filter((s) => s.median === null);
            const few = waiting.filter((s) => s.n > 0);
            return (
              <div key={g} role="group" aria-label={STEP_GROUP_NAMES[g]}>
                {groups.length > 1 ? (
                  <h3 className="mb-3 font-heading text-xl font-bold">
                    <KeepWhole>{STEP_GROUP_NAMES[g]}</KeepWhole>
                  </h3>
                ) : null}{" "}
                <div className="flex flex-col gap-4 @3xl:flex-row @3xl:items-start">
                  <div className="@3xl:w-60 @3xl:flex-none">
                    {h ? (
                      <FigureRow>
                        <AgencyFigure g={g} h={h} here={here} />
                      </FigureRow>
                    ) : (
                      <p data-source-kind="official" className="text-base text-muted-foreground">
                        {NO_FIGURE}
                      </p>
                    )}
                  </div>{" "}
                  <div data-source-kind="community" className="min-w-0 flex-1">
                    <Days gate={gate && measured.length > 0} ask={g === keyed}>
                      <FramedSteps
                        steps={stepNames(steps)}
                        from={{ basis: basisOf(g) }}
                        marks={marks}
                        legend={g === keyed}
                        pages={{ id: `${id}-${g}`, noun: `${STEP_GROUP_NAMES[g].replace(/^The /, "")} steps` }}
                        label={`How long people's own cases took: ${STEP_GROUP_NAMES[g]}`}
                      >
                        {measured.length ? (
                          <StepFigures
                            steps={measured}
                            scaleFrom={measuredAll}
                            marks={marks}
                            legend={g === keyed}
                            pages={{ id: `${id}-${g}`, noun: `${STEP_GROUP_NAMES[g].replace(/^The /, "")} steps` }}
                            label={`How long people's own cases took: ${STEP_GROUP_NAMES[g]}`}
                          />
                        ) : few.length ? (
                          <WaitingSteps
                            steps={few}
                            summary="Too few cases yet for a figure"
                            agency={Object.fromEntries(few.map((s) => [s.id, GO_BY_THE_CARD]))}
                            open
                          />
                        ) : (
                          <p className="text-base text-muted-foreground">
                            Few people report this step&apos;s dates, so go by the figure in the card.
                          </p>
                        )}{" "}
                        {measured.length && waiting.length ? (
                          <div className="mt-3">
                            <WaitingSteps steps={waiting} summary={waitingLine(waiting.length, true)} />
                          </div>
                        ) : null}{" "}
                        {measured.length ? null : (
                          <p className="mt-3 text-base">
                            <IntentLink href={shareTimelineHref()} className="link inline-flex min-h-11 items-center font-bold">
                              Add your own dates
                            </IntentLink>
                          </p>
                        )}
                      </FramedSteps>
                    </Days>
                  </div>
                </div>
              </div>
            );
          })}{" "}
          {newest.length ? (
            <div data-source-kind="community">
              <Days gate={gate} ask={!keyed}>
                {/* The figures above are the part's answer, so on a computer the cases behind them wait behind their title. */}
                <PhonePart
                  shutOn="wide"
                  title="The newest reports, case by case"
                  line={`The newest ${Math.min(newest.length, SHOWN_ROWS)} reported steps, the latest finished ${shortDate(newest[0]!.finished)}.`}
                >
                  <div className="sm:[&>div]:mt-4 sm:[&>div>h3]:sr-only">
                    <ReportedStepRows rows={newest.slice(0, SHOWN_ROWS)} name={groups.map((g) => STEP_GROUP_NAMES[g]).join(", ")} all={forms.length === 1 && forms[0] ? { form: forms[0] } : {}} />
                  </div>
                </PhonePart>
              </Days>
            </div>
          ) : null}{" "}
          {/* Every section of people's figures offers a way in (Dec 8 2026: only a step with too few reports did). */}
          {/* On a phone the links sit as one group with the table's own link above them. */}
          <p data-source-kind="community" className={cn("flex flex-wrap gap-x-6 text-base", newest.length > 0 && "max-sm:-mt-8")}>
            <IntentLink href="/green-card-timelines" className="link inline-flex min-h-11 items-center font-bold">
              Every step, from every source
            </IntentLink>{" "}
            <IntentLink href={shareTimelineHref()} className="link inline-flex min-h-11 items-center font-bold">
              Add your own dates
            </IntentLink>
          </p>
        </div>
        </StepFrame>
      </SourceSwitch>
    </PageSection>
  );
}
