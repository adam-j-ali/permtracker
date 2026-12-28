/**
 * /ice-detention: how many people ICE holds on an average day, month by month since October 2018, how long a stay
 * lasts, and each detention facility's figures for the newest fiscal year, from ICE's own detention statistics
 * workbooks (perm_docs['ice_detention'], scripts/ingest_ice_detention.py). Totals only; no person is named.
 */
import { buttonVariants } from "@/components/ui/button";
import type { Metadata } from "next";
import Link from "next/link";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { BuildingsIcon, CalendarBlankIcon, ClockIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { FactRows } from "@/components/data/FactRows";
import { BarRows, StackedBar, type BarRow } from "@/components/data/BarRows";
import { BarRowsSearch } from "@/components/data/BarRowsSearch";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { Sparkline } from "@/components/data/Sparkline";
import { DetentionByMonth } from "@/components/data/MonthSeriesPlate";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getIceDetention } from "@/lib/db/iceDetention";
import { shareTrend } from "@/lib/figureTrend";
import { formatInt, formatShare } from "@/lib/format";
import { facilityName, facilityType, ICE_DETENTION_PATH, newestWholeMonth, peakMonth, yearEarlier, type IceDetentionDoc } from "@/lib/iceDetention";
import { openGraphBase } from "@/lib/openGraphBase";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { recordsPeriodHref } from "@/lib/search/periodLinks";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { stateName } from "@/lib/usStateNames";
import { withSocialCard } from "@/lib/socialCard";
import { longDate, monthYear } from "@convex/lib/months";
import { PendingLink } from "@/components/ui/pending-link";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";

// ICE posts a new workbook every few weeks to months; the stored figures are read again daily.
export const revalidate = 86400;

const TITLE = "ICE Detention by Month and Facility";
const DESCRIPTION =
  "How many people ICE holds in detention on an average day, month by month since 2018, the average stay and every facility, from ICE's own figures.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: ICE_DETENTION_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: ICE_DETENTION_PATH },
  },
  "ice-detention",
);

const monthName = (key: string) => monthYear(key) ?? key;
/** The fiscal year a month belongs to: October opens the next one. */
const fiscalYear = (key: string) => Number(key.slice(0, 4)) + (Number(key.slice(5, 7)) >= 10 ? 1 : 0);
/** The average stay against another month's, in days. */
function stayTrend(days: number, month: string) {
  if (days === 0) return { text: `The same as in ${month}`, dir: "level" as const, tone: "neutral" as const };
  const n = Math.abs(days);
  return { text: `${n} ${n === 1 ? "day" : "days"} ${days > 0 ? "longer" : "shorter"} than in ${month}`, dir: days > 0 ? ("up" as const) : ("down" as const), tone: "info" as const };
}

/** Months the chart shows; the year table holds the rest. */
const CHART_MONTHS = 36;

function yearColumns(doc: IceDetentionDoc): Column[] {
  const by = new Map<number, number[]>();
  for (const m of doc.months) if (!m.partial) by.set(fiscalYear(m.month), [...(by.get(fiscalYear(m.month)) ?? []), m.adp]);
  return [...by.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([fy, xs], i, all) => {
      const avg = Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
      const label = xs.length < 12 ? `FY${fy} (${xs.length} months)` : `FY${fy}`;
      return {
        key: String(fy),
        label,
        value: avg,
        tip: `${label}\n${formatInt(avg)} held on an average day`,
        partial: xs.length < 12 && i === all.length - 1,
        href: recordsPeriodHref("ice-detention-months", "fy", String(fy)),
      };
    });
}

export default async function IceDetentionPage() {
  const doc = await getIceDetention();
  if (!doc) {
    return (
      <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
        <div className="pt-10 sm:pt-12" />
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>ICE detention</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg text-muted-foreground">The detention figures from ICE&apos;s workbooks aren&apos;t in yet.</p>
      </div>
    );
  }
  const last = newestWholeMonth(doc) ?? doc.months[doc.months.length - 1]!;
  const before = yearEarlier(doc, last.month);
  const peak = peakMonth(doc);
  const pulled = doc.pulled ? (longDate(doc.pulled) ?? doc.pulled) : null;
  const change = before ? (last.adp - before.adp) / before.adp : null;
  const held = doc.now?.total?.total ?? null;
  const cbpShare = last.adpCbp !== undefined ? last.adpCbp / last.adp : null;
  const trail = doc.months.filter((m) => !m.partial).slice(-24);
  // The stay and the CBP share against the whole month before, only when the series holds that very month. Both months
  // are named: the newest reading can be months old, and a chip mustn't read as this week's move.
  const [ly, lm] = last.month.split("-").map(Number) as [number, number];
  const prevKey = lm === 1 ? `${ly - 1}-12` : `${ly}-${String(lm - 1).padStart(2, "0")}`;
  const prev = trail.find((m) => m.month === prevKey) ?? null;
  const dated = <T extends { text: string }>(t: T): T => ({ ...t, text: `${monthName(last.month)}: ${t.text.charAt(0).toLowerCase()}${t.text.slice(1)}` });
  const shown = doc.months.slice(-CHART_MONTHS);
  const parts = [
    { key: "convicted", label: "Convicted of a crime", value: last.adpConvicted ?? 0 },
    { key: "pending", label: "Criminal charges pending", value: last.adpPending ?? 0 },
    { key: "other", label: "No criminal conviction or charge", value: last.adpOther ?? 0 },
  ];
  const partsTotal = parts.reduce((a, p) => a + p.value, 0);
  const facilityNames = doc.facilities.map((f) => f.name);
  const facilityRows: (BarRow & { find: string })[] = doc.facilities.map((f) => ({
    key: `${f.name}-${f.state}`,
    href: searchOn() && onlyName(f.name, facilityNames) ? searchRows("ice-facilities", { name: f.name, state: f.state }) : undefined,
    find: stateName(f.state),
    label: <span className="font-semibold">{facilityName(f.name)}</span>,
    sub: `${f.city}, ${f.state}. ${facilityType(f.type)}${f.alos ? `. Average stay ${formatInt(Math.round(f.alos))} days` : ""}`,
    value: f.adp,
    text: formatInt(Math.round(f.adp)),
    tone: "yellow",
    tip: `${facilityName(f.name)}\n${formatInt(Math.round(f.adp))} held on an average day in FY${doc.fy}`,
  }));
  const dataset = datasetSchemaFor(SITE_URL, ["ice-detention"], {
    name: "ICE detention by month and facility",
    description: DESCRIPTION,
    url: `${SITE_URL}${ICE_DETENTION_PATH}`,
    dateModified: doc.pulled ?? doc.read_on,
    variableMeasured: ["Average daily population", "Average length of stay", "People held by facility"],
  });

  const answer = `ICE held ${formatInt(last.adp)} people in immigration detention on an average day in ${monthName(last.month)}${
    change !== null ? `, ${formatShare(Math.abs(change))} ${change >= 0 ? "more" : "fewer"} than a year earlier` : ""
  }.`;
  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={dataset} />
      <header className="max-w-3xl">
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>ICE detention</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer="">
          {answer}{" "}
          {pulled ? `ICE's newest figures were pulled on ${pulled}.` : ""}
        </p>{" "}
        <AnswerShare line={answer} path="/ice-detention" />{" "}
        <p className="mt-4">
          <Link href="/immigration-courts" className={buttonVariants({ size: "lg" })}>
            Find an immigration court
          </Link>
        </p>
      </header>{" "}
      <FigureRow className="mt-8">
        <Figure
          kind="measured"
          tone="ink"
          label="Held on an average day"
          icon={<UsersThreeIcon weight="bold" />}
          value={formatInt(last.adp)}
          note={`in ${monthName(last.month)}`}
          visual={trail.length > 1 ? <Sparkline points={trail.map((m) => m.adp)} label="People held each month" tips={trail.map((m) => `${monthYear(m.month) ?? m.month}\n${formatInt(m.adp)} held on an average day`)} tone="neutral" surface="ink" className="mt-2 h-10" /> : undefined}
          trend={
            change !== null && before
              ? {
                  text: `${formatShare(Math.abs(change))} ${change >= 0 ? "more" : "fewer"} than in ${monthName(before.month)}`,
                  dir: change > 0 ? "up" : change < 0 ? "down" : "level",
                  tone: "info",
                }
              : undefined
          }
        />{" "}
        {held !== null && pulled ? (
          <Figure
            kind="measured"
            label="Held on the day ICE counted"
            icon={<CalendarBlankIcon weight="bold" className="text-primary-text" />}
            value={formatInt(held)}
            note={`on ${pulled}`}
          />
        ) : null}{" "}
        {last.alos ? (
          <Figure
            kind="measured"
            label="Average stay"
            icon={<ClockIcon weight="bold" className="text-primary-text" />}
            value={
              <>
                {Math.round(last.alos)}{" "}days
              </>
            }
            note={`for stays that ended in ${monthName(last.month)}`}
            trend={prev?.alos ? dated(stayTrend(Math.round(last.alos) - Math.round(prev.alos), monthName(prev.month))) : undefined}
          />
        ) : null}{" "}
        {cbpShare !== null ? (
          <Figure
            kind="measured"
            label="Arrested by CBP"
            icon={<BuildingsIcon weight="bold" className="text-primary-text" />}
            value={formatShare(cbpShare)}
            note={`of the people held in ${monthName(last.month)}, the Border Patrol's arrests among them. ICE made the rest.`}
            trend={prev?.adpCbp !== undefined && prev.adp ? dated(shareTrend(cbpShare, prev.adpCbp / prev.adp, `in ${monthName(prev.month)}`)) : undefined}
          />
        ) : null}
      </FigureRow>{" "}
      <SearchParamsBoundary>
        <DetentionByMonth
          title="People held on an average day, each month"
          caption={`An average day's count over the month, as ICE reports it.${
            shown[shown.length - 1]!.partial ? ` ${monthName(shown[shown.length - 1]!.month)} covers only the days before ICE pulled the data.` : ""
          }${peak ? ` The highest month since October 2018 was ${monthName(peak.month)}, at ${formatInt(peak.adp)}.` : ""}`}
          source="ICE detention statistics"
          months={doc.months.map((m) => [m.month, m.adp, m.partial ? 1 : 0])}
          searchable={searchOn()}
        />
      </SearchParamsBoundary>{" "}
      {partsTotal > 0 ? (
        <FigurePlate
          title={`Criminal history of the people held in ${monthName(last.month)}`}
          subject={`${formatInt(partsTotal)} on an average day`}
          caption="ICE's own three groups: a criminal conviction, criminal charges still pending, or neither (held for an immigration violation alone)."
          source="ICE detention statistics"
          className="mt-10"
        >
          <StackedBar
            label={`Criminal history of the people held in ICE detention in ${monthName(last.month)}`}
            segments={parts}
            tones={["bg-chart-red", "bg-chart-yellow", "bg-chart-blue"]}
          />
        </FigurePlate>
      ) : null}{" "}
      <FigurePlate
        title="People held on an average day, each fiscal year"
        subject="October to September, whole months only"
        caption="Each year's average over its whole months. A year still running is labelled with the months it has."
        source="ICE detention statistics"
        className="mt-10"
      >
        <ColumnChart
          columns={yearColumns(doc)}
          tone="blue"
          label="People held in ICE detention on an average day, each fiscal year"
          first={yearColumns(doc)[0]?.label ?? ""}
          last={yearColumns(doc).at(-1)?.label ?? ""}
          unit="people"
          partialKey="Year so far"
        />
      </FigurePlate>{" "}
      <section aria-labelledby="facilities-title" className="mt-12">
        <h2 id="facilities-title" className={SECTION_TITLE}>
          Each detention facility
        </h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          {`${formatInt(doc.facilities.length)} facilities holding anyone when ICE pulled its FY${doc.fy} data, the most people held on an average day first. ICE leaves out hold rooms, hospitals and facilities for children.`}
        </p>{" "}
        {searchOn() ? (
          <p className="mt-1 text-base">
            <PendingLink href="/case-search?programs=ice-facilities" className="link inline-flex min-h-11 items-center font-bold">
              Sort and filter every facility in the search
            </PendingLink>
          </p>
        ) : null}{" "}
        <BarRowsSearch
          rows={facilityRows}
          label="Search"
          placeholder="Name, city or state"
          noun="facilities"
          listLabel="People held on an average day at the ICE detention facilities that match"
        >
          <BarRows inline rows={facilityRows} id="ice-facilities" label="People held on an average day at each ICE detention facility" className="mt-5" />{" "}
          <ListPages listId="ice-facilities" total={facilityRows.length} perPage={25} phonePerPage={10} noun="facilities" />
        </BarRowsSearch>
      </section>{" "}
      <section aria-labelledby="how-title" className="mt-12 max-w-3xl">
        <h2 id="how-title" className={CARD_TITLE}>
          Where these come from
        </h2>{" "}
        <FactRows
          className="mt-3"
          rows={[
            {
              label: "Source",
              body: (
                <>
                  <KeepWhole>{`The detention statistics workbooks ICE posts for each fiscal year, as Congress requires, on`}</KeepWhole>{" "}
                  <a href={doc.source} target="_blank" rel="noopener noreferrer" className="link">
                    its Detention Management page
                  </a>
                  .
                </>
              ),
            },
            { label: "An average day", body: "ICE's average daily population: the people held each day of the month, averaged." },
            { label: "A stay's length", body: "The days from book-in to book-out, for stays that ended that month." },
            {
              label: "Updates",
              body: `ICE posts a new workbook every few weeks to months, and revises a year's figures until the year closes.${pulled ? ` The newest here was pulled on ${pulled}.` : ""}`,
            },
            {
              label: "In court",
              body: (
                <>
                  A person held by ICE goes before an immigration judge on a detained docket. Each court&apos;s backlog and decisions
                  are on{" "}
                  <Link href="/immigration-courts" className="link">
                    the immigration court backlog page
                  </Link>
                  .
                </>
              ),
            },
          ]}
        />
      </section>{" "}
      <DataProvenance datasets={["ice-detention"]} className="mt-10" />
    </div>
  );
}
