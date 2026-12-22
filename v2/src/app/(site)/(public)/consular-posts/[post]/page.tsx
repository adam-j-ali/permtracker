/**
 * One US consulate: the month NVC is scheduling in each category at every State update held, and
 * the immigrant visas the post issued each month, from State's two tables (see the index page).
 * The interview pause is the hand-kept record, dated. Under State's figures, "What people report": visitors'
 * own interview reports (sent through convex/consularReports.ts, counted by scripts/lib_reported_summary.py),
 * labelled self-reported at every figure, with the form.
 *
 * Expired with the index by /api/revalidate-consular.
 */

import { consulateKey, followableConsulateMonths } from "@convex/lib/monthAlerts";
import { MonthFollowForm } from "@/components/uscis/MonthFollowForm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowSquareOutIcon, BriefcaseIcon, CalendarBlankIcon, HeartIcon, MegaphoneSimpleIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { WorkVisasAtPost } from "@/components/consular/WorkVisasAtPost";
import { ConsularReports } from "@/components/consular/ConsularReports";
import { HoldsAtPost } from "@/components/consular/HoldsAtPost";
import { WorkPostPage } from "@/components/consular/WorkPostPage";
import { ShareFirstGate } from "@/components/community/ShareFirst";
import { DataProvenance } from "@/components/data/DataProvenance";
import { EmptyState } from "@/components/data/EmptyState";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { InterviewEstimate } from "@/components/consular/InterviewEstimate";
import { schedulingReadings } from "@/lib/consular/interviewEstimate";
import { CONSULAR_PAUSE, pauseActive } from "@/lib/consular/facts";
import { FinePrint } from "@/components/data/FinePrint";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import ShareButtons from "@/components/content/ShareButtons";
import { ShareLine } from "@/components/updates/ShareLine";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { breadcrumbSchema } from "@/lib/breadcrumbs";
import { SITE_URL } from "@/lib/constants/site";
import { getVisaHolds } from "@/lib/db/visaHolds";
import { softFail } from "@/lib/softRead";
import { queryStatic } from "@/lib/convexStatic";
import { api } from "@convex/_generated/api";
import { behindLabel, IV_CATEGORIES, IV_CATEGORY_LABEL, IV_TOOL_URL, monthsBehind, type IvCategory } from "@/lib/consular/scheduling";
import { embassyVisasUrl, shortExcerpt } from "@/lib/consular/embassies";
import { getConsularIndex, getEmbassyNotices, getPostDetail, getWorkPosts, type EmbassyNotices, type PostDetail } from "@/lib/db/consularPosts";
import { EMPLOYMENT_CATEGORIES, monthName } from "@/lib/db/visaIssuances";
import { formatInt } from "@/lib/format";
import { StepFigures, WaitingSteps, waitingLine } from "@/components/community/StepFigures";
import { getEveryPostReports, getPostReports, getPostSummary, getReportedSummary, getSincePause } from "@/lib/db/reportedSummary";
import { SincePauseLine } from "@/components/consular/InterviewsSincePause";
import type { PlaceSummary } from "@/lib/reportedSummary";
import { openGraphBase } from "@/lib/openGraphBase";
import { consularDescription, workPostDescription } from "@/lib/consular/describe";
import { buttonVariants } from "@/components/ui/button";
import { PAGE_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { easternDay } from "@convex/lib/time";
import { longDate, monthTick, shiftMonth, shortDate } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";
import { PostStatusNote } from "@/components/consular/PostStatusNote";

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

export async function generateMetadata({ params }: { params: Promise<{ post: string }> }): Promise<Metadata> {
  const { post: slug } = await params;
  const post = (await getConsularIndex()).posts.find((p) => p.slug === slug);
  if (!post) return workPostMetadata(slug);
  const path = `/consular-posts/${post.slug}`;
  const fitted = fitTitle(post.name, TITLE_FRAMES);
  const description = consularDescription(post.name);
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

/** A consulate with no immigrant visas (WorkPostPage), or the 404. */
async function workPostMetadata(slug: string): Promise<Metadata> {
  const post = (await getWorkPosts()).find((p) => p.slug === slug);
  if (!post) notFound();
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

const ICON: Record<IvCategory, typeof BriefcaseIcon> = { employment: BriefcaseIcon, family: UsersThreeIcon, immediate: HeartIcon };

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

/** One stacked column a month: employment visas at the foot, family above, the rest on top. */
function issuedColumns(post: PostDetail, to: string | null): Column[] {
  if (!to || !post.months.length) return [];
  const have = new Map(post.months.map((m) => [m.month, m.byCategory]));
  const first = post.months[0]!.month;
  const out: Column[] = [];
  for (let m = first; m <= to; m = shiftMonth(m, 1)) {
    const cats = have.get(m);
    if (!cats) {
      out.push({ key: m, value: 0, gap: true, label: monthName(m), tip: `${monthName(m)}\nNo table for this month` });
      continue;
    }
    let eb = 0;
    let fam = 0;
    let other = 0;
    for (const [c, n] of Object.entries(cats)) {
      if (EMPLOYMENT.has(c)) eb += n;
      else if (FAMILY.has(c)) fam += n;
      else other += n;
    }
    out.push({
      key: m,
      value: eb + fam + other,
      label: monthName(m),
      parts: [
        { value: eb, fill: "bg-primary" },
        { value: fam, fill: "bg-chart-blue" },
        { value: other, fill: "bg-chart-yellow" },
      ],
      tip: `${monthName(m)}\n${formatInt(eb)} employment\n${formatInt(fam)} family\n${formatInt(other)} other`,
    });
  }
  return out;
}

export default async function ConsularPostPage({ params }: { params: Promise<{ post: string }> }) {
  const { post: slug } = await params;
  const [post, index] = await Promise.all([getPostDetail(slug), getConsularIndex()]);
  if (!post) {
    const work = (await getWorkPosts()).find((p) => p.slug === slug);
    if (!work) notFound();
    return <WorkPostPage post={work} revalidate={revalidate} />;
  }
  // Visitors' own reports, as the hourly build counts them (scripts/lib_reported_summary.py): a page that can't read
  // them still renders State's figures.
  const [embassy, reports, everyPost, summary, merged, sincePause, extrasOpen, monthFollowsOpen, holds] = await Promise.all([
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
    // Whether a month can be followed here by email (CONSULATE_MONTH_ALERTS_OPEN): closed when it can't be read.
    queryStatic(api.monthAlerts.consulateOpen, {}, revalidate).catch(softFail("consular-posts/post.monthFollowsOpen", false)),
    getVisaHolds().catch(softFail("consular-posts/post.holds", null)),
  ]);
  const postMeasured = !!summary && summary.steps.some((st) => st.median !== null);
  const everyConsulate = postMeasured
    ? []
    : (merged?.steps ?? []).filter((st) => st.group === "consular" && st.median !== null);
  const thinSteps = postMeasured ? (summary?.steps ?? []).filter((st) => st.median === null) : [];
  const path = `/consular-posts/${post.slug}`;
  const asOf = index.asOf;
  const now = post.now;
  const issued = issuedColumns(post, index.issuedTo);
  const charted = post.history.length > 1;
  // The months a case here can be followed for, by kind: those after the month State's table shows.
  const thisMonth = easternDay().slice(0, 7);
  const monthFollows = monthFollowsOpen && now
    ? IV_CATEGORIES.map((c) => ({ form: consulateKey(c, post.slug), name: IV_CATEGORY_LABEL[c], months: followableConsulateMonths(now[c].month, thisMonth) })).filter((f) => f.months.length > 0)
    : [];
  // The page's figure as one line for a group chat, its dates and the page's address typed out: the visas the post
  // issued, else the month NVC is scheduling.
  const shareFact =
    post.issued !== null && post.issued > 0 && post.employment !== null && index.issuedFrom && index.issuedTo
      ? `The consulate in ${post.name} issued ${formatInt(post.issued)} immigrant visas from ${monthName(index.issuedFrom)} to ${monthName(index.issuedTo)}, ${formatInt(post.employment)} of them employment-based.`
      : now?.employment.printed && asOf
        ? `NVC was scheduling employment-based cases complete in ${now.employment.printed} for ${post.name}, by State's update of ${longDate(asOf)}.`
        : null;
  const shareText = shareFact ? `${shareFact} ${SITE_URL}${path}` : null;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={breadcrumbSchema(path, post.name)} />
      <div className="pt-10 sm:pt-12" />
      <header>
        <h1 className={PAGE_TITLE}>{post.name} immigrant visa interview wait</h1>{" "}
        {now?.employment.month && asOf ? (
          <p className="mt-4 max-w-3xl text-lg leading-relaxed text-muted-foreground" data-answer="">
            {keepWhole(
              `NVC is scheduling employment cases complete in ${monthName(now.employment.month)} at ${post.name}.${pauseActive(CONSULAR_PAUSE) ? " Most consulate interviews are paused, with no end date." : ""}`,
            )}
          </p>
        ) : null}{" "}
        {now && asOf && post.history.length > 0 ? (
          <a href="#interview" className={`${buttonVariants()} mt-4`}>
            When will my interview be scheduled?
          </a>
        ) : null}
        <div className="mt-4">
          <ShareButtons title={`${post.name}: immigrant visas`} url={path} />
        </div>
      </header>

      {/* This post's own status first (State says it isn't holding interviews), then the worldwide pause: both before
          any figure from it. */}
      <div className="mt-6 max-w-4xl space-y-4">
        <PostStatusNote slug={post.slug} />{" "}
        <ConsularPauseNote />{" "}
        <SincePauseLine entry={sincePause?.posts.find((p) => p.post === post.slug)} />
      </div>

      {now && asOf ? (
        <FigureRow className="mt-8">
          {IV_CATEGORIES.map((c) => {
            const Icon = ICON[c];
            return (
              <Figure kind="official"
                key={c}
                icon={<Icon aria-hidden="true" weight="bold" className="size-4" />}
                label={`${IV_CATEGORY_LABEL[c]} cases`}
                value={now[c].printed || "Not shown"}
                note={`${behindLabel(now[c], asOf)}, State's update of ${longDate(asOf)}`}
              />
            );
          })}
        </FigureRow>
      ) : (
        <EmptyState
          title="Its scheduling months will show here"
          icon={<CalendarBlankIcon weight="bold" />}
          action={{ href: "/consular-posts", label: "See every post State lists" }}
          className="mt-8 max-w-3xl"
        >
          State&apos;s scheduling table doesn&apos;t list {post.name}, so there&apos;s no month to show for it yet.
        </EmptyState>
      )}

      <div>
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-muted-foreground">
          {post.issued === null ? (
            <>
              State&apos;s monthly tables of the visas each consulate issued couldn&apos;t be read just now, so this page
              doesn&apos;t say how many {post.name} issued. The count comes back with the next refresh.
            </>
          ) : post.issued > 0 && post.employment !== null && index.issuedFrom && index.issuedTo ? (
            <>
              The consulate in {post.name} issued{" "}
              <span className="font-heading font-bold tabular-nums text-foreground">{formatInt(post.issued)}</span> immigrant
              visas from {monthName(index.issuedFrom)} to {monthName(index.issuedTo)}, {formatInt(post.employment)} of them
              employment-based.
            </>
          ) : (
            <>State&apos;s monthly tables show no immigrant visas issued in {post.name} in the newest 12 months they cover.</>
          )}
        </p>{" "}
      </div>

      {shareText ? <ShareLine quiet className="mt-6" event="consulate_line_shared" line={shareText} day={asOf ?? index.issuedTo ?? ""} /> : null}

      {now && asOf && post.history.length > 0 ? (
        <InterviewEstimate
          className="mt-10 scroll-mt-24"
          post={post.name}
          readings={schedulingReadings(post.history)}
          pausedSince={pauseActive(CONSULAR_PAUSE) ? CONSULAR_PAUSE.sinceLabel : null}
        />
      ) : null}

      {monthFollows.length > 0 ? (
        <MonthFollowForm
          forms={monthFollows}
          source="consular-post-page"
          className="mt-8 max-w-3xl border-2 border-border bg-card p-5"
          words={{
            intro: `Waiting for NVC to reach your month? Pick the month it called your case documentarily complete. We'll email you once, when State's table shows it for ${post.name}.`,
            pick: "Kind of case",
            month: "Month your case was complete",
            missing: "Pick the month your case was complete.",
            button: "Email me when NVC gets there",
          }}
        />
      ) : null}

      {embassy ? <EmbassyNoticeList data={embassy} /> : null}

      {charted ? (
        <FigurePlate
          title="How far back NVC was scheduling, update by update"
          subject={`State's updates of ${shortDate(post.history[0]!.asOf)} to ${shortDate(post.history.at(-1)!.asOf)}`}
          caption="Each column is one of State's monthly updates: how many months before it the cases NVC was scheduling were completed. No column means the post had no backlog on paper. The newest is lime. A dashed outline is an update with no month shown."
          source="U.S. Department of State, IV Scheduling Status Tool"
          className="mt-10"
        >
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3 [&>*]:min-w-0">
            {IV_CATEGORIES.map((c) => (
              <div key={c}>
                <p className="font-heading text-lg font-bold">{IV_CATEGORY_LABEL[c]}</p>{" "}
                <ColumnChart
                  columns={behindColumns(post, c)}
                  label={`${post.name}, ${IV_CATEGORY_LABEL[c]}: months back NVC was scheduling at each update`}
                  first={shortDate(post.history[0]!.asOf) ?? ""}
                  last={shortDate(post.history.at(-1)!.asOf) ?? ""}
                  unit="months back"
                  className="mt-3"
                  gapKey="No month shown"
                />
              </div>
            ))}
          </div>
        </FigurePlate>
      ) : null}

      {issued.length ? (
        <FigurePlate
          title="Immigrant visas issued each month"
          subject={`${monthName(issued[0]!.key)} to ${monthName(issued.at(-1)!.key)}`}
          caption="Each column is one month at this consulate: employment visas in lime at the foot, family in blue, everything else in yellow. A dashed outline is a month State's tables don't cover. State posts each month months late."
          source="U.S. Department of State, monthly immigrant visa issuances by post"
          className="mt-10"
        >
          <ColumnChart
            columns={issued}
            label={`Immigrant visas issued in ${post.name} each month`}
            first={monthTick(issued[0]!.key) ?? ""}
            last={monthTick(issued.at(-1)!.key) ?? ""}
            unit="visas"
            gapKey="No table for this month"
          />
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Colour key">
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-3 bg-primary" /> Employment
            </li>{" "}
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-3 bg-chart-blue" /> Family (immediate relatives and preferences)
            </li>{" "}
            <li className="flex items-center gap-2">
              <span aria-hidden="true" className="inline-block size-3 bg-chart-yellow" /> Everything else
            </li>
          </ul>
        </FigurePlate>
      ) : null}

      <WorkVisasAtPost postKey={post.key} name={post.name} className="mt-12" />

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
          . It&apos;s NVC&apos;s paperwork queue, so it doesn&apos;t say whether the post is holding interviews.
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
        <section className="mt-12 border-t-2 border-border pt-10" aria-labelledby="reported-steps-h">
          <h2 id="reported-steps-h" className="font-heading text-2xl font-bold sm:text-3xl">
            How long each step took here, as people report it
          </h2>{" "}
          <ShareFirstGate>
            <StepFigures steps={summary.steps} allHref="/green-card-timelines" className="mt-5" />
          </ShareFirstGate>{" "}
          {/* A step with too few reports here is listed with its ask: the report form is on this page. */}
          {thinSteps.length ? (
            <div className="mt-3">
              <WaitingSteps steps={thinSteps} shareHref="#share" summary={waitingLine(thinSteps.length, true)} />
            </div>
          ) : null}{" "}
          <FinePrint summary="How these are counted" className="mt-3">
            <p>
              {`From the ${formatInt(summary.cases)} cases people reported at ${post.name} in community sheets and on this site, each person once, over the cases that finished each step in the last 6 months (12 when 6 hold too few). Self-reported and unchecked.`}
            </p>
          </FinePrint>
        </section>
      ) : everyConsulate.length > 0 ? (
        <section className="mt-12 border-t-2 border-border pt-10" aria-labelledby="reported-steps-h">
          <h2 id="reported-steps-h" className="font-heading text-2xl font-bold sm:text-3xl">
            How long each step took at every consulate, as people report it
          </h2>{" "}
          <ShareFirstGate>
            <StepFigures
              steps={everyConsulate}
              allHref="/green-card-timelines"
              placeNames={Object.fromEntries(index.posts.map((p) => [p.slug, p.name]))}
              className="mt-5"
            />
          </ShareFirstGate>{" "}
          <p className="mt-3">
            <Link href="#share" className="link inline-flex min-h-11 items-center text-base font-semibold">
              {`Add your dates at ${post.name}`}
            </Link>
          </p>{" "}
          <FinePrint summary="Why every consulate's figures, and how they're counted" className="mt-3">
            <p>
              {`Too few people have reported ${post.name} yet for figures of its own. These count every consulate together, each person once, from community sheets and this site, and a step that's mostly one consulate's cases names it. They're self-reported and unchecked, and the figures for ${post.name} alone replace them once enough people report it.`}
            </p>
          </FinePrint>
        </section>
      ) : null}

      <HoldsAtPost holds={holds} post={post.slug} />

      <ConsularReports
        name={post.name}
        post={post.slug}
        view={reports}
        all={everyPost?.all ?? null}
        extrasOpen={extrasOpen}
        className="mt-12 border-t-2 border-border pt-10"
      />

      <ToolPageFooter
        currentHref={path}
        reading={[
          { href: "/consular-posts", label: "Every consulate", note: "where each post stands" },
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
      <h2 id="embassy-notices" className="flex items-center gap-2 font-heading text-2xl font-bold">
        <MegaphoneSimpleIcon aria-hidden="true" weight="bold" className="size-6 shrink-0" /> From the {embassy.name}
      </h2>{" "}
      {notices.length ? (
        <>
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
        </>
      ) : (
        <EmptyState title="Its notices will list here" heading="h3" icon={<MegaphoneSimpleIcon weight="bold" />} className="mt-4">
          The embassy hasn&apos;t posted a notice on consular operations or immigrant visas in the last year that this site
          has read. Its own site, linked below, has everything it posts.
        </EmptyState>
      )}{" "}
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
