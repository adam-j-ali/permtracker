import { buttonVariants } from "@/components/ui/button";
import { DEFAULT_FILTERS, finderHref } from "@/lib/sponsorFinder";
import type { Metadata } from "next";
import Link from "next/link";
import type { Icon } from "@phosphor-icons/react";
import { BuildingsIcon, FlaskIcon, GraduationCapIcon, HandshakeIcon } from "@phosphor-icons/react/ssr";

import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { FinePrint } from "@/components/data/FinePrint";
import { CapExemptByYear } from "@/components/h1b/CapExemptByYear";
import { SiteBreadcrumbs } from "@/components/layout/SiteBreadcrumbs";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import {
  CAP_EXEMPT_KINDS,
  KIND_WORDS,
  capExemptAsOf,
  type CapExemptKind,
} from "@/lib/capExempt";
import { SITE_URL } from "@/lib/constants/site";
import { getCapExempt } from "@/lib/db/capExempt";
import { firstThatFits } from "@/lib/describe";
import { formatInt, formatShareOf } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { pageDate } from "@/lib/pageDates";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { searchOn } from "@/lib/search/switch";
import { softFail } from "@/lib/softRead";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { GuidesFor } from "@/components/content/GuidesFor";

/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["pw-disclosure", "lca-disclosure", "uscis-h1b-hub"] as const;

/**
 * The employers whose wage requests tell DOL that ACWIA covers them, the kinds
 * of employer the H-1B cap leaves out. Reads perm_docs['cap_exempt']
 * (scripts/build_cap_exempt.py, after each wage-request and LCA load), so a
 * weekly window, and POST /api/revalidate-disclosure expires it when a file lands.
 */

export const revalidate = 604800;

const PATH = "/h1b-cap-exempt-employers";
const TITLE = "H-1B Cap-Exempt Employers";

/** The three kinds the law exempts, each as a picture: a school, a nonprofit tied to one, a lab. */
const KIND_ICON: Record<CapExemptKind, Icon> = {
  "higher-ed": GraduationCapIcon,
  affiliated: HandshakeIcon,
  research: FlaskIcon,
};

const FAQS = [
  {
    q: "Does this list prove an employer is cap-exempt?",
    a: "No. It's the employer's own answer to DOL. On its wage requests it said the American Competitiveness and Workforce Improvement Act covers it as a college or university, a nonprofit affiliated with one, or a research organization (20 CFR 656.40(e)). The H-1B cap leaves those employers out (8 CFR 214.2(h)(8)(iii)(F)), but USCIS decides each petition.",
  },
  {
    q: "Why does cap-exempt matter?",
    a: "A cap-exempt employer can file an H-1B petition any time of year, with no lottery. If that job ends and the worker has never been counted against the cap, a move to an employer that's subject to it needs a lottery selection (8 CFR 214.2(h)(8)(iii)(F)(5)). Working for a cap-subject employer at the same time as the cap-exempt one doesn't count against the cap (paragraph (F)(6)).",
  },
  {
    q: "Why isn't a university I know listed?",
    a: "An employer is listed when most of its answered wage requests in DOL's files since October 2022 say ACWIA covers it. One that filed none, filed under a name this site can't tie to its page, or answered no isn't listed.",
  },
];

export async function generateMetadata(): Promise<Metadata> {
  const doc = await getCapExempt().catch(softFail("h1b-cap-exempt-employers/page.getCapExempt", null));
  const lead = doc ? `${formatInt(doc.employers)} employers tell DOL that ACWIA covers them.` : "";
  const description = firstThatFits([
    `${lead} The colleges, affiliated nonprofits and research organizations that hire H-1B workers outside the lottery, from DOL's own files.`,
    `${lead} The employers that hire H-1B workers outside the lottery, from DOL's files.`,
    "The colleges, affiliated nonprofits and research organizations that hire H-1B workers outside the lottery, from DOL's own files.",
  ]);
  return withSocialCard(
    {
      title: TITLE,
      description,
      alternates: { canonical: PATH },
      openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description, url: PATH },
    },
    "h1b-cap-exempt-employers",
  );
}

export default async function Page() {
  const doc = await getCapExempt();
  const updated = pageDate(PATH, { capExempt: capExemptAsOf(doc) });
  const schemas: object[] = [
    datasetSchemaFor(SITE_URL, DATASETS, {
      name: "H-1B cap-exempt employers",
      description:
        "Employers whose wage requests to DOL say ACWIA covers them (colleges and universities, affiliated nonprofits and research organizations), with certified H-1B LCAs by month and USCIS's H-1B approvals.",
      url: `${SITE_URL}${PATH}`,
      temporalCoverage: "2022-10-01/..",
      variableMeasured: ["Employers covered by ACWIA", "Certified H-1B LCAs", "H-1B approvals"],
    }),
    getFAQPageSchema(FAQS),
  ];
  return (
    <>
      <SiteBreadcrumbs date={updated} />
      <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        {schemas.map((s, i) => (
          <JsonLdScript key={i} schema={s} />
        ))}
        <header className="max-w-3xl">
          <PagePicture name="cap" />{" "}
          <h1 className={PAGE_TITLE}><KeepWhole>{"H-1B cap-exempt employers"}</KeepWhole></h1>{" "}
          <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
            <KeepWhole>
              {"Colleges and universities, the nonprofits tied to them, and research organizations hire H-1B " +
                "workers outside the lottery."}
            </KeepWhole>
          </p>{" "}
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">
            These are the employers whose wage requests tell DOL they&apos;re one of those.
          </p>{" "}
          <p className="mt-4">
            <Link href={finderHref({ ...DEFAULT_FILTERS, capExempt: true })} className={buttonVariants({ size: "lg" })}>
              Find cap-exempt sponsors
            </Link>
          </p>
        </header>{" "}
        {doc ? (
          <>
            <section className="mt-10" aria-label="The employers in figures">
              <FigureRow>
                <Figure kind="measured"
                  tone="ink"
                  label="Employers"
                  icon={<BuildingsIcon weight="bold" />}
                  value={formatInt(doc.employers)}
                  note="Most of their wage requests say ACWIA covers them"
                />{" "}
                {CAP_EXEMPT_KINDS.map((k) => {
                  const KindIcon = KIND_ICON[k];
                  return <Figure kind="measured" key={k} label={KIND_WORDS[k].many} icon={<KindIcon weight="bold" className="text-primary-text" />} value={formatInt(doc.kinds[k].employers)} />;
                })}
              </FigureRow>{" "}
            </section>{" "}
            <SearchParamsBoundary>
              <CapExemptByYear doc={doc} search={searchOn()} />
            </SearchParamsBoundary>
          </>
        ) : (
          <p className="mt-8 border-2 border-border bg-sage p-5 text-base">
            The list isn&apos;t built yet. It&apos;s made from DOL&apos;s wage-request and LCA files after each load.
          </p>
        )}{" "}
        <section className="mt-12">
          <h2 className={SECTION_TITLE}>FAQs</h2>
          <FaqList items={FAQS} openFirst={false} />
        </section>{" "}
        <FinePrint summary="How the list is made" className="mt-8">
          <p>
            <KeepWhole>
              {"Every wage request (Form ETA-9141) asks whether ACWIA covers the employer and as which kind. An " +
                "employer is listed when most of its answered requests in DOL's files say yes, with the kind it " +
                "named most and the state most of those jobs were in. Each spelling of an employer's name counts " +
                "on one page."}
            </KeepWhole>
          </p>{" "}
          {doc ? (
            <p>
              <KeepWhole>{"LCAs are certified H-1B LCAs (H-1B1 and E-3 left out) in fiscal year "}</KeepWhole>{doc.asOf.lcaFy}, the newest finished one{doc.years?.length ? ", unless you pick another year above" : ""}.
              USCIS&apos;s approvals are its Employer Data Hub for fiscal year {doc.asOf.uscisFy}, shown only where USCIS&apos;s
              spelling of the employer reaches its page. These employers held{" "}
              {formatShareOf(doc.lcas, doc.allLcas)}<KeepWhole>{" of all certified H-1B LCAs that year."}</KeepWhole>
            </p>
          ) : null}
        </FinePrint>{" "}
        <nav aria-label="Related" className="mt-8 flex flex-wrap gap-x-6 text-base">
          <Link href="/h1b-lottery-odds" className="link inline-flex min-h-11 items-center">
            <KeepWhole>{"H-1B lottery odds"}</KeepWhole>
          </Link>{" "}
          <Link href="/h1b-employers" className="link inline-flex min-h-11 items-center">
            <KeepWhole>{"Top H-1B employers"}</KeepWhole>
          </Link>{" "}
          <Link href="/lca-cases" className="link inline-flex min-h-11 items-center">
            <KeepWhole>{"Search H-1B LCAs"}</KeepWhole>
          </Link>{" "}
          <Link href="/law-firm-rankings" className="link inline-flex min-h-11 items-center">
            Law firm rankings
          </Link>
        </nav>{" "}
        <GuidesFor page="/h1b-cap-exempt-employers" />{" "}
        <DataProvenance datasets={DATASETS} />
      </div>
    </>
  );
}
