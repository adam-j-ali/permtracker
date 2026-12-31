/**
 * /immigration-courts/[court]: one immigration court's backlog from EOIR's monthly case file (perm_docs['eoir_courts']):
 * its cases waiting and rank, its decisions a fiscal year, its median wait beside the national one, how its decisions
 * ended and how often people had a representative, and the judges who decided most of their cases there, each linking
 * the judge's page (perm_docs['eoir_judges']), and how to join a hearing by video or phone, from EOIR's hearing
 * directory (perm_docs['eoir_hearing_links']). No person or case is named.
 */
import { CrumbData } from "@/components/seo/CrumbData";
import { courtRankWords } from "@/lib/courtAnswer";
import { EoirCaseLookup } from "@/components/courts/EoirCaseLookup";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, GavelIcon, HourglassMediumIcon, ScalesIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { CourtFollow } from "@/components/courts/CourtFollow";
import { CourtContact } from "@/components/courts/CourtContact";
import { CourtMoved } from "@/components/courts/CourtMoved";
import { CourtClock } from "@/components/courts/CourtClock";
import { HearingLinks } from "@/components/courts/HearingLinks";
import { JudgesFilter, nationalityChoices } from "@/components/courts/JudgesFilter";
import { DecisionEnds } from "@/components/courts/DecisionEnds";
import { BarRows } from "@/components/data/BarRows";
import { SeriesLines } from "@/components/data/SeriesLines";
import { throughFy } from "@/lib/eoirYears";
import { DataProvenance } from "@/components/data/DataProvenance";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { LinePicture } from "@/components/tools/LinePicture";
import { ShareLine } from "@/components/updates/ShareLine";
import { eoirShare } from "@/lib/eoirShare";
import { ListPages } from "@/components/ui/list-pages";
import { getEoirJudges } from "@/lib/db/eoirJudges";
import { judgeHref, judgesAt, shownJudges } from "@/lib/eoirJudges";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getEoirHearingLinks } from "@/lib/db/eoirHearingLinks";
import { courtNames } from "@/lib/db/eoirDecisions";
import { APPEALS_PATH } from "@/lib/eoirAppeals";
import { COURTS_PATH, COURT_NAMED, courtAddress, courtHeading as heading, courtHref, fiscalYears, outcomeRows, shownCourts, waitRows, type ShownCourt } from "@/lib/eoirCourts";
import { firstThatFits } from "@/lib/describe";
import { hearingCourtsFor } from "@/lib/eoirHearingLinks";
import { formatInt, formatShare } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { courtYearHref } from "@/lib/search/periodLinks";
import { countWords } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";

export const revalidate = 86400;

export async function generateStaticParams() {
  const doc = await getEoirCourts().catch(softFail("immigrationCourts.params", null));
  return doc ? shownCourts(doc).map((c) => ({ court: c.slug })) : [];
}

async function findCourt(slug: string): Promise<{ court: ShownCourt; courts: ShownCourt[] } | null> {
  const doc = await getEoirCourts();
  if (!doc) return null;
  const courts = shownCourts(doc);
  const court = courts.find((c) => c.slug === slug);
  return court ? { court, courts } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ court: string }> }): Promise<Metadata> {
  const { court: slug } = await params;
  const found = await findCourt(slug);
  if (!found) return { title: "Immigration court", robots: { index: false, follow: true } };
  const c = found.court;
  const note = c.codeNote;
  const t = fitTitle(
    c.place,
    COURT_NAMED.test(c.place)
      ? [(n) => `${n} Backlog and Decisions${note}`, (n) => `${n} Backlog${note}`, (n) => `${n}${note}`]
      : [(n) => `${n} Immigration Court Backlog${note}`, (n) => `${n} Immigration Court${note}`, (n) => `${n}${note}`],
  );
  // The longest that fits in what a search result shows (all 79 courts fit one of these at 127 to 155 characters).
  const waiting = formatInt(c.pending);
  const description = firstThatFits([
    ...(c.closed ? [`The ${heading(c)} closed on ${longDate(c.closed.on)}. Where its cases went, what it decided each year and how its decisions ended.`] : []),
    `${waiting} cases waiting at the ${heading(c)}: what it decided each year, its median wait and how its decisions ended, from EOIR's case file.`,
    `${waiting} cases waiting at the ${heading(c)}, what it decided each year, its wait and how its decisions ended, from EOIR.`,
    `${waiting} cases waiting at the ${heading(c)}: its decisions each year, its wait and how they ended, from EOIR.`,
  ]);
  const path = courtHref(c);
  return withSocialCard(
    {
      title: metadataTitle(t),
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${t.title}${t.absolute ? "" : " | PERM Tracker"}`, description, url: path },
    },
    "immigration-courts",
  );
}

const months = (days: number) => Math.round(days / 30.44);

export default async function ImmigrationCourtPage({ params }: { params: Promise<{ court: string }> }) {
  const { court: slug } = await params;
  // The judges and the hearing rooms are sections the page can live without: a failed read leaves each out and keeps
  // the court's figures.
  const [found, doc, judgesDoc, named, hearings] = await Promise.all([
    findCourt(slug),
    getEoirCourts(),
    getEoirJudges().catch(softFail("immigrationCourt.judges", null)),
    courtNames().catch(softFail("immigrationCourt.courtNames", null)),
    getEoirHearingLinks().catch(softFail("immigrationCourt.hearingLinks", null)),
  ]);
  if (!found || !doc) notFound();
  const { court: c, courts } = found;
  const n = doc.national;
  const fy = String(doc.fy);
  const prev = String(doc.fy - 1);
  const asOf = longDate(doc.as_of) ?? doc.as_of;
  const decided = c.completed_by_fy[fy] ?? 0;
  const decidedBefore = c.completed_by_fy[prev] ?? 0;
  const standing = c.closed
    ? `EOIR's file still listed ${countWords(c.pending, "waiting case")} under its name on ${asOf}. It decided ${formatInt(decided)} in FY${fy}.`
    : `${formatInt(c.pending)} cases were waiting here on ${asOf}, ${courtRankWords(c.rank, courts.length, `any of the ${courts.length} courts`)}. It decided ${formatInt(decided)} in FY${fy}.`;
  /** The closed courts whose cases came here. */
  const tookIn = courts.filter((x) => x.closed?.movedTo?.code === c.code);
  const outcomes = outcomeRows(c.outcomes);
  const decisions = outcomes.reduce((a, o) => a + o.n, 0);
  const share = eoirShare({ subject: `The ${heading(c)}`, title: `How decisions ended at the ${heading(c)}`, fy, outcomes: c.outcomes, asOf, address: `${SITE_URL}${courtHref(c)}` });
  const years = fiscalYears(c);
  const drawn = throughFy(years, Number, doc.fy);
  const waitingFor = waitRows(c);
  const sameState = courts.filter((x) => x.state && x.state === c.state && x.slug !== c.slug).slice(0, 6);
  const name = heading(c);
  const atCourt = judgesDoc ? judgesAt(shownJudges(judgesDoc), c.code) : [];
  const nationalities = named ? nationalityChoices(named.names) : [];
  const hearingCourts = hearingCourtsFor(hearings, c.code);

  const dataset = datasetSchemaFor(SITE_URL, ["eoir-courts"], {
    name: `${heading(c)}: cases waiting, decisions and outcomes`,
    description: `Cases waiting at the ${heading(c)}, the cases it received and decided each fiscal year, its median wait and how its decisions ended, counted from EOIR's monthly case file.`,
    url: `${SITE_URL}${courtHref(c)}`,
    dateModified: doc.as_of,
    variableMeasured: ["Pending cases", "Cases received", "Cases decided", "Median days to a decision", "Decision outcome"],
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={dataset} />
      <CrumbData path={courtHref(c)} name={name} />{" "}
      <div className="pt-10 sm:pt-12" />
      <header className="max-w-3xl">
        <PagePicture name="court" />{" "}
        <h1 className={PAGE_TITLE}>{name}</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer="">
          {c.closed ? c.closed.words : standing}
        </p>{" "}
        {c.closed ? <p className="mt-3 max-w-2xl text-base leading-relaxed">{[c.closed.also, standing].filter(Boolean).join(" ")}</p> : null}{" "}
        {tookIn.map((x) => (
          <p key={x.code} className="mt-3 max-w-2xl text-base leading-relaxed">
            {"The cases of the "}
            <IntentLink href={courtHref(x)} className="link">
              {heading(x)}
            </IntentLink>
            {` came here when it closed on ${longDate(x.closed!.on)}.`}
          </p>
        ))}{" "}
        {c.closed ? (
          <CourtMoved closed={c.closed} />
        ) : (
          <CourtContact address={courtAddress(c)} phone={c.phone} className="mt-3 text-base" />
        )}{" "}
        <EoirCaseLookup className="mt-3 max-w-2xl text-base leading-relaxed" />
      </header>{" "}
      <FigureRow className="mt-8">
        <Figure
          kind="measured"
          tone="ink"
          label="Cases waiting"
          icon={<HourglassMediumIcon weight="bold" />}
          value={formatInt(c.pending)}
          note={`${formatShare(n.pending > 0 ? c.pending / n.pending : 0)} of every court's, on ${asOf}`}
        />{" "}
        <Figure
          kind="measured"
          label={`Decided in FY${fy}`}
          icon={<GavelIcon weight="bold" className="text-primary-text" />}
          value={formatInt(decided)}
          trend={
            decidedBefore > 0
              ? {
                  text: `${formatShare(Math.abs(decided - decidedBefore) / decidedBefore)} ${decided >= decidedBefore ? "more" : "fewer"} than FY${prev}`,
                  dir: decided > decidedBefore ? "up" : decided < decidedBefore ? "down" : "level",
                  tone: "info",
                }
              : undefined
          }
        />{" "}
        {c.median_days !== null ? (
          <Figure
            kind="measured"
            label="Median wait for a decision"
            icon={<ScalesIcon weight="bold" className="text-primary-text" />}
            value={
              // The number in its own text, so a social card masks it (lib_card_mask.mjs leaves "26 months" whole).
              <>
                {months(c.median_days)}{" "}months
              </>
            }
            note={`${formatInt(c.median_days)} days, against ${n.median_days !== null ? `${formatInt(n.median_days)} at every court` : "every court's"}`}
          />
        ) : null}{" "}
        {c.represented_share !== null ? (
          <Figure
            kind="measured"
            label="Had a representative"
            icon={<UsersThreeIcon weight="bold" className="text-primary-text" />}
            value={formatShare(c.represented_share)}
            note={n.represented_share !== null ? `against ${formatShare(n.represented_share)} at every court` : undefined}
          />
        ) : null}
      </FigureRow>{" "}
      {c.closed ? null : <CourtFollow slug={c.slug} revalidate={revalidate} />}{" "}
      {c.median_days !== null && !c.closed ? (
        <section aria-labelledby="clock-title" className="mt-10 max-w-3xl">
          <h2 id="clock-title" className={SECTION_TITLE}>
            How long a case here has been open
          </h2>{" "}
          <p className="mt-2 text-base leading-relaxed text-soft">
            {`Enter the day this court received a case. The clock counts the days since, beside the middle wait of the cases it decided in FY${fy}.`}
          </p>{" "}
          <div className="mt-4">
            <CourtClock courts={[{ slug: c.slug, title: c.title, median: c.median_days }]} fy={doc.fy} fixed={c.slug} />
          </div>
        </section>
      ) : null}{" "}
      {waitingFor.length > 0 ? (
        <FigurePlate
          title="How long the cases waiting here have been open"
          subject={`${formatInt(waitingFor.reduce((a, r) => a + r.n, 0))} cases on ${asOf}`}
          caption="Each case waiting at this court, by the whole years since the first court received it."
          source="Justice Department, EOIR case data"
          className="mt-10"
        >
          <BarRows
            rows={waitingFor.map((r) => ({
              key: r.key,
              label: r.label,
              value: r.n,
              text: `${formatInt(r.n)} (${formatShare(r.share)})`,
              tone: "yellow",
            }))}
            label="Cases waiting, by how long each has been open"
          />
        </FigurePlate>
      ) : null}{" "}
      {hearings && hearingCourts.length > 0 ? (
        <HearingLinks doc={hearings} courts={hearingCourts} className="mt-12 scroll-mt-28" />
      ) : null}{" "}
      {decisions > 0 ? (
        <FigurePlate
          title={`How its FY${fy} decisions ended`}
          subject={`${formatInt(decisions)} decisions in removal cases`}
          caption={`Protection granted is a removal order with withholding of removal or protection under the torture convention, which EOIR counts apart from removal. ${c.in_absentia !== null ? `${formatShare(c.in_absentia)} of the decisions here were orders made in absentia, against ${n.in_absentia !== null ? formatShare(n.in_absentia) : "every court's share"} at every court.` : ""}`}
          source="Justice Department, EOIR case data"
          className="mt-10"
        >
          <DecisionEnds label={`How the FY${fy} decisions ended at this court`} outcomes={outcomes} />
        </FigurePlate>
      ) : null}{" "}
      {share ? (
        <ShareLine
          quiet
          className="mt-6"
          event="court_line_shared"
          line={share.line}
          day={doc.as_of}
          picture={<LinePicture spec={share.picture} line={share.line} file={`court-${c.slug}-fy${fy}`} event="court_line_shared" day={doc.as_of} />}
        />
      ) : null}{" "}
      <FigurePlate
        title="Cases received and decided each fiscal year"
        subject="This court, October to September"
        caption="Received counts each case once, in the year a court first received it. Decided counts every decision, a case decided again after it was reopened or sent back included, as EOIR's own totals do. A case moved to another court counts at the court that holds it now."
        source="Justice Department, EOIR case data"
        className="mt-10"
      >
        <SeriesLines
          label="Cases received and decided each fiscal year"
          unit="Cases"
          counts={["case", "cases"]}
          series={[
            { key: "received", label: "Received", look: "yellow" },
            { key: "decided", label: "Decided", look: "green" },
          ]}
          points={drawn.whole.map((y) => ({
            key: y,
            label: `Fiscal year ${y}`,
            tick: `FY${y.slice(2)}`,
            href: courtYearHref(y, { court: c.code }),
            values: { received: c.received_by_fy[y] ?? 0, decided: c.completed_by_fy[y] ?? 0 },
          }))}
        />{" "}
        {drawn.later.map((y) => (
          <p key={y} className="mt-3 text-base">{`FY${y} so far: ${formatInt(c.received_by_fy[y] ?? 0)} received and ${formatInt(c.completed_by_fy[y] ?? 0)} decided.`}</p>
        ))}
      </FigurePlate>{" "}
      {c.asylum && c.asylum.decided > 0 ? (
        <p className="mt-10 max-w-3xl text-base leading-relaxed">
          {`Asylum: judges here decided ${formatInt(c.asylum.decided)} applications in cases that ended in FY${fy} and granted ${formatInt(c.asylum.granted)} (${formatShare(c.asylum.granted / c.asylum.decided)}), against ${n.asylum && n.asylum.decided > 0 ? formatShare(n.asylum.granted / n.asylum.decided) : "the national share"} at every court.`}
        </p>
      ) : null}{" "}
      {atCourt.length > 0 ? (
        <section aria-labelledby="judges-title" className="mt-12">
          <h2 id="judges-title" className={SECTION_TITLE}>
            Judges at this court
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            {`The ${formatInt(atCourt.length)} ${atCourt.length === 1 ? "judge" : "judges"} who decided most of their FY${fy} cases here, most decisions first. Each judge's page has how those decisions ended.`}
          </p>{" "}
          <ul id="court-judges" className="mt-4 grid grid-cols-1 gap-x-6 sm:grid-cols-2 [&>*]:min-w-0">
            {atCourt.map((j) => (
              <li key={j.slug}>
                {" "}
                <IntentLink href={judgeHref(j)} className="link inline-flex min-h-11 items-center">
                  {`Judge ${j.display}: ${formatInt(j.decisions)} decisions`}
                </IntentLink>
              </li>
            ))}
          </ul>{" "}
          <ListPages listId="court-judges" total={atCourt.length} perPage={20} phonePerPage={10} noun="judges" />{" "}
          {nationalities.length > 0 ? (
            <>
              <h3 className="mt-8 font-heading text-lg font-bold">Judges here by nationality and representation</h3>{" "}
              <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">
                Each judge&apos;s decisions at this court in just the cases you pick, with how they ended.
              </p>{" "}
              <JudgesFilter
                nationalities={nationalities}
                years={fiscalYears(doc.national)}
                fy={doc.fy}
                court={c.code}
                className="mt-4"
              />
            </>
          ) : null}
        </section>
      ) : null}{" "}
      <nav aria-label="More courts" className="mt-12">
        <ul className="space-y-1 text-base">
          {sameState.map((x) => (
            <li key={x.slug}>
              {" "}
              <IntentLink href={courtHref(x)} className="link inline-flex min-h-11 items-center">
                {`${heading(x)}: ${formatInt(x.pending)} waiting`}
              </IntentLink>
            </li>
          ))}{" "}
          <li>
            {" "}
            <Link href={APPEALS_PATH} className="link inline-flex min-h-11 items-center">
              How long an appeal of a judge&apos;s decision takes
            </Link>
          </li>{" "}
          <li>
            {" "}
            <Link href={COURTS_PATH} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
              <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" />
              Every immigration court
            </Link>
          </li>
        </ul>
      </nav>{" "}
      <DataProvenance datasets={["eoir-courts"]} className="mt-10" />
    </div>
  );
}
