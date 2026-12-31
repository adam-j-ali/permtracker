/**
 * USCIS processing times, the MEDIAN, by form.
 *
 * USCIS publishes two different processing-time numbers and nearly every
 * page on the internet quotes the wrong one for the question being asked.
 * The processing-times page (egov.uscis.gov) prints one figure per form and
 * subtype measured over the slow tail of recently completed cases; the
 * quarterly performance workbook prints, for every form USCIS adjudicates,
 * the MEDIAN months it took to decide the cases finished that quarter, beside
 * receipts, completions and the pending count. The first answers "how long
 * before I should ask", the second "how long did it take the typical case".
 *
 * This page prints the quarterly median for every form, the two figures side
 * by side for the I-140, and the only history USCIS publishes for medians (a
 * FY2016 to FY2024 factsheet). Nothing here is modelled: every number is
 * USCIS's, with USCIS's own dates.
 */

import { NextTool } from "@/components/tools/NextTool";
import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { MoreText } from "@/components/data/MoreText";
import { PhonePart } from "@/components/ui/phone-part";
import { PhoneFold } from "@/components/ui/phone-fold";
import { SectionFold } from "@/components/ui/section-fold";
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import { searchOn } from "@/lib/search/switch";
import { searchRows } from "@/lib/search/rowsHref";
import { withSocialCard } from "@/lib/socialCard";
import { openGraphBase } from "@/lib/openGraphBase";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FaqList } from "@/components/tools/FaqList";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { FinePrint } from "@/components/data/FinePrint";
import { DataProvenance } from "@/components/data/DataProvenance";
import { MedianHistory } from "@/components/uscis/MedianHistory";
import { NetBacklog } from "@/components/uscis/NetBacklog";
import { getNetBacklog } from "@/lib/db/uscisQuarterly";
import { packBacklog } from "@/lib/uscisLoads";
import { softFail } from "@/lib/softRead";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { formatInt } from "@/lib/format";
import { longDate } from "@convex/lib/months";
import { shareTimelineHref } from "@convex/lib/timelineShareRoads";
import { PageBasics } from "@/components/data/PageBasics";
import { BarRows, QuarterlyEmpty, type BarRow } from "@/components/data/BarRows";
import { BarRowsSearch } from "@/components/data/BarRowsSearch";
import { Card } from "@/components/uscis/OfficeQuestions";
import { ChartLineUpIcon, ClockCountdownIcon, ScalesIcon, StackIcon } from "@phosphor-icons/react/ssr";
import {
  getHistoricalMedians,
  getUscisFormHistory,
  getUscisFormQuarter,
  type UscisFormRow,
} from "@/lib/db/uscisQuarterly";
import { monthsLabel, monthsPhrase, pickFormRow, quarterLabel } from "@/lib/uscisQuarterlyShape";
import { PROCESSING_TIMES_SOURCE_URL } from "@/lib/processing-times/i140ProcessingTimes";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { i140Figures, i140Series, isCurrent } from "@/lib/uscisPosted";
import { easternDay } from "@/lib/time";
import { CenterPostedTimes } from "@/components/uscis/CenterPostedTimes";
import { FormIndex, type FormIndexFigure } from "@/components/uscis/FormIndex";
import { postedAtCenters, postedAtOffices, postedSpan } from "@/lib/postedOffices";
import { PostedHistory } from "@/components/uscis/PostedHistory";
import { formatAsOf } from "@/lib/dolFormat";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { FoldedFigures } from "@/components/ui/phone-table";
import { PagedTable } from "@/components/ui/paged-table";
import { FORM_PAGES, type FormPage } from "@/lib/uscisForms";
import { KEY_FORMS, leadRow } from "@/lib/uscisKeyForms";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { ROW_LINK } from "@/components/entities/caseRows";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { FoldCaret } from "@/components/data/Fold";

const TITLE = "USCIS Processing Times by Form (Median)";
const DESCRIPTION =
  "The typical months USCIS took to decide every form last quarter, from its own quarterly data, with receipts, completions, pending and history to 2016.";
const PATH = "/uscis-processing-times";
const SITE = SITE_URL;
/** The page's datasets, for its source line and its Dataset node alike. */
const DATASETS = ["uscis-form-quarters"] as const;

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/uscis-processing-times" },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: PATH,
  },
}, "uscis-processing-times");

// Quarterly data on a weekly window: the file changes four times a year and
// the monthly ingest picks a new quarter up within a day of loading it.
export const revalidate = 604800;

/**
 * The two DACA lines, under the name people search for, and why their pending counts read high. USCIS accepts
 * first-time DACA requests but doesn't process them ("USCIS will continue to accept initial requests but will not
 * process initial DACA requests at this time", its DACA page, Last Reviewed/Updated 01/24/2025, read Oct 24 2026),
 * and a request is rejected unless filed with its work permit (I-765), so both counts carry them. USCIS's workbook
 * doesn't split first-time from renewal, so no share is given.
 */
const USCIS_DACA_PAGE = "https://www.uscis.gov/DACA";
const DACA_LINES: ReadonlyArray<{ form: string; contains?: string; suffix: string; id: string; firstTime: boolean }> = [
  { form: "I-821D", suffix: " (DACA)", id: "daca", firstTime: true },
  { form: "I-765", contains: "(DACA)", suffix: "", id: "daca-work-permit", firstTime: false },
];

function dacaLine(r: UscisFormRow) {
  return DACA_LINES.find((d) => r.form === d.form && (d.contains ? r.title.includes(d.contains) : true)) ?? null;
}

const atQuarter = <T extends { fy: number; quarter: number }>(history: readonly T[], key: string): T | undefined =>
  history.find((p) => `${p.fy}-${p.quarter}` === key);

const pick = (forms: readonly UscisFormRow[], spec: { form: string; contains?: string; equals?: string }): UscisFormRow | null =>
  pickFormRow(forms, spec);

const FAQS = [
  {
    q: "Are USCIS processing times accurate?",
    a: "They describe cases USCIS has already closed: the time within which it finished 8 in 10 of them over six months. That looks back, so it isn't a promise to someone filing now. Our N-400 and I-140 approval pages set the time posted when people filed beside how many of them have a decision now.",
  },
  {
    q: "Is this the same number as the USCIS processing-times page?",
    a: "No. For each form and office, USCIS's processing-times page posts the time within which it finished 8 in 10 cases. The quarterly figures here are typical times: the months it took to decide half of the cases finished in a quarter. Both are USCIS's own, and they can be far apart.",
  },
  {
    q: "Which number should I plan around?",
    a: "The typical time for a usual wait, and the posted time for a long one. A case that has passed the typical time isn't late. You can ask USCIS about it only after its case inquiry date, which uses the time to finish 93% of similar cases, so it's later than the posted time.",
  },
  {
    q: "Why do some forms show n/a?",
    a: "Because USCIS printed N/A. Its note says a processing time may be unavailable because the form is pending a calculation or because one can't be computed. Where USCIS printed no number, this site prints none either.",
  },
  {
    q: "Why are there several I-485 and I-765 rows?",
    a: "USCIS reports each basis separately: six I-485 lines (family, employment, asylum, refugee, Cuban, other) and four I-765 lines (asylum, adjustment of status, DACA, all other). They finish at very different speeds, so one I-485 number would hide a threefold spread. USCIS's own note says the lines sum to the form's total.",
  },
  {
    q: "How often does this update?",
    a: "USCIS posts a quarter's file roughly three months after the quarter ends. This site reads its data page on the 15th of every month and loads any quarter it doesn't already hold. The date on every figure is the quarter it describes. It isn't the day the file was read.",
  },
];

/** The forms most people wait on, the ones the page leads with. */
const EVERYDAY_FORMS = ["I-140", "I-485", "I-765", "I-131", "I-130", "N-400", "I-90", "I-751"];

const FACTSHEET_SERIES: ReadonlyArray<{ form: string; basisContains: string; label: string }> = [
  { form: "I-485", basisContains: "Employment", label: "I-485, employment-based" },
  { form: "I-485", basisContains: "Family", label: "I-485, family-based" },
  { form: "I-765", basisContains: "pending I-485", label: "I-765, pending I-485" },
  { form: "I-131", basisContains: "Advance Parole", label: "I-131 advance parole" },
  { form: "N-400", basisContains: "Naturalization", label: "N-400" },
];

export default async function UscisProcessingTimesPage() {
  const [quarter, historical, i140History, i485History, posted, backlogRows] = await Promise.all([
    getUscisFormQuarter(),
    getHistoricalMedians(),
    getUscisFormHistory("I-140"),
    getUscisFormHistory("I-485"),
    getUscisPosted(),
    getNetBacklog().catch(softFail("uscis-processing-times/page.getNetBacklog", [])),
  ]);
  const backlog = packBacklog(backlogRows);
  const owed = backlog.quarters.at(-1);

  const faqSchema = getFAQPageSchema(FAQS);
  // USCIS's own table, transcribed: its creator is USCIS and its licence usa.gov's (datasetSchemaFor).
  const datasetSchema = datasetSchemaFor(SITE, DATASETS, {
    name: "USCIS quarterly form performance data: typical processing times",
    description:
      "Receipts, approvals, denials, completions, pending counts and typical months to a decision for every USCIS form, per fiscal quarter, from USCIS's quarterly performance workbooks.",
    url: `${SITE}${PATH}`,
    ...(quarter ? { dateModified: quarter.quarterEnd, temporalCoverage: `${quarter.quarterStart}/${quarter.quarterEnd}` } : {}),
    variableMeasured: ["forms received", "approved", "denied", "total completions", "pending", "typical processing months"],
  });

  const forms = quarter?.forms ?? [];
  const keyRows = KEY_FORMS.map((spec) => ({ spec, row: pick(forms, spec) })).filter((k) => k.row !== null) as Array<{ spec: (typeof KEY_FORMS)[number]; row: UscisFormRow }>;
  const i140 = pick(forms, { form: "I-140" });
  const i485eb = pick(forms, { form: "I-485", contains: "(Employment)" });

  // Slowest first; a line USCIS printed no median for goes last.
  const barRows: BarRow[] = [...keyRows].sort((a, b) => (b.row.medianMonths ?? -1) - (a.row.medianMonths ?? -1)).map(({ spec, row }) => ({
    key: `${row.form}|${row.title}`,
    href: searchOn() && quarter ? searchRows("uscis-form-quarters", { form: row.form, line: row.title, fy: String(quarter.fy), quarter: String(quarter.quarter) }) : undefined,
    label: spec.label,
    sub: row.pending !== null ? `${row.pending.toLocaleString("en-US")} pending, ${(row.completed ?? 0).toLocaleString("en-US")} decided in the quarter` : undefined,
    value: row.medianMonths,
    text: `${monthsLabel(row.medianMonths)} mo`,
    tone: row.form === "I-140" || row.title.includes("(Employment)") ? "primary" : "ink",
  }));

  // The processing-times page's figures for the I-140, beside the one median: USCIS's newest posting when it's
  // current, else the figures last read by hand, each with its own date.
  const egov = i140Figures(posted, easternDay());
  const egovSubtypes = egov.subtypes;
  const postedSeries = i140Series(posted);

  // Each form's one figure: its lead line's median, else the time USCIS posts for it, else how many are waiting.
  const fresh = posted && isCurrent(posted, easternDay()) ? posted : null;
  const figureOf = (page: FormPage): FormIndexFigure | null => {
    const row = leadRow(forms, page);
    if (row?.medianMonths != null) return { text: monthsPhrase(row.medianMonths), says: "half take less" };
    const span = postedSpan(postedAtOffices(fresh, [page.form, ...(page.alsoPosted ?? [])]).filter((r) => r.form === page.form));
    if (span) return { text: span.text, says: "8 in 10 take less" };
    return row?.pending != null ? { text: row.pending.toLocaleString("en-US"), says: "waiting" } : null;
  };

  const categories = [...new Set(forms.map((r) => r.category))].filter(Boolean);
  const factsheetSeries = historical
    ? FACTSHEET_SERIES.map((s) => {
        const row = historical.rows.find((r) => r.form === s.form && r.basis.includes(s.basisContains));
        return row ? { label: s.label, months: row.months } : null;
      }).filter((s): s is { label: string; months: number[] } => s !== null)
    : [];
  const i485ebHistory = i485History.filter((p) => p.title.includes("(Employment)"));
  const quarterKeys = [...new Set([...i140History, ...i485ebHistory].map((p) => `${p.fy}-${p.quarter}`))].sort();
  // The forms most people wait on, each one bar on one scale: its lead line's median, the fastest first.
  const everyday: BarRow[] = EVERYDAY_FORMS.flatMap((form) => {
    const page = FORM_PAGES.find((f) => f.form === form);
    const figure = page ? figureOf(page) : null;
    if (!page || !figure) return [];
    const months = leadRow(forms, page)?.medianMonths ?? null;
    return [{
      key: form,
      href: `/uscis-processing-times/${page.slug}`,
      label: <KeepWhole>{`${form} ${page.name}`}</KeepWhole>,
      value: months,
      nullText: `${figure.text}, ${figure.says}`,
      text: months === null ? figure.text : monthsPhrase(months),
    }];
  }).sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity));
  const halves = everyday.flatMap((r) => (r.value === null ? [] : [r.value]));
  // Every line USCIS reports, found by its number or its name.
  const allLines: BarRow[] = forms.map((r) => ({
    key: `${r.form}|${r.title}`,
    label: <KeepWhole>{`${r.form} ${r.title}`}</KeepWhole>,
    sub: r.pending !== null ? `${r.pending.toLocaleString("en-US")} waiting` : undefined,
    value: r.medianMonths,
    nullText: "No time printed",
    text: r.medianMonths === null ? "" : monthsPhrase(r.medianMonths),
  }));
  // What the closed parts say under their titles: the figure people open them for.
  const greenLine = [
    i140?.medianMonths != null ? `I-140 ${monthsPhrase(i140.medianMonths)}` : null,
    i485eb?.medianMonths != null ? `employment-based I-485 ${monthsPhrase(i485eb.medianMonths)}` : null,
  ].filter(Boolean).join(", ") || undefined;
  const niw = postedSeries.find((s) => s.code === "NIW") ?? postedSeries[0];
  const niwNow = niw?.points.at(-1)?.[1];
  const postedLine = niw && niwNow !== undefined ? `${niw.name}: ${niwNow} months now, ${niw.points[0]![1]} on ${formatAsOf(niw.points[0]![0])}.` : undefined;
  const historyLead = factsheetSeries[0];
  const historyLine =
    historyLead && quarter && i485eb?.medianMonths != null
      ? `${historyLead.label}: ${historyLead.months[0]} months in FY2016, ${monthsLabel(i485eb.medianMonths)} in ${quarterLabel(quarter.fy, quarter.quarter)}.`
      : undefined;

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={datasetSchema} />
      <JsonLdScript schema={faqSchema} />

      <header>
        <h1 className={PAGE_TITLE}>
          USCIS processing times, the median, by form
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          How long USCIS took to decide a typical case of each form
          {quarter ? ` in ${quarterLabel(quarter.fy, quarter.quarter)}` : " last quarter"}, from its own figures.
        </p>
      </header>

      {!quarter ? (
        <QuarterlyEmpty file="quarterly_all_forms" />
      ) : (
        <>
          <section id="pick-a-form" aria-labelledby="half-h" className="mt-6 scroll-mt-24" data-answer="">
            <div className="object p-4 sm:p-6">
              <p id="half-h" className="text-base font-semibold text-soft">Half were done within</p>{" "}
              {halves.length > 0 ? (
                <p className="mt-1 font-heading text-4xl font-bold leading-none sm:text-6xl">
                  {`${monthsLabel(Math.min(...halves))} to ${monthsPhrase(Math.max(...halves))}`}
                </p>
              ) : null}{" "}
              <p className="mt-2 max-w-2xl text-lg leading-snug">It depends on the form. Open yours.</p>{" "}
              <div className="mt-4">
                <BarRows label="How long half of each form's cases took, fastest first" rows={everyday} />
              </div>
            </div>{" "}
            <NextTool href="/uscis-case-status">Waiting on one? Email me when my case changes</NextTool>{" "}
            <MoreText gist="How it's counted" className="mt-2">
              <p className="text-sm leading-relaxed text-muted-foreground">
                <KeepWhole>
                  {`USCIS's median for the cases it decided in ${quarterLabel(quarter.fy, quarter.quarter)}: half took less, half took more. Where it prints no median, the longer time it posts${fresh ? `, ${formatAsOf(fresh.published)}` : ""}, which 8 in 10 beat. The I-918's median is to a first review, not a decision.`}
                </KeepWhole>
              </p>
            </MoreText>
          </section>{" "}
          <section aria-labelledby="asks-h" className="mt-12">
            <h2 id="asks-h" className={SECTION_TITLE}>
              What people ask next
            </h2>{" "}
            <ul className="mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2 lg:grid-cols-4">
              {i140?.medianMonths != null && egovSubtypes.length > 0 ? (
                <Card tint="bg-soft-info" icon={<ScalesIcon weight="duotone" />} q="Why does USCIS show a longer time?" figure={monthsPhrase(Math.max(...egovSubtypes.map((s) => s.months80)))} href="#median-or-80" more="The two times side by side">
                  <p><KeepWhole>{"Its page posts the time 8 in 10 were done within. The longest for an I-140 is this one."}</KeepWhole></p>
                </Card>
              ) : null}{" "}
              {historyLead && i485eb?.medianMonths != null ? (
                <Card tint="bg-soft-good" icon={<ChartLineUpIcon weight="duotone" />} q="Have the times moved?" figure={monthsPhrase(i485eb.medianMonths)} href="#history" more="Since 2016">
                  <p><KeepWhole>{`The employment-based I-485, against ${monthsPhrase(historyLead.months[0]!)} in 2016.`}</KeepWhole></p>
                </Card>
              ) : null}{" "}
              {owed && owed.total !== null ? (
                <Card tint="bg-soft-purple" icon={<StackIcon weight="duotone" />} q="How big is the backlog?" figure={formatInt(owed.total)} href="#backlog" more="Form by form">
                  <p>{`Cases past USCIS\u2019s own target time on ${longDate(owed.end)}.`}</p>
                </Card>
              ) : null}{" "}
              <Card tint="bg-soft-wait" icon={<ClockCountdownIcon weight="duotone" />} q="It's taking too long. What can I do?" href="/tools/uscis-case-inquiry" more="Check if you can ask USCIS yet">
                <p>Past the time USCIS posts, you can ask it about your case.</p>
              </Card>
            </ul>
          </section>{" "}
          <section id="every-form" className="mt-12 scroll-mt-24">
            <h2 className={SECTION_TITLE}>Every form USCIS reports</h2>{" "}
            <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
              {`${forms.length} form lines, ${quarter.total?.pending != null ? `${formatInt(quarter.total.pending)} waiting in all` : "each with its wait"}.`}
            </p>{" "}
            <div className="mt-4">
              <BarRowsSearch rows={allLines} label="Find a form" placeholder="I-485 or work permit" noun="lines" listLabel="Matching forms, with the time half were done within">
              <div className="mt-4 space-y-3">
                {categories.map((cat) => {
                  const rowsIn = forms.filter((r) => r.category === cat);
                  return (
                    <Fragment key={cat}>{" "}
                    <details className="group/fold group bg-sage">
                      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 font-heading text-lg font-bold [&::-webkit-details-marker]:hidden">
                        <span>{cat}</span>{" "}
                        <span className="font-mono text-sm font-bold text-muted-foreground">{rowsIn.length} lines</span>
                        {" "}
                        <FoldCaret />
                      </summary>{" "}
                      <PagedTable
                        unpaged
                        label="Every form USCIS reports"
                        boxClassName="@container border-t border-border"
                        tableClassName="w-full text-sm max-[359px]:[&_td]:px-1.5 max-[359px]:[&_th]:px-1.5 sm:min-w-[760px]"
                        headClassName="border-b border-border text-left"
                        noun="lines"
                        columns={[
                          { label: "Form", className: "px-4 py-2 font-bold", keys: rowsIn.map((r) => r.form) },
                          { label: "Median", className: "px-2 py-2 text-right font-bold", keys: rowsIn.map((r) => r.medianMonths), descending: true },
                          { label: "Title", className: "px-2 py-2 font-bold", keys: rowsIn.map((r) => r.title), fold: true },
                          { label: "Received", className: "px-2 py-2 text-right font-bold", keys: rowsIn.map((r) => r.received), descending: true, fold: true },
                          { label: "Decided", className: "px-2 py-2 text-right font-bold", keys: rowsIn.map((r) => r.completed), descending: true, fold: true },
                          { label: "Pending", className: "px-4 py-2 text-right font-bold", keys: rowsIn.map((r) => r.pending), descending: true },
                        ]}
                        rows={rowsIn.map((r) => {
                              const daca = dacaLine(r);
                              return (
                                <Fragment key={`${r.form}|${r.title}`}>
                                  <tr id={daca?.id} className={daca ? "scroll-mt-24" : "border-b border-border/50"}>
                                    <td className="px-4 py-1.5 font-mono font-bold max-sm:align-top min-[360px]:max-sm:w-1/2">
                                      {/* A form with no page of its own opens its quarters in the search. */}
                                      {searchOn() && !FORM_PAGES.some((f) => f.form === r.form) ? (
                                        <IntentLink href={searchRows("uscis-form-quarters", { form: r.form })} className={cn(ROW_LINK, "whitespace-nowrap")}>
                                          {r.form}
                                        </IntentLink>
                                      ) : (
                                        r.form
                                      )}{" "}
                                      <FoldedFigures
                                        wrap
                                        className="font-sans"
                                        items={[
                                          { key: "title", label: "Title", value: <>{r.title}{daca?.suffix}</> },
                                          { key: "received", label: "Received", value: r.received === null ? "n/a" : r.received.toLocaleString("en-US") },
                                          { key: "decided", label: "Decided", value: r.completed === null ? "n/a" : r.completed.toLocaleString("en-US") },
                                        ]}
                                      />
                                    </td>
                                    <td className="px-2 py-1.5 text-right font-mono font-bold tabular-nums max-sm:align-top">{monthsLabel(r.medianMonths)}{" "}</td>
                                    <td className="px-2 py-1.5 max-sm:hidden">{keepWhole(r.title)}{daca?.suffix}{" "}</td>
                                    <td className="px-2 py-1.5 text-right font-mono tabular-nums max-sm:hidden">{r.received === null ? "n/a" : r.received.toLocaleString("en-US")}{" "}</td>
                                    <td className="px-2 py-1.5 text-right font-mono tabular-nums max-sm:hidden">{r.completed === null ? "n/a" : r.completed.toLocaleString("en-US")}{" "}</td>
                                    <td className="px-4 py-1.5 text-right font-mono tabular-nums max-sm:align-top">{r.pending === null ? "n/a" : r.pending.toLocaleString("en-US")}{" "}</td>
                                  </tr>
                                  {daca ? (
                                    <tr className="border-b border-border/50">
                                      <td colSpan={6} className="p-0">
                                        {/* As wide as the box shows, pinned left, so a phone reads it without scrolling the table. */}
                                        <p className="sticky left-0 w-[100cqw] px-4 pb-2 text-sm text-muted-foreground">
                                          {daca.firstTime ? (
                                            <>
                                              Pending includes first-time DACA requests. USCIS still accepts them but
                                              doesn&apos;t process them, as{" "}
                                              <a href={USCIS_DACA_PAGE} target="_blank" rel="noopener noreferrer" className="link">
                                                its DACA page
                                              </a>{" "}
                                              says (last updated January 24, 2025).{" "}
                                              <IntentLink href="/daca" className="link">
                                                When to file a DACA renewal
                                              </IntentLink>
                                              .
                                            </>
                                          ) : (
                                            <>
                                              A first-time DACA request is filed with this work permit, so its pending count
                                              includes those requests too.
                                            </>
                                          )}{" "}
                                        </p>
                                      </td>
                                    </tr>
                                  ) : null}
                                </Fragment>
                              );
                            })}
                      />
                    </details>
                    </Fragment>
                  );
                })}
              </div>
              </BarRowsSearch>
            </div>{" "}
              <FinePrint summary="How USCIS defines these columns" className="mt-4">
                <p>
                  Received is new filings entered in the quarter. Decided is approvals
                  plus denials, with a few forms also counting administrative closures.
                  Pending is what was awaiting a decision on the quarter&apos;s last day.
                  The median is the months from receipt to completion for the cases
                  completed that quarter, so a quarter that cleared old cases reads
                  slower than one that cleared new ones. USCIS&apos;s own notes on the
                  sheet say the counts can differ from earlier reports as cases are
                  re-queried.
                </p>
              </FinePrint>
          </section>
          <section aria-label="Every form's page" className="mt-12 max-sm:mt-0">
            <PhonePart title="Every form's page, by what you're doing" line={`${FORM_PAGES.length} forms, from a work visa to citizenship.`} shutOn="both" row>
              <FormIndex forms={FORM_PAGES.map((f) => ({ form: f.form, slug: f.slug, figure: figureOf(f) }))} />
            </PhonePart>
          </section>{" "}
          <section id="green-card-forms" className="mt-12 scroll-mt-24 max-sm:mt-3">
            <PhonePart title="The green card's forms, line by line" line={greenLine} shutOn="both">
              <FigurePlate
                title="Typical months to a decision"
                subject={`The employment green card's forms, ${quarterLabel(quarter.fy, quarter.quarter)}`}
                caption={
                  <>
                    <KeepWhole>
                      {"Each bar is the typical time USCIS printed for that form line: half the cases decided in the " +
                        "quarter took less, half took more. The employment-based I-485 and the I-140 are drawn in " +
                        "the accent."}
                    </KeepWhole>
                  </>
                }
                source={<><UscisQuarterlySource asOf={quarter.quarterEnd} />, received to completion, cases decided in the quarter.</>}
              >
                <BarRows label="Typical months to a decision, by form" rows={barRows} />
              </FigurePlate>
            </PhonePart>
          </section>{" "}
          {i140 && i140.medianMonths !== null ? (
            <section id="median-or-80" className="mt-12 scroll-mt-24">
              <PhonePart shutOn="both" title="Median or the posted time" line={`The I-140: half take less than ${monthsPhrase(i140.medianMonths)}, and its posted times run from ${Math.min(...egovSubtypes.map((s) => s.months80))} to ${Math.max(...egovSubtypes.map((s) => s.months80))} months.`}>
                <FigurePlate
                  title="Two USCIS numbers for one form"
                  subject="The I-140: the quarterly median beside the processing-times page"
                  caption={
                    <>
                      <KeepWhole>
                        {"The processing-times page publishes one figure per subtype: the time USCIS took to finish " +
                          "80% of the petitions it decided over the past six months. It takes a question about a " +
                          "case only after a later inquiry date. The quarterly file publishes one typical time over every I-140 " +
                          "decided in the quarter. Both are USCIS's. Only the second says what the typical case took."}
                      </KeepWhole>
                    </>
                  }
                  source={
                    <>
                      Left: USCIS quarterly data, {quarterLabel(quarter.fy, quarter.quarter)}. Right:{" "}
                      <a href={PROCESSING_TIMES_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="link">
                        USCIS processing times
                      </a>
                      {egov.from === "posted" ? `, posted ${formatAsOf(egov.asOf)}` : `, read ${formatAsOf(egov.asOf)}`}.
                    </>
                  }
                >
                  <div className="grid grid-cols-1 gap-6 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] [&>*]:min-w-0">
                    <div className="bg-sage p-5 border-2 border-border">
                      <p className="text-sm font-bold text-muted-foreground"><KeepWhole>{"Quarterly typical time, all I-140s"}</KeepWhole></p>{" "}
                      <p className="mt-2 font-heading text-5xl font-bold leading-none tabular-nums">{monthsLabel(i140.medianMonths)}</p>{" "}
                      <p className="mt-2 text-sm text-muted-foreground">
                        months, over {(i140.completed ?? 0).toLocaleString("en-US")} petitions decided in the quarter
                      </p>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-muted-foreground">Processing-times page, 80% within</p>{" "}
                      <ul className="mt-2 divide-y divide-border">
                        {egovSubtypes.map((s) => (
                          <Fragment key={s.code}>{" "}
                          <li className="flex items-baseline justify-between gap-4 py-2">
                            <span className="text-base">{keepWhole(s.label)} <span className="font-mono text-sm text-muted-foreground">({s.code})</span></span>{" "}
                            <span className="whitespace-nowrap font-mono text-base font-bold tabular-nums">{`${s.months80} mo`}</span>
                          </li>
                          </Fragment>
                        ))}
                      </ul>
                    </div>
                  </div>
                </FigurePlate>
              </PhonePart>
            </section>
          ) : null}

          {postedSeries.length > 0 && posted ? (
            <section id="posted-history" className="mt-12 scroll-mt-24 max-sm:mt-0">
              <PhonePart shutOn="both" title="How the posted I-140 times moved" line={postedLine} row>
                <FigurePlate
                  title="How the posted I-140 times moved"
                  subject={`Every posting since ${formatAsOf(postedSeries[0]?.points[0]?.[0] ?? posted.published)}, by petition subtype`}
                  caption={
                    <>
                      Each line is one subtype&apos;s figure on the processing-times page, posting by posting, on its own
                      scale. The dot is USCIS&apos;s newest posting, {formatAsOf(posted.published)}.
                    </>
                  }
                  source={
                    <>
                      USCIS processing times, as copied each day by the open-source{" "}
                      <a href={posted.project} target="_blank" rel="noopener noreferrer" className="link">
                        jzebedee/uscis project
                      </a>
                      . USCIS keeps no history of its own.
                    </>
                  }
                >
                  <PostedHistory series={postedSeries} />
                </FigurePlate>
              </PhonePart>
            </section>
          ) : null}

          {factsheetSeries.length > 0 && historical ? (
            <section id="history" className="mt-12 scroll-mt-24 max-sm:mt-0">
              <PhonePart shutOn="both" title="Median months since FY2016" line={historyLine} row>
                <FigurePlate
                  title="Typical months, FY2016 to FY2024"
                  subject="USCIS's historical factsheet, then its quarterly reports"
                  caption={
                    <>
                      <KeepWhole>
                        {"Five of the sixteen lines in USCIS's historical factsheet. The employment-based I-485 " +
                          "peaked at 11 months in FY2022 and read 7.2 in the part of FY2024 the sheet covers. "}
                      </KeepWhole>{keepWhole(historical.note)}
                    </>
                  }
                  source={
                    <>
                      The chart: USCIS historical processing times factsheet, data as of {formatAsOf(historical.asOf)}.
                      {i140History.length > 0 || i485ebHistory.length > 0 ? " The quarters since: USCIS's quarterly report on all forms." : null}
                    </>
                  }
                >
                  <MedianHistory years={historical.years} series={factsheetSeries} />
                  <p className="mt-4 text-sm font-bold text-muted-foreground">{`Every line, in the newest year the factsheet covers, FY${historical.years[historical.years.length - 1]}`}</p>{" "}
                  <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                    {factsheetSeries.map((line) => (
                      <Fragment key={line.label}>{" "}
                      <li className="flex items-center gap-1.5">
                        <span>{keepWhole(line.label)}</span>{" "}
                        <span className="font-mono font-bold tabular-nums">{monthsLabel(line.months[line.months.length - 1] ?? null)}</span>
                      </li>
                      </Fragment>
                    ))}
                  </ul>
                  {i140History.length > 0 || i485ebHistory.length > 0 ? (
                    <PhonePart
                      title="Since the factsheet, by quarter"
                      line={`${quarterLabel(quarter.fy, quarter.quarter)}: ${[
                        i140History.at(-1)?.medianMonths != null ? `I-140 ${monthsPhrase(i140History.at(-1)!.medianMonths!)}` : null,
                        i485ebHistory.at(-1)?.medianMonths != null ? `employment-based I-485 ${monthsPhrase(i485ebHistory.at(-1)!.medianMonths!)}` : null,
                      ].filter(Boolean).join(", ")}.`}
                      shutOn="both"
                    >
                      <PagedTable
                        className="mt-2"
                        label="Typical times by quarter since the factsheet"
                        tableClassName="w-full max-w-lg text-sm"
                        headClassName="border-b-2 border-border text-left"
                        noun="quarters"
                        columns={[
                          { label: "Quarter", className: "py-1.5 pr-4 font-bold", keys: quarterKeys, date: true },
                          { label: <KeepWhole>{"I-140"}</KeepWhole>, sortLabel: "I-140", className: "py-1.5 pr-4 text-right font-bold", keys: quarterKeys.map((k) => atQuarter(i140History, k)?.medianMonths ?? null), descending: true },
                          { label: <KeepWhole>{"I-485, employment"}</KeepWhole>, sortLabel: "I-485, employment", className: "py-1.5 text-right font-bold", keys: quarterKeys.map((k) => atQuarter(i485ebHistory, k)?.medianMonths ?? null), descending: true },
                        ]}
                        rows={quarterKeys.map((k) => {
                          const [fy, qn] = k.split("-").map(Number) as [number, number];
                          const a = atQuarter(i140History, k);
                          const b = atQuarter(i485ebHistory, k);
                          return (
                            <tr key={k} className="border-b border-border/60">
                              <td className="py-1.5 pr-3">{quarterLabel(fy, qn)}{" "}</td>
                              <td className="whitespace-nowrap py-1.5 pr-3 text-right font-mono tabular-nums">{a ? `${monthsLabel(a.medianMonths)} mo` : "n/a"}{" "}</td>
                              <td className="whitespace-nowrap py-1.5 text-right font-mono tabular-nums">{b ? `${monthsLabel(b.medianMonths)} mo` : "n/a"}{" "}</td>
                            </tr>
                          );
                        })}
                      />
                    </PhonePart>
                  ) : null}
                </FigurePlate>
              </PhonePart>
            </section>
          ) : null}

          {owed && owed.total !== null ? (
            <section id="backlog" className="mt-12 scroll-mt-24 max-sm:mt-0">
              <SectionFold headingId="backlog-h" title="How big is USCIS&apos;s backlog?" line={`${formatInt(owed.total)} cases past USCIS\u2019s own target time, every form together.`}>
                <p className="mt-2 max-w-3xl text-lg leading-relaxed">
                  {`USCIS's net backlog was ${formatInt(owed.total)} cases on ${longDate(owed.end)}, every form together.`}
                </p>{" "}
                <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
                  <KeepWhole>
                    {"That's the cases pending longer than USCIS's own target time, less those waiting on the applicant or on a visa number, rounded to the hundred."}
                  </KeepWhole>
                </p>{" "}
                <div className="mt-4">
                  <SearchParamsBoundary>
                    <NetBacklog series={backlog} pages={Object.fromEntries(FORM_PAGES.map((f) => [f.form, `/uscis-processing-times/${f.slug}`]))} search={searchOn()} />
                  </SearchParamsBoundary>
                </div>
              </SectionFold>
            </section>
          ) : null}{" "}
        </>
      )}

      {posted && isCurrent(posted, easternDay()) ? <CenterPostedTimes rows={postedAtCenters(posted)} published={posted.published} /> : null}{" "}

      <section className="mt-12">
        <PhoneFold anchored row title={<h2 className={SECTION_TITLE}>FAQs</h2>}>
          <FaqList items={FAQS} />
        </PhoneFold>
      </section>

      <section className="mt-12 border-2 shadow-hard p-6 sm:p-8 bg-card border-border">
        <h2 className={SECTION_TITLE}>Read next</h2>{" "}
        <ul className="mt-4 space-y-2">
          <li>
            <IntentLink href="/tools/uscis-case-inquiry" className="link inline-flex min-h-11 items-center">
              Your own case on the calendar, and the day you can ask USCIS
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/guides/uscis-processing-times-median-vs-80-percent" className="link inline-flex min-h-11 items-center">
              Median or 80 percent: which USCIS processing time is which
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/premium-processing" className="link inline-flex min-h-11 items-center">
              Premium processing by form: days, fee and refund
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/tools/which-uscis-form" className="link inline-flex min-h-11 items-center">
              Which form do I need
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/uscis-filing-fees" className="link inline-flex min-h-11 items-center">
              What USCIS charges to file each form
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/uscis-form-editions" className="link inline-flex min-h-11 items-center">
              Which form edition USCIS takes
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/uscis-processing-times/i-140#queue" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"The I-140 queue by category"}</KeepWhole>
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/i485-by-field-office" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"The I-485 by field office"}</KeepWhole>
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/green-card-timelines" className="link inline-flex min-h-11 items-center">
              Timelines people shared, by step and by office
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href={shareTimelineHref({ route: null, basis: "employment" })} className="link inline-flex min-h-11 items-center">
              Add your dates to those timelines
            </IntentLink>
          </li>
        </ul>
      </section>

      <StepBothSources here="/uscis-processing-times" groups={["i140", "i485"]} foldOnPhone foldOnWide />{" "}
      <PageBasics page="uscis-processing-times" title="More questions" />{" "}
      <DataProvenance datasets={[...DATASETS, ...(owed ? (["uscis-net-backlog"] as const) : [])]} />
    </div>
  );
}
