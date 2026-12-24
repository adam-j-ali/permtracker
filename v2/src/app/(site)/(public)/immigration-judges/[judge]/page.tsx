/**
 * /immigration-judges/[judge]: one immigration judge's decisions in the newest fiscal year, from EOIR's monthly case
 * file (perm_docs['eoir_judges']): how many, how they ended beside every court's, removal orders in absentia, the court
 * the judge decided most in, and each year's count. By EOIR's code and name only; no person or case is named.
 */
import { CrumbData } from "@/components/seo/CrumbData";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, GavelIcon, HandHeartIcon, ScalesIcon, UserMinusIcon } from "@phosphor-icons/react/ssr";

import { BarRows, StackedBar, type BarRow } from "@/components/data/BarRows";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { Sparkline } from "@/components/data/Sparkline";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { ScrollBox } from "@/components/ui/scroll-box";
import { LinePicture } from "@/components/tools/LinePicture";
import { ShareLine } from "@/components/updates/ShareLine";
import { eoirShare } from "@/lib/eoirShare";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getEoirJudges } from "@/lib/db/eoirJudges";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { APPEALS_PATH } from "@/lib/eoirAppeals";
import { courtHref, OUTCOMES, outcomeRows, shownCourts } from "@/lib/eoirCourts";
import { judgeAllYears, judgeAsylum, judgeHref, judgesAt, judgeShares, judgeYears, JUDGES_PATH, MIN_SHARE_DECISIONS, shownJudges, type ShownJudge } from "@/lib/eoirJudges";
import { firstThatFits } from "@/lib/describe";
import { formatInt, formatShare } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { SITE_URL } from "@/lib/constants/site";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { courtYearHref } from "@/lib/search/periodLinks";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";

export const revalidate = 86400;

export async function generateStaticParams() {
  const doc = await getEoirJudges().catch(softFail("immigrationJudges.params", null));
  return doc ? shownJudges(doc).map((j) => ({ judge: j.slug })) : [];
}

async function findJudge(slug: string): Promise<{ judge: ShownJudge; judges: ShownJudge[] } | null> {
  const doc = await getEoirJudges();
  if (!doc) return null;
  const judges = shownJudges(doc);
  const judge = judges.find((j) => j.slug === slug);
  return judge ? { judge, judges } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ judge: string }> }): Promise<Metadata> {
  const { judge: slug } = await params;
  const found = await findJudge(slug);
  if (!found) return { title: "Immigration judge", robots: { index: false, follow: true } };
  const j = found.judge;
  const t = fitTitle(j.display, [
    (n) => `Immigration Judge ${n}: Decisions and Outcomes`,
    (n) => `Immigration Judge ${n}`,
    (n) => `Judge ${n}`,
  ]);
  const description = firstThatFits([
    `Immigration Judge ${j.display} decided ${formatInt(j.decisions)} removal cases this fiscal year. How they ended, beside every court's, from EOIR's case file.`,
    `Judge ${j.display} decided ${formatInt(j.decisions)} removal cases this fiscal year: how they ended, from EOIR's case file.`,
    `The removal case decisions of Judge ${j.display} this fiscal year and how they ended, from EOIR.`,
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
  // The judge's decisions by fiscal year up to the one shown, as a line under the figure (a running year would fall).
  const decidedLine = years.filter((y) => Number(y) <= Number(fy)).slice(-6).map((y) => ({ fy: y, n: j.decisions_by_fy[y] ?? 0 }));
  const most = Math.max(1, ...years.map((y) => j.decisions_by_fy[y] ?? 0));
  const yearRows: BarRow[] = years.map((y) => ({
    key: y,
    label: `FY${y}`,
    value: j.decisions_by_fy[y] ?? 0,
    text: formatInt(j.decisions_by_fy[y] ?? 0),
    tone: "green",
    href: courtYearHref(y, { judge: j.code }),
  }));
  // Each year's shares, read by the same rule as the newest year's (judgeYears); empty until the load keeps the years.
  const yearShares = judgeYears(j);
  const allYears = judgeAllYears(j);
  const asylum = judgeAsylum(j);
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
        </p>
      </header>{" "}
      <FigureRow className="mt-8">
        <Figure
          kind="measured"
          tone="ink"
          label={`Decided in FY${fy}`}
          icon={<GavelIcon weight="bold" />}
          value={formatInt(j.decisions)}
          visual={decidedLine.length > 1 ? <Sparkline points={decidedLine.map((d) => d.n)} label="Decided each fiscal year" tips={decidedLine.map((d) => `FY${d.fy}\n${formatInt(d.n)} decided`)} tone="neutral" surface="ink" className="mt-2 h-10" /> : undefined}
          note={`${j.rank === 1 ? `the most of the ${formatInt(judges.length)} judges` : `the ${ordinal(j.rank)} most of ${formatInt(judges.length)} judges`}, most at the ${courtName} court`}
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
          <StackedBar
            label={`How the FY${fy} decisions of Judge ${j.display} ended`}
            segments={outcomes.map((o) => ({ key: o.key, label: o.label, value: o.n }))}
            tones={OUTCOMES.map((o) => o.tone)}
          />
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
          <BarRows rows={yearRows} max={most} label={`Decisions each fiscal year by Judge ${j.display}`} />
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
          <ScrollBox cue label={`Each fiscal year's outcomes for Judge ${j.display}`} className="border-t-2 border-[var(--object-border)] bg-card">
            <table className="w-full min-w-[640px] text-left text-base">
              <thead className="border-b-2 border-border bg-sage">
                <tr>
                  <th scope="col" className="px-3 py-2 font-bold">Fiscal year{" "}</th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">Decisions{" "}</th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">Ordered removed{" "}</th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">Relief or protection{" "}</th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">Voluntary departure{" "}</th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">Removed in absentia{" "}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {allYears ? (
                  <tr className="border-b-2 border-border bg-tint font-bold">
                    <th scope="row" className="px-3 py-2">All these years{" "}</th>
                    <td className="px-3 py-2 text-right font-mono">{formatInt(allYears.decisions)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(allYears.removed)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(allYears.reliefOrProtection)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(allYears.voluntaryDeparture)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(allYears.inAbsentia)}{" "}</td>
                  </tr>
                ) : null}
                {yearShares.map((y) => (
                  <tr key={y.fy} className="border-b border-border last:border-b-0">
                    <th scope="row" className="px-3 py-2 font-normal">{`FY${y.fy}`}{" "}</th>
                    <td className="px-3 py-2 text-right font-mono">{formatInt(y.decisions)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(y.removed)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(y.reliefOrProtection)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(y.voluntaryDeparture)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(y.inAbsentia)}{" "}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollBox>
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
          <ScrollBox cue label={`Asylum applications decided by Judge ${j.display}, by fiscal year`} className="border-t-2 border-[var(--object-border)] bg-card">
            <table className="w-full min-w-[520px] text-left text-base">
              <thead className="border-b-2 border-border bg-sage">
                <tr>
                  <th scope="col" className="px-3 py-2 font-bold">Fiscal year{" "}</th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">Decided{" "}</th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">Asylum granted{" "}</th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">Other relief{" "}</th>
                  <th scope="col" className="px-3 py-2 text-right font-bold">Denied{" "}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {asylum.map((y) => (
                  <tr key={y.fy} className={y.fy === "all" ? "border-b-2 border-border bg-tint font-bold" : "border-b border-border last:border-b-0"}>
                    <th scope="row" className={y.fy === "all" ? "px-3 py-2" : "px-3 py-2 font-normal"}>{y.fy === "all" ? "All these years" : `FY${y.fy}`}{" "}</th>
                    <td className="px-3 py-2 text-right font-mono">{formatInt(y.decided)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(y.granted)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(y.otherRelief)}{" "}</td>
                    <td className="px-3 py-2 text-right font-mono">{shareCell(y.denied)}{" "}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollBox>
        </FigurePlate>
      ) : null}{" "}
      <section aria-labelledby="read-title" className="mt-12 max-w-3xl">
        <h2 id="read-title" className="font-heading text-xl font-bold">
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
              <Link href={courtHref(court)} className="link inline-flex min-h-11 items-center font-semibold">
                {`The ${courtName} court's backlog`}
              </Link>
            </li>
          ) : null}{" "}
          {colleagues.map((x) => (
            <li key={x.slug}>
              {" "}
              <Link href={judgeHref(x)} className="link inline-flex min-h-11 items-center">
                {`Judge ${x.display}: ${formatInt(x.decisions)} decisions`}
              </Link>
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
            <Link href={JUDGES_PATH} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
              <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" />
              Every immigration judge
            </Link>
          </li>
        </ul>
      </nav>{" "}
      <DataProvenance datasets={["eoir-courts"]} className="mt-10" />
    </div>
  );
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
