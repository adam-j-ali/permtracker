import { UpdatesHere } from "@/components/updates/UpdatesHere";
import { PhoneFold } from "@/components/ui/phone-fold";
import { PhonePart } from "@/components/ui/phone-part";
import { SectionFold } from "@/components/ui/section-fold";
import { ReportedRowsLink } from "@/components/community/ReportedRowsLink";
import { StepPlacesSection } from "@/components/community/StepPlacesSection";
import { packStepPlaces } from "@/lib/stepPlaces";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { queryStatic } from "@/lib/convexStatic";

import { isOtherForm, openForms } from "@convex/lib/formTimeline";
import { ASYLUM_TIMELINES_OPEN } from "@convex/lib/asylumTimeline";
import { api } from "@convex/_generated/api";
import { I130ByFilingMonth } from "@/components/community/I130ByFilingMonth";
import { HeldStatusWaits } from "@/components/community/HeldStatusWaits";
import { InterviewShares } from "@/components/community/InterviewShares";
import { BoardTableDrawn } from "@/components/community/BoardTableDrawn";
import { PriorityDateCohorts } from "@/components/community/PriorityDateCohorts";
import { ShareTimeline } from "@/components/community/ShareTimeline";
import { FoldCaret } from "@/components/data/Fold";
import {
  AccountCodes,
  BoardKey,
  ContactOutcomes,
  BiometricsLine,
  CoveredInterviewLine,
  FamilyInterviewLine,
  RecentApprovals,
  NoidLine,
  RfeBars,
  BesideTheCase,
  ThirdFta0Line,
  ThirtyDayLine,
  WhoIsWaiting,
} from "@/components/community/TimelineBoard";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { TimelinePictureLink } from "@/components/tools/TimelinePictureLink";
import { BOARD_OPENS_AT, METRIC_MIN_N, OFFICE_LIST_OPENS_AT, shareProgress, TIMELINE_LAG } from "@/lib/communityTimeline";
import { officeByCode, officeHref } from "@/lib/uscisOffices";
import { ReportedOverview } from "@/components/community/ReportedOverview";
import { getReportedOverview } from "@/lib/db/communityReports";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { FinePrint } from "@/components/data/FinePrint";
import { NoteBanner } from "@/components/ui/note";
import { HowSoon } from "@/components/community/HowSoon";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { softFail } from "@/lib/softRead";
import { orList } from "@/lib/describe";
import { easternDay } from "@/lib/time";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { agencyStepNotes } from "@/lib/agencyStepNotes";
import { waitPapers } from "@/lib/uscisPosted";
import { formatAsOf } from "@/lib/dolFormat";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { StepsByStage } from "@/components/community/StepFigures";
import { STAGE_GROUPS } from "@/lib/stepStages";
import { getFamilySummary, getReportedSummary, getStepChoices, getStepPlaces, howSoonHeld } from "@/lib/db/reportedSummary";
import { formatInt } from "@/lib/format";
import { CONSULATE_SIDE } from "@/lib/formSteps";
import { stillWaitingShort, typicalWords } from "@/lib/stepTimes";
import { howSoonFigure, stepTrend, windowText, type ReportedSummary, type SideFigure } from "@/lib/reportedSummary";
import { ShareFirstGate } from "@/components/community/ShareFirst";
import { StepBothSources } from "@/components/community/StepBothSources";
import { DataProvenance } from "@/components/data/DataProvenance";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { hasStepTimes, SampleStepTimes, stepTimesLine } from "@/components/uscis/SampleStepTimes";
import { getStepMarks } from "@/lib/db/stepMarks";
import { getSampleSteps } from "@/lib/db/uscisSample";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { WaitBars } from "@/components/data/WaitBars";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * Green card timelines, as the people waiting report them.
 *
 * Every figure counts every case people reported, from every source we read
 * (REPORTED_PLACES in src/lib/reportedCases.ts, and the timelines shared
 * here), each person once: the hourly build works them out
 * (scripts/lib_reported_summary.py) over the cases that finished each step in
 * the last 6 months, so past years never outvote this one. The timelines
 * shared here are the checked part, and keep their own board, RFE reasons,
 * account codes and contacts, which only their form asks about.
 * No case number, no employer and no exact PERM date appears here: a row is a
 * filing month and days since filing. The board lists rows only once enough
 * people have chosen to share, so no one row stands alone. Every timeline is
 * checked before it counts (convex/communityTimelines.ts), and the form to add
 * one sits near the top: no account and no case number needed.
 *
 * Every figure is the hourly build's summary (`getReportedSummary`). The shared timelines' own list, RFE reasons,
 * account codes and contacts come from one public Convex query (`communityTimelines.board`), which returns only
 * what this page prints; a failed read of either is named on the page rather than failing the route.
 */

// The searched phrase first (Search Console, Nov 2026: "green card timeline", "perm timeline tracker").
const TITLE = "PERM and Green Card Timeline Tracker";
// The places in kinds, not one by one: the full list (REPORTED_PLACES, said in the questions below) passed the 155
// characters a search result shows once Discord's servers joined it (Dec 14 2026).
const DESCRIPTION =
  "A PERM timeline tracker: the days each step took on the way to the green card, from cases people posted publicly and shared here.";
const PATH = "/green-card-timelines";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "green-card-timelines");

export const revalidate = 21600;

type Board = Awaited<ReturnType<typeof fetchBoard>>;

async function fetchBoard() {
  // The day is only the cache key, so a new day reads a new board (the server ends the week itself). A failed first
  // read of a new day falls back to the plain board, whose key never changes and whose week names its own days.
  return queryStatic(api.communityTimelines.board, { today: easternDay(Date.now()) }, revalidate).catch((error: unknown) => {
    softFail("green-card-timelines/page.fetchBoard(today)", null)(error);
    return queryStatic(api.communityTimelines.board, {}, revalidate);
  });
}


/** The questions people ask about this page, with answers that hold whatever the counts are. */
const FAQS = [
  {
    q: "Where do these figures come from?",
    a: "From what people posted publicly about their own cases and shared here. Each person counts once: two reports join only when three of their dates match. Each step counts the cases that finished it in the last 6 months, or 12 when 6 hold too few, so older years don't outvote this one. No name, username or message is shown.",
  },
  {
    q: "Are these USCIS's processing times?",
    a: "No. USCIS publishes its own times across every case, and they're on this site's USCIS processing times page. These are dates people typed in about their own case, so they say what those people saw. USCIS publishes nothing case by case, which is why this page exists.",
  },
  {
    q: "How do I add my I-485 or I-140 timeline?",
    a: "Open \"Add your dates\" on this page or on your USCIS office's page, pick the office and type the dates that have happened. It needs no account and no case number. Your browser keeps a key so you can edit or remove it later, and an edit code moves it to another device.",
  },
  {
    q: "Who can see my timeline?",
    a: `We check each timeline before it counts. After that your dates count in the anonymous medians beside every other source, and a figure shows once ${METRIC_MIN_N} cases have finished the step. A row of your own is listed only if you tick the box, and only once ${BOARD_OPENS_AT} people have shared (${OFFICE_LIST_OPENS_AT} for one office's list). A row is the month you filed and the days each step took. A case number, an employer or an exact PERM date never shows.`,
  },
  {
    q: "Can I see timelines for one USCIS field office?",
    a: `Yes. Each office's page lists the timelines shared from it once ${OFFICE_LIST_OPENS_AT} people there have shared, with the days from filing the I-485 to biometrics, the interview and the green card.`,
  },
];

/** The address that opens "how soon" (below) on a step over the last so many months; its other two picks stay as they open. */
const howSoonHref = (step: string, months: 1 | 6 | 12) => `?step=${step}&time=${months}#how-soon`;

/**
 * The headline: the three steps people ask about most, each against the 6 months before. The count of cases is the
 * lede's and the last 30 days' green cards sit with the week's approvals (Nov 23 2026: five cells here buried the
 * durations, and the lede already gave the count on the same screen).
 */
function Headline({ summary, pickable }: { summary: ReportedSummary; pickable: ReadonlySet<string> }) {
  // Each figure opens "how soon" on its own step, over its own window.
  const pick = (s: { id: string; windowDays: number | null }, label: string) =>
    pickable.has(s.id) ? (
      <IntentLink href={howSoonHref(s.id, (s.windowDays ?? 0) > 200 ? 12 : 6)} className="link inline-flex min-h-11 items-center text-sm font-semibold">
        Pick a time frame<span className="sr-only">{`: ${label}`}</span>
      </IntentLink>
    ) : undefined;
  const step = (id: string) => summary.steps.find((s) => s.id === id && s.median !== null);
  const gc = step("i485-gc");
  const perm = step("perm");
  const i140 = step("i140-premium");
  if (!gc && !perm && !i140) return null;
  // The three bars share one scale from day zero.
  const max = Math.max(...[gc, perm, i140].map((s) => s?.median ?? 0));
  const bar = (s: NonNullable<typeof gc>) => <WaitBars label={s.label} rows={[{ key: s.id, days: s.median! }]} max={max} className="max-w-36" />;
  const half = (s: NonNullable<typeof gc>) =>
    [s.p25 !== null && s.p75 !== null ? `, ${typicalWords(s.p25, s.p75)}` : "", s.open ? `. ${stillWaitingShort(s.open)}` : ""].join("");
  return (
    <FigureRow className="mt-8">
      {gc ? (
        <Figure kind="community"
          label="I-485 filed to green card"
          value={`${formatInt(gc.median!)} days`}
          more={pick(gc, "I-485 filed to green card")}
          trend={stepTrend(gc) ?? undefined}
          visual={bar(gc)}
          note={`median of ${formatInt(gc.n)} decided in ${windowText(gc.windowDays)}${gc.before ? ", against the 6 months before" : ""}${half(gc)}`}
        />
      ) : null}
      {perm ? (
        <Figure kind="community"
          label="PERM filed to decided"
          value={`${formatInt(perm.median!)} days`}
          more={pick(perm, "PERM filed to decided")}
          trend={stepTrend(perm) ?? undefined}
          visual={bar(perm)}
          note={`median of ${formatInt(perm.n)} decided in ${windowText(perm.windowDays)}${perm.before ? ", against the 6 months before" : ""}${half(perm)}`}
        />
      ) : null}
      {i140 ? (
        <Figure kind="community"
          label="PERM-based I-140 with premium"
          value={`${formatInt(i140.median!)} days`}
          more={pick(i140, "PERM-based I-140 with premium")}
          trend={stepTrend(i140) ?? undefined}
          visual={bar(i140)}
          note={`median of ${formatInt(i140.n)} decided in ${windowText(i140.windowDays)}${i140.before ? ", against the 6 months before" : ""}${half(i140)}`}
        />
      ) : null}
    </FigureRow>
  );
}

// The family section's stages, named for it: the employment-based ones above use the same steps.
const FAMILY_STAGES = STAGE_GROUPS.map((s) => ({ ...s, title: `${s.title}, family-based` }));

/** What a person can share here, as the lead names it. */
const SHARED_CASES = [
  "an I-140",
  "an I-485",
  ...openForms().filter((f) => !isOtherForm(f.id)).map((f) => f.one),
  ...(ASYLUM_TIMELINES_OPEN ? ["an asylum case (I-589)"] : []),
  ...(openForms().some((f) => isOtherForm(f.id)) ? ["another USCIS form"] : []),
];

/** Where the asylum timelines' own figures are: this page's are green card cases alone. */
const ASYLUM_LINE = (
  <p className="mt-3 text-base leading-relaxed text-soft">
    <Link href="/uscis-processing-times/i-589" className="link">
      How long asylum cases take
    </Link>{" "}
    <KeepWhole>{"has a page of its own, for the I-589."}</KeepWhole>
  </p>
);

export default async function GreenCardTimelinesPage() {
  const [board, posted, reported, summary, stepTimes, family, marks, stepChoices, stepPlaces] = await Promise.all([
    fetchBoard().catch(softFail<Board | null>("green-card-timelines/page.fetchBoard", null)),
    // USCIS's own posted times for the work permit and advance parole, beside people's reports. A failed read loses only that line.
    getUscisPosted().catch(softFail("green-card-timelines/page.getUscisPosted", null)),
    // Every source's reported cases at a glance. A failed read loses only that section.
    getReportedOverview().catch(softFail("green-card-timelines/page.getReportedOverview", null)),
    // Every figure over every source (the hourly build's summary). Without it the page falls back to the shared timelines'.
    getReportedSummary().catch(softFail<ReportedSummary | null>("green-card-timelines/page.getReportedSummary", null)),
    // How long each step takes from the receipts our sample watches move, shown beside the reports (plan N27 E).
    getSampleSteps().catch(softFail("green-card-timelines/page.getSampleSteps", null)),
    // Family-based cases, kept apart from every employment-based figure (Nov 29 2026). A failed read loses only them.
    getFamilySummary().catch(softFail<ReportedSummary | null>("green-card-timelines/page.getFamilySummary", null)),
    // The agencies' own figures and ours for the same spans, drawn on the employment-based steps' bars.
    getStepMarks(["pwd", "perm", "i140", "i485", "h1b"]),
    getStepChoices().catch(softFail("green-card-timelines/page.getStepChoices", null)),
    getStepPlaces().catch(softFail("green-card-timelines/page.getStepPlaces", null)),
  ]);
  const soonStep = summary?.steps.find((s) => s.id === "i485-gc" && s.within);
  // The steps "how soon" can be opened on: none until it's drawn.
  const soonHeld = soonStep && stepChoices ? await howSoonHeld(soonStep.id, stepChoices.steps) : undefined;
  const pickable = new Set(soonStep && stepChoices ? stepChoices.steps.map((c) => c.id) : []);
  const monthLinks = {
    greenCards: pickable.has("i485-gc") ? howSoonHref("i485-gc", 1) : undefined,
    perm: pickable.has("perm") ? howSoonHref("perm", 1) : undefined,
  };
  const familySteps = family ? family.steps.filter((s) => s.median !== null) : [];
  // What each part shut on a phone says under its title: the figure people open it for.
  const familyLead = familySteps.find((s) => s.id === "i485-gc") ?? familySteps[0];
  const familyLine = familyLead ? `${familyLead.label}: half within ${formatInt(familyLead.median!)} days.` : "Counted on their own.";
  const waitingLead = summary?.waiting.open ? summary.waiting.byStage.filter((s) => !/received/i.test(s.label)).sort((a, b) => b.count - a.count)[0] : undefined;
  const waitingLine = waitingLead ? `${waitingLead.label}: ${formatInt(waitingLead.count)} of the ${formatInt(summary!.waiting.heard)} people heard from.` : "By step, category and country.";
  const rfeLead = board?.rfe.total ? board.rfe.byReason[0] : undefined;
  const rfeLine = rfeLead ? `${formatInt(board!.rfe.total)} reported. The most common reason: ${rfeLead.label}.` : board?.rfe.total ? `${formatInt(board.rfe.total)} reported.` : "How they ended.";
  const besideLine = (side: readonly SideFigure[] | undefined) => {
    const first = side?.find((s) => s.median !== null);
    return first ? `${first.label}: half within ${formatInt(first.median!)} days.` : undefined;
  };
  const caseSide = summary?.side?.filter((s) => !CONSULATE_SIDE.has(s.id));
  const consulateSide = summary?.side?.filter((s) => CONSULATE_SIDE.has(s.id));
  // The agencies' own line under a step nobody has reported yet (the H-1B and its LCA, Nov 25 2026).
  const agencyNotes = agencyStepNotes(posted ? { published: posted.published, newest: posted.newest } : null);
  const papers = waitPapers(posted);
  const month = summary
    ? { greenCards: summary.headline.greenCards30, i140s: summary.headline.i140s30, perm: summary.headline.perm30 }
    : null;
  // Optional chaining: a backend older than Nov 11 2026 sends no `offices`.
  const offices = (board?.offices ?? []).flatMap((o) => {
    const office = officeByCode(o.code);
    const href = officeHref(o.code);
    return office && href ? [{ name: office.name, href: `${href}#timelines`, shared: o.shared }] : [];
  });
  const faqSchema = getFAQPageSchema(FAQS);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={faqSchema} />
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="after" />{" "}
        <h1 className={PAGE_TITLE}>Reported green card timelines</h1>{" "}
        {/* Two lines on a wide screen. The places the cases come from are "Where they were reported", further down. */}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {summary
            ? `How long each step from PERM to the green card took, from ${formatInt(summary.headline.cases)} employment-based cases people reported themselves, each person once.`
            : "How long each step from PERM to the green card took, as the people who went through it reported it."}
        </p>{" "}
        <p className="mt-1 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            To date your own case, use the{" "}
            <Link href="/tools/green-card-timeline" className="link">
              timeline calculator
            </Link>
            .
        </p>
      </header>

      {summary ? <Headline summary={summary} pickable={pickable} /> : null}

      {/* The page's action right under the answer cards, still near the top of a phone's screen. */}
      {board || summary ? (
        <section className="mt-6 max-w-3xl" aria-labelledby="add-h">
          <h2 id="add-h" className="sr-only">
            Add yours
          </h2>{" "}
          <p className="text-base leading-relaxed text-soft">
            <KeepWhole>
              {`Waiting on ${orList(SHARED_CASES)}? Add your dates. It takes a minute, with no account and no case ` +
                "number, and we check each timeline before it counts."}
            </KeepWhole>
          </p>{" "}
          <ShareTimeline
            asylum
            sharePath="/green-card-timelines"
            shareLabel="the green card timelines"
            progress={board && board.total > 0 ? shareProgress(board, "the board's list") : undefined}
            className="mt-3"
          />{" "}
          {ASYLUM_TIMELINES_OPEN ? ASYLUM_LINE : null}
        </section>
      ) : null}


      {board || summary ? (
        <>
          {/* Soft grounds by meaning (round 3, Oct 15 2026): the record in sage,
              what's shared in green, RFEs in the waiting yellow. */}
          {summary || !board ? null : (
          <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3 [&>*]:min-w-0" aria-label="The record so far">
            <div className="bg-sage p-5 border-2 shadow-hard border-border">
              <p className="text-sm text-muted-foreground">Timelines added</p>{" "}
              <p className="mt-1 font-heading text-3xl font-bold tabular-nums">{board.total.toLocaleString("en-US")}</p>
            </div>{" "}
            <div className="bg-soft-good p-5 border-2 shadow-hard border-border">
              <p className="text-sm text-muted-foreground">Shared on the public board</p>{" "}
              <p className="mt-1 font-heading text-3xl font-bold tabular-nums">{board.shared.toLocaleString("en-US")}</p>
            </div>{" "}
            <div className="bg-soft-wait p-5 border-2 shadow-hard border-border">
              <p className="text-sm text-muted-foreground">RFEs reported</p>{" "}
              <p className="mt-1 font-heading text-3xl font-bold tabular-nums">{board.rfe.total.toLocaleString("en-US")}</p>
            </div>
          </section>
          )}

          {/* No week when the page fell back to the plain board. The last 30 days sit under the week's. */}
          {summary?.week ? (
            <RecentApprovals recent={summary.week} month={month} links={monthLinks} />
          ) : board?.recent ? (
            <RecentApprovals recent={board.recent} month={month} links={monthLinks} atLeast />
          ) : month ? (
            <ThirtyDayLine month={month} links={monthLinks} className="mt-8 max-w-3xl" />
          ) : null}{" "}

          <section className="mt-10" aria-labelledby="stages-h" data-embed="reported-timelines">
            <h2 id="stages-h" className={SECTION_TITLE}>
              How long each step took
            </h2>{" "}
            {summary ? (
              <>
                {/* Whose cases these are stays open, above the bars; how to read a bar is a fold under them. */}
                <p className="mt-2 max-w-2xl text-base text-muted-foreground">
                  These are employment-based
                  cases, except the consulate steps, which count every kind of visa.{" "}
                  {familySteps.length ? "Family-based cases have their own figures below." : "Family-based cases aren't counted in them."}
                </p>
                <div className="mt-5">
                  <ShareFirstGate>
                    <StepsByStage steps={summary.steps} marks={marks} agency={agencyNotes} shareHref="#share" />
                  </ShareFirstGate>
                </div>{" "}
                <FinePrint summary="How to read the bars" className="mt-3">
                  <p>
                    Each bar runs from day zero to the day half the cases were done. Each step
                    counts the cases that finished it in the last 6 months, or 12 when 6 hold too few, so older years
                    don&apos;t outvote this one. The small bars at the right end of a row are the median by the month each
                    case finished.
                  </p>
                </FinePrint>{" "}
                {besideLine(caseSide) ? (
                  <PhonePart title="RFEs, H-4 and student papers, and denials" line={besideLine(caseSide)} className="mt-8 sm:mt-0">
                    <div className="max-sm:[&>div]:mt-4 max-sm:[&>div>h3]:sr-only">
                      <BesideTheCase side={caseSide} />
                    </div>
                  </PhonePart>
                ) : null}{" "}
                {besideLine(consulateSide) ? (
                  <PhonePart title="The consulate interview and after" line={besideLine(consulateSide)} row className="sm:mt-0">
                    <div className="max-sm:[&>div]:mt-4 max-sm:[&>div>h3]:sr-only">
                      <BesideTheCase side={consulateSide} title="The consulate interview and after" />
                    </div>
                  </PhonePart>
                ) : null}{" "}
                {soonStep && stepChoices ? (
                  <PhonePart title="Pick any step and any time" line={`${formatInt(stepChoices.steps.length)} steps: how soon people got each one.`} row className="sm:mt-0">
                    <div id="how-soon" className="mt-10 scroll-mt-24 max-sm:mt-4">
                      <h3 className="font-heading text-xl font-bold sm:text-2xl max-sm:sr-only">Pick any step and any time</h3>{" "}
                      <p className="mt-2 mb-4 max-w-2xl text-base text-muted-foreground">
                        How soon people got it: the last month, one month, or your own dates.
                      </p>{" "}
                      <SearchParamsBoundary>
                        <HowSoon step={soonStep} figure={howSoonFigure(soonStep)} choices={stepChoices.steps} today={stepChoices.today} held={soonHeld} />
                      </SearchParamsBoundary>
                    </div>
                  </PhonePart>
                ) : null}{" "}
                <p className="mt-6 max-w-3xl text-base leading-relaxed">
                  What each step means, and what to do while you wait:{" "}
                  <Link href="/guides/i485-timeline-each-step" className="link font-bold">
                    <KeepWhole>{"the I-485 timeline"}</KeepWhole>
                  </Link>
                  ,{" "}
                  <Link href="/guides/ead-and-advance-parole-timelines" className="link font-bold">
                    the work permit and advance parole
                  </Link>
                  ,{" "}
                  <Link href="/guides/i485-transferred-to-field-office" className="link font-bold">
                    a transfer to a field office
                  </Link>{" "}
                  and{" "}
                  <Link href="/guides/i485-interview-to-green-card" className="link font-bold">
                    the wait after the interview
                  </Link>
                  .
                </p>
              </>
            ) : (
              // Every figure here is the hourly build's (scripts/lib_reported_summary.py): without it there's none.
              <NoteBanner alert className="mt-4 max-w-2xl">
                <p>The step figures can&apos;t be read right now. Try again in a few minutes.</p>
              </NoteBanner>
            )}{" "}
            {papers && (papers.ead || papers.ap) ? (
              <p className="mt-5 max-w-2xl text-base leading-relaxed">
                {keepWhole(`USCIS's own posted times, as of its ${formatAsOf(papers.published)} posting: ${[
                  papers.ead ? `${papers.ead.months} months for a work permit based on a pending I-485, at the ${papers.ead.office}` : null,
                  papers.ap ? `${papers.ap.months} months for advance parole` : null,
                ]
                  .filter(Boolean)
                  .join(", and ")}. Each is the time within which it decided 8 cases in 10.`)}{" "}
                <Link href="/uscis-processing-times" className="link font-bold">
                  Every time USCIS posts
                </Link>
              </p>
            ) : null}
          </section>

          {familySteps.length ? (
            <section className="mt-10 max-sm:mt-0" aria-labelledby="family-h">
              <SectionFold headingId="family-h" title="Family-based cases" line={familyLine}>
                <p className="mt-2 max-w-2xl text-base text-muted-foreground">
                  The same steps for people whose green card comes through a relative, counted on their own and never in
                  the employment-based figures above.
                </p>{" "}
                <div className="mt-5">
                  {/* Its stages named apart, so the page never holds two headings with the same words. */}
                  <ShareFirstGate>
                    <StepsByStage steps={familySteps} agency={agencyNotes} stages={FAMILY_STAGES} shareHref="#share" />
                  </ShareFirstGate>{" "}
                  {/* The I-485's RFEs alone: a family case has no I-140, and its H-4 papers aren't part of it. */}
                  <BesideTheCase
                    side={family?.side?.filter((s) => s.id.startsWith("i485-rfe-"))}
                    title="I-485 RFEs, family-based"
                  />{" "}
                  <BesideTheCase side={family?.side?.filter((s) => CONSULATE_SIDE.has(s.id))} title="The consulate interview and after, family-based" />{" "}
                  {family?.i130Months ? <I130ByFilingMonth months={family.i130Months} asOf={family.today} /> : null}
                </div>
              </SectionFold>
            </section>
          ) : null}

          <StepPlacesSection data={stepPlaces ? packStepPlaces(stepPlaces) : null} start="employment:i485-gc" foldOnPhone foldOnWide />{" "}
          <HeldStatusWaits rows={summary?.heldStatuses} frames={summary?.heldStatusFrames} />{" "}
          {hasStepTimes(stepTimes) ? (
            <PhonePart title="Step times from the receipts we watch" line={stepTimesLine(stepTimes)} row shutOn="both">
              <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
                <SampleStepTimes doc={stepTimes} reported={summary?.steps ?? []} />
              </div>
            </PhonePart>
          ) : null}{" "}
          {/* People with your priority date (N27 Q.2): asked in the groups as "PD Nov 2024, has anyone got their EAD?" */}
          <PhonePart
            title="People with your priority date"
            line={summary?.waiting.open ? `${formatInt(summary.waiting.heard)} people heard from in the last year.` : "Pick your category, country and month."}
            className="mt-12 sm:mt-0"
          >
            <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
              <PriorityDateCohorts />
            </div>
          </PhonePart>{" "}

          <section className="mt-12 max-sm:mt-0" aria-labelledby="waiting-h">
            <SectionFold headingId="waiting-h" title="Who&apos;s waiting, and where" line={waitingLine}>
              <p className="mt-2 max-w-2xl text-base text-muted-foreground">
                {summary?.waiting.open
                  ? `The ${formatInt(summary.waiting.heard)} people heard from in the last year, at the furthest step each reported, then by category and country.`
                  : "Each timeline at the furthest step it reports, by category and country."}
              </p>{" "}
              <FinePrint summary="Who's counted" className="mt-1">
                <p>
                  {summary?.waiting.open
                    ? "Someone who last posted two years ago isn't counted as still waiting. Counts only, so no line can be traced to a person."
                    : "Counts only, from every timeline here, so no line can be traced to a person."}
                </p>
              </FinePrint>
              <div className="mt-5">
                {summary?.waiting.open ? (
                  <WhoIsWaiting waiting={summary.waiting} total={summary.waiting.heard} noun={["person", "people"]} />
                ) : /* Optional chaining: a backend older than this page sends no `waiting`. */ board?.waiting?.open ? (
                  <WhoIsWaiting waiting={board.waiting} total={board.total} />
                ) : board ? (
                  <p className="text-base text-muted-foreground">
                    Opens at {board.opensAt} timelines, like the board. {board.total.toLocaleString("en-US")} so far.
                  </p>
                ) : null}
              </div>
            </SectionFold>
          </section>

          <PhonePart title="Every case people reported, from every source" line={reported ? `${formatInt(reported.people)} people\u2019s cases, each counted once.` : undefined} row>
            <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
              <ReportedOverview overview={reported} counted={summary?.headline.cases ?? null} />
            </div>
          </PhonePart>{" "}

          {board ? (
          <>
          <section className="mt-12 max-sm:mt-0" aria-labelledby="board-h">
            <SectionFold headingId="board-h" title="Timelines shared here" line={`${formatInt(board.total)} shared on this site, ${formatInt(board.shared)} of them listed.`}>
              <p className="mt-2 max-w-2xl text-base text-muted-foreground">
                {`${formatInt(board.total)} ${board.total === 1 ? "timeline was" : "timelines were"} shared on this site and checked by us before ${board.total === 1 ? "it counts" : "they count"}, and ${formatInt(board.shared)} of them chose to be listed. They join the figures above five at a time, so no figure gives one person away. The RFE reasons, account updates and contacts below come only from these, because only this form asks.`}
              </p>{" "}
              {board.open ? (
                <>
                  <p className="mt-2 max-w-2xl text-base text-muted-foreground">
                    {board.shared > board.rows.length
                      ? `${board.rows.length.toLocaleString("en-US")} of the ${board.shared.toLocaleString("en-US")} shared timelines, one row each, by month, newest first. `
                      : "One row per shared timeline, by month, newest first. "}
                    Days are counted from the first step the person gave. No case number or employer is shown. {keepWhole(TIMELINE_LAG)}
                  </p>
                  <div className="mt-4">
                    <BoardKey rows={board.rows} />
                  </div>
                  <div className="mt-4">
                    <BoardTableDrawn rows={board.rows} />
                  </div>
                </>
              ) : (
                <NoteBanner className="mt-4 [&_p]:max-w-3xl">
                  <p className="font-heading text-xl font-bold">
                    Opens at {board.opensAt} shared timelines. {board.shared.toLocaleString("en-US")} so far.
                  </p>{" "}
                  <p className="mt-2">
                    A list with a handful of rows lets anyone pick one person out, so it stays shut until there are
                    enough to read as a crowd. They already join the figures above, five at a time.
                  </p>
                </NoteBanner>
              )}
              <p className="mt-4 max-w-3xl text-base leading-relaxed text-soft">
                {offices.length > 0 ? (
                  <>
                    By USCIS office:{" "}
                    {offices.map((o, i) => (
                      <span key={o.href}>
                        {i > 0 ? ", " : ""}
                        <IntentLink href={o.href} className="link font-bold">
                          {o.name}
                        </IntentLink>{" "}
                        ({o.shared.toLocaleString("en-US")})
                      </span>
                    ))}
                    .{" "}
                  </>
                ) : null}
                <Link href="/i485-by-field-office" className="link font-bold">
                  Every USCIS office&apos;s page
                </Link>{" "}
                has its own list, which opens at {OFFICE_LIST_OPENS_AT} shared timelines from that office.
              </p>
            </SectionFold>
          </section>

          <section className="mt-12 max-sm:mt-0" aria-labelledby="rfe-h">
            <SectionFold headingId="rfe-h" title="Requests for evidence" line={rfeLine}>
              <p className="mt-2 max-w-2xl text-base text-muted-foreground">
                {rfeLead ? "What the RFEs on the timelines shared here asked about, and how they ended." : "How the RFEs on the timelines shared here ended."} It&apos;s
                self-reported, and people who got one are likelier to say so than people who didn&apos;t. It isn&apos;t a rate.
              </p>
              <div className="mt-5">
                <RfeBars rfe={board.rfe} />
              </div>{" "}
              <NoidLine r={summary?.noids} />
            </SectionFold>
          </section>

          {/* Optional: a backend older than Nov 17 2026 sends no codes and no third-FTA0 count. */}
          {board.codes?.length || board.thirdFta0?.reported ? (
            <section className="mt-12 max-sm:mt-0" aria-labelledby="codes-h">
              <PhoneFold anchored row title={<h2 id="codes-h" className={SECTION_TITLE}>
                Account updates
              </h2>}>
                {board.thirdFta0 ? (
                  <div className="mt-4">
                    <ThirdFta0Line r={board.thirdFta0} />
                  </div>
                ) : null}{" "}
                <AccountCodes codes={board.codes ?? []} where="shared timelines" className="mt-4" />
              </PhoneFold>
            </section>
          ) : null}

          <UpdatesHere group="all" />{" "}

          {/* Optional: a backend older than Nov 18 2026 sends no contacts and no interview answers. */}
          {board.contacts?.some((o) => o.reported > 0) || summary?.interviews || family?.interviews || board.familyInterviews || board.biometrics || board.coveredInterviews ? (
            <section className="mt-12 max-sm:mt-0" aria-labelledby="contacts-h">
              <PhoneFold anchored row title={<h2 id="contacts-h" className={SECTION_TITLE}>
                Interviews, and what people did to move a case
              </h2>}>
                <InterviewShares
                  className="mt-4"
                  groups={[
                    { group: "employment-based", share: summary?.interviews, frames: summary?.interviewFrames },
                    { group: "family-based", share: family?.interviews, frames: family?.interviewFrames },
                  ]}
                />{" "}
                <FamilyInterviewLine r={board.familyInterviews} />{" "}
                <CoveredInterviewLine n={board.coveredInterviews} />{" "}
                {board.biometrics ? <BiometricsLine r={board.biometrics} /> : null}{" "}
                <div className="mt-4">
                  <ContactOutcomes outcomes={board.contacts ?? []} />
                </div>
              </PhoneFold>
            </section>
          ) : null}
          </>
          ) : (
            <NoteBanner alert className="mt-12 max-w-2xl">
              <p>The timelines shared on this site can&apos;t be read right now, so their list, RFE reasons and contacts
                are missing. Every figure above still counts them. Try again in a few minutes.</p>
            </NoteBanner>
          )}
        </>
      ) : (
        <NoteBanner alert className="mt-8 max-w-2xl">
          <p>The timelines can&apos;t be read right now. Try again in a few minutes.</p>
        </NoteBanner>
      )}

      {board || summary ? null : (
        <section className="mt-10 max-w-3xl" aria-labelledby="add-h">
          <h2 id="add-h" className={SECTION_TITLE}>
            Add yours
          </h2>{" "}
          <ShareTimeline id="share-again" asylum sharePath="/green-card-timelines" shareLabel="the green card timelines" className="mt-3" />{" "}
          {ASYLUM_TIMELINES_OPEN ? ASYLUM_LINE : null}
        </section>
      )}

      <TimelinePictureLink className="mt-12" note="Saved your dates on this page? Choose Make a picture under Your timeline." />

      <details className="group/fold mt-10 max-w-3xl border-t-2 border-border pt-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-heading text-lg font-bold marker:content-none [&::-webkit-details-marker]:hidden">
          <span className="inline-flex min-h-11 items-center">What these figures can&apos;t tell you</span>{" "}
          <FoldCaret />
        </summary>
        <div className="mt-3 space-y-3 text-base leading-relaxed text-soft">
          <p>
            <b>They aren&apos;t a sample of everyone.</b> People with a fast or a stuck case are likelier to add their
            dates than people whose case went as expected, and nobody can check a date after PERM. Read a median here
            as what the people who reported saw. It doesn&apos;t say what will happen to a case.
          </p>{" "}
          <p>
            <b>USCIS publishes its own medians.</b> For the office-wide picture, see{" "}
            <Link href="/uscis-processing-times" className="font-bold link">
              USCIS processing times
            </Link>
            , which are USCIS&apos;s figures across every case, and the{" "}
            <Link href="/visa-bulletin" className="font-bold link">
              visa bulletin
            </Link>
            <KeepWhole>{", which decides when an I-485 can be filed at all."}</KeepWhole>
          </p>{" "}
          <p>
            <b><KeepWhole>{"Premium and regular I-140s are kept apart"}</KeepWhole></b>, because a median across both describes neither. A
            timeline that doesn&apos;t say is left out of both.
          </p>
        </div>
      </details>

      <ReportedRowsLink set="reported-cases">See every reported case, date by date</ReportedRowsLink>{" "}
      <StepBothSources here="/green-card-timelines" groups={["pwd", "perm", "i140", "i485", "consular"]} reported={false} foldOnPhone />{" "}
      <section className="mt-12 max-sm:mt-0 max-w-3xl">
        <PhoneFold anchored row title={<h2 className={SECTION_TITLE}>Questions about these timelines</h2>}>
          <FaqList items={FAQS} />
        </PhoneFold>
      </section>{" "}
      <DataProvenance
        datasets={["reported-cases", "community-posts-telegram", "community-posts-reddit", "community-posts-facebook", "community-visastats", "uscis-posted-times"]}
      />
    </div>
  );
}
