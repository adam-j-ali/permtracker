import type { Metadata } from "next";
import Link from "next/link";

import { SalaryExplorer } from "@/components/tools/SalaryExplorer";
import { H1bSalaryAnswer, type YearBeside } from "@/components/tools/H1bSalaryAnswer";
import { DataProvenance } from "@/components/data/DataProvenance";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { FaqList } from "@/components/tools/FaqList";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { SITE_URL } from "@/lib/constants/site";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { formatDollars, formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getLcaWageFilterOptions, getLcaWageStats } from "@/lib/db/lcaWages";
import { lcaFiltersFrom, lcaWageView } from "@/lib/db/lcaWageSpread";
import { employerJob, RECENT, salaryPick } from "@/lib/db/employerJobs";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { socGroup } from "@/lib/socCode";
import { explorerQuery, MIN_FOR_EMPLOYER_JOB, MIN_FOR_MEDIAN } from "@/lib/wageStats";
import { H1bWhoSection } from "@/components/h1b/H1bWhoSection";
import { getH1bAnnual } from "@/lib/db/h1bAnnual";
import { H1B_ANNUAL_DATASET, type H1bAnnual } from "@/lib/h1bAnnual";
import { softFail } from "@/lib/softRead";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * The H-1B salary lookup, by employer, job and state.
 *
 * The sibling of the PERM salary explorer over the LCA disclosure files: the
 * wage an employer attested for an H-1B role, annualised from the unit the
 * filing quoted, over the filings the reader selects. First-party end to
 * end; nothing mirrored, nothing modelled.
 *
 * The address holds the picks and the server draws the answer they name, so a
 * shared link and a crawler see its numbers; the explorer then filters through
 * /api/lca-wages, so the database credential never reaches the browser. An
 * employer's figures (lib/db/employerJobs.ts) are drawn above the explorer.
 */

const TITLE = "H-1B salary lookup by employer, job and state";
const DESCRIPTION =
  "What an employer offered H-1B workers for a job, or what a job pays by state and year, from certified LCAs in DOL's own files.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/lca-wages" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: "/lca-wages",
  },
}, "lca-wages");

const FAQS = [
  {
    q: "What wage is this?",
    a: "The wage the employer attested on the Labor Condition Application, the form that has to be certified before an H-1B petition can be filed. It must meet or beat the prevailing wage for the occupation and area. DOL publishes it in its quarterly LCA disclosure files, which is where every figure here comes from.",
  },
  {
    q: "Can I look up what one employer pays on an H-1B?",
    a: `Yes. Type the employer's name to list the jobs it filed for, then pick one to see its middle offered wage beside the same job across every employer. A job needs ${MIN_FOR_EMPLOYER_JOB} certified LCAs with a usable wage to get a figure, and these are offers written on the forms, never what anyone was paid.`,
  },
  {
    q: "Why are hourly filings mixed in with yearly ones?",
    a: "Because employers quote the unit they pay in. Every figure is annualised first: an hourly wage times 2,080 hours, a monthly wage times 12, a weekly one times 52. A filing outside $10,000 to $1,500,000 a year is treated as a data defect and left out, and so is one whose amount can't be pay for the unit it names (an hourly figure of $10,000 or more, or a weekly, bi-weekly or monthly one of $40,000 or more): those are yearly salaries filed under the wrong unit. They stay in the case search exactly as DOL printed them, marked.",
  },
  {
    q: "Which filings are in the window?",
    a: "LCAs from DOL's quarterly disclosure files, by the fiscal year they were decided in, which starts each October 1. The year picker lists every year held, and one employer's figure for a job covers the newest three together unless you pick a year.",
  },
  {
    q: "Why does a filter sometimes show no figures?",
    a: `Because the selection is too thin. Below ${MIN_FOR_MEDIAN} filings a median moves by thousands when a single filing lands, so nothing is shown. Between 30 and 100 filings, the tails are withheld and the middle is kept.`,
  },
  {
    q: "Is this the same as a prevailing wage level?",
    a: "No. DOL sets the four prevailing wage levels on the OES survey, at roughly the 17th, 34th, 50th and 67th percentiles of what everyone in the occupation earns. These are the wages employers attested on H-1B filings, a different population, and usually a higher one.",
  },
];

type Query = Record<string, string | string[] | undefined>;

export default async function LcaWagesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const asked = new URLSearchParams(
    Object.entries(await searchParams).flatMap(([key, value]): [string, string][] => (typeof value === "string" ? [[key, value]] : [])),
  );
  const read = lcaFiltersFrom(asked);
  const filters = "error" in read ? { status: "certified" as const } : read;
  const employer = (asked.get("employer") ?? "").slice(0, SEARCH_TEXT_MAX);
  const soc = socGroup(asked.get("soc") ?? "");
  const fy = Number(filters.fiscalYear ?? RECENT);
  const unfiltered = { status: "certified" as const };

  // With an employer picked the explorer draws no figures of its own, so it holds the unfiltered view.
  const [options, view, pick] = await Promise.all([
    getLcaWageFilterOptions(MIN_FOR_MEDIAN),
    lcaWageView(employer ? unfiltered : filters),
    employer ? salaryPick(employer, soc, fy) : null,
  ]);
  const years = [...options.fiscalYears].sort();

  // Set against every employer over one year both hold: the one picked, else the newest.
  let beside: YearBeside | null = null;
  if (pick?.slug && pick.pair && soc) {
    const year = fy || pick.pair.fyTo;
    const [own, stats] = await Promise.all([
      fy ? pick.pair : employerJob(pick.slug, soc, year),
      getLcaWageStats({ ...unfiltered, socCode: soc, fiscalYear: String(year) }),
    ]);
    if (own) beside = { own, n: stats.n, p50: stats.p50 };
  }

  // The unfiltered middle wage is the lead sentence's figure, whatever is picked below it.
  const overall = employer ? null : await getLcaWageStats(unfiltered);
  const annual = await getH1bAnnual().catch(softFail<H1bAnnual | null>("USCIS's H-1B reports", null));

  const faqSchema = getFAQPageSchema(FAQS);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />
      <JsonLdScript
        schema={datasetSchemaFor(SITE_URL, ["lca-disclosure"], {
          name: "H-1B wages by employer, job, worksite state and year",
          description: DESCRIPTION,
          url: `${SITE_URL}/lca-wages`,
        })}
      />
      <header>
        {employer ? null : <PagePicture name="coins" />}{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{TITLE}</KeepWhole>
        </h1>{" "}
        {overall && overall.p50 !== null && years.length ? (
          <>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed" data-answer="">
              <KeepWhole>
                {`This H-1B salary lookup by employer, job and state puts the middle yearly pay on ${formatInt(overall.n)} certified LCAs at ${formatDollars(overall.p50)}, ` +
                  `fiscal years ${years[0]} to ${years.at(-1)}.`}
              </KeepWhole>
            </p>{" "}
            <p className="mt-3 max-w-2xl text-lg leading-relaxed text-muted-foreground">
              <KeepWhole>{"Type an employer and pick a job to see what it offered beside everyone else."}</KeepWhole>{" "}
              <Link href="/tools/compare-my-offer" className="link">
                Have an offer? See where it falls.
              </Link>
            </p>
          </>
        ) : null}
      </header>

      {pick ? (
        <div className="mt-6">
          <H1bSalaryAnswer
            pick={pick}
            employer={employer}
            soc={soc}
            jobTitle={options.occupations.find((o) => o.value === soc)?.label ?? null}
            state={Boolean(filters.state)}
            fy={fy}
            beside={beside}
          />
        </div>
      ) : null}{" "}
      <section className="mt-10">
        <SearchParamsBoundary>
          <SalaryExplorer
            occupations={options.occupations}
            states={options.states}
            fiscalYears={options.fiscalYears}
            initial={view}
            initialQuery={explorerQuery(employer ? {} : { soc: filters.socCode, state: filters.state, fy: filters.fiscalYear, status: filters.status })}
            apiPath="/api/lca-wages"
            heading={employer ? "Look up another" : "What does this job pay on an H-1B?"}
            noun="LCA"
            nounPlural="LCAs"
            employerPick={{ picked: pick?.name && pick.slug ? { slug: pick.slug, name: pick.name } : null }}
          />
        </SearchParamsBoundary>
      </section>

      {annual ? <H1bWhoSection annual={annual} /> : null}{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} />
      </section>

      <DataProvenance datasets={annual ? ["lca-disclosure", H1B_ANNUAL_DATASET] : ["lca-disclosure"]} />

      <ToolPageFooter
        guide={{ href: "/guides/what-an-lca-is", label: "What an H-1B labor condition application is" }}
        currentHref="/lca-wages"
        reading={[
          {
            href: "/perm-wages#explore",
            label: "PERM wages by job",
            note: "The same ladder over the wage offered on the permanent job, which is usually the next filing.",
          },
          {
            href: "/lca-cases",
            label: "H-1B LCA case search",
            note: "One employer's filings, pending included, with the wage on each decided one.",
          },
          {
            href: "/perm-wages",
            label: "Median wage by occupation",
            note: "Every occupation ranked, each with its own page.",
          },
        ]}
      />
    </div>
  );
}
