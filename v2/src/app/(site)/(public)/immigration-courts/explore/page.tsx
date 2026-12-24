import type { Metadata } from "next";
import Link from "next/link";

import { FinePrint } from "@/components/data/FinePrint";
import { MasterSearch } from "@/components/search/MasterSearch";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { COURTS_PATH } from "@/lib/eoirCourts";
import { JUDGES_PATH } from "@/lib/eoirJudges";
import { formatInt, formatShare, formatShareOf } from "@/lib/format";
import { openGraphBaseNoImage } from "@/lib/openGraphBase";
import { PAGE_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { COURT_FIND_EXAMPLES } from "@/lib/search/findExamples";
import { COURT_DECISIONS } from "@/lib/search/presets";
import { searchOn } from "@/lib/search/switch";
import { softFail } from "@/lib/softRead";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * "How did immigration court cases end, by any mix of court, judge, year, nationality, representation, custody and case
 * type?" (Dec 14 2026, the owner's go to open the court data whole.) The master search opened on the immigration courts:
 * one engine, the same address, chips, filters, sort, pages and file as /case-search (src/lib/search/courts.ts). The
 * answer comes first, the newest fiscal year's national figures from the court figures the monthly load writes beside
 * the counts (perm_docs['eoir_courts']), then the search.
 *
 * STATIC. The search runs in the browser against /api/search, and everything it shows is in the address.
 */

const PATH = `${COURTS_PATH}/explore`;
const TITLE = "Immigration Court Decisions by Court, Judge and Year";
const DESCRIPTION =
  "Every immigration court decision of the last ten years, by court, judge, year, nationality, outcome, lawyer, custody and case type, from EOIR's own file.";

// The page's own card (opengraph-image.tsx beside this file) fills og:image and twitter:image.
export const metadata: Metadata = {
  title: metadataTitle(fitTitle(TITLE, [(n) => n])),
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBaseNoImage, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  twitter: { card: "summary_large_image" },
};

// EOIR posts its case file once a month; the answer's figures are read again daily.
export const revalidate = 86400;

export default async function CourtDecisionsPage() {
  const doc = await getEoirCourts().catch(softFail("immigration-courts/explore.getEoirCourts", null));
  const n = doc?.national;
  const decided = n?.decisions ?? 0;
  // The answer in one short line (the page shape allows 25 words), its detail in the line after.
  const answer =
    doc && n && decided > 0
      ? `In FY${doc.fy}, immigration judges decided ${formatInt(decided)} removal cases, and ${formatShareOf(n.outcomes.removal, decided)} ended in a removal order.`
      : null;
  const detail =
    doc && n && decided > 0
      ? `${formatShareOf(n.outcomes.relief + n.outcomes.protection, decided)} ended in relief or protection${n.in_absentia !== null ? `, and ${formatShare(n.in_absentia)} were removal orders made in absentia, with the person not in court` : ""}. Deportation and exclusion cases count with removal cases.`
      : null;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <header className="max-w-3xl pt-8 sm:pt-10">
        <PagePicture name="gavel" />{" "}
        <h1 className={PAGE_TITLE}>Immigration court decisions</h1>{" "}
        {answer ? (
          <p className="mt-4 text-lg leading-relaxed" data-answer="">
            {answer}
          </p>
        ) : null}{" "}
        {detail ? <p className="mt-3 text-base leading-relaxed">{detail}</p> : null}{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">
          Count them any way below: by court, judge, year, nationality, outcome, representation, custody or case type, one
          at a time or mixed.
        </p>
      </header>{" "}
      <MasterSearch
        preset={COURT_DECISIONS}
        path={PATH}
        paused={!searchOn()}
        label="Find a court, a judge or a nationality"
        note="Type any part of a name: a judge's surname, a city, a country."
        examples={COURT_FIND_EXAMPLES}
      />{" "}
      <section aria-labelledby="where-title" className="mt-16 max-w-3xl">
        <h2 id="where-title" className="font-heading text-2xl font-bold">
          Where these come from
        </h2>{" "}
        <div className="mt-4 space-y-4 text-base leading-relaxed text-soft">
          <p>
            {`Each decision is counted here from the Justice Department's monthly immigration court case file${doc?.as_of ? `, dated ${longDate(doc.as_of)}` : ""}, which EOIR posts in its FOIA Library with no names.`}
          </p>{" "}
          <p>
            {`A decision is a judge's ruling that ended a proceeding, in the fiscal year it was made. The counts add up to the court figures on`}{" "}
            <Link href={COURTS_PATH} className="link">
              the immigration court backlog page
            </Link>
            , and each judge&apos;s own figures are on{" "}
            <Link href={JUDGES_PATH} className="link">
              the immigration judges page
            </Link>
            .
          </p>{" "}
          <FinePrint summary="What each column means">
            <p>
              Ordered removed, relief or protection, voluntary departure, terminated and removed in absentia are shares of the
              decisions in removal, deportation and exclusion cases, the cases EOIR&apos;s own outcome table sorts. Other case
              types, a credible fear review among them, are counted with no outcome. Protection is a removal order with
              withholding of removal or torture convention protection granted, which EOIR counts apart from removal.
            </p>{" "}
            <p>
              Represented is EOIR&apos;s own measure: those decisions, leaving out in absentia orders and terminations, where
              the person had a representative&apos;s form (an EOIR-28) on file by the decision. A share shows from ten
              decisions up; under that, only the count.
            </p>{" "}
            <p>
              A judge&apos;s or a court&apos;s figures follow the cases it was given, so they describe that courtroom, not
              how a new case will go. No person or case is named or counted alone.
            </p>
          </FinePrint>
        </div>
      </section>
    </div>
  );
}
