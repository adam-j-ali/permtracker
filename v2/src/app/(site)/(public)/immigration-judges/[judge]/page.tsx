/**
 * /immigration-judges/[judge]: one immigration judge's decisions in the newest fiscal year, from EOIR's monthly case
 * file (perm_docs['eoir_judges']): how many, how they ended beside every court's, removal orders in absentia, the court
 * the judge decided most in, and each year's count. By EOIR's code and name only; no person or case is named.
 */
import { NextTool } from "@/components/tools/NextTool";
import { CrumbData } from "@/components/seo/CrumbData";
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, GavelIcon, HandHeartIcon, ScalesIcon, UserMinusIcon } from "@phosphor-icons/react/ssr";

import { DecisionEnds } from "@/components/courts/DecisionEnds";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable } from "@/components/ui/paged-table";
import { LinePicture } from "@/components/tools/LinePicture";
import { ShareLine } from "@/components/updates/ShareLine";
import { eoirShare } from "@/lib/eoirShare";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getEoirJudges } from "@/lib/db/eoirJudges";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { APPEALS_PATH } from "@/lib/eoirAppeals";
import { courtHref, outcomeRows, shownCourts } from "@/lib/eoirCourts";
import { judgeAllYears, judgeAsylum, judgeHref, judgesAt, judgeShares, judgeYears, JUDGES_PATH, MIN_SHARE_DECISIONS, shownJudges, type ShownJudge } from "@/lib/eoirJudges";
import { firstThatFits } from "@/lib/describe";
import { formatInt, formatShare } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { CARD_TITLE, PAGE_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { SITE_URL } from "@/lib/constants/site";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { courtYearHref } from "@/lib/search/periodLinks";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";

export const revalidate = 86400;

const HEAD_CELL = "px-3 py-2 max-sm:px-2 font-bold";
const HEAD_NUMBER = `${HEAD_CELL} text-right`;

export async function generateStaticParams() {
  const doc = await getEoirJudges().catch(softFail("immigrationJudges.params", null));
  return doc ? shownJudges(doc).map((j) => ({ judge: j.slug })) : [];
}

async function findJudge(slug: string): Promise<{ judge: ShownJudge; judges: ShownJudge[]; fy: number } | null> {
  const doc = await getEoirJudges();
  if (!doc) return null;
  const judges = shownJudges(doc);
  const judge = judges.find((j) => j.slug === slug);
  return judge ? { judge, judges, fy: doc.fy } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ judge: string }> }): Promise<Metadata> {
  const { judge: slug } = await params;
  const found = await findJudge(slug);
  if (!found) return { title: "Immigration judge", robots: { index: false, follow: true } };
  const { judge: j, fy } = found;
  const t = fitTitle(j.display, [
    (n) => `Immigration Judge ${n}: Decisions and Outcomes`,
    (n) => `Immigration Judge ${n}`,
    (n) => `Judge ${n}`,
  ]);
  const description = firstThatFits([
    `Immigration Judge ${j.display} decided ${formatInt(j.decisions)} removal cases in FY${fy}. How they ended, beside every court's, from EOIR's case file.`,
    `Judge ${j.display} decided ${formatInt(j.decisions)} removal cases in FY${fy}: how they ended, from EOIR's case file.`,
    `The removal case decisions of Judge ${j.display} in FY${fy} and how they ended, from EOIR.`,
  ]);
  const path = judgeHref(j);
  return withSocialCard(
    {
      title: metadataTitle(t),
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${t.title}${t.absolute ? "" : " | PERM Tracker"}`, description, url: path },
    },
    "immigration-judges",
  );
}

export default async function ImmigrationJudgePage({ params }: { params: Promise<{ judge: string }> }) {
  const { judge: slug } = await params;
  const [found, doc, courtsDoc] = await Promise.all([findJudge(slug), getEoirJudges(), getEoirCourts()]);
  if (!found || !doc || !courtsDoc) notFound();
  const { judge: j, judges } = found;
  const fy = String(doc.fy);
  const asOf = longDate(doc.as_of) ?? doc.as_of;
  const court = shownCourts(courtsDoc).find((c) => c.code === j.court) ?? null;
  const courtName = court ? court.title : "an immigration court";
  const shares = judgeShares(j);
  const outcomes = outcomeRows(j.outcomes);
  const decisions = outcomes.reduce((a, o) => a + o.n, 0);
  const national = outcomeRows(courtsDoc.national.outcomes);
  const nationalRemoved = national[0]?.share ?? null;
  const nationalReliefOrProtection = (national[1]?.share ?? 0) + (national[2]?.share ?? 0);
  const years = Object.keys(j.decisions_by_fy).sort();
  // Each year's shares, read by the same rule as the newest year's (judgeYears); empty until the load keeps the years.
  const yearShares = judgeYears(j);
  const allYears = judgeAllYears(j);
  const asylum = judgeAsylum(j);
  const asylumAll = asylum.find((y) => y.fy === "all");
  const asylumYears = asylum.filter((y) => y.fy !== "all");
  const asylumDecided = asylum[0]?.decided ?? 0;
  const share = eoirShare({ subject: `Immigration Judge ${j.display}`, title: `How decisions by Judge ${j.display} ended`, fy, outcomes: j.outcomes, asOf, address: `${SITE_URL}${judgeHref(j)}` });
  const colleagues = judgesAt(judges, j.court).filter((x) => x.slug !== j.slug).slice(0, 8);
  const name = `Immigration Judge ${j.display}`;
  const dataset = datasetSchemaFor(SITE_URL, ["eoir-courts"], {
    name: `Immigration Judge ${j.display}: decisions and outcomes by fiscal year`,
    description: `How many removal cases Immigration Judge ${j.display} decided each fiscal year and how they ended, counted from EOIR's monthly case file.`,
    url: `${SITE_URL}${judgeHref(j)}`,
    dateModified: doc.as_of,
    variableMeasured: ["Decisions in removal cases", "Decision outcome", "Removal orders in absentia"],
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={dataset} />
      <CrumbData path={judgeHref(j)} name={name} />{" "}
      <header className="max-w-3xl">
        <PagePicture name="gavel" />{" "}
        <h1 className={PAGE_TITLE}>{name}</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer="">
          {/* The answer in 25 words at most (the page shape's rule): the court sits in the figure below. */}
          {shares
            ? `Judge ${j.display} decided ${formatInt(j.decisions)} removal cases in FY${fy}: ${formatShare(shares.removed)} ended in a removal order, ${formatShare(shares.reliefOrProtection)} in relief or protection.`
            : `Judge ${j.display} decided ${formatInt(j.decisions)} removal cases in FY${fy}, too few to give shares from.`}
        </p>{" "}
        {court ? (
          <NextTool href={courtHref(court)}>See this court&apos;s wait</NextTool>
        ) : null}
      </header>{" "}
      <FigureRow className="mt-8">
        <Figure
          kind="measured"
          tone="ink"
          label={`Decided in FY${fy}`}
          icon={<GavelIcon weight="bold" />}
          value={formatInt(j.decisions)}
          note={`${j.rank === 1 ? "The highest count" : `The ${ordinal(j.rank)} highest count`} of ${formatInt(judges.length)} judges. Most were at the ${courtName} court.`}
        />{" "}
        {shares ? (
          <Figure
            kind="measured"
            label="Ordered removed"
            icon={<UserMinusIcon weight="bold" className="text-primary-text" />}
            value={formatShare(shares.removed)}
            note={nationalRemoved !== null ? `against ${formatShare(nationalRemoved)} at every court` : undefined}
          />
        ) : null}{" "}
        {shares ? (
          <Figure
            kind="measured"
            label="Relief or protection"
            icon={<HandHeartIcon weight="bold" className="text-primary-text" />}
            value={formatShare(shares.reliefOrProtection)}
            note={`against ${formatShare(nationalReliefOrProtection)} at every court`}
          />
        ) : null}{" "}
        {j.in_absentia !== null ? (
          <Figure
            kind="measured"
            label="Removed in absentia"
            icon={<ScalesIcon weight="bold" className="text-primary-text" />}
            value={formatShare(j.in_absentia)}
            note="of the decisions, the person not at the hearing"
          />
        ) : null}
      </FigureRow>{" "}
      {decisions >= MIN_SHARE_DECISIONS ? (
        <FigurePlate
          title={`How the judge's FY${fy} decisions ended`}
          subject={`${formatInt(decisions)} decisions in removal cases`}
          caption="Protection granted is a removal order with withholding of removal or protection under the torture convention, which EOIR counts apart from removal."
          source="Justice Department, EOIR case data"
          className="mt-10"
        >
          <DecisionEnds label={`How the FY${fy} decisions of Judge ${j.display} ended`} outcomes={outcomes} />
        </FigurePlate>
      ) : null}{" "}
      {share ? (
        <ShareLine
          quiet
          className="mt-6"
          event="judge_line_shared"
          line={share.line}
          day={doc.as_of}
          picture={<LinePicture spec={share.picture} line={share.line} file={`judge-${j.slug}-fy${fy}`} event="judge_line_shared" day={doc.as_of} />}
        />
      ) : null}{" "}
      {years.length > 1 ? (
        <FigurePlate
          title="Decisions each fiscal year"
          subject={`Judge ${j.display}, October to September`}
          caption="Every decision in a removal case, wherever the judge sat that year."
          source="Justice Department, EOIR case data"
          className="mt-10"
        >
          <ColumnChart
            tone="green"
            label={`Decisions each fiscal year by Judge ${j.display}`}
            unit="Decisions"
            first={`FY${years[0]}`}
            last={`FY${years.at(-1)}`}
            columns={years.map((y) => ({
              key: y,
              label: `FY${y}`,
              value: j.decisions_by_fy[y] ?? 0,
              // A year still running is hatched, so it never reads as a fall.
              partial: Number(y) > Number(fy),
              top: formatInt(j.decisions_by_fy[y] ?? 0),
              tip: `FY${y}\n${formatInt(j.decisions_by_fy[y] ?? 0)} decisions`,
              href: courtYearHref(y, { judge: j.code }),
            }))}
            fitTops
          />
        </FigurePlate>
      ) : null}{" "}
      {yearShares.length > 1 ? (
        <FigurePlate
          title="How each year's decisions ended"
          subject={`Judge ${j.display}, fiscal years, newest first`}
          caption={`Each share is of that year's decisions; a year with fewer than ${MIN_SHARE_DECISIONS} gives none.`}
          source="Justice Department, EOIR case data"
          className="mt-10"
        >
          <PagedTable
            label={`Each fiscal year's outcomes for Judge ${j.display}`}
            boxClassName="border-t-2 border-[var(--object-border)] bg-card"
            tableClassName="w-full text-left text-base max-[359px]:text-sm sm:min-w-[640px]"
            headClassName="border-b-2 border-border bg-sage"
            bodyClassName="tabular-nums max-sm:[&_td]:align-top"
            noun="fiscal years"
            columns={[
              { label: "Fiscal year", className: HEAD_CELL, keys: yearShares.map((y) => y.fy), descending: true },
              { label: "Decisions", className: HEAD_NUMBER, keys: yearShares.map((y) => y.decisions), descending: true },
              { label: "Ordered removed", className: HEAD_NUMBER, keys: yearShares.map((y) => y.removed), descending: true },
              { label: "Relief or protection", className: HEAD_NUMBER, keys: yearShares.map((y) => y.reliefOrProtection), descending: true, fold: true },
              { label: "Voluntary departure", className: HEAD_NUMBER, keys: yearShares.map((y) => y.voluntaryDeparture), descending: true, fold: true },
              { label: "Removed in absentia", className: HEAD_NUMBER, keys: yearShares.map((y) => y.inAbsentia), descending: true, fold: true },
            ]}
            pinned={
              allYears ? (
                <tr className="border-b-2 border-border bg-tint font-bold">
                    <th scope="row" className="px-3 py-2 max-sm:px-2 max-sm:align-top min-[360px]:max-sm:w-3/5">All these years{" "}<FoldedFigures across wrap items={outcomeFigures(allYears)} /></th>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono">{formatInt(allYears.decisions)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono">{shareCell(allYears.removed)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono max-sm:hidden">{shareCell(allYears.reliefOrProtection)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono max-sm:hidden">{shareCell(allYears.voluntaryDeparture)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono max-sm:hidden">{shareCell(allYears.inAbsentia)}{" "}</td>
                  </tr>
              ) : null
            }
            rows={yearShares.map((y) => (
              <tr key={y.fy} className="border-b border-border last:border-b-0">
                    <th scope="row" className="px-3 py-2 max-sm:px-2 font-normal max-sm:align-top min-[360px]:max-sm:w-3/5">{`FY${y.fy}`}{" "}<FoldedFigures across wrap items={outcomeFigures(y)} /></th>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono">{formatInt(y.decisions)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono">{shareCell(y.removed)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono max-sm:hidden">{shareCell(y.reliefOrProtection)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono max-sm:hidden">{shareCell(y.voluntaryDeparture)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono max-sm:hidden">{shareCell(y.inAbsentia)}{" "}</td>
                  </tr>
            ))}
          />
        </FigurePlate>
      ) : null}{" "}
      {asylumDecided > 0 ? (
        <FigurePlate
          title="Asylum applications in the judge's cases"
          subject={`${formatInt(asylumDecided)} asylum applications decided, by the fiscal year of the decision`}
          caption={`Other relief means the asylum application was denied but the same decision gave another kind of relief or protection, such as withholding of removal. Withdrawn and abandoned applications aren't counted. Fewer than ${MIN_SHARE_DECISIONS} in a year gives no share; the years together count them all.`}
          source="Justice Department, EOIR case data"
          className="mt-10"
        >
          <PagedTable
            label={`Asylum applications decided by Judge ${j.display}, by fiscal year`}
            boxClassName="border-t-2 border-[var(--object-border)] bg-card"
            tableClassName="w-full text-left text-base max-[359px]:text-sm sm:min-w-[520px]"
            headClassName="border-b-2 border-border bg-sage"
            bodyClassName="tabular-nums max-sm:[&_td]:align-top"
            noun="fiscal years"
            columns={[
              { label: "Fiscal year", className: HEAD_CELL, keys: asylumYears.map((y) => y.fy as number), descending: true },
              { label: "Decided", className: HEAD_NUMBER, keys: asylumYears.map((y) => y.decided), descending: true },
              { label: "Asylum granted", className: HEAD_NUMBER, keys: asylumYears.map((y) => y.granted), descending: true },
              { label: "Other relief", className: HEAD_NUMBER, keys: asylumYears.map((y) => y.otherRelief), descending: true, fold: true },
              { label: "Denied", className: HEAD_NUMBER, keys: asylumYears.map((y) => y.denied), descending: true, fold: true },
            ]}
            pinned={
              asylumAll ? (
                <tr key="all" className="border-b-2 border-border bg-tint font-bold">
                    <th scope="row" className="px-3 py-2 max-sm:px-2">All these years{" "}<FoldedFigures across wrap items={[{ key: "other", label: "Other relief", value: shareCell(asylumAll.otherRelief) }, { key: "denied", label: "Denied", value: shareCell(asylumAll.denied) }]} /></th>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono">{formatInt(asylumAll.decided)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono">{shareCell(asylumAll.granted)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono max-sm:hidden">{shareCell(asylumAll.otherRelief)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono max-sm:hidden">{shareCell(asylumAll.denied)}{" "}</td>
                  </tr>
              ) : null
            }
            rows={asylumYears.map((y) => (
              <tr key={y.fy} className="border-b border-border last:border-b-0">
                    <th scope="row" className="px-3 py-2 max-sm:px-2 font-normal">{`FY${y.fy}`}{" "}<FoldedFigures across wrap items={[{ key: "other", label: "Other relief", value: shareCell(y.otherRelief) }, { key: "denied", label: "Denied", value: shareCell(y.denied) }]} /></th>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono">{formatInt(y.decided)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono">{shareCell(y.granted)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono max-sm:hidden">{shareCell(y.otherRelief)}{" "}</td>
                    <td className="px-3 py-2 max-sm:px-2 text-right font-mono max-sm:hidden">{shareCell(y.denied)}{" "}</td>
                  </tr>
            ))}
          />
        </FigurePlate>
      ) : null}{" "}
      <section aria-labelledby="read-title" className="mt-12 max-w-3xl">
        <h2 id="read-title" className={CARD_TITLE}>
          What these figures can tell you
        </h2>{" "}
        <p className="mt-2 text-base leading-relaxed">
          {`A judge's outcomes follow the cases the court assigns: a detained docket, children's cases or cases from one country end differently from a general calendar, and a case with a lawyer ends differently from one without. These say what happened in this judge's courtroom in FY${fy}, not how a new case will go. Worked out from EOIR's case file dated ${asOf}, by EOIR's own judge list.`}
        </p>
      </section>{" "}
      <nav aria-label="More judges and courts" className="mt-10">
        <ul className="space-y-1 text-base">
          {court ? (
            <li>
              {" "}
              <IntentLink href={courtHref(court)} className="link inline-flex min-h-11 items-center font-semibold">
                {`The ${courtName} court's backlog`}
              </IntentLink>
            </li>
          ) : null}{" "}
          {colleagues.map((x) => (
            <li key={x.slug}>
              {" "}
              <IntentLink href={judgeHref(x)} className="link inline-flex min-h-11 items-center">
                {`Judge ${x.display}: ${formatInt(x.decisions)} decisions`}
              </IntentLink>
            </li>
          ))}{" "}
          <li>
            {" "}
            <IntentLink href={APPEALS_PATH} className="link inline-flex min-h-11 items-center">
              How long an appeal of a judge&apos;s decision takes
            </IntentLink>
          </li>{" "}
          <li>
            {" "}
            <IntentLink href={JUDGES_PATH} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
              <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" />
              Every immigration judge
            </IntentLink>
          </li>
        </ul>
      </nav>{" "}
      <DataProvenance datasets={["eoir-courts"]} className="mt-10" />
    </div>
  );
}

/** What a phone prints under a year's row: the outcomes its columns leave out. */
function outcomeFigures(y: { reliefOrProtection: number | null; voluntaryDeparture: number | null; inAbsentia: number | null }) {
  return [
    { key: "relief", label: "Relief or protection", value: shareCell(y.reliefOrProtection) },
    { key: "voluntary", label: "Voluntary departure", value: shareCell(y.voluntaryDeparture) },
    { key: "absentia", label: "Removed in absentia", value: shareCell(y.inAbsentia) },
  ];
}

/** A share for a table cell, or "Too few" under the floor. */
function shareCell(v: number | null): string {
  return v === null ? "Too few" : formatShare(v);
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}
