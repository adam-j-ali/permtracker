/**
 * /immigration-courts: the immigration courts' backlog, court by court, from EOIR's monthly case file
 * (perm_docs['eoir_courts'], scripts/ingest_eoir_courts.py). What's waiting, what was decided each fiscal year, how
 * long a decision took and how the decisions ended, nationally and at each of the courts, each linking its own page.
 * Court totals; each judge's own figures are on /immigration-judges. No person or case is named.
 */
import { EoirCaseLookup } from "@/components/courts/EoirCaseLookup";
import { CourtNextStep } from "@/components/courts/CourtNextStep";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { GavelIcon, HourglassMediumIcon, ScalesIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { FactRows } from "@/components/data/FactRows";
import { DecisionEnds } from "@/components/courts/DecisionEnds";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { SeriesLines } from "@/components/data/SeriesLines";
import { throughFy } from "@/lib/eoirYears";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { buttonVariants } from "@/components/ui/button";
import { Sparkline } from "@/components/data/Sparkline";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { APPEALS_PATH } from "@/lib/eoirAppeals";
import { COURTS_PATH, courtHref, fiscalYears, outcomeRows, shownCourts } from "@/lib/eoirCourts";
import { JUDGES_PATH } from "@/lib/eoirJudges";
import { ICE_DETENTION_PATH } from "@/lib/iceDetention";
import { formatInt, formatShare } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { cn } from "@/lib/utils";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { courtYearHref } from "@/lib/search/periodLinks";
import { HEARING_DATES_OPEN } from "@convex/lib/courtHearings";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";

// EOIR posts its case file once a month; the page is built from the stored figures and read again daily.
export const revalidate = 86400;

const TITLE = "Immigration Court Backlog, Court by Court";
const DESCRIPTION =
  "Cases waiting in each US immigration court, how many each decided a year, how long a decision took and how the decisions ended, from EOIR's own case file.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: COURTS_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: COURTS_PATH },
  },
  "immigration-courts",
);

const months = (days: number) => Math.round(days / 30.44);

export default async function ImmigrationCourtsPage() {
  const doc = await getEoirCourts();
  if (!doc) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        <PagePicture name="court" />{" "}
        <h1 className={PAGE_TITLE}>Immigration court backlog, court by court</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">The court figures from EOIR&apos;s case file aren&apos;t in yet.</p>
      </div>
    );
  }
  const n = doc.national;
  const fy = String(doc.fy);
  const prev = String(doc.fy - 1);
  const asOf = longDate(doc.as_of) ?? doc.as_of;
  const courts = shownCourts(doc);
  const decided = n.completed_by_fy[fy] ?? 0;
  const decidedBefore = n.completed_by_fy[prev] ?? 0;
  const outcomes = outcomeRows(n.outcomes);
  const years = fiscalYears(n);
  const drawn = throughFy(years, Number, doc.fy);
  // The decided figure's history: the fiscal years up to the one shown (a year still running would draw a false fall).
  const decidedLine = years.filter((y) => Number(y) <= doc.fy).slice(-6).map((y) => ({ fy: y, n: n.completed_by_fy[y] ?? 0 }));
  // A name EOIR files under two codes: its list counts hearing locations.
  const doubled = courts.find((c) => c.codeNote);
  const courtRows: BarRow[] = courts.map((c) => {
    const done = c.completed_by_fy[fy] ?? 0;
    const removed = outcomeRows(c.outcomes)[0]?.share ?? null;
    return {
      key: c.slug,
      label: (
        <IntentLink href={courtHref(c)} className="link font-semibold">
          {c.title}
        </IntentLink>
      ),
      sub: `${c.closed ? `Closed ${longDate(c.closed.on)}. ` : ""}Decided ${formatInt(done)} in FY${fy}${c.median_days ? `, typically ${formatInt(c.median_days)} days` : ""}${removed !== null ? `, ${formatShare(removed)} ordered removed` : ""}`,
      value: c.pending,
      text: formatInt(c.pending),
      tone: "yellow",
      tip: `${c.title}\n${formatInt(c.pending)} waiting`,
    };
  });
  const dataset = datasetSchemaFor(SITE_URL, ["eoir-courts"], {
    name: "US immigration court backlog by court",
    description: DESCRIPTION,
    url: `${SITE_URL}${COURTS_PATH}`,
    dateModified: doc.as_of,
    variableMeasured: ["Cases pending", "Cases received", "Cases decided", "Typical days to a decision", "Decision outcome"],
  });

  const answer = `${formatInt(n.pending)} cases were waiting in the immigration courts on ${asOf}. The courts decided ${formatInt(decided)} in FY${fy}.`;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={dataset} />
      <header className="max-w-3xl">
        <PagePicture name="court" />{" "}
        <h1 className={PAGE_TITLE}>Immigration court backlog, court by court</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer="">
          {answer}
        </p>{" "}
        <AnswerShare line={answer} path="/immigration-courts" />{" "}
        <EoirCaseLookup className="mt-3 max-w-2xl text-base leading-relaxed" />
      </header>{" "}
      <CourtNextStep first="court" revalidate={revalidate} className="mt-6 max-w-3xl" />{" "}
      <FigureRow className="mt-8">
        <Figure
          kind="measured"
          tone="ink"
          label="Cases waiting"
          icon={<HourglassMediumIcon weight="bold" />}
          value={formatInt(n.pending)}
          note={`at every court, on ${asOf}`}
        />{" "}
        <Figure
          kind="measured"
          label={`Decided in FY${fy}`}
          icon={<GavelIcon weight="bold" className="text-primary-text" />}
          value={formatInt(decided)}
          visual={
            decidedLine.length > 1 ? (
              <Sparkline points={decidedLine.map((d) => d.n)} label="Decided each fiscal year" tips={decidedLine.map((d) => `FY${d.fy}\n${formatInt(d.n)} decided`)} tone={decided >= decidedBefore ? "good" : "bad"} className="mt-2 h-10" />
            ) : undefined
          }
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
        {n.median_days !== null ? (
          <Figure
            kind="measured"
            label="Typical wait for a decision"
            icon={<ScalesIcon weight="bold" className="text-primary-text" />}
            value={
              // The number in its own text, so a social card masks it (lib_card_mask.mjs leaves "26 months" whole).
              <>
                {months(n.median_days)}{" "}months
              </>
            }
            note={`${formatInt(n.median_days)} days from the day the court received the case, for FY${fy} decisions`}
          />
        ) : null}{" "}
        {n.represented_share !== null ? (
          <Figure
            kind="measured"
            label="Had a representative"
            icon={<UsersThreeIcon weight="bold" className="text-primary-text" />}
            value={formatShare(n.represented_share)}
            note={`of FY${fy} decisions, by EOIR's own measure`}
          />
        ) : null}
      </FigureRow>{" "}
      <FigurePlate
        title={`How the FY${fy} decisions ended`}
        subject={`${formatInt(outcomes.reduce((a, o) => a + o.n, 0))} decisions in removal cases`}
        caption={`Protection granted is a removal order with withholding of removal or protection under the torture convention, which EOIR counts apart from removal. ${n.in_absentia !== null ? `${formatShare(n.in_absentia)} of the decisions were orders made in absentia, with the person not in court.` : ""}`}
        source="Justice Department, EOIR case data"
        className="mt-10"
      >
        <DecisionEnds label={`How the FY${fy} decisions ended`} outcomes={outcomes} />
      </FigurePlate>{" "}
      <p className="mt-6 max-w-3xl text-base leading-relaxed">
        Every decision of the last ten years can be counted any way you pick: by court, judge, year, nationality,
        representation, custody or case type.{" "}
        <Link href={`${COURTS_PATH}/explore`} className="link font-semibold">
          Count the court decisions your way
        </Link>
      </p>{" "}
      <section aria-labelledby="courts-title" className="mt-12">
        <h2 id="courts-title" className={SECTION_TITLE}>
          Cases waiting at each court
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          {`${courts.length} courts, most cases waiting first. Each court's page has its decisions, its wait and how its cases ended.`}{" "}
          {doubled ? `EOIR's list counts hearing locations, so one court can appear under two codes, as ${doubled.place} does.` : null}
        </p>{" "}
        <BarRows inline rows={courtRows} id="courts" label="Cases waiting at each immigration court" className="mt-5" />{" "}
        <ListPages listId="courts" total={courtRows.length} perPage={25} phonePerPage={10} noun="courts" />
      </section>{" "}
      <FigurePlate
        title="Cases received and decided each fiscal year"
        subject="Every court, October to September"
        caption="Received counts each case once, in the year a court first received it. Decided counts every decision, a case decided again after it was reopened or sent back included, as EOIR's own totals do."
        source="Justice Department, EOIR case data"
        className="mt-12"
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
            href: courtYearHref(y),
            values: { received: n.received_by_fy[y] ?? 0, decided: n.completed_by_fy[y] ?? 0 },
          }))}
        />{" "}
        {drawn.later.map((y) => (
          <p key={y} className="mt-3 text-base">{`FY${y} so far: ${formatInt(n.received_by_fy[y] ?? 0)} received and ${formatInt(n.completed_by_fy[y] ?? 0)} decided.`}</p>
        ))}
      </FigurePlate>{" "}
      {n.asylum && n.asylum.decided > 0 ? (
        <section aria-labelledby="asylum-title" className="mt-12 max-w-3xl">
          <h2 id="asylum-title" className={SECTION_TITLE}>
            Asylum in the courts
          </h2>{" "}
          <p className="mt-2 text-base leading-relaxed">
            {`Judges decided ${formatInt(n.asylum.decided)} asylum applications in cases that ended in FY${fy}, and granted ${formatInt(n.asylum.granted)} of them (${formatShare(n.asylum.granted / n.asylum.decided)}). Withdrawn and abandoned applications aren't decisions, so they aren't counted.`}
          </p>
        </section>
      ) : null}{" "}
      {HEARING_DATES_OPEN ? (
        // A person's own hearing: the free account keeps its date and reminds them before it.
        <section aria-labelledby="your-hearing-title" className="object mt-12 max-w-3xl p-5 sm:p-6">
          <h2 id="your-hearing-title" className={CARD_TITLE}>
            Your own hearing
          </h2>{" "}
          <p className="mt-2 text-base leading-relaxed">
            Add your hearing date to a free account, and we&apos;ll email you before it and put it on your calendar. We
            never ask for your A-Number.
          </p>{" "}
          <Link href="/signup?side=waiting" className={cn(buttonVariants({ size: "lg" }), "mt-4 min-h-11")}>
            Make a free account
          </Link>
        </section>
      ) : null}{" "}
      <section aria-labelledby="how-title" className="mt-12 max-w-3xl">
        <h2 id="how-title" className={CARD_TITLE}>
          Where these come from
        </h2>{" "}
        <FactRows
          className="mt-3"
          rows={[
            {
              label: "Source",
              body: (
                <>
                  <KeepWhole>{`The Justice Department's monthly immigration court case file, dated ${asOf}, from`}</KeepWhole>{" "}
                  <a href={doc.source.page} target="_blank" rel="noopener noreferrer" className="link">
                    EOIR&apos;s FOIA Library
                  </a>
                  . No person or case is named.
                </>
              ),
            },
            {
              label: "Waiting",
              body: "Removal, deportation, exclusion, asylum-only and withholding-only cases with no decision yet, the cases EOIR's own pending count covers. A closed case isn't waiting until it's put back on the calendar.",
            },
            { label: "Checked", body: "Our totals are compared with EOIR's published ones before they're stored." },
            {
              label: "On other pages",
              body: (
                <>
                  <IntentLink href={JUDGES_PATH} className="link">
                    Each judge&apos;s decisions
                  </IntentLink>
                  ,{" "}
                  <IntentLink href={APPEALS_PATH} className="link">
                    BIA appeals
                  </IntentLink>
                  ,{" "}
                  <IntentLink href={ICE_DETENTION_PATH} className="link">
                    people held by ICE
                  </IntentLink>
                  ,{" "}
                  <IntentLink href="/immigration-by-state" className="link">
                    the offices and courts in each state
                  </IntentLink>{" "}
                  and{" "}
                  <IntentLink href="/guides/check-an-immigration-court-case" className="link">
                    how to check your own case with EOIR
                  </IntentLink>
                  .
                </>
              ),
            },
          ]}
        />
      </section>{" "}
      <DataProvenance datasets={["eoir-courts"]} className="mt-10" />
    </div>
  );
}
