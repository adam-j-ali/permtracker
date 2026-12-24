import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import {
  ArrowsClockwiseIcon,
  EnvelopeSimpleIcon,
  HourglassMediumIcon,
  LightningIcon,
  QuestionIcon,
  StampIcon,
} from "@phosphor-icons/react/ssr";

import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import { Sparkline } from "@/components/data/Sparkline";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CrumbData } from "@/components/seo/CrumbData";
import { formatAsOf } from "@/lib/dolFormat";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { officeMove, sinceFirst, type OfficeLine, type OfficeTimes } from "@/lib/postedOffices";
import type { PostedFaq, PostedSubject } from "@/lib/postedTimePage";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { PROCESSING_TIMES_SOURCE_URL } from "@/lib/processing-times/i140ProcessingTimes";
import { getFAQPageSchema } from "@/lib/structuredData";
import { POSTED_PROJECT } from "@/lib/uscisPosted";
import { monthsLabel, monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { shortDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * A page that answers "How long does it take?" from one row of USCIS's posted processing times and premium processing:
 * the posted time at each office posting it now with its date, premium processing's time from USCIS's own page and the
 * case inquiry date on the first screen; then every posting since March 2022 office by office, premium processing in
 * USCIS's words, what the posted time means, the way on and a FAQ of only what the figures answer. The page reads the
 * row (getPostedReadings) and gives its words (src/lib/postedTimePage.ts); the O-1 and NIW pages draw through it.
 */

const day = (iso: string) => formatAsOf(iso) ?? iso;
const outside = { target: "_blank", rel: "noopener noreferrer" } as const;

/**
 * One office's postings as columns, each with its day and figure in months to one decimal (USCIS's "2 Weeks" is held
 * as 0.46 months); the figure prints above each column on a short line.
 */
function postingColumns(line: OfficeLine): Column[] {
  const short = line.points.length <= 24;
  return line.points.map(([on, months]) => {
    const when = shortDate(on) ?? on;
    const shown = monthsLabel(months);
    return { key: on, value: Number(shown), label: when, tip: `${when}\n${shown} months posted`, ...(short ? { top: shown } : {}) };
  });
}

function OfficeHistory({ line, scaleMax, plural }: { line: OfficeLine; scaleMax: number; plural: string }) {
  const first = shortDate(line.first.published) ?? line.first.published;
  const last = shortDate(line.last.published) ?? line.last.published;
  return (
    <li className="object min-w-0 p-4 sm:p-5">
      <p className="font-heading text-lg font-bold">{line.name}</p>{" "}
      <p className="mt-1 text-sm text-soft">
        {line.current
          ? `Posting now: ${line.last.text} on ${day(line.last.published)}`
          : `Last posted a time on ${day(line.last.published)}: ${line.last.text}`}
      </p>{" "}
      <ColumnChart
        columns={postingColumns(line)}
        label={`${line.name}: USCIS's posted months for ${plural} at each posting, ${first} to ${last}`}
        first={first}
        last={last}
        unit="months"
        showMax={false}
        scaleMax={scaleMax}
        topsFrom="sm"
        className="mt-3"
      />
    </li>
  );
}

export interface PostedTimePageProps {
  path: string;
  /** The page's one name (src/lib/siteMap.ts), its H1. */
  name: string;
  subject: PostedSubject;
  times: OfficeTimes | null;
  lead: string;
  faqs: readonly PostedFaq[];
  /** Figures after USCIS's own in the first screen's row (people's reports), each its own `Figure`. */
  figures?: ReactNode;
  /** Sections after every posting's history. */
  afterHistory?: ReactNode;
  /** The last paragraphs of "What the posted time means": what comes after the petition. */
  meaningAfter: ReactNode;
  next: readonly { href: string; label: string }[];
  datasets: readonly string[];
}

export function PostedTimePage({ path, name, subject, times, lead, faqs, figures, afterHistory, meaningAfter, next, datasets }: PostedTimePageProps) {
  const { plural, premium } = subject;
  const move = officeMove(times);
  const only = times?.now.length === 1 ? times.now[0]! : null;
  const moved = only ? sinceFirst(only) : null;
  const lines = times ? [...times.now, ...times.ended] : [];
  const scaleMax = Math.max(1, ...lines.flatMap((l) => l.points.map((p) => p[1])));

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <CrumbData path={path} name={name} />
      <JsonLdScript schema={getFAQPageSchema([...faqs])} />

      <header>
        <PagePicture name="wait" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{name}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {keepWhole(lead)}
        </p>
      </header>

      <FigureRow className="mt-6">
        {(times?.now ?? []).map((l) => {
          const trend = sinceFirst(l);
          return (
            <Fragment key={l.office}>
              <Figure
                kind="official"
                label={`Posted time, ${l.name}`}
                icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
                value={l.last.text}
                visual={l.points.length > 1 ? <Sparkline points={l.points.map((p) => p[1])} label={`Posted time at each posting, ${l.name}`} tips={l.points.map((p) => `Posted ${day(p[0])}\n${monthsPhrase(p[1])}`)} tone={trend?.tone ?? "neutral"} className="h-10" /> : undefined}
                trend={trend ?? undefined}
                note={`USCIS's figure in its ${day(l.last.published)} posting: 8 in 10 of the ${plural} it decided over the past six months took this long or less.${
                  times!.now.length > 1 && l.last.requestDate ? ` It takes a question about one received before ${day(l.last.requestDate)}.` : ""
                }`}
              />{" "}
            </Fragment>
          );
        })}
        <Figure
          kind="official"
          label="With premium processing"
          icon={<LightningIcon weight="bold" className="text-primary-text" />}
          value={`${premium.businessDays} business days`}
          note={`For USCIS to act, from its premium processing page, updated ${day(premium.source.updated)}.`}
        />{" "}
        {only?.last.requestDate ? (
          <Figure
            kind="official"
            label="You can ask USCIS about a petition received before"
            icon={<QuestionIcon weight="bold" className="text-primary-text" />}
            value={day(only.last.requestDate)}
            note={`The case inquiry date in USCIS's ${day(only.last.published)} posting.`}
          />
        ) : null}
        {figures ? (
          <>
            {" "}
            {figures}
          </>
        ) : null}
      </FigureRow>{" "}
      {/* Beside the figure it watches: an email when USCIS posts a different one (convex/postedAlerts.ts). */}
      <PostedFollowForm form={subject.posted.form} source={path.slice(1)} className="mt-5 max-w-3xl border-2 border-border bg-card p-5" />{" "}

      {times ? (
        <PageSection
          id="history"
          title={`Every posting since ${day(times.since)}`}
          lede={`USCIS's posted time for ${plural} at each office, one column a posting.`}
        >
          <ul className="grid grid-cols-1 gap-6">
            {times.now.map((l) => (
              <OfficeHistory key={l.office} line={l} scaleMax={scaleMax} plural={plural} />
            ))}
          </ul>{" "}
          {times.ended.length > 0 ? (
            <ul className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
              {times.ended.map((l) => (
                <OfficeHistory key={l.office} line={l} scaleMax={scaleMax} plural={plural} />
              ))}
            </ul>
          ) : null}{" "}
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
            {move
              ? keepWhole(
                  `Since its ${day(move.since)} posting, USCIS posts one time for ${plural}, under ${move.under}. Until its ${day(move.until)} posting, ${move.centers} each posted their own. `,
                )
              : null}
            From{" "}
            <a href={PROCESSING_TIMES_SOURCE_URL} {...outside} className="link">
              USCIS&apos;s processing-times page
            </a>
            , as copied each day by the open-source{" "}
            <a href={POSTED_PROJECT} {...outside} className="link">
              jzebedee/uscis project
            </a>
            .
          </p>
        </PageSection>
      ) : null}{" "}

      {afterHistory ? (
        <>
          {afterHistory}{" "}
        </>
      ) : null}

      <PageSection id="premium" title="Premium processing" lede={`What USCIS promises for ${subject.one} when you pay for premium processing, in its own words.`}>
        <div className="max-w-3xl space-y-3 text-base leading-relaxed">
          <p>{keepWhole(`USCIS's premium processing page lists ${premium.lists}, with “${premium.quote}”.`)}</p>{" "}
          {/* The clock's three turns, in order, a drawing each. */}
          <ol className="grid grid-cols-1 gap-3 md:grid-cols-3 [&>*]:min-w-0">
            {[
              { Icon: EnvelopeSimpleIcon, words: "The clock starts when USCIS receives Form I-907, the premium processing request." },
              { Icon: StampIcon, words: "Within it, USCIS approves or denies the petition, or sends a request for evidence or a notice of intent to deny." },
              { Icon: ArrowsClockwiseIcon, words: `A request for evidence stops the clock, and a new ${premium.businessDays} business days starts when USCIS receives your answer.` },
            ].map(({ Icon, words }) => (
              <li key={words} className="border-2 border-border bg-tint p-4">
                <Icon className="size-14" weight="duotone" aria-hidden="true" />{" "}
                <p className="mt-2">{keepWhole(words)}</p>
              </li>
            ))}
          </ol>{" "}
          <p className="text-sm text-soft">
            From USCIS&apos;s{" "}
            <a href={premium.source.href} {...outside} className="link">
              {premium.source.name}
            </a>{" "}
            {`page, which USCIS updated on ${day(premium.source.updated)}. We read it on ${day(premium.source.read)}. Its fee is on`}{" "}
            <a href="https://www.uscis.gov/g-1055" {...outside} className="link">
              USCIS&apos;s fee schedule
            </a>
            .
          </p>
        </div>
      </PageSection>{" "}

      <PageSection id="meaning" title="What the posted time means">
        <div className="max-w-3xl space-y-3 text-base leading-relaxed">
          {/* The posted figure is the eighth of ten: what it covers, drawn. */}
          <div>
            <div role="img" aria-label="Ten petitions: 8 decided within the posted time, 2 took longer" className="grid grid-cols-10 gap-1">
              {Array.from({ length: 10 }, (_, i) => (
                <span key={i} className={`h-14 border-2 border-border ${i < 8 ? "bg-chart-green" : "bg-chart-yellow"}`} />
              ))}
            </div>{" "}
            <p aria-hidden="true" className="mt-1 flex justify-between text-sm font-semibold">
              <span>8 in 10, within it</span> <span>2 longer</span>
            </p>
          </div>{" "}
          <p>
            {keepWhole(
              `USCIS's processing-times page prints one time for ${subject.printsOne}: the time within which it finished 80% of the ${plural} it decided over the past six months.${
                only ? ` At ${only.name} in its ${day(only.last.published)} posting, 8 in 10 were decided within ${only.last.text}, and 2 in 10 took longer.` : ""
              }`,
            )}
          </p>{" "}
          <p>
            {`The posted time looks back at petitions USCIS has already decided.${
              only && moved?.dir === "up"
                ? ` While it's rising, as it has since its ${day(only.first.published)} posting, a petition filed today can take longer than the time posted.`
                : only && moved?.dir === "down"
                  ? ` While it's falling, as it has since its ${day(only.first.published)} posting, a petition filed today can take less than the time posted.`
                  : ""
            }`}
          </p>{" "}
          {meaningAfter}
        </div>
      </PageSection>{" "}

      <PageSection id="next" title="Where to go next">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {next.map((l) => (
            <Fragment key={l.href}>
              <li>
                <Link href={l.href} className="object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint">
                  {keepWhole(l.label)}
                </Link>{" "}
              </li>
            </Fragment>
          ))}
        </ul>
      </PageSection>{" "}

      <section className="mt-12" aria-labelledby="faq-h" id="questions">
        <h2 id="faq-h" className="font-heading text-2xl font-bold">
          Questions
        </h2>{" "}
        <FaqList items={[...faqs]} />
      </section>{" "}

      <DataProvenance datasets={datasets} />
    </div>
  );
}
