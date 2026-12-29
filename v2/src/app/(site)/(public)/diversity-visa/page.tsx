import type { Metadata } from "next";
import { Fragment } from "react";

import { BarRows } from "@/components/data/BarRows";
import { BarRowsSearch } from "@/components/data/BarRowsSearch";
import { DataProvenance } from "@/components/data/DataProvenance";
import { LinkRows } from "@/components/data/LinkRows";
import { PageSection } from "@/components/data/PageSection";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { NextTool } from "@/components/tools/NextTool";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { PagePicture } from "@/components/ui/page-picture";
import { DIVERSITY_CATEGORY } from "@/lib/consular/issuanceCategories";
import { diversityBy, issuanceSummary, monthName } from "@/lib/db/visaIssuances";
import { DV_READ, DV_SOURCES, lastFullFiscalYear } from "@/lib/diversityVisa";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";

/** "Is the green card lottery open, and is my number current?" The status in State's words, then visas issued. */

const PATH = "/diversity-visa";
const TITLE = "Diversity Visa Lottery 2027: Paused";
const DESCRIPTION =
  "No new diversity visa registration is open and State paused all issuances. See what happened to DV-2026 and how many visas were issued by country.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "diversity-visa",
);

// State's monthly issuance files load monthly; a day bounds the page.
export const revalidate = 86400;

const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

const FAQS = [
  {
    q: "Is the diversity visa lottery paused?",
    a: "Visa issuance is. State's update of August 31, 2026 says it has paused all visa issuances to diversity immigrant visa applicants, with no exceptions. Applicants may still submit applications and attend interviews, but no diversity visas will be issued. Visas already issued aren't revoked.",
  },
  {
    q: "Is DV-2027 registration open?",
    a: `State's instructions page still lists DV-2026 as the newest program, read ${DV_READ}. It lists no DV-2027 registration and no instructions for one.`,
  },
  {
    q: "When does DV-2028 registration open?",
    a: `State has announced no DV-2028 registration (its instructions page, read ${DV_READ}).`,
  },
  {
    q: "Is my DV number current?",
    a: `No diversity visas are being issued, and the January 2027 visa bulletin has no diversity section, so there is no cutoff to check (read ${DV_READ}).`,
  },
  {
    q: "Is DV-2026 over?",
    a: "Yes. Its visas had to be issued by September 30, 2026.",
  },
  {
    q: "Can I still adjust status with a diversity visa inside the United States?",
    a: "USCIS says the court in Medani v. Trump temporarily set aside its hold on diversity adjustment applications on August 28, 2026. The DV-2026 year ended September 30, 2026 and visas can't be carried over to the next.",
  },
];

export default async function DiversityVisaPage() {
  const summary = await issuanceSummary().catch(softFail("diversity-visa.summary", null));
  const year = summary?.newest ? lastFullFiscalYear(summary.newest) : null;
  const byCountry = year ? await diversityBy("fsc", year.from, year.to) : [];
  const countries = byCountry
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
    .map((r) => ({ key: r.group, label: r.label, value: r.n, text: formatInt(r.n), tone: "blue" as const }));
  const columns: Column[] = (summary?.months ?? []).map((month) => {
    const n = summary!.byMonth[month]?.[DIVERSITY_CATEGORY] ?? 0;
    return { key: month, label: monthName(month), value: n, tip: `${monthName(month)}\n${formatInt(n)} diversity visas issued` };
  });
  const answer = "No new registration is open. State paused all diversity visa issuances on August 31, 2026, and DV-2026 ended September 30, 2026.";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(FAQS)} />
      <header>
        <PagePicture name="globe" />{" "}
        <h1 className={PAGE_TITLE}>Diversity visa lottery</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          <KeepWhole>{answer}</KeepWhole>
        </p>{" "}
        <p className="mt-2 text-sm text-muted-foreground">
          {Object.values(DV_SOURCES).map((s, i) => (
            <Fragment key={s.href}>
              {i ? "; " : null}
              <a href={s.href} {...EXTERNAL} className="link">
                <KeepWhole>{s.label}</KeepWhole>
              </a>
            </Fragment>
          ))}
          .
        </p>{" "}
        <NextTool href="/consular-posts">Find my consulate</NextTool>
      </header>{" "}
      {columns.length ? (
        <>
          <PageSection id="issued" title="Diversity visas issued each month" lede="Immigrant visas State's consulates issued abroad. Green cards granted inside the United States aren't in these files.">
            <ColumnChart columns={columns} tone="blue" label="Diversity visas issued abroad each month" unit="visas" first={columns[0]!.label} last={columns.at(-1)!.label} />
          </PageSection>{" "}
          {year && countries.length ? (
            <PageSection id="countries" title={`By country, FY${year.fy}`} lede={`${monthName(year.from)} to ${monthName(year.to)}, by foreign state of chargeability (usually the country of birth).`}>
              <BarRowsSearch rows={countries} label="Search" placeholder="Country" noun="countries" listLabel="Diversity visas issued to the countries that match">
                <BarRows inline rows={countries} id="dv-countries" label="Diversity visas issued by country" className="mt-5" />{" "}
                <ListPages listId="dv-countries" total={countries.length} perPage={20} phonePerPage={10} noun="countries" />
              </BarRowsSearch>
            </PageSection>
          ) : null}
        </>
      ) : null}{" "}
      <PageSection id="next" title="Where to look next">
        <LinkRows
          className="max-w-3xl"
          rows={[
            { href: "/visa-issuances", title: "Every immigrant visa State issued", note: "By month, class, country and consulate." },
            { href: "/visa-bulletin", title: "This month's visa bulletin", note: "Where the employment and family lines stand." },
            { href: "/consular-posts", title: "Consulate interview pause and waits" },
          ]}
        />
      </PageSection>{" "}
      <PageSection id="questions" title="Questions">
        <FaqList items={FAQS} />
      </PageSection>{" "}
      {columns.length ? <DataProvenance datasets={["visa-issuances"]} className="mt-10" /> : null}
    </div>
  );
}
