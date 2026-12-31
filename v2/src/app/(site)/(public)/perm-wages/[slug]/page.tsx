/**
 * One occupation's PERM record.
 *
 * 762 of these, and the wage is the reason anyone arrives, so it leads with
 * the national ladder beside it: a salary figure without its field is exactly
 * the kind of number that misleads.
 *
 * The occupation pages get the strongest peer set of the three kinds, because
 * the SOC code carries a major group in its first two digits. "Other computer
 * and mathematical roles" is a real axis a reader wants and it is already in
 * the data, so `socGroups` turns a code into a group and the comparables query
 * filters the rank window by it.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { buttonVariants } from "@/components/ui/button";
import { FinePrint } from "@/components/data/FinePrint";
import { ChapterFold } from "@/components/entities/ChapterFold";
import { OpenOnHash } from "@/components/legal/OpenOnHash";
import { hasOwnPage, MIN_DECIDED_FOR_RATE, ENTITY_BASE, entityHref } from "@/lib/entityPayload";
import { notFound, permanentRedirect } from "next/navigation";
import { firstThatFits, seeCandidates } from "@/lib/describe";
import { formatDollars, formatInt, formatShareOf } from "@/lib/format";
import { getLcaWageStats } from "@/lib/db/lcaWages";
import { JobEmployerWages } from "@/components/entities/H1bJobWages";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FieldPosition } from "@/components/tools/FieldPosition";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { socMajorGroup } from "@/lib/socGroups";
import { socGroup } from "@/lib/socCode";
import { codeShown, occupationTitle } from "@/lib/occupationTitle";
import { replacementsOf } from "@/lib/socCrosswalk";
import { CodeIntro, codeIntroReads } from "@/components/soc/CodeIntro";
import { SocCodeText } from "@/components/data/SocCodeText";
import { SITE_URL } from "@/lib/constants/site";
import { DEFAULT_FILTERS, finderHref } from "@/lib/sponsorFinder";
import { caseSearchHref } from "@/lib/caseSearchPlan";
import {
  DisclosureNote,
  LimitsPanel,
  RankLadder,
  ReliabilityBand,
} from "@/components/tools/EntityContext";
import { PeerList } from "@/components/tools/PeerList";
import {
  EntityStatCards,
  FieldPositionPlate,
  UnpublishedFilingsNote,
  approvalCard,
  entityStanding,
  volumeCard,
  EntityWaits,
  waitNote,
} from "@/components/entities/EntityPageParts";
import { getEntityTimes, getTimesDoc } from "@/lib/db/entityTimes";
import { waitLines } from "@/lib/entityTimes";
import {
  FALLBACK_BASELINE_DENIAL_PCT,
  entityJsonLd,
  entityMetadata,
  entityStaticParams,
} from "@/lib/entityPage";
import { getDisclosureSummary, getFreshness } from "@/lib/db/publicData";
import { getLadderByYear, getOccupationStateLadders } from "@/lib/db/wages";
import { JobStates } from "@/components/entities/JobStates";
import { PayYearViews } from "@/components/wages/PayViews";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PartyMix, PlaceMix, RecruitmentMix } from "@/components/entities/FilingMakeup";
import { FilingsSearch } from "@/components/entities/FilingsSearch";
import { WorkerMix } from "@/components/entities/WorkerMix";
import { HistoryMakeup } from "@/components/entities/HistoryMakeup";
import { historyYears } from "@/lib/entityMakeup";
import { historyMakeup, workerFacets } from "@/lib/db/employerHistory";
import { fiscalSpan, getWorkerVisas, workerCases } from "@/lib/db/workerVisas";
import { CURRENT_PERIOD, CURRENT_SINCE } from "@/lib/permEras";
import { aliasTarget, entityFacets, stateFacetCoverage, type FacetRow, type StateFacetCoverage } from "@/lib/db/entityDetail";
import { canDrawStateMap, mapStates, type MapEra } from "@/lib/stateMap";
import { stateName } from "@/lib/usStateNames";
import { comparables, fieldDistribution, getBySlug } from "@/lib/db/entities";
import { nearOccupationPage } from "@/lib/db/nearPages";
import { OccupationReference, occupationReads } from "@/components/reference/OccupationReference";
import { CodeTitles } from "@/components/soc/CodeTitles";
import { ProfileHeader, type ProfileFact, type ProfileTag } from "@/components/entities/ProfileHeader";
import { Chapter } from "@/components/entities/Chapter";
import { ChapterNav, type ChapterItem } from "@/components/entities/Chapters";
import { getPwdLinks } from "@/lib/db/pwdLinks";
import { PwdToPerm } from "@/components/entities/PwdToPerm";
import { softFail } from "@/lib/softRead";
import { KeepWhole } from "@/components/ui/keep-whole";
import { AnswerShare } from "@/components/updates/AnswerShare";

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
export const revalidate = 2592000;

/** No state map until a marker can be read: a facet of the busiest six would draw every other state as a zero. */
const NO_COVERAGE: StateFacetCoverage = { current: false, history: false };

const KIND = "occupation" as const;
const BASE = ENTITY_BASE.occupation;
/**
 * DOL leaves the job-title cell unusable on 15 of the 762 occupation rows and
 * prints "N/A". Those rows are real filings with real SOC codes, so the pages
 * exist; they just have to be introduced by their code rather than by a title
 * that says nothing.
 */
const UNUSABLE_TITLE = "N/A";

interface Subject {
  slug: string;
  title: string;
  code: string | null;
  rank: number;
  total: number;
  certified: number;
  denied: number;
  medianDays: number | null;
  medianAnnualWage: number | null;
}

/**
 * The subject, or `null` when this slug names nothing.
 *
 * A read that FAILS is deliberately not a third outcome any more. It used
 * to become an "unavailable" state that rendered an empty page with a 200,
 * which is the exact shape that let a disabled backend look like a quiet
 * page and pass every status check. It throws now, and Next's error
 * boundary decides what the reader sees.
 */
async function loadSubject(slug: string): Promise<Subject | null> {
  const row = await getBySlug(KIND, slug);
  if (!row) return null;
  return {
    slug: row.slug,
    // The table stores every entity's label as `name`; an occupation's
    // label is its job title. One mapping, at the boundary.
    title: row.name,
    code: row.code ? row.code : null,
    rank: row.rank,
    total: row.total,
    certified: row.certified,
    denied: row.denied,
    medianDays: row.medianDays,
    medianAnnualWage: row.medianAnnualWage ?? null,
  };
}

/** What to call this occupation when DOL's own title cell is unusable. */
function displayTitle(row: { title: string; code: string | null }): string {
  if (row.title !== UNUSABLE_TITLE) return row.title;
  return row.code ? `SOC ${row.code}` : "Occupation with no title on file";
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
  const row = await loadSubject(slug);
  if (!row) {
    const target = (await aliasTarget(KIND, slug)) ?? (await nearOccupationPage(slug));
    // A miss must be decided HERE, not in the page body: the (public)
    // loading.tsx streams a 200 before the body runs, so a notFound() thrown
    // later can swap the UI but never the status - measured live as junk
    // slugs answering 200 (a soft 404, and a cold render per crawler guess).
    // Metadata resolves before the first byte; throwing here yields a real 404.
    if (!target) notFound();
    // One job, one page: a second spelling's old address goes to the page that holds its filings.
    permanentRedirect(`${BASE}/${target}`);
  }
  const name = displayTitle(row);
  // The code leads the title, as people type it (lib/occupationTitle). No approval rate goes here: these pages
  // withhold one on a small sample, and a title has nowhere to carry that caveat.
  const fitted = occupationTitle(row.title === UNUSABLE_TITLE ? null : row.title, row.code);
  const code = codeShown(row.code);
  const wagePart =
    row.medianAnnualWage != null ? `: ${formatDollars(row.medianAnnualWage)} typically offered` : "";
  const who = code && row.title !== UNUSABLE_TITLE ? `SOC ${code} ${name}` : name;
  const head = `${who}, PERM wages${wagePart} across ${formatInt(row.total)} filing${row.total === 1 ? "" : "s"}`;
  // The richest that fits 155 (lib/describe). No approval rate: this page
  // publishes a wage and no rate.
  const description = firstThatFits([
    ...seeCandidates(
      `${head}.`,
      [
        "what it pays by year and by state",
        // Facets start at 3 filings (FACET_FLOOR in scripts/build_entity_detail.py).
        ...(row.total >= 3 ? ["who files it", "where the work is"] : []),
        "how it compares with other jobs",
      ],
      [", from DOL's own records", ", from DOL's records", ""],
    ),
    `${head}, from DOL's own files.`,
    `${head}.`,
    // A long occupation name: the code and the wage still arrive whole.
    ...(code ? [`SOC ${code}, PERM wages${wagePart} across ${formatInt(row.total)} filings, from DOL's own files.`] : []),
  ]);
  // When the SOC title alone already fills the space Google shows, the
  // brand suffix is the least valuable thing in it - `absolute` drops the
  // "| PERM Tracker" template rather than crowding out the searched phrase.
  return entityMetadata({
    title: fitted.title,
    absolute: fitted.absolute,
    description,
    path: `${BASE}/${slug}`,
    noindex: !hasOwnPage(row),
  });
}

export default async function OccupationPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Keyed by the address alone, so it's asked beside the row rather than after it: the job's metros hang off it.
  const facetsRead = entityFacets(KIND, slug);
  // A redirect or a 404 leaves it unread, so a failure is recorded here; the page's batch below still fails on it.
  void facetsRead.catch(softFail("perm-wages/[slug]/page.entityFacets", null));
  const row = await loadSubject(slug);
  if (!row) {
    const target = (await aliasTarget(KIND, slug)) ?? (await nearOccupationPage(slug));
    if (target) permanentRedirect(`${BASE}/${target}`);
    notFound();
  }
  // Below the page threshold the page still RENDERS - an attorney searched a
  // two-case firm she knows, found it, and a result that 404s on click is
  // worse than absence. The doorway-page defense moved to metadata: sub-floor
  // pages are noindex (set in generateMetadata) and the sitemap omits them,
  // so crawlers are told exactly what these are while people get the page.
  // The first two digits of a SOC code are its major group, so this costs a
  // lookup rather than new data. `socGroups.ts` holds the one copy of it.
  const group = socMajorGroup(row.code);
  const prefix = row.code ? row.code.trim().slice(0, 2) : null;

  // The materialised wage cells are keyed by SOC code, so an occupation with
  // no code on file simply has no ladder rather than a wrong one.
  const wageKey = row.code ?? "";
  const socKey = socGroup(row.code);
  const [stats, dist, near, ladderYears, stateLadders, facets, freshness, workers, h1b, pwdLinks, makeup, coverage, ownTimes, timesDoc, visas] = await Promise.all([
    getDisclosureSummary(),
    fieldDistribution(KIND, MIN_DECIDED_FOR_RATE),
    comparables({
      kind: KIND,
      rank: row.rank,
      // The widest window the query allows. A major group's members are
      // spread across the whole ranking, so a narrow window would return
      // the handful that happen to file at a similar rate and call them
      // the group.
      span: 500,
      limit: 6,
      ...(prefix ? { codePrefix: prefix } : {}),
    }),
    wageKey ? getLadderByYear("occupation", wageKey) : Promise.resolve([]),
    wageKey ? getOccupationStateLadders(wageKey, 16) : Promise.resolve([]),
    facetsRead,
    // An 11-row table, React-cached, on a page that regenerates monthly. It is
    // here only so the Dataset can state WHEN its figures were last true.
    getFreshness(),
    workerFacets("occupation", slug),
    // The same job's certified H-1B LCAs (FY2020 onward), from the salary
    // explorer's own read: precomputed for 5,000+ filings, live below that.
    row.code ? getLcaWageStats({ socCode: row.code, status: "certified" }).catch(softFail("perm-wages/[slug]/page.getLcaWageStats", null)) : Promise.resolve(null),
    // Wage determination to PERM filing for the job, keyed by its SOC group (perm_pwd_stats).
    socKey ? getPwdLinks("occupation", socKey) : Promise.resolve(null),
    // Who filed it in FY2008 to FY2023, and where, with their own total (perm_history_entity_facets, one PK read).
    // No catch: a failed read keeps the last good page rather than saving one with no history.
    historyMakeup("occupation", slug),
    // Whether the state facets hold every state yet (the builders' markers). A failure only drops the map.
    stateFacetCoverage().catch(softFail("perm-wages/[slug]/page.stateFacetCoverage", NO_COVERAGE)),
    // Its PERM and wage request waits over the last 12 months, by its SOC group, beside everyone's (built nightly, two
    // key reads). A failure only drops them.
    getEntityTimes(KIND, slug).catch(softFail("perm-wages/[slug]/page.getEntityTimes", null)),
    getTimesDoc().catch(softFail("perm-wages/[slug]/page.getTimesDoc", null)),
    // Only the years the recent visas cover; a failure shows the older cases alone.
    getWorkerVisas().catch(softFail("perm-wages/[slug]/page.getWorkerVisas", null)),
    // The two sections about the job itself, read beside the rest.
    codeIntroReads(row.code),
    facetsRead.then((f) => occupationReads(row.code, f.city ?? [])),
  ]);
  const waits = waitLines(KIND, ownTimes, timesDoc);
  const waitsNote = waitNote(waits);

  const baselineDenialPct = stats?.risk?.baseline.denialRate ?? FALLBACK_BASELINE_DENIAL_PCT;
  const kindTotal = dist.kindTotal;
  const ladder = stats?.wageLadder ?? null;
  const name = displayTitle(row);

  const schema = entityJsonLd({
    path: `${BASE}/${slug}`,
    name,
    dataset: {
      name: `${name} PERM offered wages and filings`,
      description: `PERM wage and filing record for ${name} from DOL disclosure data.`,
      variableMeasured: ["filings", "certified", "denied", "median offered wage"],
    },
    freshness,
  });

  const standing = entityStanding(row, dist, baselineDenialPct);
  const { reliability, inCohort } = standing;
  // Each caveat leads with THIS occupation's own figure. See the note on the
  // attorney page: the entity long tail is what GSC has discovered and never
  // crawled, and 721 words of every entity page were byte-identical.
  const topEmp = facets.employer?.[0];
  const topState = facets.state?.[0];
  // Shares of its filings since FY2024, the facets' own years; the older ones are under History.
  const shareOf = (n: number) => `${formatShareOf(n, Math.max(row.total, 1))} of its filings ${CURRENT_PERIOD}`;
  const facts: ProfileFact[] = ([
    topEmp
      ? { label: "Biggest sponsor", value: topEmp.label, href: topEmp.key ? entityHref("employer", topEmp.key) : undefined, note: shareOf(topEmp.n) }
      : null,
    topState ? { label: "Busiest state", value: topState.label, note: shareOf(topState.n) } : null,
    group ? { label: "Major group", value: group, note: row.code ? `SOC ${row.code.trim().slice(0, 2)}` : undefined } : null,
  ] as (ProfileFact | null)[]).filter((f): f is ProfileFact => f !== null);
  const wageInCohort = inCohort && row.medianAnnualWage != null;
  const peers = near.peers;
  // The query falls back to volume peers when the major group matched nothing,
  // so the heading reads what came BACK rather than what was asked for.
  const peersAreGroup = near.matched === "facet" && group != null;

  const tags: ProfileTag[] = [];
  if (h1b && h1b.n > 0 && row.code) tags.push({ text: `${formatInt(h1b.n)} H-1B LCAs with a wage`, href: "#h1b", tone: "ink" });

  // Where it is filed: the state map once the nightly build says the facet holds every state, each era with two or
  // more states. A state's line adds its median certified offer where the state files enough of this job for a
  // ladder, and leads into the case search for this job there.
  const stateMedian = new Map(stateLadders.map((l) => [l.key, l.p50]));
  const jobEra = (id: string, label: string, choice: string, total: number, rows: FacetRow[], current: boolean): MapEra => ({
    id,
    label,
    choice,
    total,
    states: mapStates(rows).map((s) => {
      const median = current ? stateMedian.get(s.state) : undefined;
      return {
        ...s,
        ...(median != null ? { extra: `Typical certified offer here: ${formatDollars(median)} a year` } : {}),
        href: caseSearchHref({ occupation: row.slug, state: s.state }),
        linkText: `Its ${stateName(s.state)} filings in the case search`,
      };
    }),
  });
  const eras = [
    coverage.current ? jobEra("current", CURRENT_PERIOD, CURRENT_SINCE, row.total, facets.state ?? [], true) : null,
    coverage.history && makeup
      ? jobEra("history", `in ${historyYears(makeup)}`, historyYears(makeup), makeup.total, makeup.facets.state ?? [], false)
      : null,
  ].filter((e): e is MapEra => e !== null && canDrawStateMap(e.states, true));
  const showMap = eras.length > 0;
  const hasWhere = showMap || stateLadders.length >= 2 || Boolean(facets.state || facets.city);

  const chapters: ChapterItem[] = [
    ...(row.code ? [{ id: "code", label: "The code" }] : []),
    { id: "pay", label: "What it pays" },
    ...(hasWhere ? [{ id: "where", label: "Where" }] : []),
    { id: "who", label: "Who files it" },
    ...(makeup ? [{ id: "history", label: "History" }] : []),
    { id: "the-job", label: "The job" },
    { id: "compare", label: "Against other jobs" },
    ...(h1b && h1b.n > 0 && row.code ? [{ id: "h1b", label: "H-1B" }] : []),
    { id: "notes", label: "Notes" },
  ];

  const code = codeShown(row.code);
  // The code in the first sentence: the search is "what is 15-1252".
  const lead =
    code && row.title !== UNUSABLE_TITLE
      ? `SOC ${code} is ${replacementsOf(code).length ? "BLS's 2010 code for " : ""}${name}: `
      : "";
  const capital = (s: string) => (lead ? s : `${s.charAt(0).toUpperCase()}${s.slice(1)}`);
  const answerLine =
    lead +
    (row.medianAnnualWage != null
      ? capital(`the typical wage offered for this job is ${formatDollars(row.medianAnnualWage)} a year, on PERM filings decided ${CURRENT_PERIOD} in DOL's files.`)
      : `${formatInt(row.total)} PERM ${row.total === 1 ? "filing" : "filings"} for this job decided ${CURRENT_PERIOD} in DOL's files, ${formatInt(row.certified)} of them certified.`);
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={schema} />

      <ProfileHeader
        eyebrow={`PERM occupation, #${formatInt(row.rank)} of ${formatInt(kindTotal)} by filings`}
        name={name}
        tag={lead ? `SOC ${code}` : undefined}
        answer={<SocCodeText text={answerLine} />}
        share={<AnswerShare line={lead ? answerLine : `${name}: ${answerLine}`} path={`/perm-wages/${row.slug}`} />}
        facts={facts}
        tags={tags}
        recordLead="Also on this page"
        aside={
          <div className="bg-tint p-5 sm:p-6 border-2 shadow-hard border-border">
            <p className="font-heading text-xl font-bold leading-tight">Weighing an offer for this job?</p>{" "}
            <p className="mt-1 text-base leading-relaxed text-soft">
              Where it falls among certified offers, and the four wage levels DOL sets for it by area.
            </p>{" "}
            <div className="mt-4 flex flex-col gap-2">
              {/* The tool opens on this job: it reads ?soc= the way the wage-levels link below does. */}
              <Link
                href={
                  row.code
                    ? `/tools/compare-my-offer?soc=${encodeURIComponent(socGroup(row.code) ?? "")}`
                    : "/tools/compare-my-offer"
                }
                className={buttonVariants({ size: "lg" })}
              >
                Compare my offer
              </Link>{" "}
              {row.code ? (
                <Link
                  href={`/tools/wage-levels?soc=${encodeURIComponent(socGroup(row.code) ?? "")}`}
                  className={buttonVariants({ variant: "outline", size: "lg" })}
                >
                  DOL&apos;s wage levels
                </Link>
              ) : null}
            </div>
          </div>
        }
        figures={
          <>
            {row.title === UNUSABLE_TITLE ? (
              <p className="mb-6 max-w-3xl text-base text-muted-foreground">
                DOL&apos;s job-title cell is unusable on these rows, so the code is the only name they have.
              </p>
            ) : null}{" "}
            {/* The doubt goes ABOVE the figures. */}
            <ReliabilityBand
              reliability={reliability}
              baselineDenialPct={baselineDenialPct}
              subject="occupation"
              unit="filings"
              className="mb-6"
            />{" "}
            {/* Three figures: what it pays, how many, how they were decided. The certified and denied counts are
                the approval figure's note; its median days is drawn in "What it pays", among every occupation's. */}
            <section aria-label="Its record in three figures">
        <EntityStatCards
          cards={[
            {
              k: "Typical wage, every filing",
              v: row.medianAnnualWage == null ? "—" : formatDollars(row.medianAnnualWage),
              sub: ladder?.p50 != null ? `certified PERM overall ${formatDollars(ladder.p50)}` : "",
            },
            volumeCard("Filings", row, kindTotal),
            approvalCard(reliability, baselineDenialPct, row),
          ]}
        />
            </section>{" "}
            {/* How long its cases take: the PERM wait and the wage request's over the last 12 months, against
                everyone's, right under the three figures. */}
            <EntityWaits waits={waits} kind="job" className="mt-6" />
          </>
        }
      />

      <ChapterNav items={chapters} className="mt-10" />
      <OpenOnHash />

      {row.code && code ? (
        <CodeIntro code={row.code} shown={code} name={row.title === UNUSABLE_TITLE ? null : name} url={`${SITE_URL}${BASE}/${row.slug}`} />
      ) : null}

      <Chapter
        id="pay"
        title="What it pays"
        dek="Where its typical offer sits among every occupation, then what its certified offers paid year by year."
      >
      <FieldPositionPlate
        singular="occupation"
        plural="occupations"
        dist={dist}
        standing={standing}
        medianDays={row.medianDays}
        lead="Each bar counts occupations at that value. PERM runs two labor markets through one process, which is why the wage axis shows two humps."
        outOfCohortNote={`This occupation has ${formatInt(reliability.decided)} decided cases, so its wage and its typical days are marked but left unranked.`}
        first={
          <FieldPosition
            population={dist.wages}
            value={row.medianAnnualWage}
            subjectInPopulation={wageInCohort}
            valueLabel={
              row.medianAnnualWage == null ? "—" : formatDollars(row.medianAnnualWage)
            }
            measure="Typical offered wage"
            betterWhen="higher"
            aheadVerb="above"
            format={(n) => `$${Math.round(n / 1000)}k`}
            note={`typical figure over ${formatInt(row.total)} filings, too few decided to rank`}
          />
        }
      />

      {/* The wage percentiles. A single median is the figure that brings
          people to this page and it is also the one that misleads them: it
          says nothing about how wide the range is, and an offer can sit two
          rungs below it while still clearing the prevailing wage. */}
      {ladderYears.length >= 2 ? (
        <FigurePlate
          title="What it paid, year by year"
          subject={`${displayTitle(row)}, certified offers`}
          caption="The four figures under the chart say which part of the pay moved: the middle can hold still while the top climbs."
          source="DOL PERM disclosure files, certified cases only"
          className="mt-10"
        >
          <PayYearViews
            label={`${displayTitle(row)} middle wage by year`}
            years={ladderYears}
          />
        </FigurePlate>
      ) : null}

      </Chapter>

      {hasWhere ? (
        <Chapter
          id="where"
          title="Where it's filed"
          dek={`The worksite state on its filings ${CURRENT_PERIOD}, and what it pays in each state that files enough of it to say.`}
        >
          <JobStates
            eras={eras}
            pay={stateLadders}
            places={
              facets.state || facets.city ? (
                <PlaceMix
                  states={facets.state ?? []}
                  cities={facets.city ?? []}
                  total={row.total}
                  period={CURRENT_PERIOD}
                  title="The busiest states and cities"
                  mapHref={showMap ? "#where" : undefined}
                />
              ) : null
            }
          />
        </Chapter>
      ) : null}

      {/* Who is on the other side of these wages. The ladders above answer
          what the job pays; a reader weighing an offer also wants to know
          who files it and where the work is. */}
      <Chapter
        id="who"
        title="Who files it"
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
      <FilingsSearch
        what={`the filings for ${displayTitle(row)}`}
        fixed={{ occupation: row.slug }}
        ask="q"
        employers={facets.employer ?? []}
        states={facets.state ?? []}
        className="mt-6 border-2 border-border bg-card p-5 shadow-hard-sm sm:p-6"
      />{" "}
      <ChapterFold summary="Sponsors, law firms, recruitment and workers" anchored>
      {facets.employer || facets.attorney ? (
        <section className="mt-6">
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
            {facets.employer ? (
              <PartyMix
                rows={facets.employer}
                total={row.total}
                period={CURRENT_PERIOD}
                title="Sponsors filing it"
                note="The employers with the most applications under this code."
                hrefBase="/perm-employers"
                search={{ fixed: { occupation: row.slug }, by: "q", rowFirst: true }}
              />
            ) : null}
            {facets.attorney ? (
              <PartyMix
                rows={facets.attorney}
                total={row.total}
                period={CURRENT_PERIOD}
                title="Firms filing it"
                note="The law firms named on the most applications under this code."
                hrefBase="/perm-attorneys"
                search={{ fixed: { occupation: row.slug }, by: "firm", rowFirst: true }}
              />
            ) : null}
            {/* The places moved to "Where it's filed"; this sits beside the firms, or takes the row alone. */}
            <PwdToPerm links={pwdLinks} who={displayTitle(row)} className="border-2 border-border bg-card p-5 shadow-hard-sm sm:p-6" />
          </div>
        </section>
      ) : (
        <PwdToPerm links={pwdLinks} who={displayTitle(row)} className="mt-8 max-w-2xl border-2 border-border bg-card p-5 shadow-hard-sm sm:p-6" />
      )}{" "}
      {socGroup(row.code) ? (
        <ul className="mt-6 space-y-2 text-base">
          <li>
            <IntentLink href={finderHref({ ...DEFAULT_FILTERS, job: row.slug })} className="link inline-flex min-h-11 items-center">
              Every sponsor that files it, by state, approval rate, offered wage and time to a decision
            </IntentLink>{" "}
          </li>{" "}
          <li>
            <IntentLink href={caseSearchHref({ occupation: row.slug })} className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"Every filing for it, PERM, wage requests and H-1B, case by case"}</KeepWhole>
            </IntentLink>{" "}
          </li>
        </ul>
      ) : null}

      <RecruitmentMix
        papers={facets.newspaper}
        steps={facets.recruit_step}
        lead={facets.recruit_lead}
        className="mt-6"
      />{" "}
      <WorkerMix
        facets={workers}
        recent={visas ? { facets, years: fiscalSpan(visas.recent), cases: workerCases({ soc: socGroup(row.code) }, visas.recent) } : null}
        subject="occupation"
      />
      </ChapterFold>
      </Chapter>

      {makeup ? (
        <Chapter id="history" title="History">
          <ChapterFold summary="Its filings year by year" anchored className="mt-0">
            <HistoryMakeup makeup={makeup} subject="occupation" className="mt-0" />
          </ChapterFold>
        </Chapter>
      ) : null}

      <Chapter id="the-job" title="The job itself" dek="What O*NET says the work is, what the market pays it by BLS's survey, its outlook, and DOL's wage levels year by year.">
      <ChapterFold summary="What the job is, with its pay survey and outlook" anchored>
      <CodeTitles code={row.code} className="mt-6" />{" "}
      <OccupationReference
        code={row.code}
        name={name}
        permMedian={row.medianAnnualWage}
        cities={facets.city ?? []}
      />
      </ChapterFold>
      </Chapter>

      <Chapter id="compare" title="Against other jobs" foldOnPhone>
      <RankLadder
        rank={row.rank}
        kindTotal={kindTotal}
        above={near.above}
        below={near.below}
        hrefBase={BASE}
        unit="filings"
        className="mt-10"
      />

      <PeerList
        heading={
          peersAreGroup ? `Other ${group.toLowerCase()} roles` : "Occupations at this volume"
        }
        note={
          peersAreGroup ? (
            <>
              Occupations sharing this one&apos;s SOC major group, which is
              carried in the first two digits of the code. Wages inside a group
              still swing hard, because the group holds every seniority level
              and every metro.
            </>
          ) : (
            <>
              The occupations ranked either side of this one by filing volume.{" "}
              {group
                ? `Nothing else in the ${group.toLowerCase()} major group filed a PERM case in this window.`
                : "This row has no readable SOC code, so it can’t be grouped with its own line of work."}
            </>
          )
        }
        items={peers}
        hrefBase={BASE}
        unit="filings"
        className="mt-12"
      />
      </Chapter>

      {h1b && h1b.n > 0 && row.code ? (
        <Chapter id="h1b" title="The same job on H-1B">
        <section className="mt-6 bg-tint p-6 sm:p-8 border-2 shadow-hard border-border">
          <p className="max-w-3xl text-base leading-relaxed text-soft">
            <span className="font-heading text-2xl font-bold tabular-nums">{formatInt(h1b.n)}</span><KeepWhole>{" certified H-1B labor condition applications with a usable wage for this occupation since FY2020"}</KeepWhole>
            {h1b.p50 != null ? `, typically offering ${formatDollars(h1b.p50)} a year` : ""}
            {h1b.p25 != null && h1b.p75 != null
              ? `; half ran between ${formatDollars(h1b.p25)} and ${formatDollars(h1b.p75)}`
              : ""}
            .{" "}
            <Link
              href={`/lca-wages?soc=${encodeURIComponent(socGroup(row.code) ?? "")}`}
              className="link"
            >
              By state and year in the salary explorer
            </Link>
            .
          </p>
        </section>
        <JobEmployerWages soc={socGroup(row.code) ?? ""} job={displayTitle(row)} className="mt-6" />
        </Chapter>
      ) : null}

      <Chapter id="notes" title="Notes on these numbers">
      {/* ONE LINE AND A LINK, THE READING FOLDED. */}
      <section className="mt-6 bg-tint p-6 sm:p-8 border-2 shadow-hard-sm border-border">
        <h3 className="font-heading text-xl font-bold">Reading the wage</h3>{" "}
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-soft">
          This wage is a floor set by the process, with every level and metro mixed. It isn&apos;t a salary survey.
          {row.code ? (
            <>
              {" "}
              <Link
                href={`/tools/wage-levels?soc=${encodeURIComponent(socGroup(row.code) ?? "")}`}
                className="link"
              >
                DOL&apos;s four wage levels for this job
              </Link>
              , by area.
            </>
          ) : null}
        </p>{" "}
        <FinePrint summary="What the typical wage is" className="mt-2">
          <p>
            The typical wage (half offered more) employers committed to in federal filings for this
            occupation. It mixes every experience level and every metro, and
            it&apos;s a floor: the employer must offer at least the prevailing
            wage DOL determines for the occupation, level and county.
            {ladder?.p25 != null && ladder.p75 != null
              ? ` Across all PERM filings, half of offered wages run between ${formatDollars(ladder.p25)} and ${formatDollars(ladder.p75)}, so a figure inside that band is unremarkable whichever occupation it belongs to.`
              : ""}{" "}
            The levels page reads DOL&apos;s OFLC wage search live.
          </p>
        </FinePrint>
      </section>

      <LimitsPanel
        className="mt-8"
        items={[
          {
            head: "The code is the identity",
            body: (
              <>
                This one is {row.code ? `SOC ${row.code}` : "an occupation DOL left untitled"}.
                Two SOC codes can carry the same job title, so a title that
                looks duplicated on the ranking is two different occupations.
                Match on the code when you&apos;re checking a specific filing.
              </>
            ),
          },
          {
            head: "A typical wage isn’t an offer",
            body: (
              <>
                It&apos;s the middle of all {formatInt(row.total)} wages committed to
                for this occupation across the country, entry level and
                principal alike. The same
                role&apos;s typical wages swing hard by worksite, which the{" "}
                <IntentLink
                  href="/perm-by-state"
                  className="link"
                >
                  state map
                </IntentLink>{" "}
                shows directly.
              </>
            ),
          },
          {
            head: "The occupation doesn’t decide approval",
            body: (
              <>
                The denial rate moves with what happened in the filing. Job titles
                don&apos;t drive it, so nothing here is a property of{" "}
                {displayTitle(row)}. The measured factors are on the{" "}
                <IntentLink
                  href="/perm-denial-risk"
                  className="link"
                >
                  denial risk page
                </IntentLink>
                , published as separate rates.
              </>
            ),
          },
          {
            head: "Nothing here is pending",
            body: (
              <>
                All {formatInt(row.total)} counted here carry a decision date, because
                every case in DOL&apos;s disclosure files does, so a case still
                waiting is in none of them.{topEmp ? ` The largest filer of this
                occupation is ${topEmp.label}.` : ""}
                {topState && !topEmp ? ` Most sit in ${topState.label}.` : ""} Where
                the queue stands today is on the{" "}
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
          ...(waitsNote ? [waitsNote] : []),
        ]}
      />

      <DisclosureNote
        sourceFiles={stats?.sourceFiles ?? []}
        uniqueCases={stats?.uniqueCases ?? null}
        className="mt-8"
      />

      <section className="mt-10 grid [&>*]:min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <div >
          <h3 className="font-heading text-lg font-bold">Weighing an offer?</h3>{" "}
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            Compare it against this typical wage, then check the{" "}
            <Link
              href="/perm-by-state"
              className="link"
            >
              state map
            </Link>
            , where the same occupation&apos;s typical wages swing hard by worksite.
          </p>
        </div>
        <div >
          <h3 className="font-heading text-lg font-bold">Setting one?</h3>{" "}
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            All {kindTotal > 0 ? formatInt(kindTotal) : ""} occupations sort together
            on the{" "}
            <Link
              href={BASE}
              className="link"
            >
              wages page
            </Link>
            , and{" "}
            <Link
              href="/perm-denial-risk"
              className="link"
            >
              denial rates
            </Link>{" "}
            show how outcome moves with the offered wage.
          </p>
        </div>
      </section>
      </Chapter>
      <UnpublishedFilingsNote subject="occupation" />{" "}
      <DataProvenance datasets={["perm-cases", "entities", "onet", "bls-oews", "bls-projections", "oflc-wage-levels"]} />
    </div>
  );
}
