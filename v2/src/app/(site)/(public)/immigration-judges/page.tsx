/**
 * /immigration-judges: every immigration judge who decided a removal case in the newest fiscal year, from EOIR's
 * monthly case file (perm_docs['eoir_judges'], scripts/ingest_eoir_courts.py): each judge's decisions and how they
 * ended, beside the courts' (perm_docs['eoir_courts']). Judges by EOIR's code and name only; no person or case.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { GavelIcon, ScalesIcon, UserListIcon } from "@phosphor-icons/react/ssr";

import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { JudgeFinder, type JudgeEntry } from "@/components/courts/JudgeFinder";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { KeepWhole } from "@/components/ui/keep-whole";
import { WithoutSearchParams } from "@/hooks/useUrlSearchParams";
import { ListPages } from "@/components/ui/list-pages";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getEoirJudges } from "@/lib/db/eoirJudges";
import { COURTS_PATH, outcomeRows, shownCourts } from "@/lib/eoirCourts";
import { judgeHref, judgeShares, JUDGES_PATH, MIN_SHARE_DECISIONS, shownJudges } from "@/lib/eoirJudges";
import { formatInt, formatShare } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { longDate } from "@convex/lib/months";

// EOIR posts its case file once a month; the page is built from the stored figures and read again daily.
export const revalidate = 86400;

const TITLE = "Immigration Judges and How Their Cases Ended";
const DESCRIPTION =
  "Every US immigration judge who decided removal cases this fiscal year: how many each decided and how the decisions ended, from EOIR's own case file.";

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
  const [doc, courtsDoc] = await Promise.all([getEoirJudges(), getEoirCourts()]);
  if (!doc || !courtsDoc) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        <h1 className="font-heading text-4xl font-bold leading-tight sm:text-5xl">Immigration judges</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">The judges&apos; figures load from EOIR&apos;s case file overnight.</p>
      </div>
    );
  }
  const fy = String(doc.fy);
  const asOf = longDate(doc.as_of) ?? doc.as_of;
  const judges = shownJudges(doc);
  const courts = new Map(shownCourts(courtsDoc).map((c) => [c.code, c]));
  const courtOf = (code: string) => courts.get(code)?.title ?? "an immigration court";
  const decisions = judges.reduce((a, j) => a + j.decisions, 0);
  const sorted = judges.map((j) => j.decisions).sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)]! : 0;
  const removedNational = outcomeRows(courtsDoc.national.outcomes)[0]?.share ?? null;
  const entries: JudgeEntry[] = judges.map((j) => [j.display, j.slug, courtOf(j.court)]);

  const dataset = datasetSchemaFor(SITE_URL, ["eoir-courts"], {
    name: "US immigration judges' decisions by judge",
    description: DESCRIPTION,
    url: `${SITE_URL}${JUDGES_PATH}`,
    dateModified: doc.as_of,
    variableMeasured: ["Decisions in removal cases", "Decision outcome", "Removal orders in absentia"],
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={dataset} />
      <header className="max-w-3xl">
        <h1 className="font-heading text-4xl font-bold leading-tight sm:text-5xl">Immigration judges</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer="">
          {`${formatInt(judges.length)} immigration judges decided removal cases in FY${fy}, ${formatInt(decisions)} decisions in all. Each judge's page has how those decisions ended.`}
        </p>
      </header>{" "}
      <div className="mt-8 max-w-3xl">
        {/* The finder reads ?q=, so the prerendered page holds the finder itself with no words (WithoutSearchParams),
            never an empty box that grows once the page comes alive. */}
        <Suspense
          fallback={
            <WithoutSearchParams>
              <JudgeFinder judges={entries} path={JUDGES_PATH} />
            </WithoutSearchParams>
          }
        >
          <JudgeFinder judges={entries} path={JUDGES_PATH} />
        </Suspense>
      </div>{" "}
      <FigureRow className="mt-10">
        <Figure
          kind="measured"
          tone="ink"
          label={`Judges deciding cases in FY${fy}`}
          icon={<UserListIcon weight="bold" />}
          value={formatInt(judges.length)}
          note={`in EOIR's file dated ${asOf}`}
        />{" "}
        <Figure
          kind="measured"
          label={`Decisions in FY${fy}`}
          icon={<GavelIcon weight="bold" className="text-primary-text" />}
          value={formatInt(decisions)}
          note="in removal cases, by the judges listed here"
        />{" "}
        <Figure
          kind="measured"
          label="Decisions by the middle judge"
          icon={<ScalesIcon weight="bold" className="text-primary-text" />}
          value={formatInt(median)}
          note={`half the judges decided more in FY${fy}, half fewer`}
        />{" "}
        {removedNational !== null ? (
          <Figure
            kind="measured"
            label="Ordered removed"
            icon={<GavelIcon weight="bold" className="text-primary-text" />}
            value={formatShare(removedNational)}
            note={`of every FY${fy} decision, at every court`}
          />
        ) : null}
      </FigureRow>{" "}
      <section aria-labelledby="judges-title" className="mt-12">
        <h2 id="judges-title" className="font-heading text-2xl font-bold sm:text-3xl">
          Every judge, most decisions first
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          {`Each judge's decisions in FY${fy}, with the court where they decided the most. A share shows from ${MIN_SHARE_DECISIONS} decisions up.`}
        </p>{" "}
        {/* A plain list, every judge's link in the HTML: 1,025 bar rows with their tips made the page 2.3 MB (Dec 8 2026),
            past the 2 MB Googlebot reads. */}
        <ol id="judges" className="mt-5 divide-y-2 divide-border border-y-2 border-border">
          {judges.map((j) => {
            const s = judgeShares(j);
            return (
              <li key={j.slug} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                {" "}
                <Link href={judgeHref(j)} className="link inline-flex min-h-11 items-center font-semibold sm:min-h-0">
                  {j.display}
                </Link>{" "}
                <span className="text-sm text-soft sm:text-right">
                  {`${courtOf(j.court)}, ${formatInt(j.decisions)} decisions${s ? `, ${formatShare(s.removed)} ordered removed` : ""}`}
                </span>
              </li>
            );
          })}
        </ol>{" "}
        <ListPages listId="judges" total={judges.length} perPage={25} phonePerPage={10} noun="judges" />
      </section>{" "}
      <section aria-labelledby="read-title" className="mt-12 max-w-3xl">
        <h2 id="read-title" className="font-heading text-xl font-bold">
          What a judge&apos;s figures can tell you
        </h2>{" "}
        <p className="mt-2 text-base leading-relaxed">
          A judge&apos;s outcomes follow the cases the court assigns. A judge who hears a detained docket, children&apos;s
          cases or cases from one country decides a different mix than a judge with a general calendar, and a case
          with a lawyer ends differently from one without. So a share here says what happened in that judge&apos;s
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
          .
        </p>
      </section>{" "}
      <DataProvenance datasets={["eoir-courts"]} className="mt-10" />
    </div>
  );
}
