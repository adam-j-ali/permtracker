import type { Metadata } from "next";

import { BarRows } from "@/components/data/BarRows";
import { BarRowsSearch } from "@/components/data/BarRowsSearch";
import { DataProvenance } from "@/components/data/DataProvenance";
import { LinkRows } from "@/components/data/LinkRows";
import { PageSection } from "@/components/data/PageSection";
import type { Column } from "@/components/numbers/ColumnChart";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { SivSection } from "@/components/refugees/SivSection";
import { getSiv } from "@/lib/db/siv";
import { SIV_DATASET, type SivYear } from "@/lib/siv";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { NextTool } from "@/components/tools/NextTool";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { PagePicture } from "@/components/ui/page-picture";
import { getRefugeeAdmissions } from "@/lib/db/refugees";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import {
  monthsReached,
  nationalityRows,
  refugeeAnswer,
  REFUGEE_DETERMINATION,
  REFUGEE_FAQS,
  REFUGEE_PAGE,
  REFUGEE_REPORT_PAGE,
  stillRunning,
  type RefugeeDoc,
} from "@/lib/refugees";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { longDate, monthYear } from "@convex/lib/months";

/** "Are refugees being admitted, and how many?" Where the program stands, then State's admissions report. */

const PATH = "/refugee-admissions";
const TITLE = "Refugee Admissions 2027: Ceiling and Arrivals";
const DESCRIPTION =
  "Is refugee entry open? The FY2027 ceiling, how many refugees arrived each month and from where, and what someone already here can file next.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "refugee-admissions",
);

// State posts the report monthly; a day bounds the page.
export const revalidate = 86400;

const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

function columns(doc: RefugeeDoc): Column[] {
  return [...doc.years].reverse().map((y) => {
    const running = stillRunning(y, doc.asOf);
    const label = `FY${y.fy}`;
    return {
      key: label,
      label,
      value: y.total,
      partial: running,
      mark: y.ceiling ?? undefined,
      tip: `${label}${running ? " so far" : ""}\n${formatInt(y.total)} admitted${y.ceiling ? `\nCeiling ${formatInt(y.ceiling)}` : ""}`,
    };
  });
}

export default async function RefugeeAdmissionsPage() {
  const [doc, siv] = await Promise.all([
    getRefugeeAdmissions().catch(softFail("refugee-admissions.doc", null)),
    getSiv().catch(softFail<SivYear[] | null>("refugee-admissions.siv", null)),
  ]);
  const year = doc?.years[0];
  const months = doc && year ? monthsReached(year, doc.asOf) : [];
  const answer = refugeeAnswer(doc);
  const lastYear = doc?.years[1];
  const monthColumns: Column[] = doc && year && lastYear
    ? [...monthsReached(lastYear, doc.asOf).map((m) => ({ ...m, tone: undefined })), ...months.map((m) => ({ ...m, tone: "green" as const }))].map((m) => {
        const label = monthYear(m.month) ?? m.month;
        return { key: m.month, label, value: m.admitted, tone: m.tone, tip: `${label}\n${formatInt(m.admitted)} admitted` };
      })
    : [];
  const nations = doc
    ? nationalityRows(doc).map((r) => ({
        key: r.name,
        label: r.name,
        value: r.total,
        text: formatInt(r.total),
        sub: r.byYear.map((y) => `FY${y.fy}: ${formatInt(y.n)}`).join(". "),
        tone: "blue" as const,
      }))
    : [];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(REFUGEE_FAQS)} />
      <header>
        <PagePicture name="belongings" />{" "}
        <h1 className={PAGE_TITLE}>Refugee admissions</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          <KeepWhole>{answer}</KeepWhole>
        </p>{" "}
        <p className="mt-2 text-sm text-muted-foreground">
          <a href={REFUGEE_PAGE} {...EXTERNAL} className="link">
            USCIS&apos;s refugees page
          </a>
          ;{" "}
          <a href={REFUGEE_DETERMINATION} {...EXTERNAL} className="link">
            the FY2027 determination
          </a>
          .
        </p>{" "}
        <NextTool href="/uscis-case-status">Check my receipt number</NextTool>
      </header>{" "}
      {doc && year ? (
        <>
          <PageSection id="years" title="Admitted each fiscal year" lede="Refugees admitted, against each year's ceiling. A year runs October to September.">
            <ColumnChartClient
              columns={columns(doc)}
              tone="blue"
              label="Refugees admitted each fiscal year, with each year's ceiling"
              unit="admitted"
              markKey="Ceiling"
              partialKey="Year still running"
              first={`FY${doc.years[doc.years.length - 1]!.fy}`}
              last={`FY${year.fy}`}
            />{" "}
          </PageSection>{" "}
          {months.length && lastYear ? (
            <PageSection id="months" title="Admitted each month" lede={`All of FY${lastYear.fy}, then FY${year.fy} so far in green.`}>
              <ColumnChartClient
                columns={monthColumns}
                tone="blue"
                label={`Refugees admitted each month, FY${lastYear.fy} and FY${year.fy}`}
                unit="admitted"
                first={monthColumns[0]!.label}
                last={monthColumns.at(-1)!.label}
              />
            </PageSection>
          ) : null}{" "}
          <PageSection id="nationalities" title="By nationality" lede={`Arrivals since FY${doc.nationalities[doc.nationalities.length - 1]!.fy}, by the principal applicant's nationality.`}>
            <BarRowsSearch rows={nations} label="Search" placeholder="Nationality" noun="nationalities" listLabel="Refugees admitted from the nationalities that match">
              <BarRows inline rows={nations} id="refugee-nationalities" label="Refugees admitted by nationality" className="mt-5" />{" "}
              <ListPages listId="refugee-nationalities" total={nations.length} perPage={20} phonePerPage={10} noun="nationalities" />
            </BarRowsSearch>{" "}
            <p className="mt-3 text-sm text-muted-foreground">
              <a href={REFUGEE_REPORT_PAGE} {...EXTERNAL} className="link">
                {`State's Refugee Admissions Report, as of ${longDate(doc.asOf)}`}
              </a>
              .
            </p>
          </PageSection>
        </>
      ) : null}{" "}
      {siv ? <SivSection years={siv} /> : null}{" "}
      <PageSection id="waiting" title="If you're waiting">
        <LinkRows
          className="max-w-3xl"
          rows={[
            { href: "/uscis-processing-times/i-730", title: "How long the I-730 takes", note: "Bringing a refugee's spouse or child." },
            { href: "/refugee-asylee-green-cards", title: "Refugee and asylee green cards", note: "How many USCIS approves each month, and how many wait." },
            { href: "/uscis-processing-times/i-485", title: "How long the I-485 takes", note: "The green card, a year after arriving." },
            { href: "/reentry-permit-processing-time", title: "The refugee travel document", note: "Filed on Form I-131 before you travel." },
            { href: "/uscis-case-status", title: "Check your receipt number", note: "USCIS's status for any receipt, and an email when it changes." },
          ]}
        />
      </PageSection>{" "}
      <PageSection id="questions" title="Questions">
        <FaqList items={REFUGEE_FAQS} />
      </PageSection>{" "}
      {doc || siv ? (
        <DataProvenance datasets={[...(doc ? ["refugee-admissions"] : []), ...(siv ? [SIV_DATASET] : [])]} className="mt-10" />
      ) : null}
    </div>
  );
}
