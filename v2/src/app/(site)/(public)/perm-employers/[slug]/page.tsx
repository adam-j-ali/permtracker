/**
 * One employer's PERM record.
 *
 * One of 12,240, and the hard part is that the subject's own record is four
 * figures long. Four figures cannot fill a page, and padding them with
 * boilerplate produces 12,240 pages that are 95% the same document, which is
 * the doorway pattern and is also just useless. So the page is built out of
 * CONTEXT instead: where this sponsor sits in the field, who sits beside it,
 * and what its numbers refuse to answer. All of that is drawn from this
 * sponsor's own position, so no two of the pages say the same thing.
 *
 * The rate is the dangerous figure. Most sponsors here are small - 1,240 of
 * them filed exactly three cases - and a spotless three-case record is the
 * field's most common outcome rather than an achievement. `rateReliability`
 * decides whether a percentage may appear at all, and the doubt is printed
 * above the figures, never beneath them.
 */

import { PhonePart } from "@/components/ui/phone-part";
import type { Metadata } from "next";
import { cache } from "react";
import { CaseNextStep } from "@/components/tools/CaseNextStep";
import ShareButtons from "@/components/content/ShareButtons";
import { IntentLink } from "@/components/ui/intent-link";
import { hasOwnPage, MIN_DECIDED_FOR_RATE, ENTITY_BASE, entityHref } from "@/lib/entityPayload";
import { realCities } from "@/lib/facetClean";
import { notFound, permanentRedirect } from "next/navigation";
import { firstThatFits, seeCandidates } from "@/lib/describe";
import { pendingSentence, profileLines, stoppedFilingPerm, whereTheyStand } from "@/lib/pendingSnippet";
import { formatApprovalRate, formatDollars, formatInt, formatShareOf } from "@/lib/format";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { CrumbData } from "@/components/seo/CrumbData";
import {
  DisclosureNote,
  LimitsPanel,
  ReliabilityBand,
  entityTitle,
  rateReliability,
} from "@/components/tools/EntityContext";
import { PeerList } from "@/components/tools/PeerList";
import {
  EntityStatCards,
  FieldPositionPlate,
  yearTrend,
  filingYears,
  approvalCard,
  entityStanding,
  medianDaysCard,
  volumeCard,
  EmployerSizeWait,
  EntityWaits,
  waitCard,
  waitNote,
  wageIsTheJobLimit,
} from "@/components/entities/EntityPageParts";
import {
  FALLBACK_BASELINE_DENIAL_PCT,
  entityJsonLd,
  entityMetadata,
  entityStaticParams,
} from "@/lib/entityPage";
import { employerDecidedCases, employerHistoryCases, employerYears, historyMakeup, workerFacets, type WorkerFacet, type WorkerFacetRow } from "@/lib/db/employerHistory";
import { lcaYears } from "@/lib/db/lcaYears";
import { getDisclosureSummary, getEmployerLiveChanged, getFreshness, liveOnlyLastChanged } from "@/lib/db/publicData";
import { getDateSources } from "@/lib/db/dateSources";
import { employerOwnDate, publishedEmployerDate } from "@/lib/pageDates";
import { SiteBreadcrumbs } from "@/components/layout/SiteBreadcrumbs";
import { LiveQueueBand } from "@/components/entities/LiveQueueBand";
import { EmployerWait } from "@/components/entities/EmployerWait";
import { getEmployerLate, getEmployerMonths, getEmployerWait, getFieldWait, getFiledTodayEstimate } from "@/lib/db/employerWait";
import { getEntityTimes, getTimesDoc } from "@/lib/db/entityTimes";
import { shownWait, waitLines } from "@/lib/entityTimes";
import { getPwdLinks } from "@/lib/db/pwdLinks";
import { getEmployerSize } from "@/lib/db/decidedTimeline";
import { sizeNote } from "@/lib/employerSize";
import { PwdToPerm } from "@/components/entities/PwdToPerm";
import { StartYears } from "@/components/entities/StartYears";
import { getEmployerStarts } from "@/lib/db/employerStarts";
import { FilingPace } from "@/components/employers/FilingPace";
import { SkipTheWait } from "@/components/tools/SkipTheWait";
import { mostlyScheduleA } from "@/lib/employerStarts";
import { similarSponsors } from "@/lib/db/similarSponsors";
import { NameSpellings } from "@/components/entities/NameSpellings";
import { neutralPageEntry } from "@/lib/privacy/withheld";
import { SizeBandNote } from "@/components/entities/SizeBandNote";
import { EmployerYears } from "@/components/entities/EmployerYears";
import { spansYears } from "@/lib/employerYears";
import { LcaYears } from "@/components/entities/LcaYears";
import { WorkerMix } from "@/components/entities/WorkerMix";
import { fiscalSpan, getWorkerVisas, workerCases } from "@/lib/db/workerVisas";
import { HistoryMakeup } from "@/components/entities/HistoryMakeup";
import { CURRENT_PERIOD, CURRENT_SINCE } from "@/lib/permEras";
import { IndustryMix, OccupationMix, PartyMix, PlaceMix, RecruitmentMix } from "@/components/entities/FilingMakeup";
import { FilingsSearch } from "@/components/entities/FilingsSearch";
import { EntityStateMap } from "@/components/entities/EntityStateMap";
import { ChapterFold } from "@/components/entities/ChapterFold";
import {
  absorbedCount,
  entityFacets,
  entityPending,
  nameVariants,
  resolveEntity,
  sizeBand,
  stateFacetCoverage,
  type FacetRow,
  type StateFacetCoverage,
} from "@/lib/db/entityDetail";
import { canDrawStateMap, mapStates, type MapEra } from "@/lib/stateMap";
import { stateName } from "@/lib/usStateNames";
import { easternDay } from "@convex/lib/time";
import { recentLiveByEmployer } from "@/lib/db/cases";
import { searchPwdCases, searchPwdDeterminations } from "@/lib/db/pwdCases";
import { searchLcaCases, searchLcaDisclosed } from "@/lib/db/lcaCases";
import { searchSeasonalCases } from "@/lib/db/seasonalCases";
import { SeasonalFilings } from "@/components/entities/SeasonalFilings";
import { CareersLink } from "@/components/entities/CareersLink";
import { JobOpenings } from "@/components/entities/JobOpenings";
import { SeasonalOpenings } from "@/components/entities/SeasonalOpenings";
import { getLcaProfile } from "@/lib/db/lcaProfile";
import { hasLcaDetail } from "@/lib/lcaProfile";
import { LcaProfile } from "@/components/entities/LcaProfile";
import { EmployerJobWages } from "@/components/entities/H1bJobWages";
import { getUscisH1bRecord } from "@/lib/db/uscisH1b";
import { getUscisH2aRecord } from "@/lib/db/uscisH2a";
import { UscisH2aRecord } from "@/components/entities/UscisH2aRecord";
import { getAcwiaAnswer } from "@/lib/db/capExempt";
import { UscisH1bRecord } from "@/components/entities/UscisH1bRecord";
import { getEmployerLottery } from "@/lib/db/h1bLotteryFoia";
import { H1bLotteryHistory } from "@/components/entities/H1bLotteryHistory";
import { CapExemptNote } from "@/components/entities/CapExemptNote";
import { unifiedRows } from "@/lib/flagMerge";
import { liveEmployerRecord } from "@/lib/db/liveEmployers";
import { getEmployerPrograms } from "@/lib/db/employerPrograms";
import { employerMatch, pageForSpelling } from "@/lib/db/employerSlugs";
import { nearEmployerPage } from "@/lib/db/nearPages";
import { asSlug } from "@/lib/nearAddress";
import { employerHeld } from "@/lib/db/employerHeld";
import { getSponsorProfile } from "@/lib/db/sponsorIndex";
import { SponsorProfile } from "@/components/entities/SponsorProfile";
import { getEmployerStages } from "@/lib/db/employerStages";
import { EmployerPrograms } from "@/components/entities/EmployerPrograms";
import { NameChanges } from "@/components/employers/NameChanges";
import { RelatedEmployers } from "@/components/employers/RelatedEmployers";
import { EmployerFollow } from "@/components/employers/EmployerFollow";
import { H1bFollow } from "@/components/employers/H1bFollow";
import { EmployerWeek } from "@/components/employers/EmployerWeek";
import { getEmployerWeek } from "@/lib/db/employerWeek";
import { EmployerMonths } from "@/components/employers/EmployerMonths";
import { employerMoves } from "@/lib/employerStages";
import { DebarmentNotice } from "@/components/entities/DebarmentNotice";
import { EnforcementNotice } from "@/components/entities/EnforcementNotice";
import { debarmentsForSlug } from "@/lib/db/debarments";
import { warnFiled, warnForSlug } from "@/lib/db/warn";
import { getEmployerLayoffAnswer } from "@/lib/db/layoffDisclosures";
import { LayoffAnswerLine } from "@/components/layoffs/LayoffAnswerLine";
import { whdForSlug } from "@/lib/db/whd";
import { oshaForSlug } from "@/lib/db/osha";
import { WageHourCases } from "@/components/entities/WageHourCases";
import { SafetyInspections } from "@/components/entities/SafetyInspections";
import { FederalExclusions } from "@/components/entities/FederalExclusions";
import { samExclusionsForSlug } from "@/lib/db/samExclusions";
import { TradeAdjustment } from "@/components/entities/TradeAdjustment";
import { taaForSlug } from "@/lib/db/taaPetitions";
import { PaycheckProtection } from "@/components/entities/PaycheckProtection";
import { pppForSlug } from "@/lib/db/pppLoans";
import { WarnNoticeBand } from "@/components/entities/WarnNotice";
import { getLayoffTwoYears } from "@/lib/db/layoffTwoYears";
import { employerTwoYears } from "@/lib/layoffTwoYears";
import { UnpublishedEmployer } from "@/components/entities/UnpublishedEmployer";
import { OtherEmployer } from "@/components/entities/OtherEmployer";
import { seasonalEmployerCases } from "@/lib/db/seasonalEmployers";
import { otherEmployerRecord, type OtherEmployerRecord } from "@/lib/db/otherEmployers";
import { getRelatedEmployers } from "@/lib/db/relatedEmployers";
import { programsMix, programsShort } from "@/lib/otherEmployers";
import { DataProvenance } from "@/components/data/DataProvenance";
import { CitedBy } from "@/components/press/CitedBy";
import { WageAndLcaFilings } from "@/components/entities/WageAndLcaFilings";
import { FromDolLive } from "@/components/entities/FromDolLive";
import { ProfileHeader, type ProfileFact, type ProfileTag } from "@/components/entities/ProfileHeader";
import { PastFilingsNote } from "@/components/entities/PastFilingsNote";
import { Chapter } from "@/components/entities/Chapter";
import { ChapterNav, type ChapterItem } from "@/components/entities/Chapters";
import { groupIndustries, historyYears } from "@/lib/entityMakeup";
import { HOLD_STATUS } from "@/lib/employerStages";
import { phase } from "@/lib/db/debarments";
import { comparables, fieldDistribution } from "@/lib/db/entities";
import { fiscalYearOf, monthDay, monthYear, shortDate } from "@convex/lib/months";
import { FilingRows } from "@/components/entities/FilingRows";
import { ListPages } from "@/components/ui/list-pages";
import { ROW_LINK } from "@/components/entities/caseRows";
import { caseSearchHref } from "@/lib/caseSearchPlan";
import { softFail } from "@/lib/softRead";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { keepWhole } from "@/components/ui/keep-whole";
import { EmployerAnswers } from "@/components/entities/EmployerAnswers";
import {
  EMPLOYER_TITLE_QUALIFIERS,
  employerAnswers,
  employerTitleQualifiers,
  lcaFacts,
  uscisFacts,
  type EmployerAnswerId,
} from "@/lib/employerAnswers";
import { CURRENT_FIRST_FY } from "@/lib/permEras";
import { getFAQPageSchema } from "@/lib/structuredData";

/**
 * THIRTY DAYS, AND THE REASON IS THE SOURCE'S CADENCE.
 *
 * These pages render the QUARTERLY disclosure corpus, and only the busiest
 * are prerendered, so every other one regenerates on its first request after
 * its window expires. A short window means tens of thousands of cold server
 * renders a day, each a React SSR pass plus database reads, almost all of
 * them pages nobody opens and every one triggered by a crawler, to reflect
 * data that changes FOUR TIMES A YEAR. The live band on a tail page moving a
 * few weeks late is invisible, and a quarter that must show sooner belongs to
 * on-demand revalidation, not to a timer.
 */
/** A sponsor with no worker facts. */
const NO_WORKERS: Partial<Record<WorkerFacet, WorkerFacetRow[]>> = {};
/** Newest live filings shown on the page; the case search holds the rest. */
const RECENT_LIVE_SHOWN = 8;
/** One look for a part of a chapter that stands as its own box. */
const CARD = "border-2 border-border bg-card p-5 shadow-hard-sm sm:p-6";

/** "Oct 8", or "Nov 1, 2027" when the year isn't this one. */
function recentDay(iso: string): string {
  const sameYear = iso.slice(0, 4) === easternDay().slice(0, 4);
  return (sameYear ? monthDay(iso) : shortDate(iso)) ?? iso;
}

export const revalidate = 2592000;

const KIND = "employer" as const;
const BASE = ENTITY_BASE.employer;

interface Subject {
  slug: string;
  name: string;
  rank: number;
  total: number;
  certified: number;
  denied: number;
  medianDays: number | null;
  medianAnnualWage: number | null;
  /** PERM filings received in the last 365 days, published and live. */
  recent12m: number | null;
}

/**
 * ONE READ PER REQUEST for what generateMetadata and the page both ask. A
 * browser's metadata renders beside the page's body (Next streams it), so
 * without React's request cache each of these reads was asked twice, and on a
 * busy server both copies wait in the one local read queue. A copy that waits
 * past its deadline fails the whole render: the browser then shows React
 * error #441 ("an error occurred in the Server Components render") over a
 * page it had already drawn. Every read generateMetadata makes goes through
 * one of these, never the bare function.
 */
const loadSubject = cache(readSubject);
const pendingOf = cache((slug: string) => entityPending(KIND, slug));
const liveRecordOf = cache(liveEmployerRecord);
const otherRecordOf = cache(otherEmployerRecord);
const spellingPageOf = cache(pageForSpelling);

/**
 * The subject, or `null` when this slug names nothing.
 *
 * A read that FAILS is deliberately not a third outcome any more. It used
 * to become an "unavailable" state that rendered an empty page with a 200,
 * which is the exact shape that let a disabled backend look like a quiet
 * page and pass every status check. It throws now, and Next's error
 * boundary decides what the reader sees.
 */
async function readSubject(
  slug: string,
): Promise<{ subject: Subject; canonicalSlug: string } | null> {
  const found = await resolveEntity(KIND, slug);
  if (!found) return null;
  // A spelling that merged into another page answers 308 to it. This once
  // rendered the merged page with a canonical, because a loading boundary
  // above the segment turned any redirect into a 200; that boundary is gone.
  if (found.viaAlias) permanentRedirect(`${BASE}/${found.canonicalSlug}`);
  const { row, canonicalSlug } = found;
  return { canonicalSlug, subject: {
    slug: row.slug,
    name: row.name,
    rank: row.rank,
    total: row.total,
    certified: row.certified,
    denied: row.denied,
    medianDays: row.medianDays,
    medianAnnualWage: row.medianAnnualWage,
    recent12m: row.recent12m,
  } };
}

/**
 * How many individual cases a live-only page lists.
 *
 * The list IS the page - there are no statistics to fill it out with - so the
 * cap is generous. It is also a real cap: 5 of these employers hold more than
 * 100 cases, and an unbounded list would put a thousand rows in the RSC
 * payload of a page nobody is meant to index.
 */
const LIVE_ONLY_CASE_LIMIT = 50;

/** How many H-2A, H-2B and CW-1 filings a page with no PERM record lists; the rest are a link to the search. */
const SEASONAL_CASE_LIMIT = 25;

/**
 * A case search by an employer's name. Undefined on a withheld employer's
 * neutral page (src/lib/privacy/withheld.ts): the search reads names by
 * prefix, the label names no filings, and a prefix on the real name would
 * list other employers under the label.
 */
function nameSearch(slug: string, name: string, extra: Partial<Record<"occupation" | "firm", string>> = {}): string | undefined {
  return neutralPageEntry(KIND, slug) ? undefined : caseSearchHref({ q: name, ...extra });
}

/** An address typed as a name ("Acme Trust, Inc"), or a name that's nearly one we hold. */
async function redirectNearName(slug: string): Promise<void> {
  const clean = asSlug(slug);
  if (clean && clean !== slug) permanentRedirect(`${BASE}/${clean}`);
  const near = await nearEmployerPage(slug);
  if (near) permanentRedirect(`${BASE}/${near}`);
}

/**
 * Last stop before a 404: a spelling with no page of its own that the nightly
 * map assigns to another page ("salesforce-com-inc" to Salesforce's), or an
 * employer page that merged into another. A permanent redirect, so an old
 * link and any search result carrying the spelling land on the one page.
 */
async function redirectSpelling(slug: string): Promise<never> {
  const to = await spellingPageOf(slug);
  if (to) permanentRedirect(`${BASE}/${to.page}`);
  await redirectNearName(slug);
  notFound();
}

/** Title and description for an employer with no PERM record. */
function otherEmployerMetadata(slug: string, other: OtherEmployerRecord): Metadata {
  const programs = programsShort(other);
  const { title, absolute } = entityTitle(other.name, [
    `${programs} Filings: ${formatInt(other.cases)}`,
    `${programs} Filings`,
  ]);
  const mix = programsMix(other, formatInt);
  // What every one of these pages shows: its newest filings with DOL's status,
  // the job and the wage. Bing reads a description under about 150 characters
  // as too short (Ahrefs flagged 41 of these at about 95, Oct 2026), so the
  // longest that fits says when the employer began filing and what's on the page.
  const began = monthYear(other.firstFiled?.slice(0, 7));
  const sees = ["DOL's status on its newest filings", "the jobs", "the wages offered"];
  const tails = [", from DOL's own records", ", from DOL's records", ""];
  const description = firstThatFits([
    ...(began ? seeCandidates(`${other.name}: ${mix} since ${began}.`, sees, tails) : []),
    ...seeCandidates(`${other.name}: ${mix}.`, sees, tails),
    `${other.name}: ${mix}, with DOL's status on each and the wage offered, from DOL's own records.`,
    `${other.name}: ${mix}, from DOL's own records.`,
    `${other.name}: ${mix}.`,
    `${other.name.slice(0, 120)}: ${programs} filings.`,
  ]);
  return entityMetadata({ title, absolute, description, path: `${BASE}/${slug}` });
}

/**
 * The reduced page's data, or null when this slug names nothing anywhere.
 *
 * Reached ONLY after `resolveEntity` has missed, so it never runs for an
 * employer that has a published record. Deliberately NOT wrapped in a catch:
 * a database failure would already have thrown out of `resolveEntity` on the
 * same client a moment earlier, so swallowing here could not rescue an
 * outage - it could only turn a real employer into a 404.
 */
async function loadLiveOnly(slug: string) {
  const record = await liveRecordOf(slug);
  if (!record) return null;
  const cases = await recentLiveByEmployer(slug, LIVE_ONLY_CASE_LIMIT);
  return { record, cases };
}

/**
 * The page for an employer with no PERM record. Every read keys on the
 * employer's own spellings (employer_page_map), and each section is the same
 * component the PERM page renders, absent when the employer has none of it.
 */
/** Whether a DOL file's newest fiscal year is partial: true unless the file runs to September 30 (or its day is unknown). */
function fileYearPartial(asOf: string | null): boolean {
  return !asOf || !/-09-30$/.test(asOf.slice(0, 10));
}

async function OtherEmployerPage({ slug, record }: { slug: string; record: OtherEmployerRecord }) {
  const match = await employerMatch(slug);
  const has = await employerHeld(slug);
  const empty = { cases: [], more: false };
  const [programs, fresh, wageLive, lcaLive, wageDets, lcaDets, seasonal, lcaProfile, uscisH1b, lottery, debarments, warn, whd, starts, lcaYearRows, uscisH2a] =
    await Promise.all([
      getEmployerPrograms(slug).catch(softFail("perm-employers/[slug]/page.getEmployerPrograms", null)),
      getFreshness(),
      record.pwd && match && has("pwdLive") ? searchPwdCases({ text: record.name, match, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchPwdCases", [])) : [],
      record.lca && match && has("lcaLive") ? searchLcaCases({ text: record.name, match, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchLcaCases", [])) : [],
      record.pwd && match && has("pwdFile") ? searchPwdDeterminations({ text: record.name, match, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchPwdDeterminations", [])) : [],
      record.lca && match && (has("lcaFile") || has("lcaHistory")) ? searchLcaDisclosed({ text: record.name, match, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchLcaDisclosed", [])) : [],
      record.h2a + record.h2b + record.cw1 > 0 && match
        ? seasonalEmployerCases(match, SEASONAL_CASE_LIMIT).catch(softFail("perm-employers/[slug]/page.seasonalEmployerCases", empty))
        : empty,
      record.lca && (has("lcaFile") || has("lcaOlder")) ? getLcaProfile(slug).catch(softFail("perm-employers/[slug]/page.getLcaProfile", null)) : null,
      has("h1b") ? getUscisH1bRecord(slug).catch(softFail("perm-employers/[slug]/page.getUscisH1bRecord", null)) : null,
      has("lottery") ? getEmployerLottery(slug).catch(softFail("perm-employers/[slug]/page.getEmployerLottery", null)) : null,
      // No catch: a failed read must fail the render (the last good page
      // stays), not cache a month of "no debarment, no layoffs".
      has("debarments") ? debarmentsForSlug(slug) : [],
      has("warn") ? warnForSlug(slug) : [],
      has("whd") ? whdForSlug(slug) : null,
      // Its wage requests by year, beside the PERM applications it never filed. A failure only drops the table.
      record.pwd ? getEmployerStarts(slug).catch(softFail("perm-employers/[slug]/page.getEmployerStarts", null)) : null,
      // Its H-1B LCAs by fiscal year, FY2008 on: an employer whose LCAs are all in DOL's older files has only these
      // and its newest filings to show. A failure only drops the chart.
      record.lca && has("lcaYears") ? lcaYears(slug).catch(softFail("perm-employers/[slug]/page.lcaYears", [])) : [],
      has("h2a") ? getUscisH2aRecord(slug).catch(softFail("perm-employers/[slug]/page.getUscisH2aRecord", null)) : null,
    ]);
  const related = await getRelatedEmployers(slug).catch(softFail("perm-employers/[slug]/page.getRelatedEmployers", null));
  const lines = programs ? [programs.pwd, programs.lca, programs.seasonal] : [];
  const open = lines.filter((l) => l && l.pending !== null);
  const pending = open.length ? open.reduce((n, l) => n + (l?.pending ?? 0), 0) : null;
  // With no PERM record, the questions it answers are the H-1B ones: whether it files them, and what they pay.
  const answers = employerAnswers({
    name: record.name,
    perm: null,
    permWage: null,
    lca: record.lca ? lcaFacts(programs?.lca) : null,
    uscis: uscisFacts(uscisH1b, fresh["uscis-h1b-hub"]?.asOf ?? null),
    currentFy: fiscalYearOf(easternDay()),
    wait: null,
  });
  const sources = await getDateSources();
  const updated = employerOwnDate(record.lastChanged, sources);
  return (
    <>
      <SiteBreadcrumbs date={updated} checkedAt={sources.readAt?.perm} />
      {/* The breadcrumb bar ends at "Employers", so the trail ending in this
          page's own name is emitted here, as the published page does. */}
      <CrumbData path={`${BASE}/${slug}`} name={record.name} />{" "}
      {answers.length > 0 ? <JsonLdScript schema={getFAQPageSchema(answers)} /> : null}
      <OtherEmployer
        share={<ShareButtons title={`${record.name}: DOL filings`} url={`${BASE}/${slug}`} />}
        record={record}
        pending={pending}
        answers={<EmployerAnswers name={record.name} answers={answers} links={{}} className="mt-8" />}
        notices={
          <>
            <EnforcementNotice slug={slug} />{" "}
            <DebarmentNotice rows={debarments} pageName={record.name} today={easternDay()} />{" "}
            <WarnNoticeBand slug={slug} rows={warn} pageName={record.name} filed={await warnFiled().catch(softFail("perm-employers/[slug]/page.warnFiled", null))} twoYears={await twoYearsOf(slug)} />{" "}
            <WageHourCases summary={whd} pageName={record.name} />{" "}
            <RelatedEmployers related={related} className="mt-6" />
          </>
        }
        nextStep={
          <CaseNextStep
            question={`Waiting on a filing with ${record.name}?`}
            searchHref={nameSearch(slug, record.name)}
            searchLabel="Find it among their filings"
            employerName={record.name}
            numberKind="DOL"
            source="employer-page-other"
          />
        }
        ledger={
          programs ? (
            <EmployerPrograms
              name={record.name}
              perm={null}
              pwd={record.pwd ? programs.pwd : null}
              lca={record.lca ? programs.lca : null}
              seasonal={programs.seasonal}
              stages={null}
              searchHref={nameSearch(slug, record.name)}
              spellings={programs.match.basis === "map" ? programs.match.spellings : null}
            />
          ) : null
        }
        filings={
          <>
            <WageAndLcaFilings
              name={record.name}
              wageReqs={unifiedRows(wageLive, wageDets, 5)}
              lcas={unifiedRows(lcaLive, lcaDets, 5)}
              heading="Its newest wage requests and LCAs"
            />{" "}
            <StartYears
              starts={starts}
              spellings={programs?.match.basis === "map" ? programs.match.spellings : null}
              className="mt-8"
            />{" "}
            <LcaYears years={lcaYearRows} className="mt-8" newestPartial={fileYearPartial(fresh["lca-disclosure"]?.asOf ?? null)} />
          </>
        }
        openings={<><CareersLink slug={slug} match={has("careers") ? match : null} />{" "}<JobOpenings slug={slug} match={has("jobs") ? match : null} revalidate={revalidate} />{" "}<SeasonalOpenings slug={slug} match={has("seasonalPostings") ? match : null} readOn={fresh["seasonal-postings"]?.asOf ?? null} /></>}
        seasonalCases={seasonal.cases}
        seasonalMore={seasonal.more}
        seasonalAsOf={fresh["seasonal-status"]?.asOf ?? null}
        h1b={
          <>
            <UscisH2aRecord record={uscisH2a} through={fresh["uscis-h2a-hub"]?.asOf ?? null} />{" "}
            <EmployerJobWages slug={slug} name={record.name} className="mt-8" />{" "}
            <LcaProfile name={record.name} profile={lcaProfile} />{" "}
            <UscisH1bRecord record={uscisH1b} through={fresh["uscis-h1b-hub"]?.asOf ?? null} />{" "}
            <H1bLotteryHistory years={lottery} />{" "}
            {record.lca ? <H1bFollow slug={slug} revalidate={revalidate} /> : null}
          </>
        }
      />
    </>
  );
}

export async function generateStaticParams() {
  return entityStaticParams(KIND);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const found = await loadSubject(slug);
  // A miss is decided at the earliest point, and the segment has NO loading
  // boundary above it - both halves matter. Measured on the wire: with the
  // old (public)/loading.tsx in place, Next streamed a 200 before ANY page
  // code ran, and notFound() thrown anywhere (metadata included) could swap
  // the UI but never the status - junk slugs answered 200, a soft 404 and a
  // cold render per crawler guess. With the boundary gone the response waits
  // for this decision and a miss is a real 404.
  //
  // A miss in the PUBLISHED corpus is no longer the end of it. The live feed
  // knows 21,495 employers the disclosure files have never named, and those
  // get a reduced page - see loadLiveOnly. A slug in NEITHER is still a real
  // 404, decided here, before the first byte.
  if (!found) {
    const record = await liveRecordOf(slug);
    if (!record) {
      // Third: an employer with no PERM record, whose filings are H-1B LCAs,
      // wage requests, or H-2A, H-2B and CW-1 (employer_other_index, built
      // nightly). Indexable, and listed in the sitemap, by the owner's
      // decision (Oct 3 2026 for the seasonal ones, Oct 4 for the rest).
      const other = await otherRecordOf(slug);
      if (!other) return redirectSpelling(slug);
      return otherEmployerMetadata(slug, other);
    }
    // INDEXABLE, BY THE SITE OWNER'S DECISION, with the cost stated. Most
    // live-only employers hold exactly one case, so the page is a heading and
    // one row, and tens of thousands of those is the thin-content shape
    // Google's policy names. Google already declines much of the published
    // tail, so the realistic outcome is a larger "discovered, not indexed"
    // figure rather than a larger index, and no penalty either way. The
    // sitemap lists these
    // from `perm_live_only_index`, rebuilt nightly with the live remainder,
    // so the page and the sitemap read one source and cannot disagree.
    // Same title rule as the published pages: DOL's printed name is never
    // cut, the brand suffix goes first and the qualifier second. A legal
    // entity name can run past what Google shows on its own, and these names
    // are the least curated in the corpus - they come straight off the
    // application with no merge pass behind them.
    // Named the way people search a sponsor: "<company> perm", "<company>
    // green card sponsorship" (Search Console, Oct 2026). Filing a PERM is the
    // employer's first step in sponsoring a green card, so both words are true
    // of every page in this branch.
    const { title, absolute } = entityTitle(record.name, [...EMPLOYER_TITLE_QUALIFIERS], { dropBrandFirst: true });
    // No rate, no median, no rank - not even as a phrase. A snippet is where
    // a caveat cannot follow a number, so the description states only what
    // the page states: a count, and the absence of everything else.
    //
    // A PRIORITY LIST, NOT A THRESHOLD, for the same reason entityTitle uses
    // one: anything past ~155 characters is cut mid-sentence in a SERP, and
    // these names are the least curated in the corpus - straight off the
    // application, no merge pass behind them - so the longest of them will
    // blow any single template. The clauses drop in order of what a reader
    // loses least by not seeing.
    const noun = record.cases === 1 ? "case" : "cases";
    const stem = `${record.name}: ${formatInt(record.cases)} PERM ${noun} in DOL's live record`;
    const description =
      [
        `${stem}, none in a published disclosure file yet, so no outcome figures exist for them.`,
        `${stem}, none in a published disclosure file yet.`,
        `${stem}.`,
        // Every clause gone and the NAME alone is still too long. Cutting the
        // name is the last resort because it is the phrase people search.
        `${record.name.slice(0, 140)}: PERM cases in DOL's live record.`,
      ].find((d) => d.length <= 155) ?? "PERM cases in DOL's live record.";
    // The same metadata the published branch builds: without its own Open
    // Graph block the page inherits the root layout's, and a share of it
    // renders as the homepage card.
    return entityMetadata({ title, absolute, description, path: `${BASE}/${slug}` });
  }
  const row = found.subject;
  const reliability = rateReliability(
    row.certified,
    row.denied,
    FALLBACK_BASELINE_DENIAL_PCT,
  );
  // THE COUNT, NOT THE RATE. A specific number in the title is the difference
  // between a generic label and a result someone recognises as the page they
  // wanted in the SERP. But only the count is safe to put here: these pages
  // WITHHOLD the
  // approval rate whenever the sample is too small to support one, and a title
  // has nowhere to carry that caveat - a snippet claiming a perfect rate over
  // three cases is exactly the claim the whole ReliabilityBand exists to
  // prevent. Every entity has a truthful filing count.
  //
  // (This comment deliberately does NOT spell the percent-approved phrase.
  // EntityContext.test.tsx greps each page for it and then demands the
  // ratePct guard beside it; the first draft of this note tripped that gate on
  // the wages page, which publishes a wage and no rate at all.)
  //
  // entityTitle takes the first qualifier that fits under the 62-char limit and
  // falls back through the rest, so a long name simply keeps the short form.
  // Named the way people search a sponsor ("<company> perm", "<company> green
  // card sponsorship"); the count moves to the description, which leads with
  // the cases still waiting when there are any (Oct 6 2026). "H-1B" joins the
  // phrase when the page holds the employer's LCAs ("does <company> sponsor
  // h1b", Search Console, Nov 2026). The programs read is the page's own,
  // memoised for the request (React cache), so it adds no query; it and the
  // pending read below run together.
  const [pending, programs] = await Promise.all([
    // Cases still waiting come first in the description: a search like "adobe
    // perm on hold" is from someone whose case is one of them
    // (lib/pendingSnippet). One indexed point read, the same one the page
    // makes for its live band.
    pendingOf(found.canonicalSlug).catch(softFail("perm-employers/[slug]/page.entityPending", null)),
    getEmployerPrograms(found.canonicalSlug).catch(softFail("perm-employers/[slug]/page.getEmployerPrograms", null)),
  ]);
  const { title, absolute } = entityTitle(row.name, employerTitleQualifiers((programs?.lca.published ?? 0) > 0), {
    dropBrandFirst: true,
  });
  // The rate is left out of the description whenever the page itself is
  // withholding it. A SERP snippet reading "100.0% approved" over three cases
  // is the same claim the page refuses to make, made somewhere nobody can see
  // the warning next to it.
  const ratePart =
    reliability.ratePct != null ? `, ${formatApprovalRate(reliability.ratePct / 100)} approved` : "";
  // Measured over all 12,240: with the source clause always attached, exactly
  // one name (Verizon's 68-character legal entity) pushed the description to
  // 159 and got cut mid-sentence in the SERP. Dropping the clause when the
  // head runs long caps it at 126. Same trick the occupation page uses.
  //
  // A PRIORITY LIST, like the live-only branch: the longest that fits 155
  // wins. A two-way choice leaves a small employer at about 90 characters
  // ("Name: 3 PERM filings, ranked 40,123 by volume, from DOL's own
  // disclosure files."), most employer pages under 110, a snippet with
  // room for the page's own wage and
  // what the page holds. Only facts the page itself prints go in.
  const filings = `${formatInt(row.total)} PERM filing${row.total === 1 ? "" : "s"}`;
  const head = `${row.name}: ${filings}${ratePart}, ranked ${formatInt(row.rank)} by volume`;
  const wage =
    row.medianAnnualWage != null && row.medianAnnualWage > 0
      ? `, typical offered wage ${formatDollars(row.medianAnnualWage)}`
      : "";
  const waiting = pendingSentence(row.name, pending);
  // What every page in this branch shows, most useful first. The jobs and
  // places come from the nightly facets, which start at 3 filings
  // (FACET_FLOOR in scripts/build_entity_detail.py); a page under that has
  // none, so the description doesn't promise them.
  const hasWork = row.total >= 3;
  const sees = [
    ...(hasWork ? ["the jobs it files for", "where the work is"] : []),
    "how long DOL takes",
    "how it compares with other sponsors",
  ];
  const description = firstThatFits([
    ...(waiting && pending
      ? [
          ...seeCandidates(waiting, [
            whereTheyStand(pending),
            "how long DOL takes",
            ...(reliability.ratePct != null ? ["its approval rate"] : []),
            ...(hasWork ? ["the jobs it files for"] : []),
            ...(row.medianAnnualWage != null && row.medianAnnualWage > 0 ? ["what it pays"] : []),
            "how it compares with other sponsors",
          ], [", from DOL's own records", ", from DOL's records", ""]),
          waiting,
        ]
      : []),
    ...seeCandidates(`${head}${wage}.`, sees, [", from DOL's own records", ", from DOL's records", ""]),
    ...seeCandidates(`${head}.`, sees, [", from DOL's own records", ", from DOL's records", ""]),
    `${head}${wage}, from DOL's own disclosure files.`,
    `${head}, from DOL's own disclosure files.`,
    `${head}.`,
  ]);
  // A legal entity name can run past what Google shows on its own
  // ("VERIZON COMMUNICATIONS INC AND ALL ITS SUBSIDIARIES AND AFFILIATES"),
  // so `entityTitle` drops the brand suffix, then the qualifier, rather than
  // crowding out the name. It measures the RENDERED length.
  return entityMetadata({
    title,
    absolute,
    description,
    path: `${BASE}/${found.canonicalSlug}`,
    noindex: !hasOwnPage(row),
  });
}

/** The newest filing day among an employer's live cases, or null. */
function newestFiled(cases: readonly { filingDate: string | null }[]): string | null {
  return cases.map((c) => c.filingDate).filter((d): d is string => !!d).sort().pop() ?? null;
}

/** The later of two filing days, either of which may be missing. */
function newestOf(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

/** No state map until a marker can be read: a facet of the busiest six would draw every other state as a zero. */
const NO_COVERAGE: StateFacetCoverage = { current: false, history: false };

/** This employer's line in the two-year layoff count; a failed read only drops the line. */
async function twoYearsOf(slug: string) {
  const doc = await getLayoffTwoYears().catch(softFail("perm-employers/[slug]/page.getLayoffTwoYears", null));
  return doc ? employerTwoYears(doc, slug) : null;
}

export default async function EmployerPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const found = await loadSubject(slug);
  if (!found) {
    // No published record. The live feed may still know them - see the note
    // in generateMetadata. Everything below this point reads the disclosure
    // corpus and would produce zeros for these employers, which is why the
    // reduced page is a different component rather than this one with
    // sections switched off.
    const live = await loadLiveOnly(slug);
    if (!live) {
      const other = await otherRecordOf(slug);
      if (!other) return redirectSpelling(slug);
      return <OtherEmployerPage slug={slug} record={other} />;
    }
    // Its other programs, over the spellings the nightly map gives this page.
    // No catch: an unreadable map must fail the render (the last good page
    // stays), not cache a month of an employer with no other programs.
    const liveMatch = await employerMatch(slug);
    const liveHas = await employerHeld(slug);
    const liveLate = await getEmployerLate(slug).catch(softFail("perm-employers/[slug]/page.getEmployerLate", null));
    const [fresh, liveStages, liveWait, fieldWait, filedToday, liveSeasonal, wageLive, lcaLive, wageDets, lcaDets, lcaProfile, uscisH1b, lottery, liveDebarments, liveWarn, liveWhd, liveStarts, liveMakeup, uscisH2a] =
      await Promise.all([
        getFreshness(),
        getEmployerStages().catch(softFail("perm-employers/[slug]/page.getEmployerStages", null)),
        getEmployerWait(slug).catch(softFail("perm-employers/[slug]/page.getEmployerWait", { n: 0, p25: null, p50: null, p75: null })),
        getFieldWait().catch(softFail("perm-employers/[slug]/page.getFieldWait", null)),
        getFiledTodayEstimate().catch(softFail("perm-employers/[slug]/page.getFiledTodayEstimate", null)),
        liveHas("seasonalLive") ? searchSeasonalCases({ text: live.record.name, match: liveMatch, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchSeasonalCases", [])) : [],
        liveHas("pwdLive") ? searchPwdCases({ text: live.record.name, match: liveMatch, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchPwdCases", [])) : [],
        liveHas("lcaLive") ? searchLcaCases({ text: live.record.name, match: liveMatch, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchLcaCases", [])) : [],
        liveHas("pwdFile") ? searchPwdDeterminations({ text: live.record.name, match: liveMatch, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchPwdDeterminations", [])) : [],
        liveHas("lcaFile") || liveHas("lcaHistory") ? searchLcaDisclosed({ text: live.record.name, match: liveMatch, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchLcaDisclosed", [])) : [],
        liveHas("lcaFile") || liveHas("lcaOlder") ? getLcaProfile(slug).catch(softFail("perm-employers/[slug]/page.getLcaProfile", null)) : null,
        liveHas("h1b") ? getUscisH1bRecord(slug).catch(softFail("perm-employers/[slug]/page.getUscisH1bRecord", null)) : null,
        liveHas("lottery") ? getEmployerLottery(slug).catch(softFail("perm-employers/[slug]/page.getEmployerLottery", null)) : null,
        liveHas("debarments") ? debarmentsForSlug(slug) : [],
        liveHas("warn") ? warnForSlug(slug) : [],
        liveHas("whd") ? whdForSlug(slug) : null,
        // Its wage requests and PERM applications by year. A failure only drops the table.
        getEmployerStarts(slug).catch(softFail("perm-employers/[slug]/page.getEmployerStarts", null)),
        // What its FY2008 to FY2023 decided cases were made of. No catch, as with the published page.
        liveHas("makeup") ? historyMakeup("employer", slug) : null,
        liveHas("h2a") ? getUscisH2aRecord(slug).catch(softFail("perm-employers/[slug]/page.getUscisH2aRecord", null)) : null,
      ]);
    const liveWeek = await getEmployerWeek(slug).catch(softFail("perm-employers/[slug]/page.getEmployerWeek", null));
    const liveMonths = await getEmployerMonths(slug).catch(softFail("perm-employers/[slug]/page.getEmployerMonths", null));
    const sources = await getDateSources();
    const updated = employerOwnDate(await liveOnlyLastChanged(slug), sources);
    return (
      <>
        <SiteBreadcrumbs date={updated} checkedAt={sources.readAt?.perm} />
        <CrumbData path={`${BASE}/${slug}`} name={live.record.name} />
        <UnpublishedEmployer
          share={<ShareButtons title={`${live.record.name}: PERM cases`} url={`${BASE}/${slug}`} />}
          record={live.record}
          cases={live.cases}
          notices={
            <>
              <EnforcementNotice slug={slug} />{" "}
              <DebarmentNotice rows={liveDebarments} pageName={live.record.name} today={easternDay()} />{" "}
              <WarnNoticeBand slug={slug} rows={liveWarn} pageName={live.record.name} filed={await warnFiled().catch(softFail("perm-employers/[slug]/page.warnFiled", null))} twoYears={await twoYearsOf(slug)} />{" "}
              <WageHourCases summary={liveWhd} pageName={live.record.name} />
            </>
          }
          programs={
            <>
              <WageAndLcaFilings
                name={live.record.name}
                wageReqs={unifiedRows(wageLive, wageDets, 5)}
                lcas={unifiedRows(lcaLive, lcaDets, 5)}
                heading="Its wage requests and LCAs"
                className="mt-8"
              />{" "}
              <StartYears starts={liveStarts} className="mt-8" />{" "}
              <EmployerJobWages slug={slug} name={live.record.name} className="mt-8" />{" "}
              <LcaProfile name={live.record.name} profile={lcaProfile} />{" "}
              <UscisH1bRecord record={uscisH1b} through={fresh["uscis-h1b-hub"]?.asOf ?? null} />{" "}
              <H1bLotteryHistory years={lottery} />{" "}
              {lcaLive.length + lcaDets.length > 0 ? <H1bFollow slug={slug} revalidate={revalidate} /> : null}{" "}
              <CareersLink slug={slug} match={liveHas("careers") ? liveMatch : null} />{" "}
              <JobOpenings slug={slug} match={liveHas("jobs") ? liveMatch : null} revalidate={revalidate} />{" "}
              <SeasonalOpenings slug={slug} match={liveHas("seasonalPostings") ? liveMatch : null} readOn={fresh["seasonal-postings"]?.asOf ?? null} />{" "}
              <SeasonalFilings name={live.record.name} rows={liveSeasonal} className="mt-8" />{" "}
              <UscisH2aRecord record={uscisH2a} through={fresh["uscis-h2a-hub"]?.asOf ?? null} className="mt-8" />{" "}
              <HistoryMakeup makeup={liveMakeup} subject="employer" />
            </>
          }
          asOf={fresh["perm-case-status"]?.asOf ?? null}
          nextStep={
            <CaseNextStep
              question={`Waiting on a case with ${live.record.name}?`}
              searchHref={nameSearch(slug, live.record.name)}
              searchLabel="Find it among their filings"
              employerName={live.record.name}
              extra={{ href: "#follow", label: "Follow this employer by email" }}
              source="employer-page-live"
            />
          }
          follow={
            <>
              <EmployerWeek week={liveWeek} name={live.record.name} className="mt-10" />{" "}
              {liveMonths?.months ? (
                <SearchParamsBoundary>
                  <EmployerMonths name={live.record.name} months={liveMonths.months} first={liveMonths.from} newest={liveMonths.to} className="mt-10" />
                </SearchParamsBoundary>
              ) : null}{" "}
              <EmployerFollow
                slug={slug}
                name={live.record.name}
                row={liveStages?.employers.find((e) => e.slug === slug) ?? null}
                moves={liveStages ? employerMoves(liveStages).filter((m) => m.slug === slug) : []}
                logFrom={liveStages?.logFrom ?? null}
                asOf={liveStages?.asOf ?? null}
                docMissing={!liveStages}
              />
            </>
          }
          wait={
            <EmployerWait
              name={live.record.name}
              mine={liveWait}
              field={fieldWait}
              today={filedToday}
              late={liveLate}
              className="mt-8"
            />
          }
        />
      </>
    );
  }
  const row = found.subject;
  // Every read below keys on the SURVIVING slug, not the URL: a retired
  // spelling has no rows of its own in the facet or pending tables.
  const canonicalSlug = found.canonicalSlug;
  // An employer withheld at its owner's request is shown here under its label
  // (src/lib/privacy/withheld.ts): every figure stays; its spellings and the
  // searches by its name don't render.
  const neutral = neutralPageEntry(KIND, canonicalSlug) !== null;
  const byName = nameSearch(canonicalSlug, row.name);
  // Below the page threshold the page still RENDERS - an attorney searched a
  // two-case firm she knows, found it, and a result that 404s on click is
  // worse than absence. The doorway-page defense moved to metadata: sub-floor
  // pages are noindex (set in generateMetadata) and the sitemap omits them,
  // so crawlers are told exactly what these are while people get the page.

  // The three context reads run together. `fieldDistribution` takes the same
  // arguments on every page of this kind, and memoises on them, so all 16,305
  // sponsor pages share one cohort read rather than each re-reading 1,338 rows.
  // The employer's own spellings in the H-1B, wage-request and seasonal
  // tables (employer_page_map, built nightly). Cached, so the program ledger,
  // the LCA panel and the lists below all read the same rows.
  // No catch, for the reason at the live-only branch's call.
  const match = await employerMatch(canonicalSlug);
  // Which of the records below hold anything for this employer: a part with nothing isn't read.
  const has = await employerHeld(canonicalSlug);
  const [stats, dist, near, pending, facets, variants, absorbed, freshness, recentLive, newestDecided, wageLive, lcaLive, wageDets, lcaDets, programs, stagesDoc, debarments, warn, empWait, fieldWait, filedToday, years, historyCases, workers, seasonalRows, lcaProfile, uscisH1b, lottery, sponsor, pwdLinks, size, acwia, whd, osha, samRows, taaRows, pppRows, layoffAnswer, lcaYearRows, starts, makeup, coverage, uscisH2a] =
    await Promise.all([
      getDisclosureSummary(),
      fieldDistribution(KIND, MIN_DECIDED_FOR_RATE),
      comparables({
        kind: KIND,
        rank: row.rank,
        span: 60,
        limit: 6,
      }),
      pendingOf(canonicalSlug),
      entityFacets(KIND, canonicalSlug),
      nameVariants(KIND, canonicalSlug),
      absorbedCount(KIND, canonicalSlug),
      getFreshness(),
      // Filings newer than the last disclosure file, from the live feed -
      // without it, a known case was invisible on its own sponsor's page until
      // DOL's quarterly publication. Indexed point
      // read over the small remainder table; degrades to an absent band.
      // One over what the box shows, so it can say more exist and link them.
      recentLiveByEmployer(canonicalSlug, RECENT_LIVE_SHOWN + 1).catch(softFail("perm-employers/[slug]/page.recentLiveByEmployer", [])),
      // Its newest decided cases in DOL's files since FY2024, each with its number and decision day: one indexed read.
      employerDecidedCases(canonicalSlug, RECENT_LIVE_SHOWN),
      // The steps BEFORE the PERM: the wage requests and H-1B LCAs this
      // employer has filed. Two halves each: the live table from DOL's daily
      // check (status, pending included) and DOL's quarterly file (decided,
      // with the wage). Read over the employer's own spellings, indexed, five
      // each; merged newest-first below.
      has("pwdLive") ? searchPwdCases({ text: row.name, match, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchPwdCases", [])) : [],
      has("lcaLive") ? searchLcaCases({ text: row.name, match, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchLcaCases", [])) : [],
      has("pwdFile") ? searchPwdDeterminations({ text: row.name, match, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchPwdDeterminations", [])) : [],
      has("lcaFile") || has("lcaHistory") ? searchLcaDisclosed({ text: row.name, match, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchLcaDisclosed", [])) : [],
      getEmployerPrograms(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getEmployerPrograms", null)),
      getEmployerStages().catch(softFail("perm-employers/[slug]/page.getEmployerStages", null)),
      has("debarments") ? debarmentsForSlug(canonicalSlug) : [],
      has("warn") ? warnForSlug(canonicalSlug) : [],
      getEmployerWait(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getEmployerWait", { n: 0, p25: null, p50: null, p75: null })),
      getFieldWait().catch(softFail("perm-employers/[slug]/page.getFieldWait", null)),
      getFiledTodayEstimate().catch(softFail("perm-employers/[slug]/page.getFiledTodayEstimate", null)),
      // FY2008 onward, and the newest FY2008 to FY2023 cases: one PK read and one
      // indexed read (scripts/ingest_perm_history.py writes both tables).
      employerYears(canonicalSlug),
      has("historyCases") ? employerHistoryCases(canonicalSlug, 25) : [],
      has("workers") ? workerFacets("employer", canonicalSlug) : NO_WORKERS,
      // H-2A, H-2B and CW-1, live record and quarterly file together: the
      // band shows only when the sponsor has any.
      has("seasonalLive") ? searchSeasonalCases({ text: row.name, match, limit: 5 }).catch(softFail("perm-employers/[slug]/page.searchSeasonalCases", [])) : [],
      // What the LCAs were for (new hires vs transfers, OES level, Section H),
      // over the same spellings as the program ledger.
      has("lcaFile") || has("lcaOlder") ? getLcaProfile(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getLcaProfile", null)) : null,
      // What USCIS then decided on the H-1B petitions (its Employer Data Hub).
      has("h1b") ? getUscisH1bRecord(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getUscisH1bRecord", null)) : null,
      // Lottery registrations FY2021 to FY2024 (USCIS's FOIA release).
      has("lottery") ? getEmployerLottery(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getEmployerLottery", null)) : null,
      // Each part of its record ranked against other sponsors (sponsor_index).
      getSponsorProfile(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getSponsorProfile", null)),
      // Wage determination to PERM filing, from the two files joined (perm_pwd_stats).
      getPwdLinks("employer", canonicalSlug),
      // What it put on its newest application: headcount and founding year. A failure only drops the fact.
      getEmployerSize(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getEmployerSize", null)),
      // Its own answer to DOL on ACWIA (cap_exempt_employers): the cap-exempt note. A failure only drops the note's basis.
      has("acwia") ? getAcwiaAnswer(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getAcwiaAnswer", null)) : null,
      // DOL's Wage and Hour cases matched to this sponsor. No catch, as with debarments and layoffs.
      has("whd") ? whdForSlug(canonicalSlug) : null,
      // OSHA's inspections matched to this sponsor (published sponsors only: the join needs a PERM record).
      has("osha") ? oshaForSlug(canonicalSlug) : null,
      // SAM.gov's exclusions matched to this sponsor by name and city. No catch, as with debarments.
      has("sam") ? samExclusionsForSlug(canonicalSlug) : [],
      // DOL's Trade Adjustment Assistance petitions matched by name and city (FY2013 to June 2022). No catch.
      has("taa") ? taaForSlug(canonicalSlug) : [],
      // SBA's PPP loans matched by name and city (2020 and 2021). No catch.
      has("ppp") ? pppForSlug(canonicalSlug) : [],
      // Its own answers to Form 9089's layoff question on its newest decided year. No catch, as with layoffs.
      getEmployerLayoffAnswer(canonicalSlug),
      // Its H-1B LCAs by fiscal year, FY2008 on (lca_cases_years, one indexed read). No catch, as with layoffs.
      has("lcaYears") ? lcaYears(canonicalSlug) : [],
      // Its wage requests beside its PERM applications, by the year it filed each. A failure only drops the table.
      getEmployerStarts(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getEmployerStarts", null)),
      // What its FY2008 to FY2023 cases were made of, with their own total (perm_history_entity_facets, one PK read).
      // No catch, as with the years: a failed read keeps the last good page.
      has("makeup") ? historyMakeup("employer", canonicalSlug) : null,
      // Whether the state facets hold every state yet (the builders' markers, one point read). A failure only drops
      // the map.
      stateFacetCoverage().catch(softFail("perm-employers/[slug]/page.stateFacetCoverage", NO_COVERAGE)),
      has("h2a") ? getUscisH2aRecord(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getUscisH2aRecord", null)) : null,
    ]);
  // Its PERM and wage request waits over the last 12 months, beside everyone's (built nightly, two key reads). A
  // failure only drops them: the figure row then shows the all-years median as before.
  const [ownTimes, timesDoc, visas] = await Promise.all([
    getEntityTimes(KIND, canonicalSlug).catch(softFail("perm-employers/[slug]/page.getEntityTimes", null)),
    getTimesDoc().catch(softFail("perm-employers/[slug]/page.getTimesDoc", null)),
    // Only the years the recent visas cover; a failure shows the older cases alone.
    getWorkerVisas().catch(softFail("perm-employers/[slug]/page.getWorkerVisas", null)),
  ]);
  const waits = waitLines(KIND, ownTimes, timesDoc);
  const waitsNote = waitNote(waits);
  const wageReqs = unifiedRows(wageLive, wageDets, 5);
  const lcas = unifiedRows(lcaLive, lcaDets, 5);
  const band = await sizeBand(KIND, row.rank);
  const mirrorAsOf = freshness["perm-case-status"]?.asOf ?? null;
  const disclosedThrough = freshness["perm-cases"]?.asOf ?? null;
  const throughMonth = disclosedThrough
    ? new Date(`${disclosedThrough.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-US", {
        month: "long", year: "numeric", timeZone: "UTC",
      })
    : null;

  // DOL's newest file ends inside a fiscal year unless it runs to September 30, so that year is partial.
  const partialFy = disclosedThrough && !/-09-30$/.test(disclosedThrough.slice(0, 10)) ? fiscalYearOf(disclosedThrough.slice(0, 10)) : null;
  // The same for DOL's H-1B file: a file that runs to September 30 closes its fiscal year.
  const lcaPartial = fileYearPartial(freshness["lca-disclosure"]?.asOf ?? null);

  const baselineDenialPct = stats?.risk?.baseline.denialRate ?? FALLBACK_BASELINE_DENIAL_PCT;
  const kindTotal = dist.kindTotal;

  const schema = entityJsonLd({
    path: `${BASE}/${slug}`,
    name: row.name,
    dataset: {
      name: `${row.name} PERM labor certification filings`,
      description: `PERM filing record for ${row.name} from DOL disclosure data.`,
      variableMeasured: ["filings", "certified", "denied", "typical days to decision"],
    },
    freshness,
  });

  const standing = entityStanding(row, dist, baselineDenialPct);
  const { reliability, thinMedian } = standing;
  // How long: the PERM wait over the last 12 months against everyone's, or the all-years median until it's built.
  const daysCard = waits.perm ? waitCard("perm", waits.perm, "employer") : medianDaysCard(row.medianDays, standing);
  // Each caveat leads with THIS sponsor's own figure. See the note on the
  // attorney page: 721 words of every entity page were byte-identical, and the
  // entity long tail is what GSC has discovered and never crawled.
  const topOcc = facets.occupation?.[0];
  const topState = facets.state?.[0];
  // Depends on the facets above, so it runs after them: one small indexed
  // read per occupation (two at most).
  const similar = await similarSponsors(canonicalSlug, facets.occupation ?? []).catch(
    softFail("perm-employers/[slug]/page.similarSponsors", { occupation: null, sponsors: [] }),
  );

  // What the header says before any chapter: the hold, an appeal and a
  // debarment keep a box each; layoff notices, wage cases and inspections are
  // one plain line, each a link to where it is shown in full.
  const related = await getRelatedEmployers(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getRelatedEmployers", null));
  const late = await getEmployerLate(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getEmployerLate", null));
  // The page reads the same without its week, so a failed read only drops the list.
  const week = await getEmployerWeek(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getEmployerWeek", null));
  const byMonth = await getEmployerMonths(canonicalSlug).catch(softFail("perm-employers/[slug]/page.getEmployerMonths", null));
  const stageRow = stagesDoc?.employers.find((e) => e.slug === canonicalSlug) ?? null;
  const today = easternDay();
  const tags: ProfileTag[] = [];
  if (stageRow) {
    const at = (st: string) => stageRow.byStatus[st] ?? 0;
    const held = at(HOLD_STATUS);
    if (held > 0) {
      tags.push({
        text: `${formatInt(held)} on hold${stageRow.holdSince ? ` since ${recentDay(stageRow.holdSince)}` : ""}`,
        href: "#now",
        tone: "warn",
      });
    }
    if (at("RFI ISSUED") > 0) tags.push({ text: `${formatInt(at("RFI ISSUED"))} at RFI`, href: "#now", tone: "warn" });
    const appeals = at("RECONSIDERATION APPEALS") + at("BALCA APPEALS") + at("REQUEST FOR REVIEW");
    if (appeals > 0) tags.push({ text: `${formatInt(appeals)} under appeal`, href: "#now", tone: "bad" });
  }
  if (debarments.length > 0) {
    const barredNow = debarments.some((d) => phase(d, today) === "in-force");
    const barredSoon = debarments.find((d) => phase(d, today) === "upcoming");
    tags.push({
      text: barredNow ? "On DOL's debarment list" : barredSoon ? `Debarred from ${recentDay(barredSoon.startDate)}` : "A past debarment",
      href: "#debarment",
      tone: barredNow || barredSoon ? "bad" : "ink",
    });
  }
  if (warn.length > 0) {
    tags.push({ text: `${formatInt(warn.length)} layoff notice${warn.length === 1 ? "" : "s"}`, href: "#layoffs", tone: "ink" });
  }
  if (whd && whd.withViolations > 0) {
    tags.push({ text: `${formatInt(whd.withViolations)} wage case${whd.withViolations === 1 ? "" : "s"} with violations`, href: "#wage-cases", tone: "ink" });
  }
  if (osha && osha.withViolations > 0) {
    tags.push({ text: `${formatInt(osha.withViolations)} OSHA inspection${osha.withViolations === 1 ? "" : "s"} with violations`, href: "#safety-inspections", tone: "ink" });
  }

  // What the sponsor is, in three cells: the job it files for most, where, and its industry.
  const topCity = realCities(facets.city ?? [])[0];
  const topIndustry = facets.industry ? groupIndustries(facets.industry)[0] : undefined;
  // Shares of its filings since FY2024, the facets' own years; the older ones are under History.
  const share = (n: number) => `${formatShareOf(n, Math.max(row.total, 1))} of its filings ${CURRENT_PERIOD}`;
  const facts: ProfileFact[] = ([
    topOcc ? { label: "Main job", value: topOcc.label, href: topOcc.key ? entityHref("occupation", topOcc.key) : undefined, note: share(topOcc.n) } : null,
    topCity
      ? { label: "Main worksite", value: topCity.label, note: share(topCity.n) }
      : topState
        ? { label: "Main worksite state", value: topState.label, note: share(topState.n) }
        : null,
    topIndustry ? { label: "Industry", value: topIndustry.label, note: `NAICS ${topIndustry.codes[0]}` } : null,
    size && size.employees !== null
      ? { label: "Employees", value: formatInt(size.employees), note: sizeNote(size) }
      : size?.since
        ? { label: "In business since", value: String(size.since), note: "As its filings give it" }
        : null,
  ] as (ProfileFact | null)[]).filter((f): f is ProfileFact => f !== null);

  // Where the jobs are: the state map, once the nightly build says the facet holds every state, and the busiest
  // states and cities beside it. Each era is drawn only with two or more states; the older one when its own build
  // has kept every state too. A state's line leads into the case search for it, except on a withheld employer's
  // neutral page, which searches by no name.
  const stateEra = (id: string, label: string, choice: string, total: number, rows: FacetRow[]): MapEra => ({
    id,
    label,
    choice,
    total,
    states: mapStates(rows).map((s) => ({
      ...s,
      ...(byName
        ? { href: caseSearchHref({ q: row.name, state: s.state }), linkText: `Its ${stateName(s.state)} filings in the case search` }
        : {}),
    })),
  });
  const eras = [
    coverage.current ? stateEra("current", CURRENT_PERIOD, CURRENT_SINCE, row.total, facets.state ?? []) : null,
    coverage.history && makeup
      ? stateEra("history", `in ${historyYears(makeup)}`, historyYears(makeup), makeup.total, makeup.facets.state ?? [])
      : null,
  ].filter((e): e is MapEra => e !== null && canDrawStateMap(e.states, true));
  const showMap = eras.length > 0;
  const showPlaces = (facets.state?.length ?? 0) > 1 || realCities(facets.city ?? []).length > 1;
  const hasWhere = showMap || showPlaces;

  // The work: the wage it offers, what it files for, who files for it, how it recruits, and the search of its filings.
  const medianWage = programs?.perm.medianAnnualWage ?? row.medianAnnualWage;
  const hasWork = Boolean(
    byName || medianWage != null || facets.occupation || facets.attorney || facets.industry || facets.newspaper ||
      facets.recruit_lead || facets.recruit_step,
  );
  const decided = newestDecided.length > 0 ? newestDecided : historyCases.slice(0, RECENT_LIVE_SHOWN);
  const hasOlderHistory = historyCases.length > 0 || lcaYearRows.length > 1 || makeup !== null;
  const hasWorkers = Boolean(facets.visa_class) || Object.values(workers).some((r) => (r?.length ?? 0) > 0);
  const hasHistory = spansYears(years) || hasOlderHistory || hasWorkers;
  // Layoff notices and other agencies' records (WHD, OSHA, SAM.gov, TAA, PPP), and its own answer to DOL's layoff
  // question: one part, only when there's one to show.
  const hasMatched = warn.length > 0 || Boolean(whd) || Boolean(osha) || samRows.length > 0 || taaRows.length > 0 || pppRows.length > 0;
  const hasRecords = hasMatched || Boolean(layoffAnswer);
  const hasNewest = wageReqs.length > 0 || lcas.length > 0 || seasonalRows.length > 0;
  const hasH1bDetail = hasLcaDetail(lcaProfile) || (uscisH1b?.years.length ?? 0) > 0 || (lottery?.length ?? 0) > 0;
  const hasPeers = near.peers.length > 0 || (similar.occupation != null && similar.sponsors.length > 0);
  // The queue's line or plate: the tracker holds cases for this sponsor (LiveQueueBand draws nothing otherwise).
  const queueShown = pending !== null && pending.tracked > 0;
  // Eight parts at most in the bar; the notes are the page's last part, reached at its foot.
  const chapters: ChapterItem[] = [
    { id: "now", label: "Right now" },
    { id: "wait", label: "How long" },
    { id: "compare", label: "Against others" },
    { id: "programs", label: "Every program" },
    ...(hasWork ? [{ id: "work", label: "The work" }] : []),
    ...(hasWhere ? [{ id: "where", label: "Where" }] : []),
    ...(hasHistory ? [{ id: "history", label: "History" }] : []),
    ...(hasRecords ? [{ id: "records", label: "Layoffs and records" }] : []),
  ];

  // The questions people search about a sponsor, answered from the figures read above (no read of its own): shown
  // under the figures, and carried in the page's FAQPage node word for word.
  const permWageFromPrograms = programs?.perm.medianAnnualWage != null;
  const heldNow = stageRow?.byStatus[HOLD_STATUS] ?? 0;
  const answers = employerAnswers({
    name: row.name,
    perm: { decided: row.total, recent12m: row.recent12m, ratePct: reliability.ratePct },
    permWage:
      medianWage != null
        ? {
            median: medianWage,
            n: permWageFromPrograms && programs ? programs.perm.wageN : row.certified + row.denied,
            sinceFy: (permWageFromPrograms && programs?.perm.medianFromFy) || CURRENT_FIRST_FY,
          }
        : null,
    lca: lcaFacts(programs?.lca),
    uscis: uscisFacts(uscisH1b, freshness["uscis-h1b-hub"]?.asOf ?? null),
    currentFy: fiscalYearOf(easternDay()),
    wait: {
      medianDays: row.medianDays,
      decided: reliability.decided,
      recent: { n: empWait.n, p50: empWait.p50 },
      field: fieldWait ? { p50: fieldWait.p50, windowDays: fieldWait.windowDays } : null,
      onHold: heldNow > 0 ? { n: heldNow, since: stageRow?.holdSince ? recentDay(stageRow.holdSince) : null } : null,
    },
  });
  const answerLinks: Partial<Record<EmployerAnswerId, { href: string; text: string }>> = {
    "green-card": { href: "#programs", text: "Its filings in every program" },
    wait: { href: "#wait", text: "More on how long it takes" },
    pay: hasWork ? { href: "#work", text: "The jobs it files for" } : { href: "#programs", text: "Wages in every program" },
    h1b: { href: "#programs", text: "Its H-1B record" },
  };

  // The template's day or the newest day any live case changed, the newer: its sitemap entry reads the same rule.
  const sources = await getDateSources();
  const updated = publishedEmployerDate(await getEmployerLiveChanged(slug), sources);
  const newestPermFiled = newestOf(newestFiled(recentLive), starts?.newestPerm ?? null);
  // A nurse employer files no PERM by rule (Schedule A), so no filings there is no pause.
  const offerSelfPetition =
    stoppedFilingPerm(row.recent12m, newestPermFiled, pending, today) && !(starts && mostlyScheduleA(starts.years));
  return (
    <>
    <SiteBreadcrumbs date={updated} checkedAt={sources.readAt?.perm} />
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={schema} />{" "}
      {answers.length > 0 ? <JsonLdScript schema={getFAQPageSchema(answers)} /> : null}

      {/* Most people who land here work for this sponsor and came for their
          own case, so the way to it comes straight after the name, before the
          figures: right under the answer line on a phone, beside the name on a
          wide screen. */}
      <ProfileHeader
        eyebrow="PERM sponsor"
        name={row.name}
        answer={profileLines(row.recent12m, newestPermFiled, pending, today)}
        note={<PastFilingsNote />}
        share={<ShareButtons title={`${row.name}: PERM filings`} url={`${BASE}/${canonicalSlug}`} />}
        facts={facts}
        tags={tags}
        aside={
          <CaseNextStep
            question={`Waiting on a case with ${row.name}?`}
            searchHref={byName}
            searchLabel="Find it among their filings"
            employerName={row.name}
            extra={{ href: "#follow", label: "Follow this employer by email" }}
            source="employer-page"
          />
        }
        figures={
          <>
            {/* The doubt goes ABOVE the figures it qualifies: a debarment
                changes how every figure should be read, and a rate on too few
                cases must not read as more certain than the warning about it. */}
            <EnforcementNotice slug={canonicalSlug} className="mb-6" />{" "}
            <DebarmentNotice rows={debarments} pageName={row.name} today={today} className="mb-6" />{" "}
            <NameChanges slug={canonicalSlug} className="mb-6" />{" "}
            {offerSelfPetition ? <SkipTheWait from="paused-employer" className="mt-0 mb-6" /> : null}{" "}
            <ReliabilityBand
              reliability={reliability}
              baselineDenialPct={baselineDenialPct}
              subject="sponsor"
              unit="published filings"
              className="mb-6"
            />{" "}
            {/* What most readers ask first, as the page's one picture: is it still filing. */}
            {starts?.newestPerm ? (
              <SearchParamsBoundary>
                <FilingPace months={starts.permMonths} thisMonth={today.slice(0, 7)} newestFiled={starts.newestPerm} className="mb-6" />
              </SearchParamsBoundary>
            ) : null}{" "}
            {/* Three figures: how many, how they were decided, how long (the PERM wait over the last 12 months against
                everyone's; the all-years median until the nightly build has it). The certified and denied counts are
                the approval figure's note, and the median wage leads "The work". */}
            <section aria-label="Its record in three figures">
            <EntityStatCards
              cards={[
                { ...volumeCard("Filings in DOL's files", row, kindTotal), trend: yearTrend(years, partialFy), years: filingYears(years, partialFy) },
                approvalCard(reliability, baselineDenialPct, row),
                daysCard,
              ]}
            />
            </section>{" "}
            <RelatedEmployers related={related} className="mt-8" />{" "}
            {/* The questions people search, answered from the figures above and below: after the case box and the
                overview, before the chapters. */}
            <EmployerAnswers name={row.name} answers={answers} links={answerLinks} className="mt-8" />
          </>
        }
      />

      <ChapterNav items={chapters} className="mt-10" />

      <Chapter id="now" title="Right now">
        {/* The live queue first: every figure in the header comes from decided
            cases, and this is the only part that sees a case still waiting.
            With nothing waiting it is one line. Then the newest filings, live
            from DOL, and the follow form. */}
        {queueShown && pending ? <LiveQueueBand pending={pending} subject="sponsor" asOf={mirrorAsOf} compact /> : null}{" "}
        {/* The newest individual filings, live from DOL - visible here months
            before the disclosure files publish them. Firm and wage arrive
            with publication; until then the case number carries the reader
            to its own live status. */}
        {recentLive.length > 0 ? (
          <section className={`${queueShown ? "mt-6" : ""} ${CARD}`} aria-labelledby="latest-live">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h3 id="latest-live" className="font-heading text-xl font-bold">
                Its newest filings
              </h3>{" "}
              {byName ? (
                <IntentLink href={byName} className={`${ROW_LINK} text-sm font-semibold`}>
                  Every filing in the case search
                </IntentLink>
              ) : null}
            </div>{" "}
            <FilingRows
              className="mt-4"
              id="newest-filings"
              statusByJob
              rows={recentLive.slice(0, RECENT_LIVE_SHOWN).map((c) => ({
                caseNumber: c.caseNumber,
                job: c.jobTitle,
                date: c.filingDate,
                status: c.status,
              }))}
            />{" "}
            {/* A wide screen shows them all; a phone, five a page. */}
            <ListPages listId="newest-filings" total={Math.min(recentLive.length, RECENT_LIVE_SHOWN)} phonePerPage={5} paramKey="newest" noun="filings" />{" "}
            <FromDolLive />
          </section>
        ) : null}{" "}
        {/* The newest decisions, each with its number and the day DOL decided it: an employer with nothing waiting had no
            case number anywhere on its page. Where DOL's current files hold none, the older files' newest. */}
        {decided.length > 0 ? (
          <section className={`${queueShown || recentLive.length > 0 ? "mt-6" : ""} ${CARD}`} aria-labelledby="newest-decisions-title">
            <h3 id="newest-decisions-title" className="font-heading text-xl font-bold">
              Newest decided cases
            </h3>{" "}
            <p className="mt-1 text-base text-muted-foreground">
              The case number of each ETA 9089, with the day DOL certified, denied or recorded the withdrawal.
            </p>{" "}
            <FilingRows
              className="mt-4"
              id="newest-decisions"
              statusByJob
              dateLabel="Decided"
              rows={decided.map((c) => ({ caseNumber: c.caseNumber, job: c.jobTitle, date: c.decisionDate, status: c.status }))}
            />{" "}
            <ListPages listId="newest-decisions" total={decided.length} phonePerPage={5} paramKey="decided" noun="cases" />
          </section>
        ) : null}{" "}
        <EmployerWeek week={week} name={row.name} className={queueShown || recentLive.length > 0 || decided.length > 0 ? "mt-6" : "mt-0"} />{" "}
        {byMonth?.months ? (
          <SearchParamsBoundary>
            <EmployerMonths name={row.name} months={byMonth.months} first={byMonth.from} newest={byMonth.to} className="mt-6" />
          </SearchParamsBoundary>
        ) : null}{" "}
        <EmployerFollow
          slug={canonicalSlug}
          name={row.name}
          row={stageRow}
          moves={stagesDoc ? employerMoves(stagesDoc).filter((m) => m.slug === canonicalSlug) : []}
          logFrom={stagesDoc?.logFrom ?? null}
          asOf={stagesDoc?.asOf ?? null}
          docMissing={!stagesDoc}
          showPending={!pending}
          className={queueShown || recentLive.length > 0 || decided.length > 0 || (week?.groups.length ?? 0) > 0 ? "mt-6" : "mt-0"}
          level={3}
        />
      </Chapter>

      <Chapter id="wait" title="How long it takes">
        <EntityWaits waits={waits} kind="employer" className="mb-6" />{" "}
        {waits.perm ? <EmployerSizeWait sizes={timesDoc?.employers.bySize} ownCount={waits.perm.own.n} className="-mt-3 mb-6" /> : null}{" "}
        <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-2">
          <EmployerWait name={row.name} mine={empWait} field={fieldWait} today={filedToday} late={late} yearly={waits.perm ? shownWait(waits.perm.everyone) : null} level={3} className={CARD} />{" "}
          <PwdToPerm links={pwdLinks} who={row.name} className={CARD} />
        </div>
      </Chapter>

      <Chapter
        id="compare"
        title="Against other sponsors"
        dek={
          <>
            Among {formatInt(kindTotal)} sponsors.{" "}
            <IntentLink href={BASE} className="link">
              The full ranking
            </IntentLink>
          </>
        }
      >
          <PhonePart title="Where it ranks">
        {/* Where it ranks, and its wait against the sponsors either side, side by side at one height. */}
        <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-2">
          <SponsorProfile
            parts={sponsor?.parts ?? []}
            facts={(sponsor?.facts ?? []).filter((f) => f.id === "dependent" || f.id === "willful")}
            className={CARD}
          />{" "}
          {band ? <SizeBandNote band={band} subjectMedianDays={row.medianDays} kind="employer" unit="filings" /> : null}
        </div>{" "}
        {/* Where does this sponsor sit in the field? A stat card states a
            number; only the distribution says whether that number is unusual. */}
        <FieldPositionPlate
          singular="sponsor"
          plural="sponsors"
          dist={dist}
          standing={standing}
          medianDays={row.medianDays}
          lead={
            <>
              Each bar counts sponsors at that value. Sponsors with fewer than{" "}
              {dist.minDecided} decided cases are left out of the population,
              because a typical figure over a handful of cases lands wherever the handful
              landed.
            </>
          }
          outOfCohortNote={`This sponsor has ${formatInt(reliability.decided)} decided cases, so its typical days are marked but left unranked.`}
        />{" "}
          </PhonePart>{" "}
        {/* The peers either side carry the rank's neighbours, so no separate ladder. */}
        {hasPeers ? (
          <ChapterFold summary="Sponsors like this one" hint="Those filing at the same rate, and those filing for the same work">
            <div className="grid grid-cols-1 gap-x-10 gap-y-8 [&>*]:min-w-0 lg:grid-cols-2">
              <PeerList
                heading="Sponsors filing at the same rate"
                note={<>Ranked either side of this one: they file about as many PERM cases.</>}
                items={near.peers}
                hrefBase={BASE}
                unit="filings"
              />{" "}
              {similar.occupation && similar.sponsors.length > 0 ? (
                <PeerList
                  heading="Sponsors filing for the same work"
                  note={
                    <>
                      The employers filing the most PERM cases for{" "}
                      <IntentLink href={entityHref("occupation", similar.occupation.slug)} className="link">
                        {keepWhole(similar.occupation.label)}
                      </IntentLink>
                      , its main job.
                    </>
                  }
                  items={similar.sponsors}
                  hrefBase={BASE}
                  unit="filings"
                />
              ) : null}
            </div>
          </ChapterFold>
        ) : null}
      </Chapter>

      <Chapter id="programs" title="Every program">
        <EmployerPrograms
          name={row.name}
          perm={
            programs
              ? { ...programs.perm, pending: pending ? pending.pending : programs.perm.pending }
              : {
                  program: "perm",
                  published: row.total,
                  pending: pending ? pending.pending : null,
                  medianAnnualWage: row.medianAnnualWage,
                  wageN: row.certified + row.denied,
                }
          }
          pwd={programs?.pwd ?? null}
          lca={programs?.lca ?? null}
          seasonal={programs?.seasonal ?? null}
          stages={stageRow}
          logFrom={stagesDoc?.logFrom ?? null}
          searchHref={byName}
          spellings={programs?.match.basis === "map" ? programs.match.spellings : null}
          heading={false}
        />{" "}
        {/* Whether it's starting green cards, and whether it follows through: the first step beside the second. */}
        <StartYears
          starts={starts}
          spellings={programs?.match.basis === "map" ? programs.match.spellings : null}
          className="mt-8"
        />{" "}
        <CapExemptNote industry={facets.industry} acwia={acwia} />{" "}
        {/* What it offers H-1B workers for each job: the question most people bring to an employer's H-1B record. */}
        <EmployerJobWages slug={canonicalSlug} name={row.name} className="mt-8" />{" "}
        {/* Four to five phone screens on a large sponsor: the program boxes above carry the H-1B figures people come for. */}
        {hasH1bDetail ? (
          <ChapterFold
            summary="Its H-1B record in detail"
            hint="The jobs and wages on its LCAs, USCIS's approvals and denials by year, and the lottery"
          >
            <LcaProfile name={row.name} profile={lcaProfile} />{" "}
            <UscisH1bRecord record={uscisH1b} through={freshness["uscis-h1b-hub"]?.asOf ?? null} />{" "}
            <H1bLotteryHistory years={lottery} />
          </ChapterFold>
        ) : null}{" "}
        {programs && programs.lca.published + (programs.lca.pending ?? 0) > 0 ? <H1bFollow slug={slug} revalidate={revalidate} /> : null}{" "}
        {/* The newest filings in each program, five of each: the two that come BEFORE a PERM (the wage request and,
            for H-1B holders, the LCA) and the seasonal ones. Every number links to its live status. */}
        <CareersLink slug={canonicalSlug} match={has("careers") ? match : null} />{" "}
        <JobOpenings slug={canonicalSlug} match={has("jobs") ? match : null} revalidate={revalidate} />{" "}
        <SeasonalOpenings slug={canonicalSlug} match={has("seasonalPostings") ? match : null} readOn={freshness["seasonal-postings"]?.asOf ?? null} />{" "}
        {hasNewest ? (
          <ChapterFold summary="Its newest filings in each program" hint="Wage requests, LCAs and seasonal filings, five of each">
            <WageAndLcaFilings name={row.name} wageReqs={wageReqs} lcas={lcas} heading="Its newest wage requests and LCAs" className="" level={3} />{" "}
            <SeasonalFilings name={row.name} rows={seasonalRows} />
          </ChapterFold>
        ) : null}{" "}
        {uscisH2a ? (
          <ChapterFold summary="USCIS's H-2A approvals and denials by year" hint="Workers approved and denied, FY2015 on">
            <UscisH2aRecord record={uscisH2a} through={freshness["uscis-h2a-hub"]?.asOf ?? null} className="" />
          </ChapterFold>
        ) : null}
      </Chapter>

      {hasWork ? (
        <Chapter
          id="work"
          title="What they file"
          dek={
            <>
              From its {formatInt(row.total)} {row.total === 1 ? "filing" : "filings"} decided {CURRENT_PERIOD}.
              {makeup ? (
                <>
                  {" "}
                  Its {historyYears(makeup)} filings are under{" "}
                  <a href="#history" className="link">
                    History
                  </a>
                  .
                </>
              ) : null}
            </>
          }
        >
          {/* The median wage moved here from the header's figures: it says what the work pays. */}
          {medianWage != null ? (
            <p className="mb-6 max-w-3xl text-base leading-relaxed">
              <span className="font-heading text-2xl font-bold tabular-nums">{formatDollars(medianWage)}</span>{" "}
              a year or more on half its decided PERM filings {CURRENT_PERIOD}.
            </p>
          ) : null}{" "}
          <PhonePart title="Its jobs, industries and law firms">
          {/* Two even columns: every box in a row is stretched to the row's height and keeps its note on one line,
              and a box left alone on the last row takes the row whole. */}
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2 md:[&>*:last-child:nth-child(odd)]:col-span-2">
            {facets.occupation ? (
              <OccupationMix
                rows={facets.occupation}
                total={row.total}
                period={CURRENT_PERIOD}
                search={byName ? { fixed: { q: row.name }, by: "occupation" } : undefined}
              />
            ) : null}
            {/* The header already names one industry and one worksite; a box would only repeat it. */}
            {facets.industry && groupIndustries(facets.industry).length > 1 ? <IndustryMix rows={facets.industry} /> : null}
            {facets.attorney ? (
              <PartyMix
                rows={facets.attorney}
                total={row.total}
                period={CURRENT_PERIOD}
                title="Who files for them"
                note="The law firm named on the application."
                hrefBase="/perm-attorneys"
                search={byName ? { fixed: { q: row.name }, by: "firm" } : undefined}
              />
            ) : null}
          </div>{" "}
          </PhonePart>{" "}
          {facets.newspaper || facets.recruit_step || facets.recruit_lead ? (
            <ChapterFold summary="How they recruited" hint="The newspapers and the extra steps named on its applications">
              <RecruitmentMix papers={facets.newspaper} steps={facets.recruit_step} lead={facets.recruit_lead} />
            </ChapterFold>
          ) : null}{" "}
          {byName ? (
            <ChapterFold summary="Search their filings by job, state or program">
              <FilingsSearch
                what={`the filings of ${row.name}`}
                fixed={{ q: row.name }}
                ask="title"
                jobs={facets.occupation ?? []}
                states={facets.state ?? []}
                className={CARD}
              />
            </ChapterFold>
          ) : null}
        </Chapter>
      ) : null}

      {hasWhere ? (
        <Chapter
          id="where"
          title="Where the jobs are"
          dek={`The worksite on each application ${CURRENT_PERIOD}: where the job is, which isn't always where the company is based.`}
        >
          {/* The map is the picture; the busiest states and cities sit beside it on a wide screen and under it on a phone. */}
          <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:[&>*:only-child]:col-span-2">
            {showMap ? <EntityStateMap eras={eras} label="Filings by worksite state" /> : null}
            {showPlaces ? (
              <PlaceMix
                states={facets.state ?? []}
                cities={facets.city ?? []}
                total={row.total}
                period={CURRENT_PERIOD}
                title="The busiest states and cities"
                mapHref={showMap ? "#where" : undefined}
              />
            ) : null}
          </div>
        </Chapter>
      ) : null}

      {hasHistory ? (
        <Chapter id="history" title="History">
          {/* The year chart stays open; the older cases, LCAs and makeup wait behind one line, then who was sponsored. */}
          <EmployerYears
            years={years}
            cases={historyCases}
            show="chart"
            lastYearPartial={partialFy && throughMonth ? `DOL's newest file runs through ${throughMonth}` : undefined}
          />{" "}
          {hasOlderHistory ? (
            <ChapterFold
              summary="Its older cases and LCAs"
              hint={makeup ? `What it filed in ${historyYears(makeup)}` : "Year by year"}
            >
              <EmployerYears years={years} cases={historyCases} show="cases" />{" "}
              <LcaYears years={lcaYearRows} className="mt-8" newestPartial={lcaPartial} />{" "}
              <HistoryMakeup makeup={makeup} subject="employer" />
            </ChapterFold>
          ) : null}{" "}
          <WorkerMix facets={workers} recent={visas ? { facets, years: fiscalSpan(visas.recent), cases: neutral ? undefined : workerCases({ employer: canonicalSlug }, visas.recent) } : null} subject="employer" />
        </Chapter>
      ) : null}

      {/* Layoffs and enforcement come last before the notes: the header's warnings already name them at the top. Its
          own answer to DOL's layoff question sits with the state's notices, since both answer "has it laid people
          off". */}
      {hasRecords ? (
        <Chapter
          id="records"
          title="Layoffs and agency records"
          dek={
            hasMatched ? "Layoff notices filed with a state, and other agencies' records, matched by name and by city where a name alone could be another company." : undefined
          }
        >
          {layoffAnswer ? <LayoffAnswerLine answer={layoffAnswer} name={row.name} className={hasMatched ? "mb-6" : ""} /> : null}{" "}
          {hasMatched ? (
            <PhonePart title="The records that match it">
              <WarnNoticeBand slug={canonicalSlug} rows={warn} pageName={row.name} level={3} className="mt-0" filed={await warnFiled().catch(softFail("perm-employers/[slug]/page.warnFiled", null))} twoYears={await twoYearsOf(canonicalSlug)} />{" "}
              <WageHourCases summary={whd} pageName={row.name} level={3} />{" "}
              <SafetyInspections slug={canonicalSlug} summary={osha} pageName={row.name} level={3} />{" "}
              <FederalExclusions rows={samRows} pageName={row.name} />{" "}
              <TradeAdjustment rows={taaRows} pageName={row.name} />{" "}
              <PaycheckProtection rows={pppRows} pageName={row.name} />
            </PhonePart>
          ) : null}
        </Chapter>
      ) : null}

      <Chapter id="notes" title="Notes on these numbers">
          <PhonePart title="How to read these numbers">
        {neutral ? null : (
          <NameSpellings variants={variants} absorbed={absorbed} subject="sponsor" hrefBase={BASE} rank={row.rank} className="mb-6" />
        )}{" "}
        <LimitsPanel
          items={[
            wageIsTheJobLimit({ topOccupation: topOcc, total: row.total, filers: "they" }),
            {
              head: "Volume doesn’t change the wait",
              body: (
                <>
                  DOL works a single national queue, oldest first, whoever filed
                  the case, so these {formatInt(row.total)} filings bought no priority:
                  a company with four thousand waits exactly as long as one with
                  three.
                </>
              ),
            },
            {
              head: "The name is a legal entity",
              body: (
                <>
                  DOL prints whatever went on the form, and here that name ranks{" "}
                  {formatInt(row.rank)}. A group that files
                  through several subsidiaries appears as several rows, and one
                  that files everything through a parent appears once. So these ranks
                  compare printed names. They don&apos;t compare companies.
                </>
              ),
            },
            // The 12-month waits' note where the figure row shows them; else the all-years median's, and none when
            // nothing was decided.
            ...(waitsNote
              ? [waitsNote]
              : reliability.decided > 0
              ? [
                  {
                    head: `A typical figure over ${formatInt(reliability.decided)} decided cases`,
                    body: (
                      <>
                        {thinMedian
                          ? "That’s a middle of a handful, and it moves entirely with which months those few cases were filed in."
                          : "The queue is national and first in, first out, so this figure follows when the cases were filed as much as it follows the sponsor."}
                      </>
                    ),
                  },
                ]
              : []),
            {
              head: "Two sources, and they don’t add up",
              body: (
                <>
                  The filing counts come from DOL&apos;s disclosure files, where
                  every row already carries a decision date, so nothing pending
                  is in them. The queue figures come from a live per-case
                  tracker with its own coverage and its own as-of date.
                  Subtracting one from the other gives a number that means
                  nothing.{topState ? ` The worksite on most of these is ${topState.label}.` : ""}{" "}
                  Where the queue stands overall is on the{" "}
                  <IntentLink
                    href="/perm-queue#wait"
                    className="link"
                  >
                    processing times page
                  </IntentLink>
                  .
                </>
              ),
            },
          ]}
        />{" "}
        <DisclosureNote sourceFiles={stats?.sourceFiles ?? []} uniqueCases={stats?.uniqueCases ?? null} className="mt-5" />{" "}
        {/* A story names the employer, so a page shown under its label draws no line. */}
        {neutral ? null : <CitedBy path={`${BASE}/${canonicalSlug}`} />}{" "}
        <DataProvenance datasets={pending ? ["perm-cases", "entities", "perm-case-status"] : ["perm-cases", "entities"]} />
          </PhonePart>
      </Chapter>

      {/* The page ends where it began, with the reader's own case: the notes are the last thing read, and the one
          next step after them is the case box. */}
      <CaseNextStep
        question={`Still waiting on a case with ${row.name}?`}
        searchHref={byName}
        searchLabel="Find it among their filings"
        employerName={row.name}
        extra={{ href: "#follow", label: "Follow this employer by email" }}
        source="employer-page-end"
        label="Check your case, at the end of the page"
        className="mt-16"
      />
    </div>
    </>
  );
}
