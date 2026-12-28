import type { Metadata } from "next";
import Link from "next/link";

import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { H1bEmployerRanks } from "@/components/h1b/H1bEmployerRanks";
import { H1bMetros } from "@/components/h1b/H1bMetros";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { breadcrumbSchema } from "@/lib/breadcrumbs";
import { SITE_URL } from "@/lib/constants/site";
import { firstThatFits } from "@/lib/describe";
import { formatInt } from "@/lib/format";
import {
  defaultYear,
  firstLcaYear,
  fyShort,
  h1bAsOf,
  hasBasis,
  NATION,
  placeName,
  rankedRows,
  rankedStates,
  stateSlug,
  type H1bBasis,
  type H1bSummary,
} from "@/lib/h1bRanks";
import { openGraphBase } from "@/lib/openGraphBase";
import { getFAQPageSchema } from "@/lib/structuredData";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getH1bMetros, getH1bSummary, getH1bView } from "@/lib/db/h1bRanks";
import { pageDate } from "@/lib/pageDates";
import { SiteBreadcrumbs } from "@/components/layout/SiteBreadcrumbs";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { choiceVariants } from "@/components/ui/choice";
import { buttonVariants } from "@/components/ui/button";
import { softFail } from "@/lib/softRead";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PhonePart } from "@/components/ui/phone-part";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";

/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["lca-disclosure", "uscis-h1b-hub"] as const;

/**
 * /h1b-employers and /h1b-employers/<state>: the busiest H-1B employers by
 * fiscal year, from DOL's certified LCAs (from the oldest year the summary holds) and USCIS's approvals
 * (FY2009 on). Reads `h1b_employer_ranks` and perm_docs['h1b_ranks_summary']
 * (scripts/build_h1b_ranks.py, after each LCA and Data Hub load).
 */

export const H1B_PATH = "/h1b-employers";

const FAQS = [
  {
    q: "What's the difference between an LCA and a USCIS approval?",
    a: "An LCA is the Labor Condition Application DOL certifies before an employer can file an H-1B petition: it fixes the wage and the job's conditions. One LCA can cover several positions, and many are never used for a petition. A USCIS approval is the petition itself, approved. DOL's count shows how much H-1B hiring an employer prepared for. USCIS's shows how many workers it was approved to employ.",
  },
  {
    q: "Why does a state show different employers on each ranking?",
    a: "Because the two sources mean different things by state. DOL's LCA files give the worksite, so a state's LCA ranking is the jobs located there. USCIS's Employer Data Hub gives the petitioner's address, usually headquarters, so a company with offices in Texas but headquarters in Washington counts its approvals in Washington.",
  },
  {
    q: "Does a high rank mean the employer will sponsor me?",
    a: "No. It shows how much H-1B work an employer filed. It doesn't show who the employer hires or sponsors next. Each employer's page shows its green card record, cases waiting with DOL, and any layoff notices or debarment.",
  },
  {
    q: "What do the marks on a row mean?",
    a: "\"H-1B dependent\" means most of the employer's LCAs that year declared it H-1B dependent under 20 CFR 655.736. The PERM hold, layoff and debarment marks describe the employer today, whichever year you're looking at: cases DOL has on hold now, WARN layoff notices in the last two years, and an active debarment.",
  },
];

function title(state: string) {
  return state === NATION ? "Top H-1B Employers by Year and State" : `Top H-1B Employers in ${placeName(state)}`;
}

export async function h1bMetadata(state: string): Promise<Metadata> {
  const summary = await getH1bSummary();
  const path = state === NATION ? H1B_PATH : `${H1B_PATH}/${stateSlug(state)}`;
  const t = title(state);
  let description =
    "The 100 busiest H-1B employers each fiscal year, nationally and by state, from DOL's certified LCAs and USCIS's approvals, with median pay.";
  if (summary && state !== NATION) {
    const y = defaultYear(summary, state);
    const by: H1bBasis = hasBasis(y, "lca", state) ? "lca" : "uscis";
    const view = await getH1bView(y.fy, state, by, summary).catch(softFail("H1bEmployersPage.getH1bView", null));
    const top = view ? rankedRows(view.rows, by)[0] : undefined;
    const name = placeName(state);
    const lead = top
      ? `${top.name} led ${name} in FY${y.fy} with ${formatInt(by === "lca" ? top.lcas : top.uscisAppr)} ${by === "lca" ? "certified H-1B LCAs" : "H-1B approvals"}.`
      : "";
    description = firstThatFits([
      `${lead} The 100 busiest H-1B employers in ${name} each year, from DOL's LCAs and USCIS's approvals.`,
      `${lead} The busiest H-1B employers in ${name}, from DOL and USCIS.`,
      // Without the lead, still over the audit's 110-character floor (Pennsylvania and New Jersey fell under it).
      `The 100 busiest H-1B employers in ${name} each fiscal year, ranked by DOL's certified LCAs and USCIS's approvals, with median pay.`,
      `The busiest H-1B employers in ${name} each fiscal year, from DOL's certified LCAs and USCIS's approvals.`,
    ]);
  }
  // A long state name keeps the searched phrase whole and drops the brand suffix.
  const titleField = `${t} | PERM Tracker`.length > 60 ? { absolute: t } : t;
  // The route wraps this in withSocialCard (the card gate reads the page file).
  return {
    title: titleField,
    description,
    alternates: { canonical: path },
    openGraph: { ...openGraphBase, title: `${t} | PERM Tracker`, description, url: path },
  };
}

export async function H1bEmployersPage({ state }: { state: string }) {
  const summary = await getH1bSummary();
  const name = placeName(state);
  const heading = state === NATION ? "Top H-1B employers" : `Top H-1B employers in ${name}`;
  const path = state === NATION ? H1B_PATH : `${H1B_PATH}/${stateSlug(state)}`;

  const year = summary ? defaultYear(summary, state) : null;
  const by: H1bBasis = year && hasBasis(year, "lca", state) ? "lca" : "uscis";
  const view = summary && year ? await getH1bView(year.fy, state, by, summary) : null;
  const states = summary ? rankedStates(summary) : [];
  // Metro areas are the whole country's; a state page has its own ranking.
  const metroYears =
    state === NATION ? await getH1bMetros().catch(softFail("H1bEmployersPage.getH1bMetros", [])) : [];
  const metros = metroYears.map((m) => {
    const y = summary?.years.find((s) => s.fy === m.fy);
    return { ...m, label: y ? fyShort(y, "lca") : `FY${m.fy}` };
  });
  // The browser needs every year but only this page's place: the full doc is
  // about 140 KB, all of it in every page's payload otherwise.
  const forClient: H1bSummary | null = summary
    ? {
        top: summary.top,
        years: summary.years.map((y) => ({
          ...y,
          places: y.places[state] ? { [state]: y.places[state] } : {},
        })),
      }
    : null;
  const listed = view ? rankedRows(view.rows, view.by).slice(0, 25) : [];

  const firstLca = firstLcaYear(summary);
  const schemas: object[] = [
    datasetSchemaFor(SITE_URL, DATASETS, {
      name: state === NATION ? "Top H-1B employers by fiscal year and state" : `Top H-1B employers in ${name}`,
      description:
        `Employers ranked by certified H-1B Labor Condition Applications (DOL${firstLca ? `, FY${firstLca} on` : ""}) and by H-1B approvals (USCIS's Employer Data Hub, FY2009 on), with positions, median yearly wage and approvals.`,
      url: `${SITE_URL}${path}`,
      temporalCoverage: summary ? `${summary.years[summary.years.length - 1]!.fy - 1}-10-01/..` : undefined,
      variableMeasured: ["Certified H-1B LCAs", "Positions", "Median yearly wage", "USCIS H-1B approvals"],
    }),
  ];
  if (listed.length > 0 && year) {
    schemas.push({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: `${heading}, FY${year.fy}`,
      itemListElement: listed
        .filter((r) => r.linked)
        .map((r, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/perm-employers/${r.slug}`, name: r.name })),
    });
  }
  if (state !== NATION) schemas.push(breadcrumbSchema(path, name));
  schemas.push(getFAQPageSchema(FAQS));

  const answer =
    year && view && listed[0]
      ? `${listed[0].name} had the most ${view.by === "lca" ? "certified H-1B LCAs" : "H-1B approvals"} in FY${year.fy}${state === NATION ? "" : ` in ${name}`}, with ${formatInt(view.by === "lca" ? listed[0].lcas : listed[0].uscisAppr)}.`
      : null;
  const updated = pageDate(state === NATION ? "/h1b-employers" : "/h1b-employers/[state]", { h1b: h1bAsOf(summary) });
  return (
    <>
    <SiteBreadcrumbs date={updated} />
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      {schemas.map((s, i) => (
        <JsonLdScript key={i} schema={s} />
      ))}
      <header className="max-w-3xl">
        <PagePicture name="employer" />{" "}
        <h1 className={PAGE_TITLE}>{keepWhole(heading)}</h1>{" "}
        {/* The page's answer first: who certified the most, in the year the list opens on, and a row to send it on. */}
        {answer ? (
          <>
            <p className="mt-4 text-lg leading-relaxed text-foreground">{keepWhole(answer)}</p>{" "}
            <AnswerShare line={answer} path={path} />
          </>
        ) : null}{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>{"Who files the most H-1B work each fiscal year"}</KeepWhole>
          {state === NATION ? ", nationally and by state" : ""}, from DOL&apos;s certified LCAs and USCIS&apos;s
          approvals.
        </p>{" "}
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">Each employer links to its full record.</p>{" "}
        <p className="mt-4">
          <Link href="/sponsor-finder" className={buttonVariants({ size: "lg" })}>
            Find a green card sponsor
          </Link>
        </p>
      </header>{" "}
      <section className="mt-8">
        {forClient && view ? (
          <SearchParamsBoundary>
            <H1bEmployerRanks summary={forClient} initial={view} states={states} />
          </SearchParamsBoundary>
        ) : (
          <p className="bg-sage p-5 text-base border-2 border-border">
            The rankings aren&apos;t built yet. They&apos;re made from DOL&apos;s LCA files and USCIS&apos;s Employer
            Data Hub after each load. In the meantime, the <Link href="/lca-cases" className="link">LCA case search</Link> answers one employer at a time.
          </p>
        )}
      </section>{" "}
      {metros.length > 0 ? (
        <PhonePart shutOn="both" title="Top metro areas" line={metros[0]!.metros[0] ? `${metros[0]!.metros[0][0]} led in FY${metros[0]!.fy}, with ${formatInt(metros[0]!.metros[0][1])} certified LCAs.` : "Certified LCAs by where the job is."} className="mt-10">
          <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
            <SearchParamsBoundary>
              <H1bMetros years={metros} />
            </SearchParamsBoundary>
          </div>
        </PhonePart>
      ) : null}{" "}
      {states.length > 0 ? (
        <PhonePart row shutOn="both" title="By state" line={`A list of its own for each of ${states.length} states and territories.`}>
          <div className="[&>section]:mt-4 [&>section>h2]:sr-only">
        <section aria-labelledby="h1b-by-state" className="mt-12">
          <h2 id="h1b-by-state" className={SECTION_TITLE}>
            By state
          </h2>{" "}
          <ul className="mt-4 flex flex-wrap gap-2">
            {state !== NATION ? (
              <li>
                <Link href={H1B_PATH} className={buttonVariants({ variant: "outline", size: "default" })}>
                  Whole country
                </Link>{" "}
              </li>
            ) : null}
            {[...states]
              .sort((a, b) => (US_STATE_NAMES[a] ?? a).localeCompare(US_STATE_NAMES[b] ?? b))
              .map((code) => (
                <li key={code}>
                  {code === state ? (
                    <span aria-current="page" className={choiceVariants({ on: true })}>
                      {US_STATE_NAMES[code]}
                    </span>
                  ) : (
                    <Link href={`${H1B_PATH}/${stateSlug(code)}`} className={choiceVariants()}>
                      {US_STATE_NAMES[code]}
                    </Link>
                  )}{" "}
                </li>
              ))}
          </ul>
        </section>
          </div>
        </PhonePart>
      ) : null}{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} openFirst={false} />
      </section>{" "}
      <FinePrint summary="How these are counted" className="mt-8">
        <p>
          <KeepWhole>
            {"DOL's figures count certified LCAs for the H-1B class only (H-1B1 and E-3 left out), in the fiscal " +
              "year of DOL's decision, at the worksite's state. Positions are the workers each LCA covers. Median " +
              "pay is the middle yearly wage over the employer's certified LCAs, annualised from the unit DOL " +
              "printed. An amount that can't be pay for its unit is left out, and a median of fewer than five " +
              "filings isn't shown. \"Senior roles\" is the share at wage level III or IV, over 20 or more leveled " +
              "LCAs."}
          </KeepWhole>
        </p>{" "}
        <p>
          USCIS&apos;s figures are the workers it approved and denied on its first decision, all six kinds of petition
          together, at the petitioner&apos;s state. Its &quot;new jobs&quot; figure is new employment alone. Every spelling of an
          employer&apos;s name counts on one page. The newest year runs to the last quarter DOL and USCIS have published.
        </p>{" "}
        <p>
          The marks on a row: <Link href="/glossary#h1b-dependent"><KeepWhole>{"H-1B dependent"}</KeepWhole></Link> when most of the year&apos;s
          LCAs declared it (in fiscal 2026,{" "}
          <Link href="/blog/h1b-enforcement-and-accountability-act">99.5% of such filings claimed the exemption</Link>{" "}
          from its extra promises); PERM cases <Link href="/perm-employers/under-review">DOL has on hold</Link> today; WARN{" "}
          <Link href="/layoffs">layoff notices</Link> in the last two years; an active{" "}
          <Link href="/debarments">debarment</Link>; and a willful violation only when most of the year&apos;s LCAs
          declared one.
        </p>
      </FinePrint>{" "}
      <nav aria-label="Related" className="mt-8 flex flex-wrap gap-x-6 text-base">
        <Link href="/lca-wages" className="link inline-flex min-h-11 items-center">
          <KeepWhole>{"H-1B salaries"}</KeepWhole>
        </Link>{" "}
        <Link href="/sponsor-finder" className="link inline-flex min-h-11 items-center">
          Find a green card sponsor
        </Link>{" "}
        <Link href="/h1b-lottery-odds" className="link inline-flex min-h-11 items-center">
          <KeepWhole>{"H-1B lottery odds"}</KeepWhole>
        </Link>{" "}
        <Link href="/lca-cases" className="link inline-flex min-h-11 items-center">
          <KeepWhole>{"Search H-1B LCAs"}</KeepWhole>
        </Link>
      </nav>{" "}
      <DataProvenance datasets={DATASETS} />
    </div>
    </>
  );
}
