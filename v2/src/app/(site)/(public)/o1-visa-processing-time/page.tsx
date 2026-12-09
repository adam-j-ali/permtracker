import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { HourglassMediumIcon, LightningIcon, QuestionIcon } from "@phosphor-icons/react/ssr";

import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import { Sparkline } from "@/components/data/Sparkline";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { breadcrumbSchema } from "@/lib/breadcrumbs";
import { getPostedReadings } from "@/lib/db/uscisPosted";
import { formatAsOf } from "@/lib/dolFormat";
import { O_POSTED, O_PREMIUM, o1Faqs, o1Lead, officeMove } from "@/lib/o1Visa";
import { openGraphBase } from "@/lib/openGraphBase";
import { officeTimes, sinceFirst, type OfficeLine } from "@/lib/postedOffices";
import { PROCESSING_TIMES_SOURCE_URL } from "@/lib/processing-times/i140ProcessingTimes";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { POSTED_PROJECT } from "@/lib/uscisPosted";
import { monthsLabel } from "@/lib/uscisQuarterlyShape";
import { shortDate } from "@convex/lib/months";

/**
 * "How long does an O-1 visa take?" The petition is Form I-129, and USCIS posts one time for its O category (O-1 and
 * O-2 together) on its processing-times page: the time within which it finished 80% of the O petitions it decided over
 * the past six months. The page answers with that time at each office posting it now and its date, every posting
 * since March 2022 office by office (the California and Vermont Service Centers until July 2025, Service Center
 * Operations since), and premium processing's time from USCIS's own premium processing page.
 */

const PATH = "/o1-visa-processing-time";
const NAME = "O-1 visa processing time";
const TITLE = "O-1 Visa Processing Time, Regular and Premium";
const DESCRIPTION =
  "How long an O-1 petition takes at USCIS: its posted time for O petitions, every posting at each service center, and premium processing's 15 business days.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-processing-times",
);

// USCIS posts about once a month and the posted-times loader runs twice a day, expiring this page when it loads a
// posting (/api/revalidate-uscis-times); a day bounds it otherwise.
export const revalidate = 86400;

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

function OfficeHistory({ line, scaleMax }: { line: OfficeLine; scaleMax: number }) {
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
        label={`${line.name}: USCIS's posted months for O petitions at each posting, ${first} to ${last}`}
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

export default async function O1VisaProcessingTimePage() {
  // Throws on a failed read, so the page keeps its last good render rather than showing no posting.
  const { newest, readings } = await getPostedReadings(O_POSTED.form, O_POSTED.subtype);
  const times = officeTimes(readings, newest);
  const faqs = o1Faqs(times);
  const move = officeMove(times);
  const only = times?.now.length === 1 ? times.now[0]! : null;
  const moved = only ? sinceFirst(only) : null;
  const lines = times ? [...times.now, ...times.ended] : [];
  const scaleMax = Math.max(1, ...lines.flatMap((l) => l.points.map((p) => p[1])));

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={breadcrumbSchema(PATH, NAME)} />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />

      <header>
        <h1 className="font-heading text-4xl font-bold leading-tight sm:text-5xl">
          <KeepWhole>{NAME}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {keepWhole(o1Lead(times))}
        </p>
      </header>

      <FigureRow className="mt-6 max-w-5xl">
        {(times?.now ?? []).map((l) => {
          const trend = times!.now.length === 1 ? moved : sinceFirst(l);
          return (
            <Fragment key={l.office}>
              <Figure
                kind="official"
                label={`Posted time, ${l.name}`}
                icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
                value={l.last.text}
                visual={l.points.length > 1 ? <Sparkline points={l.points.map((p) => p[1])} tone={trend?.tone ?? "neutral"} className="h-10" /> : undefined}
                trend={trend ?? undefined}
                note={`USCIS's figure in its ${day(l.last.published)} posting: 8 in 10 of the O petitions it decided over the past six months took this long or less.${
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
          value={`${O_PREMIUM.businessDays} business days`}
          note={`For USCIS to act, from its premium processing page, updated ${day(O_PREMIUM.source.updated)}.`}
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
      </FigureRow>{" "}

      {times ? (
        <PageSection
          id="history"
          title={`Every posting since ${day(times.since)}`}
          lede="USCIS's posted time for O petitions at each office, one column a posting."
        >
          <ul className="grid grid-cols-1 gap-6">
            {times.now.map((l) => (
              <OfficeHistory key={l.office} line={l} scaleMax={scaleMax} />
            ))}
          </ul>{" "}
          {times.ended.length > 0 ? (
            <ul className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
              {times.ended.map((l) => (
                <OfficeHistory key={l.office} line={l} scaleMax={scaleMax} />
              ))}
            </ul>
          ) : null}{" "}
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
            {move
              ? keepWhole(
                  `Since its ${day(move.since)} posting, USCIS posts one time for O petitions, under ${move.under}. Until its ${day(move.until)} posting, ${move.centers} each posted their own. `,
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

      <PageSection id="premium" title="Premium processing" lede="What USCIS promises for an O petition when you pay for premium processing, in its own words.">
        <div className="max-w-3xl space-y-3 text-base leading-relaxed">
          <p>
            {keepWhole(`USCIS's premium processing page lists O-1 and O-2 petitions on Form I-129, with “${O_PREMIUM.quote}”.`)}
          </p>{" "}
          <p>
            {keepWhole(
              `The clock starts when USCIS receives Form I-907, the premium processing request. Within it, USCIS approves or denies the petition, or sends a request for evidence or a notice of intent to deny. A request for evidence stops the clock, and a new ${O_PREMIUM.businessDays} business days starts when USCIS receives your answer.`,
            )}
          </p>{" "}
          <p className="text-sm text-soft">
            From USCIS&apos;s{" "}
            <a href={O_PREMIUM.source.href} {...outside} className="link">
              {O_PREMIUM.source.name}
            </a>{" "}
            {`page, which USCIS updated on ${day(O_PREMIUM.source.updated)}. We read it on ${day(O_PREMIUM.source.read)}. Its fee is on`}{" "}
            <a href="https://www.uscis.gov/g-1055" {...outside} className="link">
              USCIS&apos;s fee schedule
            </a>
            .
          </p>
        </div>
      </PageSection>{" "}

      <PageSection id="meaning" title="What the posted time means">
        <div className="max-w-3xl space-y-3 text-base leading-relaxed">
          <p>
            {keepWhole(
              `USCIS's processing-times page prints one time for O petitions, O-1 and O-2 together: the time within which it finished 80% of the O petitions it decided over the past six months.${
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
          <p>
            {keepWhole("An approved petition isn't the visa itself. From abroad, you still apply for the O-1 visa at a US consulate:")}{" "}
            <Link href="/visa-wait-times" className="link">
              the interview wait at each consulate
            </Link>
            .
          </p>
        </div>
      </PageSection>{" "}

      <PageSection id="next" title="Where to go next">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[
            { href: "/uscis-processing-times/i-129", label: "Every I-129 category's posted time, and USCIS's quarterly median" },
            { href: "/self-petition", label: "From O-1 to EB-1A: the green card you file yourself" },
            { href: "/uscis-case-status", label: "Track your own O-1 receipt, with an email when it moves" },
            { href: "/uscis-rfe-rates", label: "How often USCIS asks O petitions for more evidence" },
            { href: "/tools/uscis-case-inquiry?form=I-129", label: "Your own I-129 on the calendar, and the day you can ask USCIS" },
          ].map((l) => (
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
        <FaqList items={faqs} />
      </section>{" "}

      <DataProvenance datasets={["uscis-posted-times"]} />
    </div>
  );
}
