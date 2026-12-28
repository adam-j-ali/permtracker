/**
 * "How long is the National Visa Center taking?" Its own three dates from State's weekly page, which way each is going,
 * the day it should reach the reader's own, every week drawn and written out, and what each step is. How many people are
 * waiting there is /nvc-waiting-list; when a consulate schedules the interview is /consular-posts.
 *
 * Expired by /api/revalidate-consular, with State's other pages.
 */

import type { Metadata } from "next";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import Link from "next/link";
import { ArrowSquareOutIcon, ChatCircleTextIcon, FilesIcon, FolderPlusIcon } from "@phosphor-icons/react/ssr";

import { StepBothSources } from "@/components/community/StepBothSources";
import { NvcNow } from "@/components/consular/NvcNow";
import { NvcWhen } from "@/components/consular/NvcWhen";
import { DataProvenance } from "@/components/data/DataProvenance";
import { EmptyState } from "@/components/data/EmptyState";
import { PageSection } from "@/components/data/PageSection";
import { SeriesLines, type SeriesDef } from "@/components/data/SeriesLines";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { buttonVariants } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable } from "@/components/ui/paged-table";
import { getNvcReadings } from "@/lib/db/nvcTimes";
import type { NvcReading } from "@/lib/nvcTimes";
import { formatDays } from "@/lib/format";
import { NVC_STEPS, NVC_TIMES_PATH, NVC_WEEKS_ID, nvcStepsIn, type NvcStepKey } from "@/lib/nvcTimes";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { dayTicks, longDate } from "@convex/lib/months";
import { AnswerShare } from "@/components/updates/AnswerShare";

export const revalidate = 86400;

const TITLE = "NVC Processing Times This Week";
const DESCRIPTION =
  "How far behind the National Visa Center is on new cases, documents and questions this week, and when it should reach yours.";
const STATE_PAGE = "https://travel.state.gov/content/travel/en/us-visas/immigrate/nvc-timeframes.html";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: NVC_TIMES_PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: NVC_TIMES_PATH },
}, "nvc-processing-times");

const LOOKS: Record<NvcStepKey, SeriesDef["look"]> = { cases: "blue", documents: "yellow", questions: "purple" };

const STEPS = [
  {
    icon: FolderPlusIcon,
    head: "NVC creates the case",
    line: "USCIS sends the approved petition. NVC makes your case and sends a Welcome Letter with the case number and invoice ID you sign in to CEAC with.",
  },
  {
    icon: FilesIcon,
    head: "It reviews your documents",
    line: "Pay every fee, then submit the DS-260, the affidavit of support and your civil documents. This is the long wait, and it counts from the day you submit them.",
  },
  {
    icon: ChatCircleTextIcon,
    head: "It answers questions",
    line: "Questions go through State's Public Inquiry Form. Ask again only once the date here has passed yours: State says repeats slow the answers.",
  },
];

const day = (iso: string) => longDate(iso) ?? iso;

/** The page's question answered in one sentence, from the newest reading. */
function answerOf(r: NvcReading): string {
  const said = {
    cases: `creating cases received from USCIS on ${day(r.createdThrough)}`,
    documents: `reviewing documents sent on ${day(r.reviewedThrough)}`,
    questions: r.inquiriesThrough ? `answering questions sent on ${day(r.inquiriesThrough)}` : "",
  };
  const parts = nvcStepsIn(r).map((s) => said[s.key]);
  const last = parts.pop();
  return `As of ${day(r.asOf)}, the National Visa Center is ${parts.length ? `${parts.join(", ")} and ` : ""}${last}.`;
}

function questionsOf(readings: readonly NvcReading[]): { q: string; a: string }[] {
  const r = readings[0];
  return [
    ...(r
      ? [
          { q: "How long is NVC taking right now?", a: `${answerOf(r)} That's ${formatDays(r.creationLagDays)} behind on new cases and ${formatDays(r.reviewLagDays)} behind on documents.` },
          { q: "How long does NVC take to review documents?", a: `About ${formatDays(r.reviewLagDays)}, going by the week of ${day(r.asOf)}. It starts once every fee is paid and every required document is submitted.` },
        ]
      : []),
    {
      q: "When should I write to NVC?",
      a: "When the date here has passed yours and you've heard nothing. State's own page says to use its Public Inquiry Form then, and to ask again only once its answer time has passed too.",
    },
    {
      q: "Can NVC close my case if I wait?",
      a: "Yes. If you don't answer NVC's notices within one year, State can end the petition, and its priority date goes with it. It can be brought back within two years of the notice if the delay was beyond your control.",
    },
    {
      q: "Which cases are these dates for?",
      a: "Employment and family immigrant visas, spouses and parents of citizens included. State says they aren't for the diversity visa, special immigrant visas, K visas for a fiancé(e) or adoption cases.",
    },
    {
      q: "What comes after NVC accepts my documents?",
      a: "Your case is documentarily complete. It then waits for your priority date to be current and for the consulate to have an interview. Each consulate's page here says which month it's scheduling.",
    },
    {
      q: "Is NVC the same as USCIS?",
      a: "No. USCIS approves the petition. The National Visa Center belongs to the State Department and gets the case ready for a consulate abroad. If you finish inside the United States with an I-485, NVC isn't part of it.",
    },
  ];
}

export default async function NvcProcessingTimesPage() {
  const readings = await getNvcReadings();
  const newest = readings[0];
  const steps = newest ? NVC_STEPS.filter((s) => readings.some((r) => s.through(r))) : [];
  const weeks = [...readings].reverse();
  const questions = questionsOf(readings);
  const closing = <StageClosingBox stage="consular" source="nvc-processing-times" className="mt-8 max-w-5xl" />;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={getFAQPageSchema(questions)} />
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="queue" />{" "}
        <h1 className={PAGE_TITLE}>NVC processing times</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed">
          {newest
            ? `This week the National Visa Center is ${formatDays(newest.creationLagDays)} behind on new cases and ${formatDays(newest.reviewLagDays)} behind on documents.`
            : "How far behind the National Visa Center is, from the State Department's weekly page."}
        </p>{" "}
        {newest ? <AnswerShare line={answerOf(newest)} path="/nvc-processing-times" /> : null}
      </header>{" "}
      {!newest ? (
        <>
        <EmptyState className="mt-8" title="No reading yet">
          State&apos;s weekly page hasn&apos;t been read yet. <a href={STATE_PAGE} className="link" target="_blank" rel="noopener noreferrer">See it there</a>.
        </EmptyState>
        {closing}
        </>
      ) : (
        <>
          <div data-answer="" data-embed="nvc-times" className="mt-6 sm:mt-8">
            <NvcNow own />
          </div>

          <PageSection id="yours" title="When will NVC reach yours?">
            <NvcWhen readings={readings} />
          </PageSection>
          {closing}

          <PageSection id={NVC_WEEKS_ID} title="Week by week">
            <FigurePlate
              title="How far behind NVC has been"
              subject={`${day(weeks[0]!.asOf)} to ${day(newest.asOf)}`}
              caption="A lower line is a shorter wait. Click a week to open it in the records."
              source={
                <>
                  <a href={STATE_PAGE} className="link" target="_blank" rel="noopener noreferrer">
                    State&apos;s NVC Timeframes page <ArrowSquareOutIcon aria-hidden="true" className="inline size-4" />
                  </a>
                  , kept each week since October 2026. Its line on questions is kept from December 2026.
                </>
              }
            >
              <SeriesLines
                label="Days behind at the National Visa Center, week by week"
                unit="Days behind"
                counts={["day behind", "days behind"]}
                series={steps.map((s) => ({ key: s.key, label: s.name, look: LOOKS[s.key] }))}
                points={weeks.map((r) => ({
                  key: r.asOf,
                  label: day(r.asOf),
                  tick: dayTicks(weeks.map((w) => w.asOf))(r.asOf),
                  href: `/case-search?programs=nvc-timeframes&nvc-timeframes.as_of=${r.asOf}`,
                  values: Object.fromEntries(steps.map((s) => [s.key, s.lag(r) ?? null])),
                }))}
              />
            </FigurePlate>
          </PageSection>

          <PageSection id="steps" title="What NVC does, in order" foldOnPhone foldLine={`${STEPS.length} steps, from the approved petition to the interview.`}>
            <ol className="grid grid-cols-1 gap-3 md:grid-cols-3 [&>*]:min-w-0">
              {STEPS.map((s, i) => (
                <li key={s.head} className="flex gap-3 border-2 border-foreground bg-card p-4">
                  <span className="flex size-12 shrink-0 items-center justify-center border-2 border-foreground bg-soft-info">
                    <s.icon weight="fill" aria-hidden="true" className="size-7" />
                  </span>{" "}
                  <span className="min-w-0">
                    <span className="block text-lg font-bold">{`${i + 1}. ${s.head}`}{" "}</span>{" "}
                    <span className="mt-1 block text-base leading-relaxed text-soft">{keepWhole(s.line)}</span>
                  </span>
                </li>
              ))}
            </ol>{" "}
            <div className="mt-5 flex flex-wrap gap-3">
              <Link href="/ceac-visa-status" className={buttonVariants({ variant: "outline" })}>
                What your CEAC status means
              </Link>{" "}
              <Link href="/consular-posts" className={buttonVariants({ variant: "outline" })}>
                Interview months by consulate
              </Link>
            </div>
          </PageSection>

          <StepBothSources groups={["consular"]} here={NVC_TIMES_PATH} foldOnPhone />

          <PageSection id="every-week" title="Every week" foldOnPhone foldLine={`${readings.length} weeks, newest first`}>
            <PagedTable
              label="The National Visa Center's dates, week by week"
              boxClassName="border-2 border-border"
              tableClassName="w-full text-left text-base"
              headClassName="border-b-2 border-border"
              noun="weeks"
              columns={[
                { label: "Week", className: "px-3 py-3", keys: readings.map((r) => r.asOf), date: true, descending: true },
                ...steps.map((s) => ({
                  label: s.doing,
                  className: "min-w-44 px-3 py-3",
                  keys: readings.map((r) => s.through(r) ?? null),
                  date: true,
                  descending: true,
                  fold: true,
                })),
              ]}
              rows={readings.map((r) => (
                    <tr key={r.asOf} className="border-t border-border">
                      <th scope="row" className="px-3 py-3 font-semibold sm:whitespace-nowrap">
                        {day(r.asOf)}{" "}
                        <FoldedFigures
                          className="font-normal"
                          items={steps.map((s) => {
                            const through = s.through(r);
                            const lag = s.lag(r);
                            return { key: s.key, label: s.doing, value: through ? `${day(through)}${lag === undefined ? "" : `, ${formatDays(lag)} behind`}` : "Not kept" };
                          })}
                        />
                      </th>
                      {steps.map((s) => {
                        const through = s.through(r);
                        const lag = s.lag(r);
                        return (
                          <td key={s.key} className="px-3 py-3 tabular-nums max-sm:hidden">
                            {through ? (
                              <>
                                <span className="block whitespace-nowrap font-semibold">{day(through)}</span>{" "}
                                <span className="block text-sm text-soft">{lag === undefined ? "" : `${formatDays(lag)} behind`}{" "}</span>
                              </>
                            ) : (
                              "Not kept "
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
            />
          </PageSection>

          <PageSection id="questions" title="Common questions" foldOnPhone foldLine={`${questions.length} questions, answered.`}>
            <FaqList items={questions} openFirst={false} />
          </PageSection>
        </>
      )}
      <ToolPageFooter
        currentHref={NVC_TIMES_PATH}
        reading={[
          { href: "/guides/nvc-and-ds-260-after-an-approved-i140", label: "NVC and the DS-260, step by step", note: "from the approved petition to the interview" },
          { href: "/nvc-waiting-list", label: "The NVC waiting list", note: "how many people are waiting, by category" },
          { href: "/consular-posts", label: "Every consulate", note: "which month each one is scheduling" },
        ]}
      />
      <DataProvenance datasets={["nvc-timeframes"]} />
    </div>
  );
}
