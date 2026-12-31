/**
 * One law firm's PERM record.
 *
 * The same treatment as the employer pages, for the practitioners in the
 * audience. An attorney gets a public benchmark of their
 * own practice against the field; a beneficiary gets to see whether the firm
 * on their case has done this before.
 *
 * Two things are different here and both come from the data. Firms carry a
 * state, so the peer set can be the practices filing at a similar rate FROM
 * THE SAME STATE, which is the comparison an attorney actually wants. And the
 * approval rate separates firms less than it looks: over the 896 firms with
 * enough decided cases to carry a rate, the median is 99.1% and 359 of them
 * have a spotless file, so a percentile on that axis is mostly a count of
 * ties. `FieldPosition` reports ties separately for exactly that reason.
 */

import type { Metadata } from "next";
import { CaseNextStep } from "@/components/tools/CaseNextStep";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { BIGGEST_CLIENT_MIN_CASES, hasOwnPage, MIN_DECIDED_FOR_RATE, ENTITY_BASE, entityHref } from "@/lib/entityPayload";
import { neutralPageEntry, scrubWithheldText } from "@/lib/privacy/withheld";
import { firmAnswers } from "@/lib/firmAnswers";
import { getFAQPageSchema } from "@/lib/structuredData";
import { EntityAnswers } from "@/components/entities/EmployerAnswers";
import { notFound, permanentRedirect } from "next/navigation";
import { firstThatFits, seeCandidates } from "@/lib/describe";
import { formatApprovalRate, formatDollars, formatInt, formatShareOf } from "@/lib/format";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import {
  DisclosureNote,
  LimitsPanel,
  RankLadder,
  ReliabilityBand,
  entityTitle,
  rateReliability,
} from "@/components/tools/EntityContext";
import { PeerList } from "@/components/tools/PeerList";
import {
  EntityStatCards,
  FieldPositionPlate,
  UnpublishedFilingsNote,
  approvalCard,
  entityStanding,
  medianDaysCard,
  volumeCard,
  EntityWaits,
  OutcomeBar,
  waitCard,
  waitNote,
  wageIsTheJobLimit,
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
import { DataProvenance } from "@/components/data/DataProvenance";
import { FirmPrograms } from "@/components/entities/FirmPrograms";
import { getFirmPrograms } from "@/lib/db/firmPrograms";
import { api } from "@convex/_generated/api";
import { queryStatic } from "@/lib/convexStatic";
import { FirmProfileBlock } from "@/components/entities/FirmProfileBlock";
import { FirmClaimPanel } from "@/components/entities/FirmClaimPanel";
import { DebarmentNotice } from "@/components/entities/DebarmentNotice";
import { ProfileHeader, type ProfileFact, type ProfileTag } from "@/components/entities/ProfileHeader";
import { Chapter } from "@/components/entities/Chapter";
import { ChapterNav, type ChapterItem } from "@/components/entities/Chapters";
import { debarmentsForSlug, phase } from "@/lib/db/debarments";
import { NameSpellings } from "@/components/entities/NameSpellings";
import { SizeBandNote } from "@/components/entities/SizeBandNote";
import { OccupationMix, PartyMix, RecruitmentMix, StateMix } from "@/components/entities/FilingMakeup";
import { HistoryMakeup } from "@/components/entities/HistoryMakeup";
import { historyYears } from "@/lib/entityMakeup";
import { historyMakeup } from "@/lib/db/employerHistory";
import { CURRENT_PERIOD, CURRENT_SINCE } from "@/lib/permEras";
import { FilingsSearch } from "@/components/entities/FilingsSearch";
import { EntityStateMap } from "@/components/entities/EntityStateMap";
import {
  absorbedCount,
  entityFacets,
  nameVariants,
  resolveEntity,
  sizeBand,
  stateFacetCoverage,
  type FacetRow,
  type StateFacetCoverage,
} from "@/lib/db/entityDetail";
import { canDrawStateMap, mapStates, type MapEra } from "@/lib/stateMap";
import { getFirmRanksSummary } from "@/lib/db/firmRanks";
import { rankedStates } from "@/lib/firmRanks";
import { stateSlug } from "@/lib/h1bRanks";
import { comparables, fieldDistribution } from "@/lib/db/entities";
import { caseSearchHref } from "@/lib/caseSearchPlan";
import { getPwdLinks } from "@/lib/db/pwdLinks";
import { PwdToPerm } from "@/components/entities/PwdToPerm";
import { softFail } from "@/lib/softRead";
import { KeepWhole } from "@/components/ui/keep-whole";
import { easternDay } from "@convex/lib/time";
import { FIRM_FOLLOW_PROMISE } from "@convex/lib/firmFollow";
import { EmployerFollowForm } from "@/components/employers/EmployerFollowForm";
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

const KIND = "attorney" as const;
const BASE = ENTITY_BASE.attorney;

interface Subject {
  slug: string;
  name: string;
  rank: number;
  total: number;
  certified: number;
  denied: number;
  medianDays: number | null;
  medianAnnualWage: number | null;
  state: string | null;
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
async function loadSubject(
  slug: string,
): Promise<{ subject: Subject; canonicalSlug: string } | null> {
  const found = await resolveEntity(KIND, slug);
  if (!found) {
    // "&" spelled "and" in a firm's name ("berry-appleman-and-leiden-llp") where its page drops it: that page, 308.
    const bare = slug.replace(/-and-/g, "-");
    const other = bare !== slug ? await resolveEntity(KIND, bare) : null;
    if (other) permanentRedirect(`${BASE}/${other.canonicalSlug}`);
    return null;
  }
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
    // DOL's cell is unusable on 16 of 3,208 firms, and "" is not a state.
    state: row.state ? row.state : null,
  } };
}

function stateName(code: string | null): string | null {
  if (!code) return null;
  return US_STATE_NAMES[code] ?? code;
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
  if (!found) notFound();
  // A retired spelling has already redirected in loadSubject, so the slug
  // here is the surviving one and the canonical names it.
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
  const { title, absolute } = entityTitle(row.name, [
    `PERM Cases: ${formatInt(row.total)} Filed`,
    "PERM Cases",
  ]);
  // The rate is left out whenever the page itself is withholding it. A snippet
  // reading "100.0% approved" over three cases makes, in the one place nobody
  // can see the warning beside it, exactly the claim the page refuses to make.
  const ratePart =
    reliability.ratePct != null ? `, ${formatApprovalRate(reliability.ratePct / 100)} approved` : "";
  // The source clause is dropped when the name has already used the space, so
  // a long firm name cannot push the description past what the SERP shows.
  //
  // The richest that fits 155 (lib/describe). No wage: the page itself says a
  // firm's median offered wage measures its clients' job mix, not the firm.
  const head = `${row.name}: ${formatInt(row.total)} PERM case${row.total === 1 ? "" : "s"}${ratePart}, ranked ${formatInt(row.rank)} by volume`;
  // Who it files for, the jobs and the places come from the nightly facets,
  // which start at 3 filings (FACET_FLOOR in scripts/build_entity_detail.py).
  const sees = [
    ...(row.total >= 3 ? ["who it files for", "the jobs", "where the work is"] : []),
    "how its cases ended",
    "how it compares with other firms",
  ];
  const description = firstThatFits([
    ...seeCandidates(`${head}.`, sees, [", from DOL's own records", ", from DOL's records", ""]),
    `${head}, from DOL's own disclosure files.`,
    `${head}.`,
  ]);
  // A firm's filed name can run past what Google shows on its own, so
  // `entityTitle` drops the brand suffix, then the qualifier, rather than
  // crowding out the name. It measures the RENDERED length.
  return entityMetadata({
    title,
    absolute,
    description,
    path: `${BASE}/${found.canonicalSlug}`,
    noindex: !hasOwnPage(row),
  });
}

export default async function AttorneyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const found = await loadSubject(slug);
  if (!found) notFound();
  const row = found.subject;
  // Every read below keys on the SURVIVING slug, not the URL: a retired
  // spelling has no rows of its own in the facet or pending tables.
  const canonicalSlug = found.canonicalSlug;
  // A firm withheld at its own request (src/lib/privacy/withheld.ts) is shown
  // here under its label: every figure stays, and the blocks that are its name
  // (spellings, its own profile, the claim form) don't render.
  const neutral = neutralPageEntry(KIND, canonicalSlug) !== null;
  // Below the page threshold the page still RENDERS - an attorney searched a
  // two-case firm she knows, found it, and a result that 404s on click is
  // worse than absence. The doorway-page defense moved to metadata: sub-floor
  // pages are noindex (set in generateMetadata) and the sitemap omits them,
  // so crawlers are told exactly what these are while people get the page.

  // `fieldDistribution` takes the same arguments on every firm page and
  // memoises on them, so all 3,736 share one cohort read. The peer window is
  // wide because the state filter thins it hard: California holds 604 firms
  // and Wyoming a handful.
  const [stats, dist, near, facets, variants, absorbed, freshness, debarments, programs, firmProfile, pwdLinks, makeup, coverage, rankSummary, ownTimes, timesDoc, followOpen, band] = await Promise.all([
    getDisclosureSummary(),
    fieldDistribution(KIND, MIN_DECIDED_FOR_RATE),
    comparables({
      kind: KIND,
      rank: row.rank,
      span: row.state ? 400 : 60,
      limit: 6,
      ...(row.state ? { state: row.state } : {}),
    }),
    entityFacets(KIND, canonicalSlug),
    nameVariants(KIND, canonicalSlug),
    absorbedCount(KIND, canonicalSlug),
    // An 11-row table, React-cached, on a page that regenerates daily. It is
    // here only so the Dataset can state WHEN its figures were last true.
    getFreshness(),
    // No catch: see debarmentsForSlug.
    debarmentsForSlug(canonicalSlug),
    // Its H-1B LCAs and wage requests, by every printed spelling the nightly
    // firm map assigns this page. A failed read throws, so the page keeps its
    // last good render instead of saving "no filings" for its whole window.
    getFirmPrograms(canonicalSlug),
    // What a firm that claimed this page says about itself (convex/firmClaims.ts),
    // read on the page's own window; a profile change refreshes the page through
    // /api/revalidate-firm. A failed read shows no block rather than an error.
    neutral
      ? Promise.resolve(null)
      : queryStatic(api.firmClaims.publishedProfile, { slug: canonicalSlug }, revalidate).catch(softFail("perm-attorneys/[slug]/page.queryStatic", null)),
    // Wage determination to PERM filing, from the two files joined (perm_pwd_stats).
    getPwdLinks("attorney", canonicalSlug),
    // Who it filed for in FY2008 to FY2023, the jobs and the states, with their own total (perm_history_entity_facets,
    // one PK read). No catch: a failed read keeps the last good page rather than saving one with no history.
    historyMakeup("attorney", canonicalSlug),
    // Whether the state facets hold every state yet (the builders' markers). A failure only drops the map.
    stateFacetCoverage().catch(softFail("perm-attorneys/[slug]/page.stateFacetCoverage", NO_COVERAGE)),
    // Which states have a law-firm ranking, for the map's links. A failure only drops the links.
    getFirmRanksSummary().catch(softFail("perm-attorneys/[slug]/page.getFirmRanksSummary", null)),
    // Its PERM and wage request waits over the last 12 months, beside everyone's (built nightly, two key reads). A
    // failure only drops them: the figure row then shows the all-years median as before.
    getEntityTimes(KIND, canonicalSlug).catch(softFail("perm-attorneys/[slug]/page.getEntityTimes", null)),
    getTimesDoc().catch(softFail("perm-attorneys/[slug]/page.getTimesDoc", null)),
    // Whether a firm can be followed by email yet. A failed read hides the form, never the page.
    neutral ? false : queryStatic(api.employerAlerts.firmOpen, {}, revalidate).catch(softFail("perm-attorneys/[slug]/page.firmOpen", false)),
    sizeBand(KIND, row.rank),
  ]);
  const waits = waitLines(KIND, ownTimes, timesDoc);
  const waitsNote = waitNote(waits);

  const baselineDenialPct = stats?.risk?.baseline.denialRate ?? FALLBACK_BASELINE_DENIAL_PCT;
  const kindTotal = dist.kindTotal;

  const schema = entityJsonLd({
    path: `${BASE}/${slug}`,
    name: row.name,
    dataset: {
      name: `${row.name} PERM labor certification cases`,
      description: `PERM case record for ${row.name} from DOL disclosure data.`,
      variableMeasured: ["cases", "certified", "denied", "median days to decision"],
    },
    freshness,
  });

  const standing = entityStanding(row, dist, baselineDenialPct);
  const { reliability, thinMedian } = standing;
  // How long: the PERM wait over the last 12 months against everyone's, or the all-years median until it's built.
  const daysCard = waits.perm ? waitCard("perm", waits.perm, "firm") : medianDaysCard(row.medianDays, standing);
  // THE LIMITS PANEL CARRIES THIS FIRM'S OWN FIGURES, NOT A TEMPLATE.
  // A template caveat makes hundreds of words of every attorney page
  // byte-identical to every other one, and Google's crawl-budget guidance
  // names duplicate content as the lever for entity URLs left at "Discovered
  // - currently not indexed". Each caveat below leads
  // with the subject's own number, which removes no disclosure and makes the
  // caveat more useful: "their rate is 99.2%, and the median is above 99" tells
  // a reader something the generic sentence never did.
  const topOcc = facets.occupation?.[0];
  const where = stateName(row.state);
  const peers = near.peers;
  // The query falls back to volume peers when a state matched nothing, so the
  // heading has to read what came BACK rather than what was asked for. Calling
  // six firms from anywhere "other Wyoming firms" is a caption that lies.
  const peersAreLocal = near.matched === "facet" && where != null;

  const today = easternDay();
  // Shares of its cases since FY2024, the facets' own years; the older ones are under History.
  const share = (n: number) => `${formatShareOf(n, Math.max(row.total, 1))} of its cases ${CURRENT_PERIOD}`;
  // The top of the client list is only "the biggest client" with enough cases behind it.
  const topClient = facets.employer?.[0];
  const facts: ProfileFact[] = ([
    topClient && topClient.n >= BIGGEST_CLIENT_MIN_CASES
      ? { label: "Biggest client", value: topClient.label, href: topClient.key ? entityHref("employer", topClient.key) : undefined, note: share(topClient.n) }
      : null,
    topOcc ? { label: "Main job", value: topOcc.label, href: topOcc.key ? entityHref("occupation", topOcc.key) : undefined, note: share(topOcc.n) } : null,
    where ? { label: "Filed from", value: where, note: "the address on its filings" } : null,
  ] as (ProfileFact | null)[]).filter((f): f is ProfileFact => f !== null);

  const tags: ProfileTag[] = [];
  if (debarments.some((d) => phase(d, today) !== "ended")) tags.push({ text: "Debarred", href: "#debarment", tone: "bad" });
  if (programs?.lca) tags.push({ text: `${formatInt(programs.lca.filings)} H-1B LCAs`, href: "#programs", tone: "ink" });
  if (programs?.pwd) tags.push({ text: `${formatInt(programs.pwd.filings)} wage requests`, href: "#programs", tone: "ink" });
  if (firmProfile) tags.push({ text: "In the firm's own words", href: "#firm", tone: "ink" });

  // The questions people type about a firm (src/lib/firmAnswers.ts), from the figures above; a withheld name never
  // reaches the text, the FAQPage node or the comparable firms' list.
  const answers = firmAnswers({
    name: row.name,
    total: row.total,
    rank: row.rank,
    firms: kindTotal,
    certified: row.certified,
    denied: row.denied,
    ratePct: reliability.ratePct,
    medianDays: row.medianDays,
    thinMedian: Boolean(thinMedian),
    topClient: topClient ? { label: topClient.label, n: topClient.n } : null,
    peers,
    peersArea: peersAreLocal ? where : null,
  }).map((a) => ({ ...a, question: scrubWithheldText(a.question), answer: scrubWithheldText(a.answer) }));
  const faqSchema = answers.length ? getFAQPageSchema(answers.map((a) => ({ q: a.question, a: a.answer }))) : null;

  const hasPractice = Boolean(facets.employer || facets.occupation || facets.state || facets.newspaper || facets.recruit_lead);
  // Where its clients' jobs are: the state map once the nightly build says the facet holds every state, each era
  // with two or more states, and the firm's own filing address outlined. A state leads to that state's law-firm
  // ranking, where it has one: the case search can't narrow a firm by state.
  const ranked = new Set(rankSummary ? rankedStates(rankSummary) : []);
  const firmEra = (id: string, label: string, choice: string, total: number, rows: FacetRow[]): MapEra => ({
    id,
    label,
    choice,
    total,
    states: mapStates(rows).map((s) => ({
      ...s,
      ...(ranked.has(s.state)
        ? { href: `/law-firm-rankings/${stateSlug(s.state)}`, linkText: `The law firms ranked in ${stateName(s.state) ?? s.state}` }
        : {}),
    })),
  });
  const eras = [
    coverage.current ? firmEra("current", CURRENT_PERIOD, CURRENT_SINCE, row.total, facets.state ?? []) : null,
    coverage.history && makeup
      ? firmEra("history", `in ${historyYears(makeup)}`, historyYears(makeup), makeup.total, makeup.facets.state ?? [])
      : null,
  ].filter((e): e is MapEra => e !== null && canDrawStateMap(e.states, true));
  const showMap = eras.length > 0;
  const hasWhere = showMap || Boolean(facets.state);
  const office = row.state && /^[A-Z]{2}$/.test(row.state) ? { state: row.state, label: "Where it files from" } : null;
  const hasPrograms = Boolean(programs && (programs.lca || programs.pwd || programs.seasonal));
  const chapters: ChapterItem[] = [
    ...(hasPractice ? [{ id: "practice", label: "The practice" }] : []),
    ...(hasWhere ? [{ id: "where", label: "Where" }] : []),
    ...(hasPrograms ? [{ id: "programs", label: "Every program" }] : []),
    ...(makeup ? [{ id: "history", label: "History" }] : []),
    { id: "compare", label: "Against others" },
    ...(neutral ? [] : [{ id: "firm", label: firmProfile ? "From the firm" : "For the firm" }]),
    { id: "notes", label: "Notes" },
  ];

  const answerLine = `${formatInt(row.total)} PERM ${row.total === 1 ? "case" : "cases"} decided ${CURRENT_PERIOD} in DOL's files, ${formatInt(row.certified)} of them certified.`;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={schema} />
      {faqSchema ? <JsonLdScript schema={faqSchema} /> : null}

      {/* Many who land here are a client of this firm waiting on their own
          case. DOL names the firm only once a case is published, so a pending
          case is found by its employer rather than by the firm: the case box
          sits beside the name. */}
      <ProfileHeader
        eyebrow={`PERM law firm, #${formatInt(row.rank)} of ${formatInt(kindTotal)} by cases`}
        name={row.name}
        answer={answerLine}
        picture={<OutcomeBar total={row.total} certified={row.certified} denied={row.denied} />}
        share={<AnswerShare line={`${row.name}: ${answerLine}`} path={`/perm-attorneys/${row.slug}`} />}
        facts={facts}
        tags={tags}
        recordLead="Also on this page"
        aside={
          <CaseNextStep
            question={`Is ${row.name} handling your case?`}
            searchHref={caseSearchHref({ firm: row.slug })}
            searchLabel="Find it among this firm's filings"
            source="firm-page"
          />
        }
        figures={
          <>
            {/* The doubt goes ABOVE the figures, so a number computed from thin
                input cannot read as more authoritative than the doubt about it. */}
            <DebarmentNotice rows={debarments} pageName={row.name} today={today} className="mb-6" />{" "}
            <ReliabilityBand
              reliability={reliability}
              baselineDenialPct={baselineDenialPct}
              subject="firm"
              unit="cases"
              className="mb-6"
            />{" "}
            {/* Three figures: how many, how they were decided, how long (the PERM wait over the last 12 months
                against everyone's; the all-years median until the nightly build has it). How the cases ended is
                drawn under the answer, and the median wage leads "The practice". */}
            <section aria-label="Its record in three figures">
              <EntityStatCards
                cards={[
                  volumeCard("Cases", row, kindTotal),
                  approvalCard(reliability, baselineDenialPct),
                  daysCard,
                ]}
              />
            </section>
          </>
        }
      />

      <EntityAnswers name={row.name} answers={answers} headingId="firm-answers-h" className="mt-8" />{" "}

      <ChapterNav items={chapters} className="mt-10" />

      {/* The client list is the part a firm page has and an employer page
          does not. "Who do they file for" is the question an attorney
          benchmarking a competitor and a beneficiary checking their own firm
          both arrive with, and it is a fact rather than an opinion. */}
      {hasPractice ? (
        <Chapter
          id="practice"
          title="The practice"
          dek={
            <>
              From its {formatInt(row.total)} {row.total === 1 ? "case" : "cases"} decided {CURRENT_PERIOD}.
              {makeup ? (
                <>
                  {" "}
                  Its {historyYears(makeup)} cases are under{" "}
                  <a href="#history" className="link">
                    History
                  </a>
                  .
                </>
              ) : null}
            </>
          }
        >
          {row.medianAnnualWage != null ? (
            <p className="mb-6 max-w-3xl text-base leading-relaxed">
              <span className="font-heading text-2xl font-bold tabular-nums">{formatDollars(row.medianAnnualWage)}</span>{" "}
              a year or more on half the applications it filed {CURRENT_PERIOD}.
            </p>
          ) : null}{" "}
          <FilingsSearch
            what={`the filings of ${row.name}`}
            fixed={{ firm: row.slug }}
            ask="q"
            jobs={facets.occupation ?? []}
            states={facets.state ?? []}
            className="mb-6 border-2 border-border bg-card p-5 shadow-hard-sm sm:p-6"
          />{" "}
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-2">
            {facets.employer ? (
              <PartyMix
                rows={facets.employer}
                total={row.total}
                period={CURRENT_PERIOD}
                title="Who they file for"
                note="The employers named on the most applications from this firm."
                hrefBase="/perm-employers"
                search={{ fixed: { firm: row.slug }, by: "q" }}
              />
            ) : null}
            {facets.occupation ? (
              <OccupationMix
                rows={facets.occupation}
                total={row.total}
                period={CURRENT_PERIOD}
                search={{ fixed: { firm: row.slug }, by: "occupation" }}
              />
            ) : null}
          </div>{" "}
          <RecruitmentMix
            papers={facets.newspaper}
            steps={facets.recruit_step}
            lead={facets.recruit_lead}
            foldOnPhone
            className="mt-4"
          />{" "}
          {/* Its PERM wait is one of the three figures at the top: only the wage request's is new here. */}
          <EntityWaits waits={{ perm: null, pwd: waits.pwd }} kind="firm" className="mt-8" />{" "}
          <PwdToPerm links={pwdLinks} who={row.name} className="mt-8 max-w-2xl border-2 border-border bg-card p-5 shadow-hard-sm sm:p-6" />
        </Chapter>
      ) : null}

      {hasWhere ? (
        <Chapter
          id="where"
          title="Where the jobs are"
          foldOnPhone
          foldOnWide
          foldLine={facets.state?.[0]?.key ? `${stateName(facets.state[0].key) ?? facets.state[0].label} has the most: ${formatInt(facets.state[0].n)} cases.` : "The worksite states on its applications."}
          dek={`The worksite state on the applications it filed ${CURRENT_PERIOD}: where its clients' jobs are, which isn't where the firm is.`}
        >
          {/* The map is the picture; the busiest states sit beside it on a wide screen and under it on a phone. */}
          <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start lg:[&>*:only-child]:col-span-2">
            {showMap ? <EntityStateMap eras={eras} label="Cases by worksite state" noun="cases" office={office} /> : null}
            {facets.state ? (
              <StateMix
                rows={facets.state}
                total={row.total}
                period={CURRENT_PERIOD}
                title="The busiest states"
                mapHref={showMap ? "#where" : undefined}
              />
            ) : null}
          </div>
        </Chapter>
      ) : null}

      {hasPrograms ? (
        <Chapter
          id="programs"
          title="Every program"
          foldOnPhone
          foldOnWide
          foldLine={programs?.lca ? `${formatInt(programs.lca.filings)} H-1B labor condition applications in DOL's files.` : "Its other filings with DOL, program by program."}
        >
          <FirmPrograms name={row.name} data={programs} className="mt-0" />
        </Chapter>
      ) : null}

      {makeup ? (
        <Chapter id="history" title="History" foldOnPhone foldOnWide foldLine={`${formatInt(makeup.total)} cases DOL decided in ${historyYears(makeup)}.`}>
          <HistoryMakeup makeup={makeup} subject="firm" className="mt-0" />
        </Chapter>
      ) : null}

      <Chapter
        id="compare"
        foldOnPhone
        foldOnWide
        foldLine={`Ranked ${formatInt(row.rank)} of ${formatInt(kindTotal)} firms by cases.`}
        title="Against other firms"
        dek={
          <>
            Among {formatInt(kindTotal)} firms.{" "}
            <IntentLink href={BASE} className="link">
              The full ranking
            </IntentLink>
          </>
        }
      >
        <FieldPositionPlate
          singular="firm"
          plural="firms"
          dist={dist}
          standing={standing}
          medianDays={row.medianDays}
          lead={
            <>
              Each bar counts firms at that value. Firms with fewer than{" "}
              {dist.minDecided} decided cases are left out of the population,
              because a median over a handful of cases lands wherever the handful
              landed.
            </>
          }
          outOfCohortNote={`This firm has ${formatInt(reliability.decided)} decided cases, so its median days is marked but left unranked.`}
        />
        {/* The wait against the firms ranked nearest, and the two either side by volume, side by side. */}
        <div className="mt-8 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-2">
          {band ? <SizeBandNote band={band} subjectMedianDays={row.medianDays} kind="firm" unit="cases" /> : null}{" "}
          <RankLadder
            rank={row.rank}
            kindTotal={kindTotal}
            above={near.above}
            below={near.below}
            hrefBase={BASE}
            unit="cases"
            className="border-2 border-border bg-card p-5 shadow-hard-sm"
          />
        </div>
        <PeerList
          heading={
            peersAreLocal ? `Other ${where} firms at this volume` : "Firms at this volume"
          }
          note={
            peersAreLocal ? (
              <>
                Practices filing from {where} at a similar rate, taken from the
                ranks nearest this one. State is the address on the filing, so a
                national firm appears under whichever office signed the form.
              </>
            ) : (
              <>
                The firms ranked either side of this one, which is the same as
                saying they file about as many PERM cases a year.{" "}
                {where
                  ? `No other ${where} firm files at a comparable rate, so these come from anywhere.`
                  : "DOL's cell for this firm's state was unusable, so these are volume peers from anywhere."}
              </>
            )
          }
          items={peers}
          self={{ label: "This firm", total: row.total }}
          hrefBase={BASE}
          unit="cases"
          className="mt-12"
        />
      </Chapter>

      {followOpen ? (
        <Chapter id="follow" title="Follow this firm">
          <div className="max-w-2xl">
            <p className="mb-4 text-base leading-relaxed">{FIRM_FOLLOW_PROMISE}</p>{" "}
            <EmployerFollowForm slug={canonicalSlug} source="law-firm-page" kind="firm" />
          </div>
        </Chapter>
      ) : null}

      {neutral ? null : (
        <Chapter id="firm" title={firmProfile ? "From the firm" : "For the firm"}>
          <FirmProfileBlock profile={firmProfile} />{" "}
          <FirmClaimPanel slug={canonicalSlug} firmName={row.name} claimed={firmProfile != null} />{" "}
          <div className="mt-8 max-w-2xl border-2 shadow-hard-sm p-6 bg-card border-border">
            <h3 className="font-heading text-lg font-bold">Running the practice?</h3>{" "}
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">
              The{" "}
              <Link href="/signup" className="link">
                free tracker
              </Link>{" "}
              <KeepWhole>{"carries the deadlines on every case, from the wage request to the I-140."}</KeepWhole>
            </p>
          </div>
        </Chapter>
      )}

      <Chapter id="notes" title="Notes on these numbers" foldOnPhone foldOnWide foldLine={`What a rank over ${formatInt(row.total)} decided cases counts, and what it doesn't.`}>
        {neutral ? null : (
          <NameSpellings
            variants={variants}
            absorbed={absorbed}
            subject="firm"
            hrefBase={BASE}
            rank={row.rank}
            className="mt-0"
          />
        )}
        <LimitsPanel
          className={neutral ? "mt-0" : "mt-12"}
          items={[
            wageIsTheJobLimit({ topOccupation: topOcc, total: row.total, filers: "their clients" }),
            {
              head: "Nothing here is waiting",
              body: (
                <>
                  All {formatInt(row.total)} of the cases on this page carry a
                  decision date, because every row in DOL&apos;s disclosure files
                  does, so a case still in the queue is in none of these counts.
                  The live tracker that does see pending cases records the
                  employer on each one and not the firm, so a firm&apos;s
                  current queue can&apos;t be broken out at all. The{" "}
                  <IntentLink
                    href="/perm-queue#wait"
                    className="link"
                  >
                    processing times page
                  </IntentLink>{" "}
                  shows where the queue stands overall.
                </>
              ),
            },
            {
              head: "The approval rate barely separates firms",
              body: (
                <>
                  {reliability.ratePct !== null ? (
                    <>This firm is at {formatApprovalRate(reliability.ratePct / 100)}. </>
                  ) : null}
                  Across every firm with enough decided cases to carry a rate the
                  median is above 99%, and hundreds have no denials at all.
                  Placing near the top of that axis mostly means being level with
                  the rest of it.
                </>
              ),
            },
            {
              head: "None of this measures the advice",
              body: (
                <>
                  It measures filings that DOL approved or denied. Whether the
                  case was worth filing, what it cost, and how the firm handled
                  an audit aren’t in these files.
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
                    head: `Days to a decision, over ${formatInt(reliability.decided)} decided cases`,
                    body: (
                      <>
                        {thinMedian
                          ? "That’s the middle of a handful, and it moves entirely with which months those few cases were filed in."
                          : "DOL works one national queue, oldest first, whoever filed the case, so this says when the firm's cases were filed at least as much as anything about the firm."}{" "}
                        Where the queue stands today is on the{" "}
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
                ]
              : []),
          ]}
        />
        <DisclosureNote sourceFiles={stats?.sourceFiles ?? []} uniqueCases={stats?.uniqueCases ?? null} className="mt-8" />{" "}
        <UnpublishedFilingsNote subject="firm" />{" "}
        <DataProvenance
          datasets={[
            "perm-cases",
            "entities",
            ...(programs?.lca ? ["lca-disclosure"] : []),
            ...(programs?.pwd ? ["pw-disclosure"] : []),
          ]}
        />
      </Chapter>
    </div>
  );
}
