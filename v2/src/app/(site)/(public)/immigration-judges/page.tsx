/**
 * /immigration-judges: every immigration judge who decided a removal case in the newest fiscal year, from EOIR's
 * monthly case file (perm_docs['eoir_judges'], scripts/ingest_eoir_courts.py): each judge's decisions and how they
 * ended, beside the courts' (perm_docs['eoir_courts']). Judges by EOIR's code and name only; no person or case.
 */
import type { Metadata } from "next";
import { CourtNextStep } from "@/components/courts/CourtNextStep";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { DataProvenance } from "@/components/data/DataProvenance";
import { BarRows, StackedBar } from "@/components/data/BarRows";
import { CourtClock } from "@/components/courts/CourtClock";
import { JudgesExplorer } from "@/components/courts/JudgesExplorer";
import { JudgesFilter, nationalityChoices } from "@/components/courts/JudgesFilter";
import { GuidesFor } from "@/components/content/GuidesFor";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { KeepWhole } from "@/components/ui/keep-whole";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { courtNames } from "@/lib/db/eoirDecisions";
import { getEoirJudges } from "@/lib/db/eoirJudges";
import { APPEALS_PATH } from "@/lib/eoirAppeals";
import { COURTS_PATH, fiscalYears, outcomeRows, RELIEF_OR_PROTECTION, shownCourts } from "@/lib/eoirCourts";
import { JUDGES_PATH, judgeHref, MIN_SHARE_DECISIONS, packJudges, shownJudges } from "@/lib/eoirJudges";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { softFail } from "@/lib/softRead";
import { longDate } from "@convex/lib/months";
import { PhonePart } from "@/components/ui/phone-part";
import { PagePicture } from "@/components/ui/page-picture";
import { ListPages } from "@/components/ui/list-pages";
import { AnswerShare } from "@/components/updates/AnswerShare";

// EOIR posts its case file once a month; the page is built from the stored figures and read again daily.
export const revalidate = 86400;

const TITLE = "Immigration Judges and How Their Cases Ended";
const DESCRIPTION =
  "Every US immigration judge's removal decisions in the newest full fiscal year: how many and how they ended, from EOIR's case file.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: JUDGES_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: JUDGES_PATH },
  },
  "immigration-judges",
);

export default async function ImmigrationJudgesPage() {
  // The decision counts' names fill the nationality list; a page without them keeps everything else.
  const [doc, courtsDoc, named] = await Promise.all([
    getEoirJudges(),
    getEoirCourts(),
    courtNames().catch(softFail("immigrationJudges.courtNames", null)),
  ]);
  if (!doc || !courtsDoc) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        <PagePicture name="gavel" />{" "}
        <h1 className={PAGE_TITLE}>Immigration judges</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">The judges&apos; figures from EOIR&apos;s case file aren&apos;t in yet.</p>
      </div>
    );
  }
  const fy = String(doc.fy);
  const asOf = longDate(doc.as_of) ?? doc.as_of;
  const judges = shownJudges(doc);
  const listed = shownCourts(courtsDoc);
  const courts = new Map(listed.map((c) => [c.code, c]));
  const clockCourts = listed
    .map((c) => ({ slug: c.slug, title: c.title, median: c.median_days }))
    .sort((a, b) => a.title.localeCompare(b.title));
  const nationalities = named ? nationalityChoices(named.names) : [];
  const courtOf = (code: string) => courts.get(code)?.title ?? "an immigration court";
  const decisions = judges.reduce((a, j) => a + j.decisions, 0);
  const sorted = judges.map((j) => j.decisions).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)]! : 0;
  // Every decision at every court, three ways: something granted, ordered removed, or ended another way.
  const ended = outcomeRows(courtsDoc.national.outcomes);
  const endedCount = (keep: (key: (typeof ended)[number]["key"]) => boolean) => ended.filter((o) => keep(o.key)).reduce((a, o) => a + o.n, 0);
  const endings = [
    { key: "granted", label: "Relief or protection granted", value: endedCount((k) => RELIEF_OR_PROTECTION.has(k)) },
    { key: "removed", label: "Ordered removed", value: endedCount((k) => k === "removal") },
    { key: "other", label: "Another ending", value: endedCount((k) => k !== "removal" && !RELIEF_OR_PROTECTION.has(k)) },
  ];
  // Every judge and every year they decided in, packed for the table (packJudges).
  const packed = packJudges(judges, courtOf, doc.fy);

  const busiest = [...judges].sort((a, b) => b.decisions - a.decisions).slice(0, 10);

  const dataset = datasetSchemaFor(SITE_URL, ["eoir-courts"], {
    name: "US immigration judges' decisions by judge",
    description: DESCRIPTION,
    url: `${SITE_URL}${JUDGES_PATH}`,
    dateModified: doc.as_of,
    variableMeasured: ["Decisions in removal cases", "Decision outcome", "Removal orders in absentia"],
  });

  const answer = `${formatInt(judges.length)} immigration judges decided removal cases in FY${fy}, ${formatInt(decisions)} decisions in all. Each judge's page has how those decisions ended.`;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={dataset} />
      <header className="max-w-3xl">
        <PagePicture name="gavel" />{" "}
        <h1 className={PAGE_TITLE}>Immigration judges</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer="">
          {answer}
        </p>{" "}
        <AnswerShare line={answer} path="/immigration-judges" />
      </header>{" "}
      <section aria-labelledby="judges-title" className="mt-8">
        <h2 id="judges-title" className={SECTION_TITLE}>
          Every judge: search, filter, sort and download
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          {`Each judge's decisions in removal cases and how they ended, with the court where they decided the most. Sort any column, filter by court, and download the rows you see. A share shows from ${MIN_SHARE_DECISIONS} decisions up.`}
        </p>{" "}
        <div className="mt-5">
          <JudgesExplorer
            data={packed}
            newestFy={doc.fy}
            summary={
              <div>
                <h3 className="font-heading text-lg font-bold">{`How cases ended at every court, FY${courtsDoc.fy}`}</h3>{" "}
                <StackedBar
                  className="mt-2"
                  label={`How FY${courtsDoc.fy} removal cases ended at every court`}
                  segments={endings}
                  tones={["bg-chart-green", "bg-chart-red", "bg-chart-purple"]}
                />{" "}
                <p className="mt-1 text-sm text-muted-foreground">{`From EOIR's case file dated ${asOf}.`}</p>
              </div>
            }
          />
        </div>
      </section>{" "}
      <CourtNextStep first="judge" revalidate={revalidate} className="mt-6 max-w-3xl" />{" "}
      <section aria-labelledby="busiest-title" className="mt-12">
        <h2 id="busiest-title" className={SECTION_TITLE}>
          {`The ${busiest.length} judges with the most decisions`}
        </h2>{" "}
        {busiest[0] ? (
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            {`${busiest[0].display} decided the most removal cases in FY${fy}: ${formatInt(busiest[0].decisions)}. Half the judges listed here decided more than ${formatInt(median)}, half fewer.`}
          </p>
        ) : null}{" "}
        <BarRows
          id="busiest-judges"
          className="mt-5"
          inline
          label={`The judges with the most decisions in FY${fy}`}
          rows={busiest.map((j) => ({
            key: j.slug,
            label: (
              <IntentLink href={judgeHref(j)} className="link inline-block">
                {j.display}
              </IntentLink>
            ),
            sub: courtOf(j.court),
            value: j.decisions,
            text: formatInt(j.decisions),
            href: judgeHref(j),
          }))}
        />{" "}
        <ListPages listId="busiest-judges" total={busiest.length} perPage={busiest.length} phonePerPage={5} paramKey="busiest" noun="judges" />
      </section>{" "}
            <PhonePart title="Judges by nationality and representation" line={nationalities.length > 0 ? `${formatInt(nationalities.length)} countries, with or without a representative.` : "With or without a representative."} className="mt-12 sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
    <section aria-labelledby="judges-by-title" className="mt-12">
            <h2 id="judges-by-title" className={SECTION_TITLE}>
              Judges by nationality and representation
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              Pick the cases to count: people from one country, people with or without a representative, or both. Each
              judge&apos;s decisions in just those cases come back, with how they ended. A person counts as represented when a
              representative&apos;s form (an EOIR-28) was on file by the decision, EOIR&apos;s own measure.
            </p>{" "}
            {nationalities.length > 0 ? (
              <JudgesFilter nationalities={nationalities} years={fiscalYears(courtsDoc.national)} fy={courtsDoc.fy} className="mt-5" />
            ) : null}{" "}
            <p className="mt-4 max-w-3xl text-base leading-relaxed">
              Count judges by court, custody or case type too.{" "}
              <Link href={`${COURTS_PATH}/explore?group_by=judge`} className="link font-semibold">
                Compare judges your way
              </Link>
            </p>
          </section>
        </div>
      </PhonePart>{" "}
            <PhonePart title="How long a court case has been open" line={courtsDoc.national.median_days ? `Half the cases courts decided in FY${courtsDoc.fy} took ${formatInt(courtsDoc.national.median_days)} days or less.` : "Count the days since a court received it."} row className="sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
    <section aria-labelledby="clock-title" className="mt-12">
            <h2 id="clock-title" className={SECTION_TITLE}>
              How long a court case has been open
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              {`Enter the day the court received a case and pick its court. The clock counts the days since, beside the middle wait of the cases that court decided in FY${courtsDoc.fy}.`}
            </p>{" "}
            <div className="mt-5 max-w-3xl">
              <CourtClock courts={clockCourts} fy={courtsDoc.fy} />
            </div>
          </section>
        </div>
      </PhonePart>{" "}
            <PhonePart title="What a judge's figures can tell you" line={`Outcomes follow the cases a court assigns. File dated ${asOf}.`} row className="sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
    <section aria-labelledby="read-title" className="mt-12 max-w-3xl">
            <h2 id="read-title" className={CARD_TITLE}>
              What a judge&apos;s figures can tell you
            </h2>{" "}
            <p className="mt-2 text-base leading-relaxed">
              A judge&apos;s outcomes follow the cases the court assigns.
            </p>{" "}
            <p className="mt-2 text-base leading-relaxed">
              A judge who hears a detained docket, children&apos;s
              cases or cases from one country decides a different mix than a judge with a general calendar, and a case
              with a lawyer ends differently from one without.
            </p>{" "}
            <p className="mt-2 text-base leading-relaxed">
              So a share here says what happened in that judge&apos;s
              courtroom, not how a new case will go, and it isn&apos;t a ranking.
            </p>{" "}
            <p className="mt-3 text-base leading-relaxed">
              <KeepWhole>{`Each figure is worked out here from the Justice Department's monthly immigration court case file, dated ${asOf}, read from`}</KeepWhole>{" "}
              <a href={doc.source.page} target="_blank" rel="noopener noreferrer" className="link">
                EOIR&apos;s FOIA Library
              </a>
              . Judges are named as EOIR&apos;s own judge list names them. The court totals, with what&apos;s waiting and the
              wait for a decision, are on{" "}
              <Link href={COURTS_PATH} className="link">
                the immigration court backlog
              </Link>
              . What happens when a decision is appealed is on{" "}
              <Link href={APPEALS_PATH} className="link">
                the BIA appeals page
              </Link>
              .
            </p>
          </section>
        </div>
      </PhonePart>{" "}
      <GuidesFor page="/immigration-judges" />{" "}
      <DataProvenance datasets={["eoir-courts"]} className="mt-10" />
    </div>
  );
}
