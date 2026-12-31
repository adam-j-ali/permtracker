/**
 * One US consulate: the month NVC is scheduling in each category at every State update held, and
 * the immigrant visas the post issued each month, from State's two tables (see the index page).
 * The interview pause is the hand-kept record, dated. Under State's figures, "What people report": visitors'
 * own interview reports (sent through convex/consularReports.ts, counted by scripts/lib_reported_summary.py),
 * labelled self-reported at every figure, with the form.
 *
 * Expired with the index by /api/revalidate-consular.
 */

import { PhonePart } from "@/components/ui/phone-part";
import { PhoneFold } from "@/components/ui/phone-fold";
import { SectionFold } from "@/components/ui/section-fold";
import { LinePicture } from "@/components/tools/LinePicture";
import { consulateKey } from "@convex/lib/monthAlerts";
import { consulateFollow } from "@/lib/monthFollow";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound, permanentRedirect } from "next/navigation";
import { ArrowSquareOutIcon, MegaphoneSimpleIcon } from "@phosphor-icons/react/ssr";

import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { WorkVisasAtPost } from "@/components/consular/WorkVisasAtPost";
import { ConsularReports } from "@/components/consular/ConsularReports";
import { k1AtConsulate, K1ReportedWaitsView } from "@/components/consular/K1ReportedWaits";
import { HoldsAtPost } from "@/components/consular/HoldsAtPost";
import { WorkPostPage } from "@/components/consular/WorkPostPage";
import { NoteBanner } from "@/components/ui/note";
import { PostReportedCases } from "@/components/community/PostReportedCases";
import { ReportedRowsLink } from "@/components/community/ReportedRowsLink";
import { ShareFirstGate } from "@/components/community/ShareFirst";
import { DataProvenance } from "@/components/data/DataProvenance";
import { InterviewEstimate } from "@/components/consular/InterviewEstimate";
import { searchOn } from "@/lib/search/switch";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { schedulingReadings } from "@/lib/consular/interviewEstimate";
import { CONSULAR_PAUSE, pauseActive } from "@/lib/consular/facts";
import { postPage } from "@/lib/consular/postCountries";
import { countryOfPost } from "@/lib/consular/countryWaitPage";
import { nearPost } from "@/lib/nearAddress";
import { countriesOf } from "@/lib/consular/postNamed";
import { getVisaWaits } from "@/lib/db/visaWaits";
import { theCountry, waitHrefForCountry } from "@/lib/visaWaitCountries";
import { FinePrint } from "@/components/data/FinePrint";
import type { Column } from "@/components/numbers/ColumnChart";
import { BehindByUpdate } from "@/components/consular/BehindByUpdate";
import { PostWait } from "@/components/consular/PostWait";
import { PostVisasByMonth, type PostMonth } from "@/components/consular/PostVisasByMonth";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import ShareButtons from "@/components/content/ShareButtons";
import { Neighbours } from "@/components/content/Neighbours";
import { ShareLine } from "@/components/updates/ShareLine";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { CrumbData } from "@/components/seo/CrumbData";
import { SITE_URL } from "@/lib/constants/site";
import { getVisaHolds } from "@/lib/db/visaHolds";
import { softFail } from "@/lib/softRead";
import { queryStatic } from "@/lib/convexStatic";
import { api } from "@convex/_generated/api";
import { behindLabel, IV_CATEGORIES, IV_CATEGORY_LABEL, IV_TOOL_URL, monthsBehind, type IvCategory } from "@/lib/consular/scheduling";
import { embassyVisasUrl, shortExcerpt } from "@/lib/consular/embassies";
import { getConsularIndex, getEmbassyNotices, getPostDetail, getWorkPosts, type EmbassyNotices, type PostDetail } from "@/lib/db/consularPosts";
import { EMPLOYMENT_CATEGORIES, monthName } from "@/lib/db/visaIssuances";
import { formatDays, formatInt } from "@/lib/format";
import { StepFigures, WaitingSteps } from "@/components/community/StepFigures";
import { waitingLine } from "@/lib/stepStages";
import { FramedSteps, StepFrame } from "@/components/community/FramedSteps";
import { stepNames } from "@/lib/stepTimes";
import { getPostReportedCases, getReportedCasesBuiltAt } from "@/lib/db/communityReports";
import { getEveryPostReports, getPostReports, getPostSummary, getReportedSummary, getSincePause, placeHeld, stepHeld } from "@/lib/db/reportedSummary";
import { SincePauseLine } from "@/components/consular/InterviewsSincePause";
import type { PostReportedCase } from "@/lib/reportedCases";
import type { PlaceSummary } from "@/lib/reportedSummary";
import { openGraphBase } from "@/lib/openGraphBase";
import { consularDescription, workPostDescription } from "@/lib/consular/describe";
import { buttonVariants } from "@/components/ui/button";
import { PAGE_TITLE, SECTION_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { easternDay } from "@convex/lib/time";
import { longDate, shiftMonth, shortDate } from "@convex/lib/months";
import { IssuedByCategory } from "@/components/consular/IssuedByCategory";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PostStatusNote } from "@/components/consular/PostStatusNote";
import { andWords } from "@convex/lib/format";
import { interviewsClosed, postsSentTo } from "@/lib/consular/postStatus";
import { PagePicture } from "@/components/ui/page-picture";

export const revalidate = 86400;

/** The busiest posts are built ahead; the rest render on their first visit. */
export async function generateStaticParams() {
  try {
    const { posts } = await getConsularIndex();
    return [...posts].sort((a, b) => (b.employment ?? 0) - (a.employment ?? 0)).slice(0, 30).map((p) => ({ post: p.slug }));
  } catch {
    return [];
  }
}

// People search a consulate's "immigrant visa interview wait times" (Search Console, Nov 2026). The qualifier gives
// way first, then the brand, and the post's name is never the part cut.
const TITLE_FRAMES = [
  (n: string) => `${n} Immigrant Visa Interview Wait Times`,
  (n: string) => `${n} Visa Interview Wait Times`,
  (n: string) => `${n} Visa Wait Times`,
];

/** The post an address names. State's other spelling of one ("kuwait") goes to the post's own page. */
async function postOf(params: Promise<{ post: string }>): Promise<string> {
  const { post } = await params;
  const page = postPage(post);
  if (page !== post) permanentRedirect(`/consular-posts/${page}`);
  return post;
}

export async function generateMetadata({ params }: { params: Promise<{ post: string }> }): Promise<Metadata> {
  const slug = await postOf(params);
  const post = (await getConsularIndex()).posts.find((p) => p.slug === slug);
  if (!post) return workPostMetadata(slug);
  const path = `/consular-posts/${post.slug}`;
  const fitted = fitTitle(post.name, TITLE_FRAMES);
  const description = consularDescription(post.name, interviewsClosed(post.slug));
  return withSocialCard(
    {
      title: metadataTitle(fitted),
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${fitted.title} | PERM Tracker`, description, url: path },
    },
    "consular-posts",
  );
}

const WORK_TITLE_FRAMES = [
  (n: string) => `${n} Visa Interview Wait Times and 221(g)`,
  (n: string) => `${n} Visa Interview Wait Times`,
  (n: string) => `${n} Visa Wait Times`,
];

/** An address that names no consulate: a city with its country after it, or a country with one consulate, else the 404. */
async function nearPostOrNotFound(slug: string, work: readonly { slug: string }[]): Promise<never> {
  const all = [...(await getConsularIndex()).posts, ...work].map((p) => ({ slug: p.slug, country: countryOfPost(p.slug) }));
  const near = nearPost(slug, all);
  if (near) permanentRedirect(`/consular-posts/${near}`);
  notFound();
}

/** A consulate with no immigrant visas (WorkPostPage), or the 404. */
async function workPostMetadata(slug: string): Promise<Metadata> {
  const work = await getWorkPosts();
  const post = work.find((p) => p.slug === slug);
  if (!post) return nearPostOrNotFound(slug, work);
  const path = `/consular-posts/${post.slug}`;
  const fitted = fitTitle(post.name, WORK_TITLE_FRAMES);
  const description = workPostDescription(post.name);
  return withSocialCard(
    {
      title: metadataTitle(fitted),
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${fitted.title} | PERM Tracker`, description, url: path },
    },
    "consular-posts",
  );
}

/** One column per State update: how many months back the post was scheduling. */
function behindColumns(post: PostDetail, cat: IvCategory): Column[] {
  const last = post.history.length - 1;
  return post.history.map((r, i) => {
    const n = monthsBehind(r.cells[cat], r.asOf);
    return {
      key: r.asOf,
      value: n ?? 0,
      gap: n === null,
      now: i === last,
      label: shortDate(r.asOf) ?? r.asOf,
      tip: `${IV_CATEGORY_LABEL[cat]}, State's update of ${shortDate(r.asOf)}\nScheduling cases complete in ${r.cells[cat].printed || "no month shown"}\n${behindLabel(r.cells[cat], r.asOf)}`,
    };
  });
}

const FAMILY = new Set(["Immediate relatives", "Family preferences"]);
const EMPLOYMENT = new Set<string>(EMPLOYMENT_CATEGORIES);

/** Each visa class's count in every month from the first held to State's newest, labelled with its category. */
function issuedClasses(post: PostDetail, months: string[]): [string, number[]][] {
  return post.classes.map((c) => [`${c.visaClass} (${c.category})`, months.map((m) => c.byMonth[m] ?? 0)]);
}

/** Each month's visas as employment, family and the rest, from the first month held to State's newest. */
function issuedMonths(post: PostDetail, to: string | null): PostMonth[] {
  if (!to || !post.months.length) return [];
  const have = new Map(post.months.map((m) => [m.month, m.byCategory]));
  const out: PostMonth[] = [];
  for (let m = post.months[0]!.month; m <= to; m = shiftMonth(m, 1)) {
    const cats = have.get(m);
    if (!cats) {
      out.push([m, null]);
      continue;
    }
    const sums: [number, number, number] = [0, 0, 0];
    for (const [c, n] of Object.entries(cats)) sums[EMPLOYMENT.has(c) ? 0 : FAMILY.has(c) ? 1 : 2] += n;
    out.push([m, sums]);
  }
  return out;
}

export default async function ConsularPostPage({ params }: { params: Promise<{ post: string }> }) {
  const slug = await postOf(params);
  const [post, index] = await Promise.all([getPostDetail(slug), getConsularIndex()]);
  if (!post) {
    const work = await getWorkPosts();
    const found = work.find((p) => p.slug === slug);
    if (!found) return nearPostOrNotFound(slug, work);
    return <WorkPostPage post={found} revalidate={revalidate} />;
  }
  // Visitors' own reports, as the hourly build counts them (scripts/lib_reported_summary.py): a page that can't read
  // them still renders State's figures.
  const [embassy, reports, everyPost, summary, merged, sincePause, extrasOpen, petitionOpen, monthFollowsOpen, holds, reportedCases, reportedAt, waits] = await Promise.all([
    getEmbassyNotices(post.key),
    getPostReports(post.slug).catch(softFail("consular-posts/post.reports", null)),
    getEveryPostReports().catch(softFail("consular-posts/post.overview", null)),
    // The steps here from every case people reported at this consulate (community sheets and reports, merged hourly).
    getPostSummary(post.slug).catch(softFail<PlaceSummary | null>("consular-posts/post.summary", null)),
    // Every consulate together, for a post too few people have reported yet (Nov 25 2026: such a post showed nothing).
    getReportedSummary().catch(softFail("consular-posts/post.mergedSummary", null)),
    // Whether people report interviews held here since the pause (one list for every consulate, the same build).
    getSincePause().catch(softFail("consular-posts/post.sincePause", null)),
    // Whether the report form offers an open slot seen and an expedite request (CONSULAR_REPORT_EXTRAS_OPEN): closed
    // when it can't be read, since the save refuses them while the switch is off.
    queryStatic(api.consularReports.extrasOpen, {}, revalidate).catch(softFail("consular-posts/post.extrasOpen", false)),
    // Whether it asks a K-1 for its I-129F's days (K1_PETITION_DATES_OPEN), closed the same way.
    queryStatic(api.consularReports.petitionOpen, {}, revalidate).catch(softFail("consular-posts/post.petitionOpen", false)),
    // Whether a month can be followed here by email (CONSULATE_MONTH_ALERTS_OPEN): closed when it can't be read.
    queryStatic(api.monthAlerts.consulateOpen, {}, revalidate).catch(softFail("consular-posts/post.monthFollowsOpen", false)),
    getVisaHolds().catch(softFail("consular-posts/post.holds", null)),
    // Each case people reported here, a row with its dates: the page stands without it.
    getPostReportedCases(post.slug).catch(softFail<PostReportedCase[] | null>("consular-posts/post.reportedCases", null)),
    getReportedCasesBuiltAt().catch(softFail("consular-posts/post.reportedAt", null)),
    // Whether State's visa wait table lists a consulate in this country, so the page can link the country's waits.
    getVisaWaits().catch(softFail("consular-posts/post.waits", null)),
  ]);
  const countryWaits = waitHrefForCountry(waits?.newest ?? [], countriesOf(post.slug)[0]);
  const postMeasured = !!summary && summary.steps.some((st) => st.median !== null);
  const everyConsulate = postMeasured
    ? []
    : (merged?.steps ?? []).filter((st) => st.group === "consular" && st.median !== null);
  const thinSteps = postMeasured ? (summary?.steps ?? []).filter((st) => st.median === null) : [];
  const k1 = k1AtConsulate(reports?.k1 ?? null);
  const path = `/consular-posts/${post.slug}`;
  const asOf = index.asOf;
  const now = post.now;
  const issued = issuedMonths(post, index.issuedTo);
  const classMonths = issued.map(([m]) => m);
  const classCounts = issuedClasses(post, classMonths);
  // A part closed on a phone carries its answer on its line.
  const lastClassMonth = classMonths.at(-1);
  const classLine = lastClassMonth
    ? `${formatInt(classCounts.reduce((n, [, counts]) => n + (counts.at(-1) ?? 0), 0))} issued here in ${monthName(lastClassMonth)}.`
    : "";
  const lastIssued = issued.findLast(([, counts]) => counts);
  const issuedLine = lastIssued
    ? `${formatInt(lastIssued[1]!.reduce((a, b) => a + b, 0))} immigrant visas in ${monthName(lastIssued[0])}. See every month.`
    : "Month by month.";
  const stepSaid = (postMeasured ? summary!.steps : everyConsulate).find((st) => st.median !== null);
  const stepLine = stepSaid ? `${stepSaid.label}: half within ${formatDays(stepSaid.median!)}${postMeasured ? "" : ", every consulate together"}.` : undefined;
  // State lists some consulates with no month for any kind, in any update: there's nothing to draw for those.
  const monthShown = (reading: Record<IvCategory, { month: string | null }>) => IV_CATEGORIES.some((c) => reading[c].month);
  const charted = post.history.length > 1 && post.history.some((h) => monthShown(h.cells));
  // A post holding no interviews keeps its history: it offers no wait, estimate or email, and says so first.
  const shut = interviewsClosed(post.slug);
  const sentHere = postsSentTo(post.slug);
  // The months a case here can be followed for, by kind: those after the month State's table shows.
  const thisMonth = easternDay().slice(0, 7);
  const monthFollows = monthFollowsOpen && now && !shut
    ? IV_CATEGORIES.flatMap((c) => consulateFollow(consulateKey(c, post.slug), IV_CATEGORY_LABEL[c], now[c].month, asOf, thisMonth) ?? [])
    : [];
  // The page's figure as one line for a group chat, its dates and the page's address typed out: the visas the post
  // issued, else the month NVC is scheduling.
  const issuedFact =
    post.issued !== null && post.issued > 0 && post.employment !== null && index.issuedFrom && index.issuedTo
      ? `The consulate in ${post.name} issued ${formatInt(post.issued)} immigrant visas from ${monthName(index.issuedFrom)} to ${monthName(index.issuedTo)}, ${formatInt(post.employment)} of them employment-based.`
      : null;
  const shareFact =
    issuedFact ??
    (now?.employment.month && asOf
        ? `NVC was scheduling employment-based cases complete in ${now.employment.printed} for ${post.name}, by State's update of ${longDate(asOf)}.`
      : null);
  const shareText = shareFact ? `${shareFact} ${SITE_URL}${path}` : null;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <CrumbData path={path} name={post.name} />
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="globe" />{" "}
        <h1 className={PAGE_TITLE}>{post.name} immigrant visa interview wait</h1>{" "}
        {shut ? (
          <div className="mt-4 max-w-4xl" data-answer="">
            <PostStatusNote slug={post.slug} />
          </div>
        ) : now?.employment.month && asOf ? (
          <p className="mt-4 max-w-3xl text-lg leading-relaxed text-muted-foreground" data-answer="">
            {keepWhole(
              `NVC is scheduling employment cases complete in ${monthName(now.employment.month)} at ${post.name}.${pauseActive(CONSULAR_PAUSE) ? " Most consulate interviews are paused, with no end date." : ""}`,
            )}
          </p>
        ) : null}{" "}
        {now && asOf && post.history.length > 0 && !shut ? (
          <a href="#interview" className={`${buttonVariants()} mt-4`}>
            When will my interview be scheduled?
          </a>
        ) : null}
        {shareText ? null : (
          <div className="mt-4">
            <ShareButtons title={`${post.name}: immigrant visas`} url={path} />
          </div>
        )}{" "}
        {countryWaits ? (
          <p className="mt-3">
            <IntentLink href={countryWaits.href} className="link inline-flex min-h-11 items-center font-semibold">
              {`Visitor, student and work visa waits in ${theCountry(countryWaits.country)}`}
            </IntentLink>
          </p>
        ) : null}
      </header>

      {/* This post's own status first (State says it isn't holding interviews), then the wait. The header's sentence
          already says most interviews are paused; the pause's own record follows the picture. */}
      <div className="mt-6 max-w-4xl space-y-4 empty:hidden">{shut ? null : <PostStatusNote slug={post.slug} />}</div>{" "}
      {now && asOf && monthShown(now) ? <PostWait now={now} history={post.history} asOf={asOf} /> : null}{" "}
      <div className="mt-6 max-w-4xl space-y-4">
        {sentHere.length ? (
          <p className="text-base">{keepWhole(`State sends immigrant visa cases from ${andWords(sentHere)} here.`)}</p>
        ) : null}{" "}
        {shut ? null : <ConsularPauseNote />}{" "}
        <SincePauseLine entry={sincePause?.posts.find((p) => p.post === post.slug)} />
      </div>

      {/* With visas issued, the line to share below says this same sentence. */}
      {issuedFact ? null : (
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted-foreground">
          {post.issued === null ? (
            <>
              State&apos;s monthly tables of the visas each consulate issued couldn&apos;t be read just now, so this page
              doesn&apos;t say how many {post.name} issued. The count comes back with the next refresh.
            </>
          ) : (
            <>State&apos;s monthly tables show no immigrant visas issued in {post.name} in the newest 12 months they cover.</>
          )}
        </p>
      )}{" "}

      {now && asOf && post.history.length > 0 && !shut ? (
        <InterviewEstimate
          className="mt-10 scroll-mt-24"
          post={post.name}
          readings={schedulingReadings(post.history)}
          pausedSince={pauseActive(CONSULAR_PAUSE) ? CONSULAR_PAUSE.sinceLabel : null}
          follows={monthFollows}
        />
      ) : null}

      {shareText && shareFact ? (
        <ShareLine
          quiet
          className="mt-6"
          event="consulate_line_shared"
          line={shareText}
          day={asOf ?? index.issuedTo ?? ""}
          picture={
            <LinePicture
              spec={{
                kind: "figure",
                kicker: "Immigrant visas at this consulate",
                title: post.name,
                value: issuedFact ? formatInt(post.issued!) : (now?.employment.month ? now.employment.printed : undefined),
                unit: issuedFact ? "visas issued" : undefined,
                // The parts of the sentence the big figure doesn't already say.
                under: issuedFact
                  ? [`${formatInt(post.employment!)} employment-based`, `${monthName(index.issuedFrom!)} to ${monthName(index.issuedTo!)}`]
                  : ["NVC was scheduling employment cases complete then", `State's update of ${longDate(asOf)}`],
              }}
              line={shareText}
              file={`consulate-${post.slug}`}
              event="consulate_line_shared"
              day={asOf ?? index.issuedTo ?? ""}
            />
          }
        />
      ) : null}

      {charted ? (
        <PhonePart title="How this wait has moved" line="One column for each of State's updates, by kind of case." className="max-sm:mt-6">
          <SearchParamsBoundary>
            <BehindByUpdate
              categories={IV_CATEGORIES.map((c) => ({
                name: IV_CATEGORY_LABEL[c],
                columns: behindColumns(post, c).map((col) => ({
                  ...col,
                  href:
                    !col.gap && searchOn() && post.listed && onlyName(post.listed, index.posts.flatMap((p) => (p.listed ? [p.listed] : [])))
                      ? searchRows("iv-scheduling", { post: post.listed, category: c, as_of: col.key })
                      : undefined,
                })),
              }))}
              post={post.name}
            />
          </SearchParamsBoundary>{" "}
          {searchOn() && post.listed && onlyName(post.listed, index.posts.flatMap((p) => (p.listed ? [p.listed] : []))) ? (
            <p className="mt-3">
              <IntentLink href={searchRows("iv-scheduling", { post: post.listed })} prefetch={false} className="link inline-flex min-h-11 items-center text-base font-semibold">
                {`See rows: every scheduling update for ${post.name}`}
              </IntentLink>
            </p>
          ) : null}
        </PhonePart>
      ) : null}{" "}

      {issued.length ? (
        <PhonePart row title="Visas issued here" line={issuedLine} className="max-sm:mt-0">
          <SearchParamsBoundary>
            <PostVisasByMonth
              post={post.name}
              months={issued}
              search={searchOn() && onlyName(post.name, index.posts.map((p) => p.name))}
            />
          </SearchParamsBoundary>
        </PhonePart>
      ) : null}{" "}

      {classCounts.length ? (
        <section className="mt-12 max-sm:mt-0" aria-labelledby="by-class-h">
          <SectionFold foldOnWide headingId="by-class-h" title="Immigrant visas by class" line={classLine}>
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
            <KeepWhole>{"State's visa class codes, each with the category State files it in. A K-1 isn't an immigrant visa, so it isn't here."}</KeepWhole>
          </p>{" "}
          <SearchParamsBoundary>
            <IssuedByCategory
              months={classMonths}
              counts={classCounts}
              employment={classCounts.filter((_, i) => EMPLOYMENT.has(post.classes[i]!.category)).map(([label]) => label)}
              noun="Visa class"
            />
          </SearchParamsBoundary>
          </SectionFold>
        </section>
      ) : null}

      <WorkVisasAtPost postKey={post.key} name={post.name} className="mt-12" foldOnPhone foldOnWide />

      {embassy ? <EmbassyNoticeList data={embassy} /> : null}

      <FinePrint summary="How to read State's scheduling month" className="mt-8">
        <p className="max-w-3xl text-base leading-relaxed">
          State says the tool shows{" "}
          <q>
            the documentarily complete month and year for which NVC is scheduling most interviews in your classification
            at the selected U.S. embassy or consulate.
          </q>{" "}
          If your case became documentarily complete before the month shown, NVC is scheduling cases like yours here. A
          preference case also needs a current priority date in the{" "}
          <Link href="/visa-bulletin" className="link">
            visa bulletin
          </Link>
          <KeepWhole>
            {". It's NVC's paperwork queue, so it doesn't say whether the post is holding interviews. The tool " +
              "covers employment, family and immediate relative immigrant visas, so a K-1 and work, student or " +
              "visitor visas have no scheduling month."}
          </KeepWhole>
        </p>
      </FinePrint>

      <p className="mt-6 text-sm text-muted-foreground">
        Sources:{" "}
        <a href={IV_TOOL_URL} className="link" target="_blank" rel="noopener noreferrer">
          U.S. Department of State, IV Scheduling Status Tool
        </a>
        {asOf ? `, update of ${longDate(asOf)}` : ""}, and its monthly immigrant visa issuances by post
        {index.issuedTo ? ` through ${monthName(index.issuedTo)}` : ""}.
      </p>

      {summary && postMeasured ? (
        <PhonePart shutOn="both" row title="How long each step took here, as people report it" line={stepLine}>
          <div className="[&>section]:mt-3 [&>section]:border-t-0 [&>section]:pt-0 [&>section>h2]:sr-only">
            <section className="mt-12 border-t-2 border-border pt-10" aria-labelledby="reported-steps-h">
              <h2 id="reported-steps-h" className={SECTION_TITLE}>
                How long each step took here, as people report it
              </h2>{" "}
              <ShareFirstGate>
                <StepFrame today={summary.today} held={await placeHeld(`post:${post.slug}`, summary.steps.map((s) => s.id))}>
                  <FramedSteps steps={stepNames(summary.steps)} from={{ place: `post:${post.slug}` }} allHref="/green-card-timelines">
                    <StepFigures steps={summary.steps} allHref="/green-card-timelines" className="mt-5" />
                  </FramedSteps>
                </StepFrame>
              </ShareFirstGate>{" "}
              <ReportedRowsLink set="consulate-reports" filters={{ consulate: post.name }}>
                {`See each case people reported in ${post.name}, with its dates`}
              </ReportedRowsLink>{" "}
              {searchOn() && onlyName(post.name, index.posts.map((q) => q.name)) ? (
                <ReportedRowsLink set="reported-steps" filters={{ consulate: post.name }}>
                  {`See each step finished in ${post.name}, one row each`}
                </ReportedRowsLink>
              ) : null}{" "}
              {/* A step with too few reports here is listed with its ask: the report form is on this page. */}
              {thinSteps.length ? (
                <div className="mt-3">
                  <WaitingSteps steps={thinSteps} shareHref="#share" summary={waitingLine(thinSteps.length, true)} />
                </div>
              ) : null}{" "}
              <FinePrint summary="How these are counted" className="mt-3">
                <p>
                  {`From the ${formatInt(summary.cases)} cases people posted publicly or shared here about ${post.name}, each person once, over the cases that finished each step in the last 6 months (12 when 6 hold too few). Self-reported and unchecked.`}
                </p>
              </FinePrint>
            </section>
          </div>
        </PhonePart>
      ) : everyConsulate.length > 0 ? (
        <PhonePart shutOn="both" row title="How long each step took at every consulate, as people report it" line={stepLine}>
          <div className="[&>section]:mt-3 [&>section]:border-t-0 [&>section]:pt-0 [&>section>h2]:sr-only">
            <section className="mt-12 border-t-2 border-border pt-10" aria-labelledby="reported-steps-h">
              <h2 id="reported-steps-h" className={SECTION_TITLE}>
                How long each step took at every consulate, as people report it
              </h2>{" "}
              <ShareFirstGate>
                <StepFrame today={merged!.today} held={await stepHeld(everyConsulate.map((s) => s.id))}>
                  <FramedSteps steps={stepNames(everyConsulate)} from={{ basis: "employment" }} allHref="/green-card-timelines" placeNames={Object.fromEntries(index.posts.map((p) => [p.slug, p.name]))}>
                    <StepFigures
                      steps={everyConsulate}
                      allHref="/green-card-timelines"
                      placeNames={Object.fromEntries(index.posts.map((p) => [p.slug, p.name]))}
                      className="mt-5"
                    />
                  </FramedSteps>
                </StepFrame>
              </ShareFirstGate>{" "}
              <p className="mt-3">
                <IntentLink href="#share" className="link inline-flex min-h-11 items-center text-base font-semibold">
                  {`Add your dates at ${post.name}`}
                </IntentLink>
              </p>{" "}
              <FinePrint summary="Why every consulate's figures, and how they're counted" className="mt-3">
                <p>
                  {`Too few people have reported ${post.name} yet for figures of its own. These count every consulate together, each person once, from what people posted publicly and shared here, and a step that's mostly one consulate's cases names it. They're self-reported and unchecked, and the figures for ${post.name} alone replace them once enough people report it.`}
                </p>
              </FinePrint>
            </section>
          </div>
        </PhonePart>
      ) : null}

      {reportedCases === null ? (
        <NoteBanner alert className="mt-12 max-w-2xl">
          <p>The cases people reported here can&apos;t be read right now. Try again in a few minutes.</p>
        </NoteBanner>
      ) : (
        <PostReportedCases foldOnWide cases={reportedCases} builtAt={reportedAt} postName={post.name} />
      )}{" "}

      {k1 && reports ? (
        <ShareFirstGate>
          <K1ReportedWaitsView k1={k1} asOf={reports.today} place={post.name} className="mt-12 border-t-2 border-border pt-10" />
        </ShareFirstGate>
      ) : null}{" "}

      <HoldsAtPost holds={holds} post={post.slug} />

      <ConsularReports
        foldOnWide
        name={post.name}
        post={post.slug}
        view={reports}
        all={everyPost?.all ?? null}
        extrasOpen={extrasOpen}
        petitionOpen={petitionOpen}
        className="mt-12 border-t-2 border-border pt-10"
      />

      <Neighbours
        label="The consulates before and after this one"
        list={index.posts.map((p) => ({ href: `/consular-posts/${p.slug}`, name: p.name }))}
        href={path}
        className="mt-10"
      />
      <ToolPageFooter
        currentHref={path}
        reading={[
          { href: "/consular-posts", label: "Every consulate", note: "where each post stands" },
          { href: "/nvc-processing-times", label: "NVC processing times", note: "the day the National Visa Center has reached, every week" },
          { href: "/ceac-visa-status", label: "CEAC visa status", note: "what each word on State's status page means" },
          { href: "/guides/immigrant-visa-interview-pause", label: "The interview pause, explained", note: "what changed and who it reaches" },
          { href: "/visa-issuances", label: "Visas issued abroad", note: "every category, month by month" },
        ]}
      />
      <DataProvenance
        datasets={
          embassy
            ? ["iv-scheduling", "visa-issuances", "niv-issuances", "policy-notices-embassies"]
            : ["iv-scheduling", "visa-issuances", "niv-issuances"]
        }
      />
    </div>
  );
}

/**
 * The embassy's own visa notices: what it posted about its operations, newest first, linked to its own post. The
 * hand-kept pause record above says what State filed in court; these are what the embassy told its applicants.
 */
function EmbassyNoticeList({ data }: { data: EmbassyNotices }) {
  const { embassy, notices } = data;
  const own = embassyVisasUrl(embassy);
  return (
    <section aria-labelledby="embassy-notices" className="mt-10 max-w-4xl">
      <h2 id="embassy-notices" className={`flex items-center gap-2 ${SECTION_TITLE}`}>
        <MegaphoneSimpleIcon aria-hidden="true" weight="bold" className="size-6 shrink-0" /> From the {embassy.name}
      </h2>{" "}
      {notices.length ? (
        <PhoneFold
          phoneOnly
          anchored
          shutOn="both"
          className="mt-2"
          title={<span className="py-1 text-base font-semibold underline underline-offset-4">{`Show the notices, newest ${longDate(notices[0]!.day) ?? notices[0]!.day}`}</span>}
        >
          <p className="mt-2 text-base text-muted-foreground">
            Its own notices on consular operations and immigrant visas, newest first, as the embassy posted them.
          </p>{" "}
          <ol className="mt-4 divide-y-2 divide-border border-y-2 border-border">
            {notices.map((n) => (
              <li key={n.url} className="py-4">
                <p className="text-sm font-semibold tabular-nums text-muted-foreground">{longDate(n.day) ?? n.day}</p>{" "}
                <a href={n.url} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center font-heading text-lg font-bold">
                  {keepWhole(n.title)}
                </a>{" "}
                {n.excerpt ? <p className="mt-1 max-w-3xl text-base leading-relaxed">{shortExcerpt(n.excerpt)}</p> : null}
              </li>
            ))}
          </ol>
        </PhoneFold>
      ) : null}{" "}
      <a
        href={own}
        target="_blank"
        rel="noopener noreferrer"
        className="link mt-4 inline-flex min-h-11 items-center gap-2 text-base"
      >
        Every visa post on the embassy&apos;s own site <ArrowSquareOutIcon aria-hidden="true" className="size-4" />
      </a>
    </section>
  );
}
