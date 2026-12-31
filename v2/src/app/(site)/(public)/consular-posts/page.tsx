/**
 * Every US consulate that issues immigrant visas: where State's own records put it. Two of State's
 * tables, side by side: its IV Scheduling Status Tool (the month of complete cases NVC is
 * scheduling at each post, copied in a browser monthly, scripts/ingest_iv_scheduling.py) and its
 * monthly issuances by post (scripts/ingest_visa_issuances.py). The pause is the hand-kept record
 * in scripts/data/consular_facts.json, with State's sworn words.
 *
 * Expired by /api/revalidate-consular when a new table is stored.
 */

import { interviewsClosed } from "@/lib/consular/postStatus";
import { PhonePart } from "@/components/ui/phone-part";
import { PAGE_TITLE, SECTION_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { StepFigures } from "@/components/community/StepFigures";
import { FramedSteps, StepFrame } from "@/components/community/FramedSteps";
import { stepNames } from "@/lib/stepTimes";
import { getEveryPostReports, getReportedSummary, getSincePause, stepHeld } from "@/lib/db/reportedSummary";
import { stepsIn, type ReportedSummary } from "@/lib/reportedSummary";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { getFAQPageSchema } from "@/lib/structuredData";
import { CheckCircleIcon, HourglassMediumIcon, StampIcon } from "@phosphor-icons/react/ssr";

import { newestMonthRows, NewestMonthByPost } from "@/components/consular/NewestMonthByPost";
import { NvcNow } from "@/components/consular/NvcNow";
import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { CONSULAR_PAUSE, pauseActive } from "@/lib/consular/facts";
import { WorkPostList } from "@/components/consular/WorkPostList";
import { NivByPost } from "@/components/consular/NivByPost";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { ConsularPostsTable, ConsularVisaCount } from "@/components/consular/ConsularPostsTable";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import type { PostSummary } from "@/lib/db/consularPosts";
import { InterviewPostPicker } from "@/components/consular/InterviewPostPicker";
import { InterviewsSincePause } from "@/components/consular/InterviewsSincePause";
import { ReportedPosts } from "@/components/consular/ReportedPosts";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { SplitBar } from "@/components/data/FigureVisual";
import { FinePrint } from "@/components/data/FinePrint";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { ListPages } from "@/components/ui/list-pages";
import { PanelTabs } from "@/components/ui/panel-tabs";
import { behindLabel, IV_CATEGORIES, IV_CATEGORY_LABEL, IV_TOOL_URL, monthsBehind, type IvCategory } from "@/lib/consular/scheduling";
import { getCaughtUpHistory, getConsularIndex, getPostIssuedMonths, getWorkPosts } from "@/lib/db/consularPosts";
import { monthName } from "@/lib/db/visaIssuances";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import { longDate } from "@convex/lib/months";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Sparkline } from "@/components/data/Sparkline";
import { PagePicture } from "@/components/ui/page-picture";
import { Spark } from "@/components/data/FigureVisual";
import { countTrend, sparkInk } from "@/lib/figureTrend";
import { GuidesFor } from "@/components/content/GuidesFor";

export const revalidate = 86400;

const TITLE = "US Consulate Immigrant Visa Wait Times";
const DESCRIPTION =
  "Pick your consulate: the month NVC is scheduling, the immigrant visas it issued and where the interview pause stands, from the State Department.";
const PATH = "/consular-posts";
/** The two things people ask most about a consulate interview. */
const FAQS = [
  {
    q: "When will my consulate interview be scheduled?",
    a:
      "NVC schedules interviews at each consulate in the order cases became documentarily complete. State publishes the month each consulate is scheduling, and each consulate's page here works out when it should reach yours from how fast that month has moved there." +
      (pauseActive(CONSULAR_PAUSE) ? ` Most interviews have been paused since ${CONSULAR_PAUSE.sinceLabel}, with no end date named.` : ""),
  },
  {
    q: "What does documentarily complete mean?",
    a: "NVC has received and accepted the fees, the DS-260 and every civil document the case needs, so it can be scheduled for an interview. A preference case also needs a current priority date in the visa bulletin.",
  },
];

export const metadata: Metadata = withSocialCard(
  {
    // 63 characters with the brand: the brand gives way, the page's words stay (fitTitle's standing order).
    title: metadataTitle(fitTitle(TITLE, [(n) => n])),
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "consular-posts",
);

/** The posts behind at each of State's updates (listed less caught up): the newest against the one before, and the run. */
function behindFigure(history: ReadonlyArray<{ asOf: string; listed: number; caughtUp: number }>) {
  if (history.length < 2) return {};
  const behind = history.map((r) => ({ asOf: r.asOf, n: r.listed - r.caughtUp }));
  const now = behind[behind.length - 1]!;
  const before = behind[behind.length - 2]!;
  const trend = countTrend(now.n, before.n, `the ${longDate(before.asOf) ?? before.asOf} update`, "bad");
  return {
    trend,
    visual: <Spark values={behind.map((r) => r.n)} label="Posts behind at each State update" tips={behind.map((r) => `${longDate(r.asOf) ?? r.asOf}\n${formatInt(r.n)} behind`)} className={sparkInk(trend.tone)} />,
  };
}

/** Each listed post's rows in the search, where its name brings back it alone. */
function schedulingRows(posts: readonly PostSummary[]): Record<string, string> | undefined {
  if (!searchOn()) return undefined;
  const names = posts.flatMap((p) => (p.listed ? [p.listed] : []));
  return Object.fromEntries(posts.flatMap((p) => (p.listed && onlyName(p.listed, names) ? [[p.key, searchRows("iv-scheduling", { post: p.listed })]] : [])));
}

export default async function ConsularPostsPage() {
  // Visitors' own reports, as the hourly build counts them (scripts/lib_reported_summary.py): the page renders State's
  // figures without them.
  const [index, reports, summary, caughtHistory, sincePause, workPosts, issuedByMonth] = await Promise.all([
    getConsularIndex(),
    getEveryPostReports().catch(softFail("consular-posts.reports", null)),
    // The consulate steps from every case people reported (community sheets and reports, merged hourly).
    getReportedSummary().catch(softFail<ReportedSummary | null>("consular-posts.summary", null)),
    getCaughtUpHistory().catch(softFail("consular-posts.caughtUpHistory", [])),
    // The consulates where people report interviews held since the pause (the same hourly build).
    getSincePause().catch(softFail("consular-posts.sincePause", null)),
    getWorkPosts(),
    // The table's months, for its time frame. A failed read leaves the table on the newest 12, with no picker.
    getPostIssuedMonths().catch(softFail("consular-posts.issuedByMonth", null)),
  ]);
  // The caught-up count at each State update, the newest twelve: the figure's own history, by the same rule.
  const caughtLine = caughtHistory.slice(-12);
  const caughtFirst = caughtLine[0] ?? null;
  const consularSteps = summary ? stepsIn(summary.steps, "consular") : [];
  const { asOf, posts } = index;
  const listed = posts.filter((p) => p.now);
  const caughtUp = asOf ? listed.filter((p) => monthsBehind(p.now?.employment, asOf) === 0).length : 0;
  // The same twelve months one at a time, for the figure's line: each month's employment visas over every post.
  const issuedEachMonth = issuedByMonth
    ? issuedByMonth.months.map((m, i) => ({ m, n: Object.values(issuedByMonth.posts).reduce((a, p) => a + (p[i * 2] ?? 0), 0) }))
    : [];
  const employmentAbroad = index.issuedTo ? posts.reduce((a, p) => a + (p.employment ?? 0), 0) : null;
  // One chart per category of State's tool: employment, family preference and immediate relative.
  const behindIn = (cat: IvCategory): BarRow[] =>
    asOf
      ? listed
          .map((p) => ({ p, n: monthsBehind(p.now?.[cat], asOf) }))
          .filter((x): x is { p: (typeof listed)[number]; n: number } => x.n !== null && x.n > 0)
          .sort((a, b) => b.n - a.n)
          .map(({ p, n }) => {
            const yearly =
              cat === "employment"
                ? p.employment ? `; ${formatInt(p.employment)} employment visas a year` : ""
                : p.issued ? `; ${formatInt(p.issued)} immigrant visas a year, every class` : "";
            return {
              key: p.key,
              label: (
                <IntentLink href={`/consular-posts/${p.slug}`} className="link">
                  {p.name}
                </IntentLink>
              ),
              sub: `${interviewsClosed(p.slug) ? "Not holding interviews now. " : ""}Scheduling cases complete in ${p.now?.[cat].printed}${yearly}`,
              value: n,
              text: behindLabel(p.now?.[cat], asOf),
              tone: "yellow" as const,
              tip: `${p.name}\n${behindLabel(p.now?.[cat], asOf)}\nScheduling cases complete in ${p.now?.[cat].printed}`,
            };
          })
      : [];
  const behind = behindIn("employment");
  const charts = IV_CATEGORIES.map((cat) => ({ cat, rows: cat === "employment" ? behind : behindIn(cat) }));

  const newestIssued = issuedByMonth ? newestMonthRows(posts, issuedByMonth) : [];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="globe" />{" "}
        <h1 className={PAGE_TITLE}>US consulates and immigrant visas</h1>{" "}
        <p className="mt-4 max-w-3xl text-lg leading-relaxed text-muted-foreground">
          Waits differ by consulate, so pick yours to see the month the National Visa Center (NVC) is scheduling.
        </p>
        {pauseActive(CONSULAR_PAUSE) ? (
          <p className="mt-2 max-w-3xl text-lg leading-relaxed text-muted-foreground">
            {`Most interviews have been paused since ${CONSULAR_PAUSE.sinceLabel}.`}
          </p>
        ) : null}
      </header>

      {/* One's own consulate first: the picker, the pause, then every consulate's newest month. */}
      <InterviewPostPicker className="mt-6 scroll-mt-24" posts={listed.map((p) => ({ slug: p.slug, name: p.name }))} />{" "}
      <StageClosingBox stage="consular" source="consular-posts" className="mt-6 max-w-5xl" />{" "}
      <SearchParamsBoundary>
        <ConsularVisaCount posts={posts} byMonth={issuedByMonth} className="mt-6" />
      </SearchParamsBoundary>{" "}
      <ConsularPauseNote variant="full" className="mt-8" />{" "}
      {newestIssued.length ? (
        <PhonePart shutOn="both" title={`Visas each consulate issued in ${monthName(issuedByMonth!.months.at(-1)!)}`} line={`${formatInt(newestIssued.length)} consulates issued ${formatInt(newestIssued.reduce((n, r) => n + r.all, 0))} immigrant visas, ${formatInt(newestIssued.reduce((n, r) => n + r.employment, 0))} of them employment-based.`}>
          {/* The closed title names the part, so the table's own heading is for a screen reader. */}
          <NewestMonthByPost posts={posts} byMonth={issuedByMonth} className="mt-4 [&>h2]:sr-only [&>h2+p]:hidden" />
        </PhonePart>
      ) : null}{" "}
      <p className="mt-10 max-w-3xl text-base leading-relaxed text-muted-foreground">
        Here&apos;s where each consulate stands for employment, family preference and immediate relative cases, from
        the State Department&apos;s own records. In fiscal 2024, about one employment green card in three ended with an
        interview at a consulate abroad.
      </p>{" "}
      <InterviewsSincePause foldOnPhone data={sincePause} posts={posts} className="mt-10" />

      <FigureRow className="mt-8">
        <Figure kind="official"
          label="Caught up on paper"
          icon={<CheckCircleIcon weight="bold" className="text-primary-text" />}
          value={asOf ? `${caughtUp} of ${listed.length}` : "Not loaded"}
          visual={
            asOf && listed.length ? (
              <>
              <SplitBar
                parts={[
                  { value: caughtUp, tone: "good" },
                  { value: behind.length, tone: "wait" },
                  { value: listed.length - caughtUp - behind.length, tone: "none" },
                ]}
                label={`${caughtUp} of ${listed.length} posts are caught up on employment cases and ${behind.length} are behind`}
              />
              {caughtLine.length > 1 ? (
                <Sparkline
                  points={caughtLine.map((r) => r.caughtUp)}
                  label="Posts caught up at each State update"
                  tips={caughtLine.map((r) => `${longDate(r.asOf)}\n${formatInt(r.caughtUp)} caught up`)}
                  tone={caughtFirst && caughtUp < caughtFirst.caughtUp ? "bad" : caughtFirst && caughtUp > caughtFirst.caughtUp ? "good" : "neutral"}
                  className="mt-2 h-10"
                />
              ) : null}
              </>
            ) : undefined
          }
          note={asOf ? `posts scheduling employment cases completed this month, State's update of ${longDate(asOf)}` : undefined}
          trend={
            caughtFirst && caughtLine.length > 1 && caughtFirst.asOf !== asOf
              ? {
                  text: `${caughtFirst.caughtUp} of ${caughtFirst.listed} on ${longDate(caughtFirst.asOf)}`,
                  dir: caughtUp > caughtFirst.caughtUp ? "up" : caughtUp < caughtFirst.caughtUp ? "down" : "level",
                  tone: caughtUp > caughtFirst.caughtUp ? "good" : caughtUp < caughtFirst.caughtUp ? "bad" : "neutral",
                }
              : undefined
          }
        />{" "}
        <Figure kind="official"
          label="Behind on employment cases"
          icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
          value={formatInt(behind.length)}
          note={asOf ? `posts scheduling cases completed in an earlier month` : undefined}
          {...behindFigure(caughtLine)}
        />{" "}
        <Figure kind="official"
          label="Employment visas issued abroad"
          icon={<StampIcon weight="bold" className="text-primary-text" />}
          value={employmentAbroad === null ? "Not available" : formatInt(employmentAbroad)}
          visual={
            employmentAbroad !== null && issuedEachMonth.length > 1 ? (
              <Spark
                values={issuedEachMonth.map((x) => x.n)}
                label="Employment visas issued each month"
                className="text-data-info-ink"
                tips={issuedEachMonth.map((x) => `${monthName(x.m)}\n${formatInt(x.n)} visas`)}
              />
            ) : undefined
          }
          note={
            employmentAbroad === null
              ? "State's monthly tables of the visas each consulate issued couldn't be read just now. The count comes back with the next refresh."
              : index.issuedFrom && index.issuedTo
              ? `${monthName(index.issuedFrom)} to ${monthName(index.issuedTo)}. ${monthName(index.issuedTo)} is the newest month State has posted: it posts each month's issuances months later`
              : undefined
          }
        />
      </FigureRow>

      {charts.some((c) => c.rows.length) ? (
        <FigurePlate
          title="How far back each post is scheduling cases"
          subject={asOf ? `State's update of ${longDate(asOf)}` : ""}
          caption="Pick a category. Each bar is how many months before State's update the post's cases in that category were completed. It's NVC's paperwork queue: a post at zero has no backlog on paper, and a post holding no interviews can still read zero. K-1 fiancé(e) visas aren't in State's tool: a K-1 is a nonimmigrant visa, and the tool lists immigrant visas only."
          source="U.S. Department of State, IV Scheduling Status Tool"
          className="mt-10"
        >
          <PanelTabs
            label="Category of immigrant visa"
            tabs={charts.map(({ cat, rows }) => ({
              id: `behind-${cat}`,
              label: IV_CATEGORY_LABEL[cat],
              panel: rows.length ? (
                <>
                  <BarRows
                    inline
                    rows={rows}
                    id={`behind-${cat}-rows`}
                    label={`Months back each post is scheduling ${IV_CATEGORY_LABEL[cat].toLowerCase()} cases`}
                  />{" "}
                  <ListPages
                    listId={`behind-${cat}-rows`}
                    total={rows.length}
                    perPage={60}
                    phonePerPage={10}
                    paramKey={`posts-${cat}`}
                    noun="posts"
                  />
                </>
              ) : (
                <p className="text-base text-muted-foreground">Every post is caught up on paper in this category.</p>
              ),
            }))}
          />
        </FigurePlate>
      ) : null}

      <NivByPost pages={new Map([...posts, ...workPosts].map((p) => [p.key, p.slug]))} className="mt-10" />{" "}
      {reports ? <ReportedPosts foldOnPhone busiest={reports.busiest} postMonths={reports.postMonths} today={reports.all.today} posts={posts} className="mt-10" /> : null}{" "}
      {consularSteps.some((st) => st.median !== null) ? (
        <PhonePart title="How long the consulate steps took, as people report it" line={`${consularSteps.filter((s) => s.median !== null).length} steps timed from people's cases.`} row className="sm:mt-0">
          <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
            <section className="mt-10" aria-labelledby="reported-steps-h">
              <h2 id="reported-steps-h" className={SECTION_TITLE}>
                How long the consulate steps took, as people report it
              </h2>{" "}
              <StepFrame today={summary!.today} held={await stepHeld(consularSteps.map((s) => s.id))}>
                <FramedSteps steps={stepNames(consularSteps)} from={{ basis: "employment" }} allHref="/green-card-timelines" placeNames={Object.fromEntries(posts.map((p) => [p.slug, p.name]))}>
                  <StepFigures
                    steps={consularSteps}
                    allHref="/green-card-timelines"
                    placeNames={Object.fromEntries(posts.map((p) => [p.slug, p.name]))}
                    className="mt-5"
                  />
                </FramedSteps>
              </StepFrame>{" "}
              <FinePrint summary="How these are counted" className="mt-3">
                <p>
                  Every consulate together, from what people posted publicly and shared here, each person once, over the cases that
                  finished each step in the last 6 months (12 when 6 hold too few). When more than half of a step&apos;s cases
                  are at one consulate, the step names it. Each consulate&apos;s page has its own.
                </p>
              </FinePrint>
            </section>
          </div>
        </PhonePart>
      ) : null}

      <PhonePart title="Every consulate" line={`${formatInt(posts.length)} consulates, each with its scheduling months.`} className="max-sm:mt-3">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section className="mt-12" aria-labelledby="every-post" data-embed="consular-posts">
            <h2 id="every-post" className={SECTION_TITLE}>
              Every consulate
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base text-muted-foreground">
              The month NVC is scheduling in each category, and the immigrant visas each post issued in the newest 12 months
              State has published, or the months you pick at the top of the page. A post&apos;s page has its history.
            </p>{" "}
            <p className="text-base">
              <IntentLink href="/case-search?programs=iv-issued" className="link inline-flex min-h-11 items-center font-bold">
                Search immigrant visas by consulate, class and month
              </IntentLink>
            </p>
            <div className="mt-5">
              <SearchParamsBoundary>
                <ConsularPostsTable posts={posts} asOf={asOf} byMonth={issuedByMonth} rowsFor={schedulingRows(posts)} />
              </SearchParamsBoundary>
            </div>
          </section>
        </div>
      </PhonePart>

      {/* A second long list of links: behind its own handle on a phone, as the list above it is. */}
      {workPosts.length ? (
        <PhonePart shutOn="both" title="Work, student and visitor visa consulates" line={`${formatInt(workPosts.length)} consulates, each with its own page.`} row>
          <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
            <WorkPostList posts={workPosts} className="mt-12" />
          </div>
        </PhonePart>
      ) : null}

      <FinePrint summary="How to read State's table" className="mt-8">
        <p className="max-w-3xl text-base leading-relaxed">
          State&apos;s own words: the tool shows{" "}
          <q>
            the documentarily complete month and year for which NVC is scheduling most interviews in your classification
            at the selected U.S. embassy or consulate.
          </q>{" "}
          <KeepWhole>
            {"A case is documentarily complete once NVC has the fees, the DS-260 and every document. Compare that " +
              "month with yours: if the post's month is later, NVC is scheduling cases like yours. A preference " +
              "case also needs a current priority date in the"}
          </KeepWhole>{" "}
          <Link href="/visa-bulletin" className="link">
            visa bulletin
          </Link>
          . State updates the table monthly, and the Internet Archive&apos;s copies fill the earlier months.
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
      {/* Before a case reaches a consulate it waits at the National Visa Center: NVC's own two figures this week. */}
      <NvcNow foldOnPhone className="mt-12" />{" "}
      <PhonePart title="Questions about the interview" className="max-sm:mt-3">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section aria-labelledby="interview-questions" className="mt-12">
            <JsonLdScript schema={getFAQPageSchema(FAQS)} />
            <h2 id="interview-questions" className={SECTION_TITLE}>
              Questions about the interview
            </h2>{" "}
            <div className="mt-4">
              <FaqList items={FAQS} openFirst={false} />
            </div>
          </section>
        </div>
      </PhonePart>{" "}
      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/guides/immigrant-visa-interview-pause", label: "The interview pause, explained", note: "what changed, who it reaches, and the court cases" },
          { href: "/visa-issuances", label: "Visas issued abroad", note: "every category, month by month" },
          { href: "/nvc-waiting-list", label: "NVC waiting list", note: "how many wait at the consular stage" },
          { href: "/221g-administrative-processing", label: "221(g) administrative processing", note: "how long it takes, and what to do" },
          { href: "/ceac-visa-status", label: "CEAC visa status", note: "what each word on State's status page means" },
        ]}
      />
      <GuidesFor page="/consular-posts" skip={["immigrant-visa-interview-pause"]} />{" "}
      <DataProvenance datasets={["iv-scheduling", "visa-issuances", "niv-issuances", "nvc-timeframes"]} />
    </div>
  );
}
