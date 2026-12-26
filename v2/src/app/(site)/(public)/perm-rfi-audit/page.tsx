/**
 * The review stages: RFI, holds, NORD, supervised recruitment, and appeals.
 *
 * WHY THIS PAGE EXISTS. These are the words DOL puts in front of an applicant
 * with no explanation attached, at the worst possible moment. "RFI ISSUED"
 * reads like a denial to someone who has been waiting a year, and the measured
 * answer is that most of them end in a certification. Nobody publishes a live
 * count of how many cases are at each of these stages, and we can, because the
 * mirror holds pending cases and DOL's own disclosure files do not.
 *
 * WHAT THE PAGE REFUSES TO DO, in one place so it is checkable:
 *   - No probability that a given case gets an RFI. Rates for a group are not
 *     a forecast for a member of it, and the page says so where the rates are.
 *   - No blended risk score. `/perm-denial-risk` already argues this: the
 *     factors are not independent and one letter grade reads as precision the
 *     data cannot support.
 *   - No prediction of when an individual RFI resolves. The 33-day median is
 *     a population figure and is labelled as one.
 *   - No audit RATE. `rfi_funnel.ever_audit` reads 0 and that is a missing
 *     measurement, not a finding. DOL's own processing-times page publishes a
 *     live Audit Review queue, which is the evidence that the 0 is wrong.
 *   - No trend in the stage counts. One observation per case cannot see a
 *     transition, so there is no honest series to draw.
 */

import { StageClosingBox } from "@/components/tools/StageNextStep";
import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import { withSocialCard } from "@/lib/socialCard";
import Link from "next/link";
import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { PhoneFold } from "@/components/ui/phone-fold";
import { FinePrint } from "@/components/data/FinePrint";

import { DataProvenance } from "@/components/data/DataProvenance";
import { PageBasics } from "@/components/data/PageBasics";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { AnswerPanel } from "@/components/tools/Insight";
import { CitedBy } from "@/components/press/CitedBy";
import { OccupationRates } from "@/components/rfi/OccupationRates";
import { RfiOutcomes } from "@/components/rfi/RfiOutcomes";
import { RfiJourney, StageMoves } from "@/components/rfi/StepByStep";
import { StageCensus, CensusLinks } from "@/components/rfi/StageCensus";
import { StageAgesView, StageMonthsView } from "@/components/rfi/RfiViews";
import { StageGlossary } from "@/components/rfi/StageGlossary";
import { HISTORY_STATUSES, StageHistory } from "@/components/rfi/StageHistory";
import { getStatusesByDay } from "@/lib/db/backlog";
import { isReviewStage, reviewStages, stageMeta } from "@/components/rfi/stageMeta";
import { openGraphBase } from "@/lib/openGraphBase";
import { getPermLine } from "@/lib/db/permLine";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { getObservedDays } from "@/lib/db/pulse";
import { getRfiClock } from "@/lib/db/rfiClock";
import { getStageStats } from "@/lib/db/stageStats";
import type { ReviewStage, StageCohort } from "@/lib/db/rfi";
import {
  SMALL_STAGE_MAX,
  getReviewStages,
  getBlendedRfiFunnel,
  getRfiOccupations,
  getSmallStageRecords,
  getStageCohorts,
} from "@/lib/db/rfi";
import { MoreText } from "@/components/data/MoreText";
import { SITE_URL } from "@/lib/constants/site";
import { longDate, monthDay, monthYear } from "@convex/lib/months";
import { softFail } from "@/lib/softRead";
import { StepBothSources } from "@/components/community/StepBothSources";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import ShareButtons from "@/components/content/ShareButtons";
import { formatShareOf } from "@convex/lib/format";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { GuidesFor } from "@/components/content/GuidesFor";

const TITLE = "PERM RFI, Audits and Appeals";
// 148 characters unescaped. Measure the UNESCAPED text: house style is
// contraction-heavy and every apostrophe is six characters as an entity, so
// reading the rendered attribute reports a false over-length.
const DESCRIPTION =
  "What an RFI, NORD, audit or BALCA appeal means, how many PERM cases sit at each stage now and what the data shows happens after an RFI.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/perm-rfi-audit" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/perm-rfi-audit",
  },
}, "perm-rfi-audit");

// The mirror refreshes daily and the census query is a full pass over 412,865
// rows. A day bounds staleness at the data's own cadence and keeps the read
// off the request path.
export const revalidate = 86400;

export default async function PermRfiAuditPage() {
  const [stages, funnel, cohortsRaw, occupations, smallRecords, dol, stageStats, rfiClock, observedDays, permLine, history] =
    await Promise.all([
      getReviewStages(),
      getBlendedRfiFunnel(),
      getStageCohorts(REVIEW_STATUSES),
      getRfiOccupations(),
      getSmallStageRecords(),
      getProcessingTimes().catch(softFail("perm-rfi-audit/page.getProcessingTimes", null)),
      getStageStats().catch(softFail("perm-rfi-audit/page.getStageStats", null)),
      getRfiClock().catch(softFail("perm-rfi-audit/page.getRfiClock", null)),
      // Every decision our sweep has seen, for the RFI cases' comparison.
      getObservedDays(150).catch(softFail("perm-rfi-audit/page.getObservedDays", [])),
      // Where DOL is by our own daily check; DOL's table can sit weeks old (lib/permLine.ts).
      getPermLine().catch(softFail("perm-rfi-audit/page.getPermLine", null)),
      // The daily counts since the replay began; without them the page carries no chart of them.
      getStatusesByDay(HISTORY_STATUSES).catch(softFail<Awaited<ReturnType<typeof getStatusesByDay>>>("perm-rfi-audit/page.getStatusesByDay", {})),
    ]);
  const firstCountedDay = history[HISTORY_STATUSES[0]]?.[0]?.date ?? null;

  const pending = stages.reduce((n, s) => n + s.cases, 0);
  // The glossary explained each stage and printed no number, while this page
  // already held the count for every one of them. Built from `stages` rather
  // than a second read: one source, so the definition and the figure beside it
  // cannot disagree.
  //
  // EVERY stage the glossary defines gets a number, defaulting to zero.
  //
  // `getReviewStages` returns a row only for a status that currently HOLDS a
  // pending case, so a stage standing empty had no entry, no count printed,
  // and - once the counts became links - no link either. PENDING AUDIT
  // RESPONSE was exactly that: a page in the sitemap that nothing on the site
  // pointed at, which is an orphan by the same definition used for the entity
  // pages. Zero is also the more honest render on its own terms: no number at
  // all reads as "not measured", and this is measured.
  const stageCounts: Record<string, number> = {};
  for (const { status } of reviewStages()) stageCounts[status] = 0;
  for (const st of stages) stageCounts[st.status] = st.cases;
  // WHEN EACH STAGE'S OWN COUNT WAS LAST OBSERVED. A global maximum dates
  // every number to the freshest stage, which is how the hub came to stamp
  // RFI ISSUED's 965 cases "August 30" while the stage's own page stamped the
  // same 965 "August 27". Both read from `seenTo` now, so they agree by
  // construction rather than by two expressions happening to match.
  const stageAsOf: Record<string, string | null> = {};
  for (const st of stages) stageAsOf[st.status] = st.seenTo;
  // The fallback for a stage holding nothing today, which has no row and so
  // no observation date of its own.
  const censusAsOf = stages.reduce<string | null>(
    (latest, st) =>
      st.seenTo && (latest === null || st.seenTo > latest) ? st.seenTo : latest,
    null,
  );
  const rfi = stages.find((s) => s.status === "RFI ISSUED") ?? null;
  const reviewCases = stages
    .filter((s) => isReviewStage(s.status))
    .reduce((n, s) => n + s.cases, 0);

  // DOL's published position, used twice: as the marker on the ladder and as
  // the corroborating half of the lede. Both read this one value, so they
  // cannot drift apart.
  const analystQueue =
    dol?.permQueues.find((q) => /analyst/i.test(q.queue))?.priorityDate ?? null;
  const analystDays =
    dol?.permAverageDays.find((d) => /analyst/i.test(d.determination))
      ?.calendarDays ?? null;
  const auditQueue =
    dol?.permQueues.find((q) => /audit/i.test(q.queue))?.priorityDate ?? null;

  // The filing month holding the most open RFIs, counted from the rows the conveyor draws.
  const busiestRfiMonth =
    cohortsRaw.reduce<StageCohort | null>(
      (best, c) => ((c.stages["RFI ISSUED"] ?? 0) > (best?.stages["RFI ISSUED"] ?? 0) ? c : best),
      null,
    )?.month ?? null;
  const workingMonth = permLine?.month ?? analystQueue?.slice(0, 7) ?? null;

  const rfiMedian = rfi?.ageBand?.median ?? null;

  const answer = `${reviewCases.toLocaleString()} of the ${pending.toLocaleString()} PERM cases waiting at DOL have left the ordinary queue, for an RFI, an audit, an appeal or another review.`;
  return (
    <>
      <JsonLdScript
        schema={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: TITLE,
          description: DESCRIPTION,
          url: `${SITE_URL}/perm-rfi-audit`,
          isPartOf: {
            "@type": "WebSite",
            name: "PERM Tracker",
            url: SITE_URL,
          },
        }}
      />
            <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">        <div className="pt-10 sm:pt-12" />
        <header className="max-w-3xl">
          <PagePicture name="folder" />{" "}
          <h1 className={PAGE_TITLE}>
            RFIs, audits and appeals
          </h1>{" "}
          {pending > 0 ? (
            <p className="mt-4 text-lg leading-relaxed text-foreground">
              {answer}
            </p>
          ) : null}{" "}
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            DOL gives each one a status, a dozen in all, and explains none of
            them. This page does.
          </p>
        </header>

        {rfi && rfiMedian !== null ? (
          <div className="mt-8">
            <AnswerPanel
              verdict={`${rfi.cases.toLocaleString()} open RFIs`}
              direction="flat"
              actions={<RfiTiming rfiDay={rfiMedian} decideDay={analystDays} />}
              source={
                analystQueue || analystDays !== null
                  ? `Live case scan of flag.dol.gov, ${longDate(rfi.seenTo) ?? "latest"}. DOL FLAG processing times${dol?.permAsOf ? `, ${longDate(dol.permAsOf) ?? dol.permAsOf}` : ""}`
                  : undefined
              }
            >
              An RFI doesn&rsquo;t arrive at a random point in the wait. It
              shows up when a human finally opens the file.
            </AnswerPanel>
          </div>
        ) : null}
        <div className="mt-4">
          {pending > 0 ? (
            <AnswerShare line={censusAsOf ? `${monthDay(censusAsOf) ?? censusAsOf}: ${answer}` : answer} path="/perm-rfi-audit" className="mt-0" />
          ) : (
            <ShareButtons title="PERM RFIs, audits and appeals" url="/perm-rfi-audit" />
          )}
        </div>

        {/* The reader's own case, under the answer. */}
        <StageClosingBox stage="perm" source="perm-rfi-audit" className="mt-8 max-w-5xl" />

        {/* 1. THE CENSUS ------------------------------------------------- */}
        <Section
          id="census"
          title="How many cases are at each stage"
          lede={
            <>
              {pending.toLocaleString()} PERM cases are waiting on a decision.{" "}
              {reviewCases.toLocaleString()} of them, {share(reviewCases, pending)},
              are at something other than the ordinary queue.
            </>
          }
          more={
            <>
              DOL&rsquo;s quarterly disclosure files hold only decided cases, so
              these counts can&rsquo;t come from them. They come from DOL&rsquo;s
              live status of every pending case.
            </>
          }
        >
          {/*
            A "the analyst queue was not read this week" paragraph used to sit
            here, from the era when only the review stages were re-checked
            weekly. The full sweep has read every pending case nightly since
            Aug 28 (Sep 6 2026: 414,346 of 414,358 answered), so the claim
            had become false while the tile beside it said "checked today".
            Two freshness claims on one page that disagree discredit both;
            the tile carries the stamp, so this carries none.
          */}
          <StageCensus
            stages={stages}
            smallRecords={smallRecords}
            smallMax={SMALL_STAGE_MAX}
          />
          <CensusLinks />
        </Section>

        {/* 2. THE LADDER (signature) ------------------------------------- */}
        <Section
          id="when"
          foldOnPhone
          foldLine={rfiMedian ? `The RFI stage sits ${rfiMedian.toLocaleString()} days after filing, at the median.` : "How long cases had waited at each kind of stop."}
          title="When each stage happens"
          lede={
            <>
              How long cases had waited when each kind of stop came: holds, RFIs, audits and appeals, side by side.
            </>
          }
          more={
            <>
              The stages are ordered by how old the case is, and the order
              holds every time it&rsquo;s measured. Nothing here says how long a
              stage lasts. It says where in a case&rsquo;s life you find it.
            </>
          }
        >
          <StageAgesView
            stages={stages}
            dolAverage={
              analystDays !== null
                ? {
                    days: analystDays,
                    label: "DOL's average, start to decision",
                  }
                : null
            }
          />
          <MoreText gist={"Appeals sit late because a case has to be denied first."} className="mt-4">
            <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
              The appeal stages sit late for a mechanical reason: a case can&rsquo;t
              be at BALCA without first being filed, reviewed and denied. So read
              the bars as a map of the process. It doesn&rsquo;t measure the
              delay at any one stage.
            </p>
          </MoreText>
        </Section>

        {/* 3. THE FUNNEL -------------------------------------------------- */}
        <Section
          id="after-an-rfi"
          foldOnPhone
          foldLine={funnel ? `${funnel.certified.toLocaleString()} of ${funnel.resolved.toLocaleString()} decided RFI cases were certified.` : "How the cases that got an RFI ended."}
          title="What happens after an RFI"
          lede={
            <>
              How the cases that got an RFI ended. Most were certified.
            </>
          }
          more={
            <>
              This is the one thing a snapshot of today can&rsquo;t answer, because
              a case that answered its RFI is no longer showing one. It comes
              from a separate outcome tally over a different population.
            </>
          }
        >
          {funnel ? (
            <>
              <RfiOutcomes funnel={funnel} />
              <div className="mt-5 grid gap-4 bg-tint p-4 sm:p-5 border-2 border-border">
                {funnel.medianDaysToDecision !== null ? (
                  <p className="text-sm leading-relaxed">
                    <b className="font-bold">
                      Half of the RFIs that resolved did so within{" "}
                      {funnel.medianDaysToDecision} days.
                    </b>{" "}
                    Half took longer, across{" "}
                    {funnel.resolved.toLocaleString()} cases. It isn&rsquo;t a
                    schedule for any one of them.
                  </p>
                ) : null}
                <p className="text-sm leading-relaxed text-muted-foreground">
                  These are three different populations, so don&rsquo;t apply these
                  percentages to each other.
                </p>
                <FinePrint summary="Which three">
                  <p>
                    The frozen half of these outcomes covers a watch list of{" "}
                    {funnel.totalTracked.toLocaleString()} cases. The half we
                    observe ourselves covers every PERM case. Both are smaller than the{" "}
                    {pending.toLocaleString()} pending cases counted above.
                  </p>
                </FinePrint>
              </div>
            </>
          ) : (
            <EmptyState what="The RFI outcome tally" />
          )}
        </Section>

        {/* 3b. STEP BY STEP, FROM OUR OWN SWEEP -------------------------- */}
        {stageStats || rfiClock ? (
          <Section
            id="step-by-step"
            foldOnPhone
            foldOnWide
            foldLine={`${reviewCases.toLocaleString()} cases are out of the ordinary queue: each step and where it leads.`}
            title="What happens next, step by step"
            lede={
              <>
                Across every PERM case: the RFIs we watched DOL issue, how long the reply and the
                decision took, and where every review step leads.
              </>
            }
          >
            <RfiJourney stats={stageStats} clock={rfiClock} observed={observedDays} />
            <h3 className="mt-10 font-heading text-xl font-bold">Where each step leads</h3>{" "}
            <div className="mt-4">
              <StageMoves stats={stageStats} since={stageStats?.since ?? rfiClock?.watchedFrom ?? null} />
            </div>{" "}
            <p className="mt-6 max-w-3xl text-base leading-relaxed">
              What these steps mean, and what to do at each:{" "}
              <Link href="/guides/perm-rfi-response-time" className="link font-bold">
                how long an RFI takes, and what happens next
              </Link>{" "}
              and{" "}
              <Link href="/guides/perm-appeal-reconsideration-balca" className="link font-bold">
                appealing a PERM denial
              </Link>
              .
            </p>
          </Section>
        ) : null}

        {firstCountedDay ? (
          <Section
            id="over-time"
            foldOnPhone
            foldOnWide
            foldLine={`${HISTORY_STATUSES.reduce((n, s) => n + (stageCounts[s] ?? 0), 0).toLocaleString()} cases at these statuses now, and each day's count since ${longDate(firstCountedDay) ?? firstCountedDay}.`}
            title="Audit, deficiency and reconsideration counts over time"
            lede={`PERM cases at each of these statuses at the end of every day since ${longDate(firstCountedDay) ?? firstCountedDay}, counted by us from DOL's own case status. Each chart has its own scale.`}
          >
            <StageHistory series={history} />
          </Section>
        ) : null}

        {/* 4. THE CONVEYOR ------------------------------------------------ */}
        <Section
          id="cohorts"
          foldOnPhone
          foldOnWide
          foldLine={busiestRfiMonth ? `The most open RFIs sit in ${monthName(busiestRfiMonth)} filings.` : "Cases at each stage, by the month they were filed."}
          title="Which filing months hold which stage"
          lede={
            <>
              Each stage holds its own slice of the backlog: pick one to see its months.{" "}
              {busiestRfiMonth ? (
                <>
                  The most open RFIs sit in{" "}
                  <b className="font-bold text-foreground">{monthName(busiestRfiMonth)}</b> filings
                  {workingMonth ? (
                    <>
                      , {workingMonth === busiestRfiMonth ? "the month" : "while"}{" "}
                      {permLine ? `our check of ${monthDay(permLine.asOf) ?? permLine.asOf} finds` : `DOL's own table${dol?.permAsOf ? ` of ${dol.permAsOf}` : ""} names`}{" "}
                      {workingMonth === busiestRfiMonth ? (
                        "DOL deciding"
                      ) : (
                        <>
                          DOL deciding <b className="font-bold text-foreground">{monthName(workingMonth)}</b>
                        </>
                      )}
                    </>
                  ) : null}
                  .
                </>
              ) : null}
            </>
          }
        >
          <StageMonthsView cohorts={cohortsRaw} statuses={REVIEW_STATUSES} now={workingMonth} />
          <FinePrint summary="What this counts" className="mt-4">
            <p>
              This counts cases by filing month, one reading per case. It
              doesn&rsquo;t count RFIs issued per month, so nothing here shows a
              case entering or leaving a stage. Those are on the{" "}
              <Link href="/perm-decision-activity" className="link">
                decision activity
              </Link>{" "}
              page, from when our record starts.
            </p>
          </FinePrint>
        </Section>

        {/* 5. OCCUPATIONS ------------------------------------------------- */}
        {occupations && occupations.rows.length > 0 ? (
          <Section
            id="occupations"
            foldOnPhone
            foldOnWide
            foldLine={`${Math.max(...occupations.rows.map((r) => r.rate)).toFixed(1)}% at an RFI in the highest job group, ${occupations.baseline.toFixed(1)}% across them all.`}
            title="Which jobs are carrying the open RFIs"
            lede={
              <>
                Software roles draw few RFIs. Service jobs draw several times the
                average rate. A group&rsquo;s rate isn&rsquo;t your case&rsquo;s
                chance.
              </>
            }
            more={
              <>
                Software roles draw an RFI at well under the average rate. The service
                occupations, a small share of PERM filings, carry rates several
                times it. These are measured rates for named groups, with their
                sizes shown. A rate for a group you belong to isn&rsquo;t a
                probability for your case.
              </>
            }
          >
            <OccupationRates cut={occupations} />
          </Section>
        ) : null}

        {/* 6. CONCENTRATION ----------------------------------------------- */}
        <Section
          id="concentration"
          foldOnPhone
          foldOnWide
          foldLine={rfi ? `${rfi.cases.toLocaleString()} open RFIs sit with ${rfi.employerNames.toLocaleString()} employer names.` : "Whether each stage sits with a few employers or with many."}
          title="One of these stages is spread out, and the others aren&rsquo;t"
        >
          <Concentration stages={stages} smallMax={SMALL_STAGE_MAX} />
        </Section>

        {/* 7. GLOSSARY ---------------------------------------------------- */}
        <Section
          id="glossary"
          foldOnPhone
          foldOnWide
          foldLine={`${Object.keys(stageCounts).length} statuses, each with its count today.`}
          title="What each status means"
          lede={
            <>
              <b className="font-bold text-foreground">
                DOL publishes no glossary of these statuses.
              </b>{" "}
              Each entry cites its regulation, or says nothing defines it.
            </>
          }
          more={
            <>
              Five of the sixteen strings it can show you have no published
              definition anywhere: two independent research passes went looking
              and neither found one. Nothing here is reconstructed from what an
              acronym looks like it should mean.
            </>
          }
        >
          {/* THE DATE HAS TO BE THE CENSUS'S OWN. This passed
              `dol.permAsOf`, which is the as-of stamp on DOL's PROCESSING
              TIMES page - a different dataset, refreshed on a different
              cadence, about a different thing. Stamping a live stage count
              with it would date the number to whenever DOL last republished
              its queue positions. `seenTo` is when our sweep last saw a case
              at that stage, which is what these counts are actually a
              measurement of. */}
          <StageGlossary
            auditQueue={auditQueue}
            counts={stageCounts}
            asOf={censusAsOf}
            asOfByStatus={stageAsOf}
          />
        </Section>

        {/* 8. THE REFUSALS ------------------------------------------------ */}
        <Section id="limits" foldOnPhone title="What this page won&rsquo;t tell you">
          <Limits funnelTracked={funnel?.totalTracked ?? null} auditQueue={auditQueue} auditAsOf={dol?.permAsOf ?? null} />
        </Section>

        <StepBothSources here="/perm-rfi-audit" groups={["perm"]} foldOnPhone foldOnWide />{" "}
        <PageBasics page="perm-rfi-audit" />{" "}
        <GuidesFor page="/perm-rfi-audit" skip={["perm-appeal-reconsideration-balca", "perm-rfi-response-time"]} />{" "}
        {/*
          TWO KINDS OF CLAIM ON ONE PAGE, AND THE READER HAS TO BE ABLE TO TELL
          THEM APART. The regulation citations are first-party federal text
          from the eCFR API: checkable, permanent, and the strongest material
          here. The counts are not. The per-case statuses are read from DOL directly, in batches: every case daily and the undecided ones again during the day. DOL publishes no documented API for it. That is worth
          saying out loud rather than letting a reader discover the chain
          later, which would turn a genuine scoop into a credibility problem.
        */}
        <section className="mt-14 max-w-3xl sm:mt-20 border-2 p-5 bg-card border-border">
          <h2 className="font-heading text-lg font-bold">
            Where these numbers come from
          </h2>
          {/* Provenance, not correction: it says where the numbers came from
              rather than changing how they read, so it collapses. `<details>`
              keeps every word in the DOM, so Google and the answer engines
              still see it. */}
          <FinePrint summary="Sources" className="mt-2">
            <p>
              Regulations quoted from the{" "}
              <a href="https://www.ecfr.gov/current/title-20/chapter-V/part-656" rel="noopener noreferrer" target="_blank">
                eCFR text of 20 CFR part 656
              </a>
              , which is the law itself.
            </p>{" "}
            <p>
              Per-case counts from DOL&rsquo;s own case-status search, read in
              batches: every case daily, and the undecided ones again during
              the day. Queue positions and the analyst-review
              average come from DOL&rsquo;s{" "}
              <a href="https://flag.dol.gov/processingtimes" rel="noopener noreferrer" target="_blank">
                processing-times page
              </a>
              .
            </p>
          </FinePrint>{" "}
          <DataProvenance
            datasets={["perm-case-status", "rfi-funnel", "processing-times"]}
            className="mt-4 border-t-2 border-border pt-3"
          />
        </section>{" "}
        <CitedBy path="/perm-rfi-audit" />
      </div>
    </>
  );
}

/**
 * The stages this page charts.
 *
 * Listed explicitly rather than derived from the census, because the charts
 * need a stable row ORDER and "whatever came back largest first" reorders the
 * rows whenever two stages swap size. The census itself is still derived from
 * `is_final`, so a new status appears there without anyone editing this list.
 */
const REVIEW_STATUSES = [
  "APPLICATION ON HOLD",
  "RFI ISSUED",
  "NORD ISSUED",
  "RECONSIDERATION APPEALS",
  "BALCA APPEALS",
];

function Section({
  id,
  title,
  lede,
  more,
  children,
  foldOnPhone = false,
  foldLine,
  foldOnWide = false,
}: {
  id: string;
  title: string;
  lede?: React.ReactNode;
  /** The reasoning behind the lede, folded under it. */
  more?: React.ReactNode;
  children: React.ReactNode;
  /** On a phone the heading opens the part, shut until then. */
  foldOnPhone?: boolean;
  /** With `foldOnPhone`: what's inside, under the closed heading. */
  foldLine?: string;
  /** With `foldOnPhone`: shut on a computer too, its line under the heading there as well. */
  foldOnWide?: boolean;
}) {
  const heading = (
    <h2 className={SECTION_TITLE}>{title}</h2>
  );
  const body = (
    <>
      {lede ? (
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted-foreground">
          {lede}
        </p>
      ) : null}{" "}
      {more ? (
        <FinePrint summary="Why" className="mt-1">
          <p>{more}</p>
        </FinePrint>
      ) : null}
      <div className="mt-6">{children}</div>
    </>
  );
  return (
    <section id={id} className={cn("mt-14 scroll-mt-32 sm:mt-20", foldOnPhone && "max-sm:mt-3", foldOnWide && "sm:mt-6")}>
      {foldOnPhone ? (
        <PhoneFold
          anchored
          row
          shutOn={foldOnWide ? "both" : "phone"}
          className={cn(foldOnWide && "sm:border-b-2 sm:border-border sm:[&>summary]:py-2")}
          title={
            <hgroup className="min-w-0 flex-1">
              {heading}{" "}
              {foldLine ? <p className={cn("mt-1 text-base leading-snug text-soft", !foldOnWide && "sm:hidden")}>{foldLine}</p> : null}
            </hgroup>
          }
        >
          {body}
        </PhoneFold>
      ) : (
        <>
          {heading}{" "}
          {body}
        </>
      )}
    </section>
  );
}

/**
 * The contrast between a stage spread across hundreds of filers and one that
 * is a single company.
 *
 * Derived from the census rather than written out, so the sentence cannot go
 * stale against the numbers above it.
 */
function Concentration({
  stages,
  smallMax,
}: {
  stages: ReviewStage[];
  smallMax: number;
}) {
  // Only stages big enough for a share to mean something, and only the review
  // ones: the analyst-review queue is concentrated in nobody by construction,
  // and including it would win "most spread out" every time while saying
  // nothing about review.
  const sized = stages.filter(
    (s) => s.cases >= smallMax && s.topEmployer !== null && isReviewStage(s.status),
  );
  const ranked = [...sized].sort(
    (a, b) => b.topEmployerCases / b.cases - a.topEmployerCases / a.cases,
  );
  const most = ranked[0];
  const least = ranked[ranked.length - 1];
  if (!most || !least || most === least) return null;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="bg-tint p-5 border-2 border-border">
        <p className="text-sm font-bold text-muted-foreground">
          Most concentrated
        </p>{" "}
        <p className="mt-2 font-heading text-xl font-bold leading-snug">
          {share(most.topEmployerCases, most.cases)} of the{" "}
          {stageMeta(most.status).phrase} are one employer
        </p>{" "}
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {most.topEmployerCases.toLocaleString()} of{" "}
          {most.cases.toLocaleString()} are filed by {most.topEmployer}, and the
          stage carries {most.employerNames.toLocaleString()} employer names in
          total. A count that reads as a programme-wide pattern is one
          company&rsquo;s filings.
        </p>
      </div>
      <div className="bg-tint p-5 border-2 border-border">
        <p className="text-sm font-bold text-muted-foreground">
          Most spread out
        </p>{" "}
        <p className="mt-2 font-heading text-xl font-bold leading-snug">
          {least.employerNames.toLocaleString()} employers hold the{" "}
          {least.cases.toLocaleString()} {stageMeta(least.status).phrase}
        </p>{" "}
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          The largest single filer has {least.topEmployerCases}. Whatever
          triggers an RFI, it isn&rsquo;t concentrated in a handful of companies
          the way the other stages are.
        </p>
      </div>
      <MoreText gist={"Counted by employer name, so one company under several spellings counts more than once."}>
        <p className="text-sm leading-relaxed text-muted-foreground lg:col-span-2">
          Both figures count distinct employer names, which overstates how many
          separate organisations are involved. DOL prints one practice under
          several spellings, and the BALCA rows carry PricewaterhouseCoopers and
          PwC entities under eight of them. Merging them properly needs an entity
          resolver. A half-built one silently merges two different companies, so
          nothing here attempts it.
        </p>
      </MoreText>
    </div>
  );
}

function Limits({
  funnelTracked,
  auditQueue,
  auditAsOf,
}: {
  funnelTracked: number | null;
  auditQueue: string | null;
  /** DOL's own date on its processing-times table. */
  auditAsOf: string | null;
}) {
  return (
    <ul className="grid max-w-3xl gap-4">
      <Limit head="Whether your case will get an RFI">
        Nothing on this page is a probability for an individual case. The rates
        here describe named groups with their sizes shown, and belonging to a
        group with a 9% rate doesn&rsquo;t make your case 9% likely to be pulled.
      </Limit>
      <Limit head="A single risk score">
        The factors aren&rsquo;t independent, so blending them into one number
        would read as precision the data can&rsquo;t support. The same argument is made at
        greater length on{" "}
        <Link href="/perm-denial-risk" className="link">
          denial rates
        </Link>
        .
      </Limit>
      <Limit head="How many PERM cases get audited">
        The outcome tally records zero audits ever, and that zero is wrong:
        DOL&rsquo;s processing-times page publishes a live
        Audit Review queue
        {auditQueue ? (
          <>
            , working {monthName(auditQueue)} filings{auditAsOf ? <> as of {auditAsOf}</> : null}
          </>
        ) : null}
        . No source we can cite publishes an audit rate, so this page defines
        the term and gives no number.
      </Limit>
      <Limit head="Whether RFIs are becoming more common">
        Each case in this snapshot carries one reading, so these counts can&rsquo;t
        show a case entering or leaving a stage. Counting how many are at a
        stage today is possible. Counting how many arrived last month isn&rsquo;t,
        because our record of stage changes only goes back so far.
      </Limit>
      <Limit head="How long your RFI will take to resolve">
        The median in the outcome tally covers{" "}
        {funnelTracked !== null
          ? `a watch list of ${funnelTracked.toLocaleString()} cases`
          : "a separate population"}
        , and half of those took longer than it. It describes a group. It
        doesn&rsquo;t date any one case.
      </Limit>
    </ul>
  );
}

function Limit({ head, children }: { head: string; children: React.ReactNode }) {
  // FOLDED: five headings to scan, each opening its answer.
  return (
    <li className="border-l-4 border-border pl-4">
      <details className="group">
        <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
          <CaretDownIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />{" "}
          <h3 className="font-heading text-base font-bold">{head}</h3>
        </summary>{" "}
        <p className="mt-1 pl-6 text-sm leading-relaxed text-muted-foreground">
          {children}
        </p>
      </details>
    </li>
  );
}

function EmptyState({ what }: { what: string }) {
  return (
    <p className="bg-tint p-5 text-sm leading-relaxed border-2 border-border">
      {what} isn&rsquo;t loading right now. DOL publishes the underlying case
      statuses at{" "}
      <a
        href="https://flag.dol.gov/processingtimes"
        className="link"
        rel="noopener noreferrer"
        target="_blank"
      >
        flag.dol.gov
      </a>
      .
    </p>
  );
}

function share(n: number, total: number): string {
  return total > 0 ? formatShareOf(n, total) : "0%";
}

/** `2025-09` to `September 2025`. */
function monthName(ym: string): string {
  return monthYear(ym) ?? ym;
}

/**
 * Where an RFI lands in the wait, drawn: filing at the left, a fill to the day
 * the median open RFI case was filed, and DOL's own average for an analyst
 * decision marked beside it. The two sit close, which is the finding.
 */
function RfiTiming({ rfiDay, decideDay }: { rfiDay: number; decideDay: number | null }) {
  const end = Math.max(rfiDay, decideDay ?? 0) * 1.06;
  const at = (d: number) => `${(d / end) * 100}%`;
  return (
    <figure className="m-0 mt-6 max-w-3xl">
      <figcaption className="sr-only">
        The median case at an RFI today was filed {rfiDay} days ago
        {decideDay !== null ? `. DOL's own figure for an analyst-review determination is ${decideDay} calendar days` : ""}.
      </figcaption>{" "}
      <div aria-hidden="true" className="relative h-[4.5rem] font-mono text-sm">
        <span className="absolute left-0 top-0 text-muted-foreground">Filed</span>{" "}
        <span className="absolute top-0 -translate-x-full whitespace-nowrap pr-2 font-bold text-foreground" style={{ left: at(rfiDay) }}>
          Open RFIs: day {rfiDay}
        </span>{" "}
        <span className="absolute inset-x-0 top-7 h-3 bg-card" />{" "}
        <span className="absolute left-0 top-7 h-3 bg-primary" style={{ width: at(rfiDay) }} />{" "}
        {decideDay !== null ? (
          <>
            <span className="absolute top-5 h-7 w-[3px] bg-foreground" style={{ left: at(decideDay) }} />{" "}
            <span className="absolute bottom-0 -translate-x-full whitespace-nowrap pr-2 text-foreground" style={{ left: `calc(${at(decideDay)} + 3px)` }}>
              DOL decides: day {decideDay}
            </span>
          </>
        ) : null}
      </div>
    </figure>
  );
}
