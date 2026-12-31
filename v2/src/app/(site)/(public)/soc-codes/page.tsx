/**
 * The job code finder: a job title in, the SOC codes employers filed it under out.
 *
 * Every PERM case, wage request and H-1B LCA carries a SOC code, and the code sets the
 * prevailing wage, yet a worker knows the job's title, not its number. The answer here is
 * what employers actually did in DOL's files (and O*NET's own list of titles), so "data
 * scientist" shows the split it really has. Below the box: the most filed titles, each
 * with its own page, every title page by letter (the A to Z), and every code by group.
 */

import { NextTool } from "@/components/tools/NextTool";
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";
import { ListMagnifyingGlassIcon } from "@phosphor-icons/react/ssr";

import { EmptyState } from "@/components/data/EmptyState";
import { PageSection } from "@/components/data/PageSection";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { SocFinder } from "@/components/soc/SocFinder";
import { spanText } from "@/components/soc/SocSources";
import { SocSources } from "@/components/soc/SocSources";
import { TitleLetterStrip } from "@/components/soc/TitleBrowse";
import { FaqList } from "@/components/tools/FaqList";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { getSocCodes, getSocTitlePages } from "@/lib/db/socTitles";
import { openGraphBase } from "@/lib/openGraphBase";
import { formatInt, formatShareOf } from "@/lib/format";
import { codeHref, majorGroups } from "@/lib/socFinder";
import { withSocialCard } from "@/lib/socialCard";
import { keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { FoldCaret } from "@/components/data/Fold";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

const TITLE = "SOC Code Lookup: Find a Job's Occupation Code";
const DESCRIPTION =
  "Type a job title and see the SOC codes employers filed it under in DOL's PERM, wage request and H-1B files, with how often, or look a code up.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/soc-codes" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/soc-codes" },
  },
  "soc-codes",
);

// The table moves with the quarterly loads and O*NET's monthly check.
export const revalidate = 604800;

const FAQS = [
  {
    q: "What is a SOC code?",
    a: "The Standard Occupational Classification code is the government's number for a job, set by the Bureau of Labor Statistics: Software Developers are 15-1252, Registered Nurses 29-1141. Every PERM case, prevailing wage request and H-1B LCA names one, and the prevailing wage DOL sets comes from the code and the work area.",
  },
  {
    q: "Where do I find my SOC code?",
    a: "It's printed on your prevailing wage determination (ETA-9141), your LCA (ETA-9035) and your PERM application (ETA-9089). If you don't have those, type your job title above: it shows the codes employers filed that title under in DOL's files, and how often.",
  },
  {
    q: "Which SOC code is right for my job?",
    a: "The code follows the job's duties and requirements, whatever title the employer gives it. DOL's National Prevailing Wage Center decides it on the wage request. The split shown here is what employers chose for the same title. When a title is split, the duties decide, and an immigration attorney should make the call.",
  },
  {
    q: "Why does my title show more than one code?",
    a: "Employers file the same title under different codes when the work differs: a data scientist doing statistics and one building software are filed differently. A small share under an unrelated code is usually a typing slip in a filing, and those under 1% aren't listed.",
  },
  {
    q: "What happened to 15-1132 and other older codes?",
    a: "BLS revised the SOC system in 2018. Software developers moved from 15-1132 and 15-1133 to 15-1252, and part of them to 15-1253. DOL's wage tables switched in July 2022. Type an older code above to see the codes it became.",
  },
];

export default async function SocCodesPage() {
  const [codes, pages] = await Promise.all([getSocCodes(), getSocTitlePages()]);
  const groups = codes ? majorGroups(codes.codes) : [];
  const allFilings = groups.reduce((n, g) => n + g.filings, 0);
  const busiest = Math.max(0, ...groups.map((g) => g.filings));
  // The showcase skips titles carrying an employer's own job code ("Manager JC50 ..."): they keep
  // their pages, but a reader browsing doesn't search for them.
  const top = (pages?.pages ?? []).filter((p) => !/\d/.test(p.slug)).slice(0, 24);
  const faqSchema = getFAQPageSchema(FAQS);
  // The quick answers under the box: the busiest titles nearly always filed under one code (80% or more), one entry
  // per code, and up to two titles on the first.
  const commonest: { soc: string; titles: string[] }[] = [];
  for (const p of top) {
    if (!p.topSoc || p.filings <= 0 || p.topFilings / p.filings < 0.8) continue;
    const have = commonest.find((c) => c.soc === p.topSoc);
    if (have) {
      if (commonest[0] === have && have.titles.length < 2) have.titles.push(p.title);
    } else if (commonest.length < 4) commonest.push({ soc: p.topSoc, titles: [p.title] });
  }
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pt-12">
      <JsonLdScript schema={faqSchema} />
      <header className="max-w-3xl">
        <PagePicture name="books" />{" "}
        <h1 className={PAGE_TITLE}>Find a SOC code for a job</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-soft">
          Type a job title to see the codes employers filed it under with DOL, and how often. Or type a code to see the
          job.
        </p>
      </header>{" "}
      <section id="soc-finder" className="mt-8 max-w-3xl scroll-mt-24" data-embed="soc-codes">
        <SearchParamsBoundary>
          <SocFinder examples={top.slice(0, 3).map(({ slug, title }) => ({ slug, title }))} />
        </SearchParamsBoundary>
      </section>{" "}
      {commonest.length ? (
        <p className="mt-4 max-w-3xl text-base leading-relaxed">
          Among the titles employers file most:{" "}
          {commonest.map((c, i) => (
            <Fragment key={c.soc}>
              {i === 0 ? "" : i === commonest.length - 1 ? " and " : ", "}
              {c.titles.join(" or ")} is{" "}
              <IntentLink href={codeHref(c.soc, codes?.codes.get(c.soc)?.slug ?? null)} className="link font-mono font-semibold whitespace-nowrap">
                {c.soc}
              </IntentLink>
            </Fragment>
          ))}
          . The code is the one most filings for that title carry in DOL&apos;s files{codes ? ` ${spanText(codes.spans)}` : ""}.
        </p>
      ) : null}{" "}
      <NextTool href="/tools/wage-levels">Check the wage levels for your job</NextTool>{" "}
      {top.length ? (
        <PageSection id="titles" title="The most filed job titles">
          <ul className="grid grid-cols-1 gap-[2px] border-2 border-border bg-border sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
            {top.map((p, i) => (
              <li key={p.slug} className={i >= 10 ? "hidden bg-card sm:block" : "bg-card"}>
                <IntentLink href={`/soc-codes/${p.slug}`} className="flex min-h-[44px] flex-col gap-0.5 p-4 hover:bg-sage">
                  <span className="font-heading text-lg font-bold leading-snug">{keepWhole(p.title)}</span>{" "}
                  <span className="text-sm text-soft">
                    {p.topSoc ? (
                      <>
                        <span className="whitespace-nowrap font-mono">{p.topSoc}</span> {codes?.codes.get(p.topSoc)?.title ?? ""},{" "}
                        {p.filings > 0 ? formatShareOf(p.topFilings, p.filings) : null}
                      </>
                    ) : null}
                  </span>
                </IntentLink>{" "}
              </li>
            ))}
          </ul>
        </PageSection>
      ) : null}{" "}
      {pages?.pages.length ? (
        <PageSection
          id="title-letters"
          foldOnPhone
          title="Every job title, A to Z"
          lede={`All ${formatInt(pages.pages.length)} job titles with a page of their own, by first letter.`}
        >
          <TitleLetterStrip />
        </PageSection>
      ) : null}{" "}
      {groups.length ? (
        <PageSection
          id="groups"
          foldOnPhone
          title="Every code, by group"
          lede={`BLS's ${groups.length} job groups, by share of filings.`}
        >
          <div className="border-2 border-border bg-card">
            {groups.map((g) => (
              <details key={g.major} className="group/fold group border-b-2 border-border last:border-b-0">
                <summary className="grid min-h-[44px] cursor-pointer list-none grid-cols-1 items-center gap-x-4 gap-y-1.5 px-5 py-3 hover:bg-sage sm:grid-cols-[minmax(12rem,22rem)_minmax(0,1fr)_11.5rem] sm:px-6 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 font-heading text-base font-bold">
                    <span className="font-mono text-sm text-soft">{g.major}-0000</span> {g.name}
                  </span>{" "}
                  {/* On a phone the name, the share and the bar take a line each, so the name has the width and every track is one length. */}
                  <span className="order-last h-2.5 w-full bg-sage sm:order-none" aria-hidden="true">
                    <span className="block h-full bg-primary" style={{ width: `${busiest > 0 && g.filings > 0 ? Math.max(1, (g.filings / busiest) * 100) : 0}%` }} />
                  </span>{" "}
                  <span className="flex items-center justify-between gap-2 font-mono text-sm tabular-nums sm:justify-end">
                    <span>
                    {g.codes.length} {g.codes.length === 1 ? "code" : "codes"},{" "}
                    {g.filings > 0 && allFilings > 0 ? formatShareOf(g.filings, allFilings) : "no filings"}
                    </span>{" "}
                    <FoldCaret />
                  </span>
                </summary>{" "}
                <ul id={`codes-${g.major}`} className="grid grid-cols-1 gap-x-6 border-t-2 border-border/40 px-5 py-3 sm:grid-cols-2 sm:px-6">
                  {g.codes.map((c) => (
                    <li key={c.soc}>
                      <IntentLink href={codeHref(c.soc, c.slug)} className="link inline-flex min-h-11 items-center">
                        <span>
                          <span className="whitespace-nowrap font-mono text-sm">{c.soc}</span> {keepWhole(c.title)}
                        </span>
                      </IntentLink>{" "}
                    </li>
                  ))}
                </ul>{" "}
                <div className="px-5 pb-4 sm:px-6">
                  <ListPages listId={`codes-${g.major}`} total={g.codes.length} perPage={40} phonePerPage={20} paramKey={`codes-${g.major}`} noun="codes" />
                </div>
              </details>
            ))}
          </div>
        </PageSection>
      ) : null}{" "}
      <PageSection id="faqs" title="FAQs" className="max-w-3xl" foldOnPhone>
        <FaqList items={FAQS} />
      </PageSection>{" "}
      <GuidesFor page="/soc-codes" />{" "}
      <SocSources codes={codes} />
      {groups.length === 0 ? (
        <Fragment>
          {" "}
          <EmptyState
            title="Every code, by group, will list here"
            icon={<ListMagnifyingGlassIcon weight="bold" />}
            action={{ href: "#soc-finder", label: "Use the finder" }}
            className="mt-6"
          >
            BLS&apos;s code list isn&apos;t loaded yet. The finder at the top still answers from DOL&apos;s files.
          </EmptyState>
        </Fragment>
      ) : null}
    </div>
  );
}
