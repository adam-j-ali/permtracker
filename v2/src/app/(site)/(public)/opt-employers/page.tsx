import { buttonVariants } from "@/components/ui/button";
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";

import { CaretDownIcon } from "@phosphor-icons/react/ssr";

import { FactRows } from "@/components/data/FactRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { IndexHeader, type IndexFigure } from "@/components/data/IndexHeader";
import { AsPrinted, SevpEmployerTable } from "@/components/data/SevpEmployerTable";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { formatInt } from "@/lib/format";
import { getSevpLists, getSevpSchoolCount, type SevpList } from "@/lib/db/sevpEmployers";
import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { optPostedTime } from "@/lib/caseStepFigures";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@/lib/time";
import { longDate } from "@convex/lib/months";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { GuideNext } from "@/components/content/GuideNext";
import { formatWholeShare } from "@convex/lib/format";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * ICE's yearly top-200 lists of employers of F-1 students on OPT, STEM OPT
 * and CPT, the only federal count of who hires students on practical
 * training. Every list ICE linked is here in full, as ICE printed it
 * (scripts/ingest_sevp_top_employers.py), a page of each at a time; the
 * newest year is open, earlier years fold.
 */

const TITLE = "Top OPT and CPT Employers";
const DESCRIPTION =
  "The employers with the most F-1 students on OPT, STEM OPT and CPT, from ICE's own top-200 lists for each year it published.";
const PATH = "/opt-employers";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "opt-employers");

export const revalidate = 604800;

const SOURCE = "https://www.ice.gov/sevis/whats-new";
/**
 * E-Verify's own employer search, linked from e-verify.gov's home page (read Dec 14 2026; the page last updated
 * September 24 2024): it finds "employers who are currently enrolled in E-Verify". 8 CFR 214.2(f)(10)(ii)(C)(5), read
 * on eCFR the same day: a STEM OPT employer "is enrolled in E-Verify ... and the employer remains a participant in good
 * standing with E-Verify, as determined by USCIS".
 */
const EVERIFY_SEARCH = "https://www.e-verify.gov/e-verify-employer-search";

const LEADERS = 10;

/**
 * How much of one list's count its ten busiest employers hold. A student who
 * worked for two employers on the list is counted at each, so this is a share
 * of the list's count, never of students.
 */
function leaderShare(list: SevpList) {
  const sum = (rows: SevpList["rows"]) => rows.reduce((t, r) => t + r.total, 0);
  const all = sum(list.rows);
  const lead = sum(list.rows.slice(0, LEADERS));
  return { all, lead, rest: all - lead, share: all > 0 ? lead / all : 0 };
}

function LeaderBar({ list }: { list: SevpList }) {
  const s = leaderShare(list);
  if (s.all === 0) return null;
  const pct = formatWholeShare(s.share);
  return (
    <figure className="m-0 bg-sage p-5 border-2 shadow-hard border-border">
      <figcaption className="font-heading text-lg font-bold leading-snug">
        The {LEADERS} busiest hold {pct} of the {list.year} list
      </figcaption>{" "}
      <span className="sr-only">{`The ${LEADERS} busiest employers: ${formatInt(s.lead)}. The other ${list.rows.length - LEADERS}: ${formatInt(s.rest)}.`}</span>
      <div aria-hidden="true" className="mt-4 flex h-6 border-input border">
        <span className="block h-full bg-primary" style={{ width: `${s.share * 100}%` }} />
        {/* The rest in blue beside the lime leaders (round 3: no grey in charts). */}
        <span className="block h-full flex-1 bg-chart-blue" />
      </div>{" "}
      <dl aria-hidden="true" className="mt-3 grid grid-cols-2 gap-3 text-sm [&>*]:min-w-0">
        <div>
          <dt className="flex items-center gap-2 text-muted-foreground">
            <span className="size-3 shrink-0 border-input bg-primary border" /> The {LEADERS} busiest{" "}
          </dt>{" "}
          <dd className="mt-0.5 font-bold tabular-nums">{formatInt(s.lead)}</dd>
        </div>{" "}
        <div>
          <dt className="flex items-center gap-2 text-muted-foreground">
            <span className="size-3 shrink-0 border-input bg-chart-blue border" /> The other {list.rows.length - LEADERS}{" "}
          </dt>{" "}
          <dd className="mt-0.5 font-bold tabular-nums">{formatInt(s.rest)}</dd>
        </div>
      </dl>{" "}
      <p className="mt-3 text-sm text-muted-foreground">A student at two of these employers counts at each.</p>
    </figure>
  );
}

export default async function OptEmployersPage() {
  const [lists, posted, schools] = await Promise.all([
    getSevpLists(),
    getUscisPosted().catch(softFail("opt-employers.getUscisPosted", null)),
    getSevpSchoolCount().catch(softFail("opt-employers.getSevpSchoolCount", null)),
  ]);
  // The first thing a student on this page waits on: USCIS's posted time for the OPT work permit, (c)(3).
  const optTime = optPostedTime(posted, easternDay());
  const newest = lists[0]?.year ?? null;
  const current = lists.filter((l) => l.year === newest);
  const earlier = lists.filter((l) => l.year !== newest);
  const years = [...new Set(lists.map((l) => l.year))];
  const label = (l: { list: string }) => (l.list === "opt" ? "OPT and STEM OPT" : "CPT");
  const optNewest = current.find((l) => l.list === "opt") ?? current[0] ?? null;
  const leader = optNewest?.rows[0];
  const figures: IndexFigure[] = [
    ...(optNewest && leader
      ? [
          {
            kind: "official" as const,
            label: `Busiest in ${optNewest.year}, ${label(optNewest)}`,
            value: leader.employer,
            note: `${formatInt(leader.total)} students`,
            href: `/perm-employers?q=${encodeURIComponent(leader.employer)}`,
          },
        ]
      : []),
    ...(optTime
      ? [
          {
            kind: "official" as const,
            label: "OPT work permit at USCIS",
            value: `${optTime.min} months`,
            note: `USCIS's posted time, ${longDate(optTime.postedOn) ?? optTime.postedOn}`,
            href: "/uscis-processing-times/i-765",
          },
        ]
      : []),
    ...(years.length > 0 ? [{ kind: "official" as const, label: "Years ICE published", value: years.join(", ") }] : []),
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <IndexHeader
        picture="cap"
        title="OPT and CPT employers: who hires students"
        lede="The 200 employers with the most F-1 students on practical training each year, as ICE lists them."
        figures={figures}
        aside={optNewest ? <LeaderBar list={optNewest} /> : undefined}
      />{" "}
      <p className="mt-6">
        <Link href="/opt-tracker" className={buttonVariants({ size: "lg" })}>
          Check my OPT status
        </Link>
      </p>

      {lists.length === 0 ? (
        <p className="mt-10 bg-sage p-5 text-base border-2 border-border">
          The lists haven&apos;t been loaded yet. ICE&apos;s own PDFs are on its{" "}
          <a href={SOURCE} rel="noopener noreferrer" className="link">
            SEVIS &quot;What&apos;s New&quot; page
          </a>
          .
        </p>
      ) : null}

      {current.map((l) => (
        <section key={`${l.year}-${l.list}`} className="mt-10" aria-labelledby={`h-${l.year}-${l.list}`}>
          <h2 id={`h-${l.year}-${l.list}`} className={SECTION_TITLE}>
            {l.year}: {label(l)}
          </h2>{" "}
          <p className="mt-1 text-base text-muted-foreground">
            {l.list === "opt"
              ? "Students on OPT or its STEM extension in the year, with each program's count. A student who worked for the same employer in both is counted in each, so the two can add up to more than the first column."
              : "Students on Curricular Practical Training in the year: work that's part of a degree program."}
          </p>
          <div className="mt-4">
            <SevpEmployerTable list={l} />
          </div>
          <AsPrinted notes={l.asPrinted} />
        </section>
      ))}

      {earlier.length > 0 ? (
        <section className="mt-12" aria-labelledby="earlier">
          <h2 id="earlier" className={SECTION_TITLE}>
            Earlier years
          </h2>{" "}
          <div className="mt-4 space-y-3">
            {earlier.map((l) => (
              <Fragment key={`${l.year}-${l.list}`}>
                {" "}
                <details className="group bg-sage">
                  <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 font-heading text-lg font-bold [&::-webkit-details-marker]:hidden">
                    <span>
                      {l.year}: {label(l)}, led by {l.rows[0]?.employer ?? "nobody"}
                    </span>{" "}
                    <CaretDownIcon aria-hidden="true" className="size-5 shrink-0 fold-caret" />
                  </summary>
                  <div className="p-4 pt-0">
                    <SevpEmployerTable list={l} />
                    <AsPrinted notes={l.asPrinted} />
                  </div>
                </details>
              </Fragment>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-12 max-w-3xl">
        <h2 className={SECTION_TITLE}>How to read these</h2>{" "}
        <FactRows
          className="mt-4"
          rows={[
            {
              label: "The names",
              body: "They're ICE's, and often a brand (\"Amazon\") rather than the company that files. Each links a search of this site's employer records, never a claimed match.",
            },
            {
              label: "STEM OPT",
              body: (
                <>
                  The employer has to be enrolled in E-Verify and stay in good standing (8 CFR 214.2(f)(10)(ii)(C)(5)).{" "}
                  <NewTabLink href={EVERIFY_SEARCH} inline>
                    E-Verify&apos;s own employer search
                  </NewTabLink>{" "}
                  shows whether one is.
                </>
              ),
            },
            ...(schools && searchOn()
              ? [
                  {
                    label: "Schools",
                    body: (
                      <>
                        DHS&apos;s list of {longDate(schools.listedOn)} names {formatInt(schools.campuses)}
                        <KeepWhole>{" campuses certified to enrol F-1 or M-1 students."}</KeepWhole>{" "}
                        <Link href={searchRows("sevp-schools", {})} className="link">
                          Search the certified schools
                        </Link>
                        .
                      </>
                    ),
                  },
                ]
              : []),
            {
              label: "Next",
              body: (
                <>
                  <Link href="/opt-tracker" className="link">
                    <KeepWhole>{"The OPT tracker"}</KeepWhole>
                  </Link>{" "}
                  if you&apos;re waiting on a work permit, or{" "}
                  <Link href="/tools/h1b-lottery-odds-calculator" className="link">
                    <KeepWhole>{"the H-1B lottery odds for a job"}</KeepWhole>
                  </Link>
                  , from its wage and area.
                </>
              ),
            },
          ]}
        />{" "}
        <div className="mt-4 text-base leading-relaxed text-soft">
          <FinePrint summary="Where the lists come from">
            <p>
              ICE&apos;s Student and Exchange Visitor Program publishes them with its yearly &quot;SEVIS by the
              Numbers&quot; release, linked from its{" "}
              <a href={SOURCE} rel="noopener noreferrer" className="link">
                What&apos;s New page
              </a>
              . Only the top 200 are published, and ICE linked no lists for the years missing above. Each count is read by
              its column position in ICE&apos;s PDF and checked: the combined OPT count must sit between the larger of
              its two parts and their sum.
            </p>
          </FinePrint>
        </div>
      </section>
      <GuideNext slug="opt-to-green-card-employers">{"From OPT to a green card: what the employers list means"}</GuideNext>{" "}
      <DataProvenance datasets={["sevp-top-employers", "sevp-schools"]} />
    </div>
  );
}
