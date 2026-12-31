import { IntentLink } from "@/components/ui/intent-link";
import { Fragment, type ReactNode } from "react";
import { FactRows } from "@/components/data/FactRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FigureRow, TrendChip } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import { RingChart, RingFigure } from "@/components/data/RingChart";
import { WaitBars, type WaitBar } from "@/components/data/WaitBars";
import { AnswerPanel } from "@/components/tools/Insight";
import { PictureStops } from "@/components/ui/picture-stops";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CrumbData } from "@/components/seo/CrumbData";
import { formatAsOf } from "@/lib/dolFormat";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { officeMove, sinceFirst, type OfficeLine, type OfficeTimes } from "@/lib/postedOffices";
import { nounOf, type PostedFaq, type PostedSubject } from "@/lib/postedTimePage";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { PROCESSING_TIMES_SOURCE_URL } from "@/lib/processing-times/i140ProcessingTimes";
import { getFAQPageSchema } from "@/lib/structuredData";
import { POSTED_PROJECT } from "@/lib/uscisPosted";
import { monthsLabel } from "@/lib/uscisQuarterlyShape";
import { andWords } from "@convex/lib/format";
import { shortDate } from "@convex/lib/months";
import { DAYS_PER_MONTH } from "@convex/lib/time";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { PagePicture } from "@/components/ui/page-picture";
import { PhonePart } from "@/components/ui/phone-part";

/**
 * A page that answers "How long does it take?" from one row of USCIS's posted processing times and premium processing:
 * first one answer with its picture (the posted time, premium processing's beside it on the same scale); then whether
 * it's getting slower, every posting since March 2022 office by office; then when USCIS takes a question; then premium processing in
 * USCIS's words, what the posted time means, the way on and a FAQ of only what the figures answer. The page reads the
 * row (getPostedReadings) and gives its words (src/lib/postedTimePage.ts); the NIW page and every visa class page draw
 * through it. A page with several rows (R-1's petition and its green card) gives the others as `also`: a bar and a
 * history for each.
 */

/** USCIS posts the time within which it finished this many of every ten petitions (80%). */
const POSTED_WITHIN_IN_TEN = 8;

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
        fitTops
        className="mt-3"
      />
    </li>
  );
}

/** Calendar days to a business day, to draw premium processing's bar on the posted time's scale. */
const CALENDAR_PER_BUSINESS_DAY = 7 / 5;

/** A line's posted time as a bar's length, in days. */
const postedDays = (line: OfficeLine) => line.last.months * DAYS_PER_MONTH;

/** Whether the office's time has moved since its first posting, in a sentence, with the direction's colour. */
function slowerSaid(line: OfficeLine) {
  const moved = sinceFirst(line);
  if (!moved) return null;
  const then = `${line.first.text} on ${day(line.first.published)}`;
  const text = {
    up: `Yes, it's slower: ${line.last.text} now, against ${then}.`,
    down: `No, it's faster: ${line.last.text} now, against ${then}.`,
    level: `No: it's ${line.last.text}, as it was on ${day(line.first.published)}.`,
  }[moved.dir];
  return { ...moved, text };
}

/** How many offices that stopped posting are drawn in the open: past it their charts wait under one line. */
const SHOWN_ENDED = 4;

export interface PostedTimePageProps {
  path: string;
  /** The page's one name (src/lib/siteMap.ts), its H1. */
  name: string;
  subject: PostedSubject;
  times: OfficeTimes | null;
  /** More rows the page answers, each with a figure and its own history. */
  also?: readonly { subject: PostedSubject; times: OfficeTimes | null }[];
  lead: string;
  faqs: readonly PostedFaq[];
  /** People's reports, the card after USCIS's answer, each its own `Figure`. */
  figures?: ReactNode;
  /** Sections after every posting's history. */
  afterHistory?: ReactNode;
  /** The last paragraphs of "What the posted time means": what comes after the petition. */
  meaningAfter: ReactNode;
  next: readonly { href: string; label: string }[];
  datasets: readonly string[];
}

export function PostedTimePage({ path, name, subject, times, also = [], lead, faqs, figures, afterHistory, meaningAfter, next, datasets }: PostedTimePageProps) {
  const { plural, premium } = subject;
  const move = officeMove(times);
  const only = times?.now.length === 1 ? times.now[0]! : null;
  const moved = only ? sinceFirst(only) : null;
  const rows = [{ subject, times }, ...also];
  const several = rows.length > 1;
  const named = (row: PostedSubject, l: OfficeLine): OfficeLine => (several ? { ...l, name: `${row.row}, ${l.name}` } : l);
  const drawn = rows.flatMap((r) => (r.times ? [{ subject: r.subject, times: r.times }] : []));
  const lines = drawn.flatMap((r) => [...r.times.now, ...r.times.ended]);
  const scaleMax = Math.max(1, ...lines.flatMap((l) => l.points.map((p) => p[1])));
  const since = drawn.map((r) => r.times.since).sort()[0];
  const noun = nounOf(subject);
  const ended = drawn.flatMap((r) => r.times.ended.map((l) => ({ key: `${r.subject.posted.subtype}-${l.office}`, line: named(r.subject, l), plural: r.subject.plural })));
  const posting = drawn.flatMap((r) => r.times.now.map((l) => ({ subject: r.subject, line: l })));
  const one = posting.length === 1 && !several ? posting[0]!.line : null;
  const bars: WaitBar[] = [
    ...posting.map((r) => ({
      key: `${r.subject.posted.subtype}-${r.line.office}`,
      label: one ? "Posted time" : several && posting.filter((x) => x.subject === r.subject).length === 1 ? r.subject.row! : named(r.subject, r.line).name,
      days: postedDays(r.line),
      figure: r.line.last.text,
      tone: "subject" as const,
      tip: `${r.line.name}\n8 in 10 done within ${r.line.last.text}`,
    })),
    ...(premium
      ? [
          {
            key: "premium",
            label: several ? `${subject.row} with premium processing` : "With premium processing",
            days: premium.businessDays * CALENDAR_PER_BUSINESS_DAY,
            figure: `${premium.businessDays} business days`,
            tone: "review" as const,
            tip: `Premium processing\nUSCIS acts within ${premium.businessDays} business days`,
          },
        ]
      : []),
  ];
  const postedOn = [...new Set(posting.map((r) => day(r.line.last.published)))];
  const source = [
    postedOn.length ? `USCIS posted it on ${andWords(postedOn)}${one ? `, for ${one.name}` : ""}.` : null,
    premium ? `Premium processing's time is from USCIS's page, updated ${day(premium.source.updated)}.` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const big = one ? one.last.text : posting.length === 0 && premium ? `${premium.businessDays} business days` : null;
  const askable = posting.filter((r) => r.line.last.requestDate);
  const oneOf = noun === "application" ? "an application" : "a petition";
  const slower = one ? slowerSaid(one) : null;
  const endedCharts = (
    <ul className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
      {ended.map((e) => (
        <OfficeHistory key={e.key} line={e.line} scaleMax={scaleMax} plural={e.plural} />
      ))}
    </ul>
  );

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
      </header>{" "}

      {bars.length > 0 ? (
        <div data-source-kind="official">
        <AnswerPanel
          className="mt-6"
          lead={
            big ? (
              <p className="font-heading text-5xl font-black leading-none tabular-nums sm:text-6xl">
                {big}
                {one && premium ? (
                  <span className="mt-3 block text-xl font-bold leading-snug sm:text-2xl">{`or ${premium.businessDays} business days with premium`}</span>
                ) : null}
              </p>
            ) : undefined
          }
          // Several rows have no one big figure, so the bars lead.
          pictureFirst={!big}
          picture={<WaitBars label={`How long USCIS takes with ${subject.one}`} rows={bars} />}
          source={keepWhole(source)}
        >
          {keepWhole(
            posting.length === 0
              ? "With premium processing, USCIS acts within this."
              : `USCIS finishes 8 in 10 ${plural} within ${one ? "this" : "the time on its bar"}, going by the ones it decided over the past six months.`,
          )}
        </AnswerPanel>
        </div>
      ) : null}{" "}
      <div className="mt-4">
        <AnswerShare line={lead} path={path} />
      </div>{" "}
      {figures ? <FigureRow className="mt-6">{figures}</FigureRow> : null}{" "}

      {since ? (
        <PageSection
          id="history"
          title="Is it getting slower?"
          lede={`Every posting since ${day(since)}: USCIS's posted time${several ? "" : ` for ${plural}`} at each office, one column a posting.`}
        >
          {slower ? (
            <>
              <TrendChip trend={slower} className="mb-4" />{" "}
            </>
          ) : null}
          <ul className="grid grid-cols-1 gap-6">
            {drawn.flatMap((r) =>
              r.times.now.map((l) => (
                <OfficeHistory key={`${r.subject.posted.subtype}-${l.office}`} line={named(r.subject, l)} scaleMax={scaleMax} plural={r.subject.plural} />
              )),
            )}
          </ul>{" "}
          {ended.length > SHOWN_ENDED ? (
            <PhonePart
              title={move ? `Each service center, before ${day(move.since)}` : "The service centers that stopped posting"}
              line={`${ended.length} more charts, since ${day(since)}`}
              shutOn="both"
              className="mt-6"
            >
              {endedCharts}
            </PhonePart>
          ) : ended.length > 0 ? (
            endedCharts
          ) : null}{" "}
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-soft">
            {move
              ? keepWhole(
                  `Since its ${day(move.since)} posting, USCIS posts one time for ${plural}, under ${move.under}. Until its ${day(move.until)} posting, ${move.centers} ${move.several ? "each posted their own" : "posted its own"}. `,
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

      {askable.length > 0 ? (
        <PageSection id="when-to-ask" title="When can I ask USCIS?">
          {askable.length === 1 && !several ? (
            <p className="max-w-3xl font-heading text-2xl font-bold leading-snug sm:text-3xl">
              {keepWhole(`You can ask USCIS about ${oneOf} received before ${day(askable[0]!.line.last.requestDate!)}.`)}
            </p>
          ) : (
            <FactRows
              className="max-w-3xl"
              rows={askable.map((r) => ({
                label: named(r.subject, r.line).name,
                body: keepWhole(`You can ask about one received before ${day(r.line.last.requestDate!)}.`),
              }))}
            />
          )}{" "}
          <p className="mt-3 text-sm text-soft">{`The case inquiry date in USCIS's ${andWords([...new Set(askable.map((r) => day(r.line.last.published)))])} posting.`}</p>
        </PageSection>
      ) : null}{" "}
      {/* Under the dates it watches: an email when USCIS posts a different one (convex/postedAlerts.ts). */}
      <PostedFollowForm
        form={subject.posted.form}
        choices={several ? [...new Set(rows.map((r) => r.subject.posted.form))] : undefined}
        source={path.slice(1)}
        className="mt-8 max-w-3xl border-2 border-border bg-card p-5"
      />{" "}

      {afterHistory ? (
        <>
          {afterHistory}{" "}
        </>
      ) : null}

      {premium ? (
        <PageSection id="premium" title="Premium processing" lede={`What USCIS promises for ${subject.one} when you pay for premium processing, in its own words.`}>
          <div className="max-w-3xl space-y-3 text-base leading-relaxed">
            <p>{keepWhole(`USCIS's premium processing page lists ${premium.lists}, with “${premium.quote}”.`)}</p>{" "}
            {/* The clock's three turns, in order, a picture each. */}
            <PictureStops
              label="How premium processing's clock runs"
              stops={[
                { picture: "email", words: "USCIS receives the request", note: `The clock starts when USCIS ${premium.startsWhen ?? "receives Form I-907, the premium processing request"}.` },
                { picture: "stamp", words: "USCIS acts", note: `It approves or denies the ${noun}, or sends a request for evidence or a notice of intent to deny.` },
                { picture: "wait", words: "A request for evidence stops it", note: `A new ${premium.businessDays} business days starts when USCIS receives your answer.` },
              ]}
            />{" "}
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
        </PageSection>
      ) : null}{" "}

      <PageSection id="meaning" title="What the posted time means">
        {only ? (
          <>
            {/* The posted time, as the share it covers: 8 in 10 by then, 2 in 10 later. */}
            <RingChart
              label={`${only.name}: how many ${plural} were decided by the posted time`}
              say={(n) => `${n} in 10`}
              className="max-w-xl"
              parts={[
                { key: "within", label: `Decided within ${only.last.text}`, value: POSTED_WITHIN_IN_TEN, color: "var(--chart-blue)" },
                { key: "longer", label: "Took longer", value: 10 - POSTED_WITHIN_IN_TEN, color: "var(--chart-orange)" },
              ]}
            >
              <RingFigure figure={`${POSTED_WITHIN_IN_TEN} in 10`} words="in time" />
            </RingChart>{" "}
            <p className="mt-2 text-sm text-soft">USCIS posted it on {day(only.last.published)}.</p>{" "}
          </>
        ) : null}
        <FactRows
          className="mt-4 max-w-3xl"
          rows={[
            {
              label: "What it counts",
              body: keepWhole(
                `One time for ${subject.printsOne}: the time within which USCIS finished 80% of the ${plural} it decided over the past six months.`,
              ),
            },
            {
              label: "Filing today",
              body: `The time looks back at ${noun}s already decided.${
                only && moved?.dir === "up"
                  ? ` While it's rising, as it has since the ${day(only.first.published)} posting, ${noun === "application" ? "an application" : "a petition"} filed today can take longer.`
                  : only && moved?.dir === "down"
                    ? ` While it's falling, as it has since the ${day(only.first.published)} posting, ${noun === "application" ? "an application" : "a petition"} filed today can take less.`
                    : ""
              }`,
            },
          ]}
        />{" "}
        <div className="mt-4 max-w-3xl text-base leading-relaxed">{meaningAfter}</div>
      </PageSection>{" "}

      <PageSection id="next" title="Where to go next">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {next.map((l) => (
            <Fragment key={l.href}>
              <li>
                <IntentLink href={l.href} className="object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint">
                  {keepWhole(l.label)}
                </IntentLink>{" "}
              </li>
            </Fragment>
          ))}
        </ul>
      </PageSection>{" "}

      <section className="mt-12" aria-labelledby="faq-h" id="questions">
        <h2 id="faq-h" className={SECTION_TITLE}>
          Questions
        </h2>{" "}
        <FaqList items={[...faqs]} />
      </section>{" "}

      <DataProvenance datasets={datasets} />
    </div>
  );
}
