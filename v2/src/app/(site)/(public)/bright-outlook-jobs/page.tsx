import { NextTool } from "@/components/tools/NextTool";
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import type { Icon } from "@phosphor-icons/react";
import { ClipboardTextIcon, FilesIcon, PlantIcon, RocketLaunchIcon, SunIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { BarRows } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { SplitBar } from "@/components/data/FigureVisual";
import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { ROW_LINK } from "@/components/entities/caseRows";
import { OnetCredit } from "@/components/reference/OnetCredit";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { PagedTable } from "@/components/ui/paged-table";
import { BRIGHT_CATEGORIES, brightTotals, growingAndSponsored, type BrightCategory, type BrightJob } from "@/lib/brightOutlook";
import { SITE_URL } from "@/lib/constants/site";
import { getBrightOutlook } from "@/lib/db/brightOutlook";
import { getCasesMeta } from "@/lib/db/publicData";
import { onetReference } from "@/lib/db/reference";
import { formatInt, formatShare, formatShareOf } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { longDate } from "@convex/lib/months";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { ListPages } from "@/components/ui/list-pages";

/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["onet", "bls-projections", "perm-cases", "lca-disclosure"] as const;

/**
 * O*NET's Bright Outlook jobs (projected to grow fast, with many openings, or new and emerging) beside the PERM
 * cases DOL decided under each code and the certified H-1B LCAs filed under it (lib/brightOutlook.ts). Every
 * source moves quarterly at most, so a weekly window; POST /api/revalidate-disclosure expires it when a file lands.
 */

export const revalidate = 604800;

const PATH = "/bright-outlook-jobs";
const TITLE = "Fast-Growing Jobs and Their Sponsorship";
const SHOWN = 25;
const GROWING_SHOWN = 15;

/** What each of O*NET's three reasons looks like: growing fast, hiring many, or newly appeared. */
const CATEGORY_ICON: Record<BrightCategory, Icon> = {
  "Rapid Growth": RocketLaunchIcon,
  "Numerous Job Openings": UsersThreeIcon,
  "New and Emerging": PlantIcon,
};

/** How many of the listed jobs a count covers, as a bar. */
function ShareOfJobs({ n, of, what }: { n: number; of: number; what: string }) {
  return (
    <SplitBar
      parts={[
        { value: n, tone: "info" },
        { value: of - n, tone: "none" },
      ]}
      label={`${formatShareOf(n, of)} of the ${formatInt(of)} Bright Outlook jobs ${what}`}
    />
  );
}

const FAQS = [
  {
    q: "What makes a job Bright Outlook?",
    a: "O*NET's own words: Bright Outlook occupations \"are expected to grow rapidly in the next several years, will have large numbers of job openings, or are new and emerging occupations.\" Rapid Growth means BLS projects employment to rise 5% or more from 2025 to 2035, Numerous Job Openings means 75,000 or more openings over those years, and New and Emerging is O*NET's own classification.",
  },
  {
    q: "Does a Bright Outlook job get a faster PERM or a better chance?",
    a: "No. DOL decides each PERM case on its own recruitment and paperwork, and it works the queue in filing order whatever the job. Growth only says the field is hiring. The certified share beside each job is what DOL decided for that code in its own files.",
  },
  {
    q: "Why does a job show no H-1B count?",
    a: "The count covers job codes with 30 or more certified H-1B LCAs since October 2019. Older LCAs used the 2010 job codes, so a job whose code changed in the 2018 list (software developers were 15-1132 before 15-1252) counts only the filings under its new code.",
  },
];

export async function generateMetadata(): Promise<Metadata> {
  const description =
    "The jobs O*NET expects to grow fast, with BLS's 2025-35 growth, the PERM cases DOL decided under each and its certified H-1B LCAs.";
  return withSocialCard(
    {
      title: TITLE,
      description,
      alternates: { canonical: PATH },
      openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description, url: PATH },
    },
    "bright-outlook-jobs",
  );
}

function pct(v: number | null): string {
  if (v === null) return "No projection";
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
}

function money(v: number | null): string {
  return v === null ? "Not published" : `$${formatInt(Math.round(v))}`;
}

function jobName(j: BrightJob, className = "link py-3 sm:py-0") {
  return j.permSlug ? (
    <IntentLink href={`/perm-wages/${j.permSlug}`} className={className}>
      {keepWhole(j.title)}
    </IntentLink>
  ) : (
    j.title
  );
}

function subLine(j: BrightJob): string {
  const parts: string[] = [j.soc7, j.categories.join(", ")];
  if (j.growthPct !== null) parts.push(`${pct(j.growthPct)} jobs by 2035`);
  if (j.lcaCertified) parts.push(`${formatInt(j.lcaCertified)} H-1B LCAs`);
  return parts.join(", ");
}

export default async function Page() {
  const [{ jobs, lcaFloor }, meta, onet] = await Promise.all([
    getBrightOutlook(),
    getCasesMeta<{ firstDecisionDate?: string; lastDecisionDate?: string }>(),
    onetReference(),
  ]);
  const totals = brightTotals(jobs);
  const sponsored = jobs.filter((j) => j.permDecided > 0);
  const growing = growingAndSponsored(jobs).slice(0, GROWING_SHOWN);
  const span =
    meta?.firstDecisionDate && meta?.lastDecisionDate
      ? `from ${longDate(meta.firstDecisionDate)} to ${longDate(meta.lastDecisionDate)}`
      : "in DOL's files";
  const schemas: object[] = [
    datasetSchemaFor(SITE_URL, DATASETS, {
      name: "Bright Outlook jobs and their sponsorship",
      description:
        "O*NET's Bright Outlook occupations with BLS's 2025-35 employment projections, the PERM cases DOL decided under each job code and its certified H-1B LCAs.",
      url: `${SITE_URL}${PATH}`,
      isBasedOn: "https://www.onetonline.org/find/bright",
      variableMeasured: ["Projected employment change", "Annual openings", "PERM cases decided", "Certified H-1B LCAs"],
    }),
    getFAQPageSchema(FAQS),
  ];
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      {schemas.map((s, i) => (
        <JsonLdScript key={i} schema={s} />
      ))}
      <header className="max-w-3xl">
        <PagePicture name="podium" />{" "}
        <h1 className={PAGE_TITLE}>Fast-growing jobs that get sponsored</h1>{" "}
        {jobs.length > 0 ? (
          <p className="mt-4 text-lg leading-relaxed" data-answer="">
            {`${formatInt(totals.withPerm)} of ${formatInt(totals.jobs)} Bright Outlook jobs have PERM cases DOL decided ${span}.`}
          </p>
        ) : null}{" "}
        <p className="mt-3 text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"Here each Bright Outlook job sits beside the PERM cases DOL decided for it and the H-1B LCAs " +
              "employers filed."}
          </KeepWhole>
        </p>{" "}
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          O*NET marks a job Bright Outlook when it&apos;s projected to grow fast, to have many openings, or is new and
          emerging.
        </p>{" "}
        <NextTool href="/sponsor-finder">Find a green card sponsor</NextTool>
      </header>{" "}
      {jobs.length > 0 ? (
        <>
          <section className="mt-10" aria-label="The list in figures">
            <FigureRow>
              <Figure kind="official" tone="ink" label="Bright Outlook jobs" icon={<SunIcon weight="bold" />} value={formatInt(totals.jobs)} note="By job code, O*NET's list" />{" "}
              <Figure kind="measured"
                label="With PERM cases"
                icon={<ClipboardTextIcon weight="bold" className="text-primary-text" />}
                value={formatInt(totals.withPerm)}
                visual={<ShareOfJobs n={totals.withPerm} of={totals.jobs} what="have PERM cases" />}
                note={`Decided ${span}`}
              />{" "}
              <Figure kind="measured"
                label="With H-1B LCAs"
                icon={<FilesIcon weight="bold" className="text-primary-text" />}
                value={formatInt(totals.withLca)}
                visual={<ShareOfJobs n={totals.withLca} of={totals.jobs} what="have certified H-1B LCAs" />}
                note={lcaFloor ? `${lcaFloor} or more certified` : undefined}
              />{" "}
            </FigureRow>{" "}
            {/* The kinds in a row of their own: six in one row left the last alone on a wide screen. */}
            <FigureRow className="mt-4">
              {BRIGHT_CATEGORIES.map((c) => {
                const CategoryIcon = CATEGORY_ICON[c];
                return <Figure kind="official" key={c} label={c} icon={<CategoryIcon weight="bold" className="text-primary-text" />} value={formatInt(totals.byCategory[c])} />;
              })}
            </FigureRow>
          </section>{" "}
          <PageSection
            id="sponsored"
            title="The ones employers sponsor most"
            lede={`By PERM cases DOL decided ${span}, every job title under the code together.`}
          >
            <BarRows
              id="sponsored-jobs"
              label="Bright Outlook jobs by PERM cases decided"
              rows={sponsored.slice(0, SHOWN).map((j, i) => ({
                key: j.soc7,
                label: (
                  <>
                    <span className="mr-1.5 font-mono tabular-nums text-muted-foreground">{i + 1}</span> {jobName(j)}
                  </>
                ),
                sub: subLine(j),
                value: j.permDecided,
                text: formatInt(j.permDecided),
                tone: i === 0 ? "primary" : "blue",
                tip: [
                  j.title,
                  `${formatInt(j.permDecided)} PERM cases decided`,
                  j.approval !== null ? `${formatShare(j.approval)} of certified and denied were certified` : null,
                  subLine(j),
                ]
                  .filter(Boolean)
                  .join("\n"),
              }))}
            />{" "}
            <ListPages listId="sponsored-jobs" total={Math.min(SHOWN, sponsored.length)} perPage={SHOWN} phonePerPage={8} paramKey="sponsored" noun="jobs" />
          </PageSection>{" "}
          {growing.length > 0 ? (
            <PageSection
              id="growing"
              title="Growing fastest, among the sponsored"
              lede="BLS's projected change in jobs from 2025 to 2035, for the Bright Outlook jobs with 10 or more PERM cases decided."
            >
              <BarRows
                id="growing-jobs"
                label="Sponsored Bright Outlook jobs by projected growth, 2025 to 2035"
                inline
                rows={growing.map((j, i) => ({
                  key: j.soc7,
                  label: jobName(j),
                  sub: `${formatInt(j.permDecided)} PERM cases, typical pay ${money(j.blsMedian)}`,
                  value: j.growthPct,
                  text: pct(j.growthPct),
                  tone: i === 0 ? "primary" : "green",
                }))}
              />{" "}
              <ListPages listId="growing-jobs" total={growing.length} perPage={GROWING_SHOWN} phonePerPage={6} paramKey="growing" noun="jobs" />
            </PageSection>
          ) : null}{" "}
          <PageSection id="every-job" title="Every Bright Outlook job" lede={`All ${formatInt(totals.jobs)}, busiest in PERM first.`}>
            <FinePrint summary={`The ${formatInt(totals.jobs)} jobs as a table`}>
              <PagedTable
                label="Every Bright Outlook job"
                noun="jobs"
                boxClassName="border-2 border-border"
                tableClassName="w-full max-xl:min-w-[56rem] border-collapse text-left text-sm"
                caption={
                  <caption className="sr-only">
                    <KeepWhole>
                      {"Every Bright Outlook job with its projected growth, openings, typical pay, PERM cases and " +
                        "H-1B LCAs"}
                    </KeepWhole>{" "}
                  </caption>
                }
                sortParam="sort"
                headClassName="border-b-2 border-border"
                columns={[
                  { key: "job", label: "Job", className: "px-1.5 py-2.5 font-semibold", keys: jobs.map((j) => j.title) },
                  { key: "outlook", label: "Outlook", className: "px-1.5 py-2.5 font-semibold", keys: jobs.map((j) => j.categories.join(", ")) },
                  { key: "growth", label: "Growth to 2035", className: "px-1.5 py-2.5 text-right font-semibold", keys: jobs.map((j) => j.growthPct), descending: true },
                  { key: "openings", label: "Openings a year", className: "px-1.5 py-2.5 text-right font-semibold", keys: jobs.map((j) => j.openings), descending: true },
                  { key: "pay", label: "Typical pay", className: "px-1.5 py-2.5 text-right font-semibold", keys: jobs.map((j) => j.blsMedian), descending: true },
                  { key: "perm", label: "PERM cases", className: "px-1.5 py-2.5 text-right font-semibold", keys: jobs.map((j) => j.permDecided), descending: true },
                  { key: "certified", label: "Certified", className: "px-1.5 py-2.5 text-right font-semibold", keys: jobs.map((j) => j.approval), descending: true },
                  { key: "lca", label: <KeepWhole>{"H-1B LCAs"}</KeepWhole>, className: "px-1.5 py-2.5 text-right font-semibold", keys: jobs.map((j) => j.lcaCertified), descending: true },
                ]}
                rows={jobs.map((j) => (
                    <tr key={j.soc7} className="border-b border-border/40 align-top last:border-b-0">
                      <th scope="row" className="px-1.5 py-2.5 font-semibold">
                        {jobName(j, ROW_LINK)}{" "}
                        <span className="block font-mono text-sm font-normal text-muted-foreground">{j.soc7}{" "}</span>
                        {j.marked.length > 0 ? (
                          <span className="block text-sm font-normal text-muted-foreground">
                            O*NET marks {j.marked.join(" and ")}{" "}
                          </span>
                        ) : null}
                      </th>
                      <td className="px-1.5 py-2.5">{j.categories.join(", ")}{" "}</td>
                      <td className="px-1.5 py-2.5 text-right font-mono tabular-nums">{pct(j.growthPct)}{" "}</td>
                      <td className="px-1.5 py-2.5 text-right font-mono tabular-nums">{j.openings !== null ? formatInt(j.openings) : "None published"}{" "}</td>
                      <td className="px-1.5 py-2.5 text-right font-mono tabular-nums">{money(j.blsMedian)}{" "}</td>
                      <td className="px-1.5 py-2.5 text-right font-mono tabular-nums">{formatInt(j.permDecided)}{" "}</td>
                      <td className="px-1.5 py-2.5 text-right font-mono tabular-nums">{j.approval !== null ? formatShare(j.approval) : "Too few"}{" "}</td>
                      <td className="px-1.5 py-2.5 text-right font-mono tabular-nums">{j.lcaCertified !== null ? formatInt(j.lcaCertified) : "Under the floor"}{" "}</td>
                    </tr>
                  ))}
              />
            </FinePrint>
          </PageSection>
        </>
      ) : (
        <p className="mt-8 border-2 border-border bg-sage p-5 text-base">
          The list isn&apos;t built yet. It&apos;s made from O*NET&apos;s occupation data, BLS&apos;s projections and DOL&apos;s files.
        </p>
      )}{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} openFirst={false} />
      </section>{" "}
      <FinePrint summary="How the list is made" className="mt-8">
        <p>
          O*NET marks occupations, some of them detailed jobs inside a code (15-1299.08 inside 15-1299). DOL&apos;s files record
          the 7-digit code, so each row is the code. Where O*NET marks only the detailed jobs inside a code, the row names those jobs.
          Growth, openings and median pay are BLS&apos;s 2025-35 projections for the code. PERM cases are every decided case
          under the code {span}<KeepWhole>{", every job title together. The certified share needs 30 certified or denied. H-1B LCAs are certified LCAs since October 2019 under the code, for codes with "}</KeepWhole>{lcaFloor ?? 30} or more.
        </p>
      </FinePrint>{" "}
      <OnetCredit version={onet.version} note="Bright Outlook occupations grouped by SOC code" className="mt-6" compact />{" "}
      <nav aria-label="Related" className="mt-8 flex flex-wrap gap-x-6 text-base">
        <IntentLink href="/perm-wages" className="link inline-flex min-h-11 items-center">
          PERM wages by job
        </IntentLink>{" "}
        <IntentLink href="/soc-codes" className="link inline-flex min-h-11 items-center">
          Find a SOC code
        </IntentLink>{" "}
        <IntentLink href="/lca-wages" className="link inline-flex min-h-11 items-center">
          <KeepWhole>{"H-1B salaries"}</KeepWhole>
        </IntentLink>{" "}
        <IntentLink href="/h1b-employers" className="link inline-flex min-h-11 items-center">
          <KeepWhole>{"Top H-1B employers"}</KeepWhole>
        </IntentLink>
      </nav>{" "}
      <DataProvenance datasets={DATASETS} />
    </div>
  );
}
