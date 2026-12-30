import type { Metadata } from "next";

import { DataProvenance } from "@/components/data/DataProvenance";
import { LinkRows } from "@/components/data/LinkRows";
import { PageSection } from "@/components/data/PageSection";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { LineChart } from "@/components/numbers/LineChart";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { NextTool } from "@/components/tools/NextTool";
import { CsvLink } from "@/components/ui/csv-link";
import { FiguresTable } from "@/components/ui/figures-table";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { getUscisMonthly } from "@/lib/db/uscisMonthly";
import { formatInt } from "@/lib/format";
import {
  BEFORE_PAUSE,
  changeWords,
  HUMANITARIAN_DATES,
  HUMANITARIAN_FAQS,
  humanitarianAnswer,
  humanitarianGroups,
  waitingTogether,
  type HumanitarianGroup,
} from "@/lib/humanitarianGreenCards";
import { HUMANITARIAN_PATH } from "@/lib/i485Kinds";
import { toCsv } from "@/lib/lists/csv";
import { openGraphBase } from "@/lib/openGraphBase";
import { CARD_TITLE, PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { longDate, monthTick, monthYear } from "@convex/lib/months";

/** "Is USCIS still approving refugee green cards?" The I-485s of refugees, people granted asylum and Cubans, by month. */

const PATH = HUMANITARIAN_PATH;
const TITLE = "Refugee and Asylee Green Card Approvals";
const DESCRIPTION =
  "How many green cards USCIS approves each month for refugees, people granted asylum and Cubans, how many wait, and what's on hold.";
const REPORT_PAGE = "https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data";
const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "refugee-asylee-green-cards",
);

// USCIS posts the report monthly and the server looks each morning.
export const revalidate = 86400;

const count = (n: number | null | undefined) => (n === null || n === undefined ? "Not given" : formatInt(n));

type MonthOfGroup = HumanitarianGroup["months"][number] & { name: string };

function approvedColumns(group: HumanitarianGroup): Column[] {
  return group.months.map(({ month, point }) => {
    const label = monthYear(month) ?? month;
    return {
      key: month,
      label,
      value: point?.approved ?? 0,
      gap: point?.approved == null,
      now: month === group.months.at(-1)?.month,
      tip: point ? `${label}\n${count(point.approved)} approved\n${count(point.denied)} denied\n${count(point.pending)} waiting` : `${label}\nUSCIS doesn't list this month`,
    };
  });
}

export default async function RefugeeAsyleeGreenCardsPage() {
  const read = humanitarianGroups(await getUscisMonthly().catch(softFail("refugee-asylee-green-cards.monthly", null)));
  const newest = read ? (monthYear(read.newest) ?? read.newest) : "";
  const waiting = read ? waitingTogether(read.groups) : [];
  const years = read ? [...read.groups[0]!.months].reverse() : [];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema([...HUMANITARIAN_FAQS])} />
      <header>
        <PagePicture name="belongings" />{" "}
        <h1 className={PAGE_TITLE}>Refugee and asylee green cards</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          <KeepWhole>{humanitarianAnswer(read)}</KeepWhole>
        </p>{" "}
        <p className="mt-2 text-sm text-muted-foreground">
          <a href={REPORT_PAGE} {...EXTERNAL} className="link">
            USCIS&apos;s monthly report to Congress
          </a>
          {read ? ` through ${newest}.` : "."}
        </p>{" "}
        <NextTool href="/uscis-case-status">Check my receipt number</NextTool>
      </header>{" "}
      {read ? (
        <>
          <PageSection id="approved" title="Approved each month" lede="Form I-485, by what the application is based on. Each chart has its own scale.">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
              {read.groups.map((g) => (
                <div key={g.name} className="min-w-0">
                  <h3 className={CARD_TITLE}>{g.name}</h3>{" "}
                  <p className="mt-1 text-base text-soft">{`${count(g.now.approved)} in ${newest}`}</p>{" "}
                  <ColumnChart
                    columns={approvedColumns(g)}
                    tone="green"
                    label={`Approved each month: ${g.nouns}`}
                    unit="approved"
                    gapKey="Not listed by USCIS"
                    first={monthYear(g.months[0]!.month) ?? undefined}
                    last={newest}
                    className="mt-3"
                  />{" "}
                </div>
              ))}
            </div>
          </PageSection>{" "}
          <PageSection
            id="before-and-now"
            title="Before the first pause, and now"
            lede={`Before is an average month from ${monthYear(BEFORE_PAUSE.from)} to ${monthYear(BEFORE_PAUSE.to)}. Now is ${newest}.`}
          >
            <FiguresTable
              label={`Green cards approved a month before the first pause and in ${newest}`}
              noun="groups"
              nameLabel="Group"
              columns={[{ label: "Before", fold: true }, { label: "Now" }, { label: "Change" }, { label: "Waiting", fold: true }]}
              rows={read.groups.map((g) => ({
                name: g.name,
                figures: [
                  [g.before, count(g.before)],
                  [g.now.approved, count(g.now.approved)],
                  [g.before && g.now.approved !== null ? g.now.approved / g.before : null, changeWords(g) ?? "Not given"],
                  [g.now.pending, count(g.now.pending)],
                ],
              }))}
            />
          </PageSection>{" "}
          <PageSection id="waiting" title="Waiting for a decision" lede="The three groups together, at the end of each month.">
            <LineChart
              points={waiting}
              label="I-485s from refugees, people granted asylum and Cubans waiting at the end of each month"
              noun="waiting"
              dateLabel={(d) => monthYear(d.slice(0, 7)) ?? d}
            />
          </PageSection>{" "}
          <PageSection id="what-changed" title="What changed, and when">
            <ol className="max-w-3xl space-y-5">
              {HUMANITARIAN_DATES.map((d) => (
                <li key={d.day}>
                  <p className="text-base font-bold">{longDate(d.day)}{" "}</p>{" "}
                  <p className="mt-1 text-base leading-relaxed">
                    <KeepWhole>{d.what}</KeepWhole>{" "}
                    <a href={d.source} {...EXTERNAL} className="link">
                      {d.sourceName}
                    </a>
                  </p>{" "}
                </li>
              ))}
            </ol>
          </PageSection>{" "}
          <PageSection id="every-month" title="Every month">
            <FiguresTable
              label="Green cards approved each month, and how many waited"
              noun="months"
              nameLabel="Month"
              columns={[
                ...read.groups.map((g, i) => ({ label: g.name === "People granted asylum" ? "Asylum" : g.name, fold: i === read.groups.length - 1 })),
                { label: "All three waiting", fold: true },
              ]}
              rows={years.map(({ month }) => ({
                name: monthTick(`${month}-01`) ?? month,
                day: month,
                figures: [
                  ...read.groups.map((g) => {
                    const n = g.months.find((m) => m.month === month)?.point?.approved ?? null;
                    return [n, count(n)] as const;
                  }),
                  ((n) => [n, count(n)] as const)(waiting.find((w) => w.date.startsWith(month))?.value ?? null),
                ],
              }))}
            />{" "}
            <CsvLink
              filename="refugee-asylum-cuban-green-cards-by-month.csv"
              className="mt-3"
              csv={toCsv(
                {
                  filename: "",
                  header: ["Month", "Kind", "Received", "Approved", "Denied", "Waiting at the month's end"],
                  row: ({ name, month, point }: MonthOfGroup) => [month, name, point?.received ?? null, point?.approved ?? null, point?.denied ?? null, point?.pending ?? null],
                },
                read.groups.flatMap((g) => g.months.map((m) => ({ name: g.name, ...m }))),
              )}
            />
          </PageSection>
        </>
      ) : null}{" "}
      <PageSection id="yours" title="If you're waiting">
        <LinkRows
          className="max-w-3xl"
          rows={[
            { href: "/uscis-case-status", title: "Check your receipt number", note: "USCIS's status for any receipt, and an email when it changes." },
            { href: "/uscis-processing-times/i-485", title: "How long the I-485 takes", note: "Every kind, by the month it was filed." },
            { href: "/refugee-admissions", title: "Refugee admissions", note: "Who can still arrive, and this year's ceiling." },
            { href: "/uscis-processing-times/i-730", title: "How long the I-730 takes", note: "Bringing a refugee's or asylee's spouse or child." },
          ]}
        />
      </PageSection>{" "}
      <PageSection id="questions" title="Questions">
        <FaqList items={[...HUMANITARIAN_FAQS]} />
      </PageSection>{" "}
      {read ? <DataProvenance datasets={["uscis-monthly-forms"]} className="mt-10" /> : null}
    </div>
  );
}
