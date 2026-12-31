/**
 * Approved employment-based petitions awaiting a visa number.
 *
 * USCIS counts, each quarter, the approved I-140, I-360 and I-526 petitions
 * whose beneficiary cannot yet file for a green card because the visa
 * bulletin has not reached their priority date, by preference and country
 * of birth. It is the India wait as a number rather than an argument:
 * 356,360 approved EB-2 petitions for India-born beneficiaries in the June
 * 2026 count, against a category that issues a few thousand visas a year to
 * that country.
 *
 * The page prints the count, the split by country, the movement since the
 * previous count, and, from a second USCIS workbook, how many I-140s were
 * filed and approved for India each year. It does not print a "years to
 * wait": the honest arithmetic needs the annual limit per country, the
 * dependents USCIS excludes here, and the attrition nobody publishes, and a
 * number built on three guesses is not a measurement.
 */

import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { searchOn } from "@/lib/search/switch";
import { searchRows } from "@/lib/search/rowsHref";
import { withSocialCard } from "@/lib/socialCard";
import { openGraphBase } from "@/lib/openGraphBase";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { FaqList } from "@/components/tools/FaqList";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { FinePrint } from "@/components/data/FinePrint";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PageBasics } from "@/components/data/PageBasics";
import { QuarterlyEmpty, StackedBar } from "@/components/data/BarRows";
import { MoveRows, type MoveBarRow } from "@/components/data/MoveRows";
import { ColumnChart, axisNames } from "@/components/numbers/ColumnChart";
import { countryBar } from "@/components/data/countryBar";
import { formatMonth } from "@/lib/dolFormat";
import { AwaitingSince } from "@/components/uscis/AwaitingSince";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { softFail } from "@/lib/softRead";
import { TrendChip } from "@/components/data/FigureRow";
import { countVs } from "@/lib/uscisTrends";
import { periodOf } from "@/lib/search/periods";
import { getEbAwaitingVisa, getI140ClassCountry, getEbAwaitingHistory } from "@/lib/db/uscisQuarterly";
import {
  AWAITING_CATEGORY_LABELS,
  asOfQuarterLabel,
  awaitingMoves,
  classApprovals,
  countryOrder,
  monthLabel,
  pivotAwaiting,
  shareOf,
  yearsFor,
} from "@/lib/uscisQuarterlyShape";
import { SITE_URL } from "@/lib/constants/site";
import { formatInt } from "@/lib/format";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable, type PagedColumn } from "@/components/ui/paged-table";
import { ScrollBox } from "@/components/ui/scroll-box";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { formatShareOf } from "@convex/lib/format";
import { PagePicture } from "@/components/ui/page-picture";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { PhonePart } from "@/components/ui/phone-part";

const TITLE = "Approved I-140s Waiting for a Visa Number";
const DESCRIPTION =
  "How many approved I-140, I-360 and I-526 petitions are waiting for a visa number by preference and country of birth, from USCIS's quarterly count.";
const PATH = "/i140-awaiting-visa";
const SITE = SITE_URL;
/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["uscis-eb-awaiting-visa", "uscis-i140-class-country"] as const;

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/i140-awaiting-visa" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: PATH,
  },
}, "i140-awaiting-visa");

export const revalidate = 604800;

const FAQS = [
  {
    q: "What does ‘awaiting visa availability’ mean?",
    a: "The petition is approved, so USCIS agrees the person qualifies. But the visa bulletin's final action date for their category and country hasn't reached their priority date. Until it does, they can't file the I-485. If they filed early under a dates-for-filing chart, they can't be approved. This count is those people, primary beneficiaries only.",
  },
  {
    q: "Is this the same as the I-485 inventory?",
    a: "No. The two sit on either side of one line. This page counts approved petitions whose beneficiary is still waiting to file, while USCIS's monthly I-485 inventory counts applications already filed and pending. The queue position calculator on this site reads the inventory, and this page reads the stage before it.",
  },
  {
    q: "Why doesn't the page say how many years the wait is?",
    a: "Because the arithmetic needs figures nobody publishes: how many of these beneficiaries will still want the visa when their date comes, how many dependents each brings (USCIS leaves them out here, and the visa limit counts them), and how the annual limit will be split. A years figure built on three guesses would read as a measurement. The count is the measurement. The visa bulletin page on this site shows how the cutoffs have moved.",
  },
  {
    q: "Why is India so large and Mexico so small?",
    a: "Each country is limited to about seven percent of the employment-based visas in a year, whatever its demand. India's demand in EB-2 and EB-3 is many times that share, so approved petitions pile up. Mexico's demand is mostly in EB-3 other workers and EB-4, as its row shows.",
  },
  {
    q: "Where does the fiscal-year table come from?",
    a: "From a second USCIS workbook: I-140 petitions by the fiscal year they were received and their current status, all countries and the top five. A recent year is mostly still pending because USCIS hasn't decided it yet. Approvals didn't fall.",
  },
];

const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(AWAITING_CATEGORY_LABELS.map((c) => [c.code, c.label]));

function n(v: number | null | undefined): string {
  return v === null || v === undefined ? "n/a" : formatInt(v);
}

export default async function I140AwaitingVisaPage() {
  const [awaiting, classCountry, history] = await Promise.all([
    getEbAwaitingVisa(),
    getI140ClassCountry(),
    getEbAwaitingHistory().catch(softFail("i140-awaiting-visa/page.history", null)),
  ]);

  const faqSchema = getFAQPageSchema(FAQS);
  const datasetSchema = datasetSchemaFor(SITE, DATASETS, {
    name: "USCIS approved employment-based petitions awaiting visa availability",
    description:
      "Approved Form I-140, I-360 and I-526 petitions awaiting a visa number by employment preference category and country of birth, as counted by USCIS each quarter. It also holds I-140 receipts by fiscal year, class and country.",
    url: `${SITE}${PATH}`,
    ...(awaiting ? { dateModified: periodOf(`${awaiting.asOf}-01`, "month").end } : {}),
    variableMeasured: ["approved petitions awaiting visa availability", "preference category", "country of birth", "I-140 receipts by fiscal year"],
  });

  const table = awaiting ? pivotAwaiting(awaiting.cells) : null;
  const totalAll = table?.cells.TOTAL?.TOTAL ?? null;
  const india = table?.cells.India?.TOTAL ?? null;
  const china = table?.cells.China?.TOTAL ?? null;
  const indiaEb2Share = table ? shareOf(table, "India", "EB2") : null;
  const indiaEb2 = table?.cells.India?.EB2 ?? null;

  const prevCell = (country: string, category: string) =>
    awaiting?.previous?.cells.find((c) => c.country === country && c.category === category)?.count ?? null;
  const prevLabel = awaiting?.previous ? (formatMonth(awaiting.previous.asOf) ?? awaiting.previous.asOf) : "";
  const moved = (now: number | null, country: string, category: string) =>
    awaiting?.previous && now !== null ? countVs(now, prevCell(country, category), prevLabel, "fewer") : undefined;
  const totalTrend = moved(totalAll, "TOTAL", "TOTAL");
  // The three countries people ask about, each with its own change: the bar's legend says the rest.
  const countryLines = [
    { name: "India", value: india, country: "India", category: "TOTAL", note: indiaEb2 !== null && indiaEb2Share !== null ? `${n(indiaEb2)} of them in EB-2, ${Math.round(indiaEb2Share * 100)}% of that category` : "" },
    { name: "China", value: china, country: "China", category: "TOTAL", note: "" },
  ].flatMap((l) => (l.value === null ? [] : [{ ...l, value: l.value, trend: moved(l.value, l.country, l.category) }]));

  const moves = awaiting?.previous ? awaitingMoves(awaiting.cells, awaiting.previous.cells) : [];
  const totalMove = moves.find((m) => m.country === "TOTAL" && m.category === "TOTAL") ?? null;
  const cellMoves = moves.filter((m) => m.country !== "TOTAL" && m.category !== "TOTAL" && m.delta !== 0).slice(0, 10);
  const moveRows: MoveBarRow[] = cellMoves.map((m) => ({
    key: `${m.country}|${m.category}`,
    label: `${m.country}, ${CATEGORY_LABEL[m.category] ?? m.category}`,
    from: m.from,
    to: m.to,
  }));

  const countries = classCountry ? countryOrder(classCountry.countries) : [];
  const indiaYears = classCountry ? yearsFor(classCountry.cells, "India", "ALL") : [];
  const allYears = classCountry ? yearsFor(classCountry.cells, "All Countries", "ALL") : [];
  const latestFullFy = allYears.length ? Math.max(...allYears.map((y) => y.fy)) - 1 : null;

  const indiaNewest = [...indiaYears].reverse();
  const allOf = (fy: number) => allYears.find((a) => a.fy === fy);
  const indiaColumns: PagedColumn[] = [
    { label: "Received in", keys: indiaNewest.map((y) => y.fy), descending: true },
    { label: "Petitions", keys: indiaNewest.map((y) => y.total), descending: true },
    { label: "Of every country's", keys: indiaNewest.map((y) => { const all = allOf(y.fy); return all && all.total > 0 ? y.total / all.total : null; }), descending: true, fold: true },
    { label: "Approved", keys: indiaNewest.map((y) => y.approved), descending: true },
    { label: "Denied", keys: indiaNewest.map((y) => y.denied), descending: true, fold: true },
    { label: "Pending", keys: indiaNewest.map((y) => y.pending), descending: true, fold: true },
    { label: "Denied, of decided", keys: indiaNewest.map((y) => y.denialRate), descending: true, fold: true },
  ].map((c, i) => ({ ...c, className: `py-1.5 pr-3 font-bold ${i ? "text-right" : ""}` }));

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={datasetSchema} />
      <JsonLdScript schema={faqSchema} />

      <header>
        <PagePicture name="queue" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"Approved I-140s awaiting a visa number"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"USCIS's count of approved I-140, I-360 and I-526 petitions whose beneficiary can't file for a green " +
              "card yet"}
          </KeepWhole>
          {awaiting ? `, as of ${monthLabel(awaiting.asOf)}` : ""}.
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          The page splits it by category and country of birth, and shows how it moved since USCIS&apos;s last count.
        </p>
      </header>

      {!awaiting || !table ? (
        <QuarterlyEmpty file="eb_i140_i360_i526_performancedata" />
      ) : (
        <>
          {totalAll !== null ? (
            <section aria-label="Everybody waiting, by country of birth" className="object mt-8 max-w-5xl p-5 sm:p-8" data-answer="">
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-2">
                <span className="font-heading text-5xl font-bold tabular-nums sm:text-6xl">{n(totalAll)}</span>{" "}
                {totalTrend ? <TrendChip trend={totalTrend} /> : null}
              </p>{" "}
              <p className="mt-1 text-lg">approved petitions waiting for a visa number</p>{" "}
              <StackedBar {...countryBar((c) => table.cells[c]?.TOTAL ?? 0)} total={totalAll} label="Everybody waiting, by country of birth" className="mt-5 [&>div>div]:h-10" />{" "}
              <dl className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 [&>*]:min-w-0">
                {countryLines.map((l) => (
                  <div key={l.name} className="border-t-2 border-border pt-3">
                    <dt className="text-base">{`Born in ${l.name}`}</dt>{" "}
                    <dd>
                      <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="font-heading text-2xl font-bold tabular-nums">{n(l.value)}</span>{" "}
                        {l.trend ? <TrendChip trend={l.trend} /> : null}
                      </span>{" "}
                      {l.note ? <span className="mt-1 block text-base text-soft">{l.note}</span> : null}
                    </dd>{" "}
                  </div>
                ))}
              </dl>
            </section>
          ) : null}{" "}
          <StageClosingBox stage="visa" source="i140-awaiting-visa" className="mt-8 max-w-5xl" />{" "}

          <section id="by-country" className="mt-12 scroll-mt-24">
            <FigurePlate
              title="Who's waiting, by category"
              subject={`Approved petitions awaiting a visa number, as of ${monthLabel(awaiting.asOf)}`}
              caption={
                <>
                  Each bar is one preference category, split by the beneficiary&apos;s
                  country of birth. Every country is capped at about seven percent of
                  the year&apos;s visas, so a category where one country holds most of
                  the bar is a category where that country waits.
                </>
              }
              source={<><UscisQuarterlySource asOf={awaiting.asOf} />, primary beneficiaries only, dependents excluded.</>}
            >
              <div className="space-y-6">
                {table.categories.filter((c) => c !== "TOTAL").map((cat) => {
                  const total = table.cells.TOTAL?.[cat] ?? 0;
                  return (
                    <div key={cat}>
                      <div className="flex items-baseline justify-between gap-4">
                        <p className="text-base font-semibold">{CATEGORY_LABEL[cat] ?? cat}</p>{" "}
                        <p className="font-mono text-base font-bold tabular-nums">{total.toLocaleString("en-US")}</p>
                      </div>
                      {total > 0 ? (
                        <StackedBar {...countryBar((c) => table.cells[c]?.[cat] ?? 0)} total={total} label={`${CATEGORY_LABEL[cat] ?? cat} by country of birth`} className="mt-1.5" />
                      ) : (
                        <p className="mt-1 text-sm text-muted-foreground">Nobody waiting: the category is current for every country.</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </FigurePlate>
          </section>

          {awaiting.previous ? (
            <PhonePart
              shutOn="both"
              title="What moved since the last count"
              line={totalMove ? `The whole count went from ${n(totalMove.from)} to ${n(totalMove.to)}.` : "Which categories and countries rose or fell."}
              className="mt-10"
            >
              <div className="[&>section]:mt-4 [&>section>figure>div:first-of-type]:sr-only">
              <section id="movement" className="mt-12 scroll-mt-24">
                <FigurePlate
                  title="What moved since the last count"
                  subject={`${monthLabel(awaiting.previous.asOf)} to ${monthLabel(awaiting.asOf)}`}
                  caption={
                    <>
                      {totalMove ? (
                        <span className="max-sm:hidden">
                          The whole count went from {n(totalMove.from)} to {n(totalMove.to)}, a change of{" "}
                          <b className="font-bold text-foreground">{totalMove.delta > 0 ? "+" : ""}{totalMove.delta.toLocaleString("en-US")}</b>.{" "}
                        </span>
                      ) : null}
                      A cell falls when the visa bulletin advances past those beneficiaries
                      and they file, or when petitions are withdrawn or revoked. It rises
                      as new approvals join the wait. Bars to the right of the line rose, bars to the left fell.
                    </>
                  }
                  source={<>USCIS, two consecutive quarterly counts.</>}
                >
                  {moveRows.length > 0 ? <MoveRows label="What moved since the last count" rows={moveRows} /> : (
                    <p className="text-base text-muted-foreground">No cell moved between the two counts.</p>
                  )}
                </FigurePlate>
              </section>
              </div>
            </PhonePart>
          ) : null}

          {history && history.asOfs.length > 2 ? (
            <PhonePart row shutOn="both" title="Against an older count" line="Pick any earlier count and see what changed.">
            <section id="since" className="mt-4 scroll-mt-24">
              <h2 className="sr-only">Against an older count</h2>{" "}
              <SearchParamsBoundary>
                <AwaitingSince history={history} labels={CATEGORY_LABEL} />
              </SearchParamsBoundary>
            </section>
            </PhonePart>
          ) : null}{" "}

          <PhonePart row shutOn="both" title="The whole table" line="Every category by country of birth, as USCIS printed it.">
          <section id="every-cell" className="mt-4 scroll-mt-24">
            <h2 className="sr-only">The whole table</h2>{" "}
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
              Every category by country of birth, as USCIS printed it. The bottom row and the last
              column are its own totals.
            </p>{" "}
            <ScrollBox cue label="Approved petitions awaiting a visa, by country" className="mt-4 border-t-2 border-[var(--object-border)] bg-card">
              <table className="pin-first min-w-[880px] w-full text-sm">
                <thead>
                  <tr className="border-b-2 border-border text-left">
                    <th className="px-4 py-2 font-bold">Country of birth{" "}</th>
                    {table.categories.map((cat) => (
                      <th key={cat} className="px-2 py-2 text-right font-bold">{CATEGORY_LABEL[cat] ?? cat}{" "}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.countries.map((c) => (
                    <tr key={c} className={c === "TOTAL" ? "border-t-2 border-border font-bold" : "border-b border-border/50"}>
                      <td className="px-4 py-1.5 font-semibold">{c === "TOTAL" ? "All countries" : c}{" "}</td>
                      {table.categories.map((cat) => (
                        <td key={cat} className="px-2 py-1.5 text-right font-mono tabular-nums">{n(table.cells[c]?.[cat])}{" "}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollBox>{" "}
            <FinePrint summary="What USCIS says about this count" className="mt-4">
              <p>
                Priority dates are judged against the final action dates chart of the
                visa bulletin for the month named. A petitioner can file more than one
                petition, so one person can appear twice. People who&apos;ve since become
                permanent residents or citizens are excluded. Dependents
                aren&apos;t counted here, but the annual visa limit counts them, so these
                petitions will use more visas than the count shows.
              </p>
            </FinePrint>
          </section>
          </PhonePart>
        </>
      )}

      {classCountry && indiaYears.length > 0 ? (
        <PhonePart row shutOn="both" title="I-140 petitions by the year filed" line={`India against all countries, FY${indiaYears[0]!.fy} to FY${indiaYears[indiaYears.length - 1]!.fy}.`}>
          <div className="[&>section]:mt-4 [&>section>figure>div:first-of-type]:sr-only">
          <section id="by-year" className="mt-12 scroll-mt-24">
            <FigurePlate
              title="I-140 petitions by the year filed"
              subject={`India against all countries, FY${indiaYears[0]!.fy} to FY${indiaYears[indiaYears.length - 1]!.fy}, as of ${asOfQuarterLabel(classCountry.asOf)}`}
              caption={
                <>
                  <KeepWhole>
                    {"How many I-140s for people born in India USCIS received each fiscal year, and where they stand now. A " +
                      "recent year is mostly pending because it hasn't been decided yet. Approvals didn't fall."}
                  </KeepWhole>
                </>
              }
              source={<><UscisQuarterlySource asOf={classCountry.asOf} />, by fiscal year received. The newest year is partial.</>}
            >
              <ColumnChart
                label="I-140 petitions for India by the fiscal year USCIS received them"
                unit="petitions"
                height="h-48"
                names={axisNames(indiaYears.length, [indiaYears.length - 1, 0, Math.floor(indiaYears.length / 2)].map((at) => ({ at, label: `FY${indiaYears[at]!.fy}` })))}
                columns={indiaYears.map((y) => {
                  const all = allYears.find((a) => a.fy === y.fy);
                  const of = all && all.total > 0 ? `, ${formatShareOf(y.total, all.total)} of every country's` : "";
                  return {
                    key: String(y.fy),
                    label: `FY${y.fy}`,
                    value: y.total,
                    href: searchOn() ? searchRows("uscis-i140-class-country", { country: "India", preference: "ALL", fy: String(y.fy) }) : undefined,
                    tip: `FY${y.fy}\n${n(y.total)} received${of}\n${n(y.approved)} approved, ${n(y.denied)} denied, ${n(y.pending)} pending`,
                    parts: [
                      { value: y.approved, fill: "bg-chart-green", label: "Approved" },
                      { value: y.denied, fill: "bg-chart-red", label: "Denied" },
                      { value: y.pending, fill: "bg-chart-yellow", label: "Pending" },
                    ],
                  };
                })}
              />{" "}
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="Key">
                {[["Approved", "bg-chart-green"], ["Denied", "bg-chart-red"], ["Pending", "bg-chart-yellow"]].map(([name, fill]) => (
                  <Fragment key={name}>
                    {" "}
                    <li className="flex items-center gap-1.5">
                      <span aria-hidden="true" className={`size-3 border border-input ${fill}`} /> {name}
                    </li>
                  </Fragment>
                ))}
              </ul>{" "}
              <FinePrint summary="Every year in figures" className="mt-3">
                <PagedTable
                  label="I-140 petitions for India by fiscal year"
                  tableClassName="w-full text-sm sm:min-w-[560px]"
                  headClassName="border-b border-border text-left"
                  bodyClassName="tabular-nums"
                  noun="fiscal years"
                  columns={indiaColumns}
                  rows={indiaNewest.map((y) => {
                        const all = allYears.find((a) => a.fy === y.fy);
                        return (
                          <tr key={y.fy} className="border-b border-border/50 max-sm:[&>td]:align-top">
                            <th scope="row" className="py-1.5 pr-3 text-left font-normal max-sm:align-top min-[360px]:max-sm:w-3/5">
                              FY{y.fy}{" "}
                              <FoldedFigures across
                                wrap
                                items={[
                                  { key: "share", label: "Of every country's", value: all && all.total > 0 ? formatShareOf(y.total, all.total) : null },
                                  { key: "denied", label: "Denied", value: n(y.denied) },
                                  { key: "pending", label: "Pending", value: n(y.pending) },
                                  { key: "rate", label: "Denied, of decided", value: y.denialRate !== null ? formatShareOf(y.denied, y.approved + y.denied) : null },
                                ]}
                              />
                            </th>
                            <td className="py-1.5 pr-3 text-right">{n(y.total)}{" "}</td>
                            <td className="py-1.5 pr-3 text-right max-sm:hidden">{all && all.total > 0 ? formatShareOf(y.total, all.total) : ""}{" "}</td>
                            <td className="py-1.5 pr-3 text-right">{n(y.approved)}{" "}</td>
                            <td className="py-1.5 pr-3 text-right max-sm:hidden">{n(y.denied)}{" "}</td>
                            <td className="py-1.5 pr-3 text-right max-sm:hidden">{n(y.pending)}{" "}</td>
                            <td className="py-1.5 pr-3 text-right max-sm:hidden">{y.denialRate !== null ? formatShareOf(y.denied, y.approved + y.denied) : ""}{" "}</td>
                          </tr>
                        );
                      })}
                />
              </FinePrint>{" "}
              {latestFullFy !== null ? (
                <div className="mt-6 border-t border-border/60 pt-4">
                  <p className="text-sm font-bold text-muted-foreground">
                    Approvals by class, FY{latestFullFy}, petitions received that year
                  </p>{" "}
                  <ScrollBox cue label="Approvals by class" className="mt-2">
                    <table className="pin-first min-w-[560px] w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-left">
                          <th className="py-1.5 pr-4 font-bold max-sm:w-36">Class{" "}</th>
                          {countries.map((c) => (
                            <th key={c} className="py-1.5 pr-3 text-right font-bold">{c === "All Countries" ? "All" : c}{" "}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {classApprovals(classCountry.cells, "All Countries", latestFullFy).map((cls) => (
                          <tr key={cls.code} className="border-b border-border/50">
                            <td className="py-1.5 pr-4">{keepWhole(cls.label)} <span className="font-mono text-muted-foreground">({cls.code})</span>{" "}</td>
                            {countries.map((c) => {
                              const v = classApprovals(classCountry.cells, c, latestFullFy).find((x) => x.code === cls.code)?.approved;
                              return (
                                <td key={c} className="py-1.5 pr-3 text-right font-mono tabular-nums">{v === undefined ? "n/a" : v.toLocaleString("en-US")}{" "}</td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ScrollBox>
                </div>
              ) : null}
            </FigurePlate>
          </section>
          </div>
        </PhonePart>
      ) : null}

      <section className="mt-12">
        <h2 className={SECTION_TITLE}>FAQs</h2>
        <FaqList items={FAQS} />
      </section>

      <section className="mt-12 border-2 shadow-hard p-6 sm:p-8 bg-card border-border">
        <h2 className={SECTION_TITLE}>Read next</h2>{" "}
        <ul className="mt-4 space-y-2">
          <li>
            <IntentLink href="/guides/approved-i140-no-visa-number-eb2-india" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"Approved I-140, no visa number: what the India wait actually is"}</KeepWhole>
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/visa-bulletin" className="link inline-flex min-h-11 items-center">
              What the next visa bulletin could do, from every bulletin since 2014
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/tools/i485-queue-position#i485-ahead" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"The I-485 inventory ahead of a priority date"}</KeepWhole>
            </IntentLink>
          </li>
        </ul>
      </section>

      <StepBothSources here="/i140-awaiting-visa" groups={["i140"]} foldOnPhone foldOnWide />{" "}
      <PageBasics title="More questions"
        page="i140-awaiting-visa"
        figures={{
          indiaEb2: indiaEb2 !== null ? indiaEb2.toLocaleString("en-US") : undefined,
          indiaEb2Share: indiaEb2Share !== null ? `${Math.round(indiaEb2Share * 100)}%` : undefined,
          asOf: awaiting ? monthLabel(awaiting.asOf) : undefined,
        }}
      />{" "}
      <DataProvenance datasets={DATASETS} />
    </div>
  );
}
