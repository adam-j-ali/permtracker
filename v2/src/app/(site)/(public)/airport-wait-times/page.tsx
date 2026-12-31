/**
 * /airport-wait-times: how long passport control took at each US airport CBP reports, non-US passengers and US
 * citizens apart, from CBP's Airport Wait Times (airport_wait_days, scripts/ingest_airport_waits.py). Each airport has
 * its own page at /airport-wait-times/<code>.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { BarRowsSearch } from "@/components/data/BarRowsSearch";
import { DataProvenance } from "@/components/data/DataProvenance";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { NextTool } from "@/components/tools/NextTool";
import { ListPages } from "@/components/ui/list-pages";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import {
  AIRPORTS,
  AIRPORT_WAITS_PATH,
  airportHref,
  airportNamed,
  comparedMonths,
  NO_GLOBAL_ENTRY_LINE,
  enoughAverage,
  yearOverYear,
  type YearChange,
} from "@/lib/airportWaits";
import { BORDER_WAITS_PATH } from "@/lib/borderWaits";
import { waitWords } from "@/lib/clockWords";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getAirportMonths, getAirportsRecent, getAirportWindow } from "@/lib/db/airportWaits";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { KeepWhole } from "@/components/ui/keep-whole";
import { monthYear, monthDayShort } from "@convex/lib/months";

// CBP publishes about two days behind; the job reads it each morning.
export const revalidate = 86400;

const TITLE = "Airport Wait Times: Immigration and Customs";
const DESCRIPTION =
  "How long passport control takes at US airports, non-US passengers and US citizens apart, with the best hour to land, from CBP's own figures.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: AIRPORT_WAITS_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: AIRPORT_WAITS_PATH },
  },
  "airport-wait-times",
);

/** An airport's wait in the newest full month against the same month a year before. */
function changeRow({ airport, now, before }: YearChange, month: string, yearBefore: string): BarRow[] {
  const a = AIRPORTS.find((x) => x.code === airport);
  if (!a) return [];
  const by = now - before;
  return [
    {
      key: airport,
      href: airportHref(airport),
      label: <Link href={airportHref(airport)} className="link">{airportNamed(a)}</Link>,
      sub: `${month}: ${waitWords(now)}. ${yearBefore}: ${waitWords(before)}.`,
      value: Math.abs(by),
      text: by === 0 ? "The same" : `${waitWords(Math.abs(by))} ${by > 0 ? "slower" : "faster"}`,
      tone: by > 0 ? "red" : "green",
    },
  ];
}

export default async function AirportWaitsPage() {
  const window = await getAirportWindow();
  const recent = window ? await getAirportsRecent(window.from) : [];
  const compared = window ? comparedMonths(window.to) : null;
  const changes = compared ? yearOverYear(await getAirportMonths(compared.month, compared.yearBefore), compared) : [];
  const [month, yearBefore] = compared ? [monthYear(compared.month) ?? compared.month, monthYear(compared.yearBefore) ?? compared.yearBefore] : ["", ""];
  const changed = changes.flatMap((c) => changeRow(c, month, yearBefore));
  const byCode = new Map(recent.map((r) => [r.airport, r]));
  const ranked = AIRPORTS.map((a) => {
    const r = byCode.get(a.code);
    return { a, r, non: r ? enoughAverage(r.sums.nonSum, r.sums.nonPax) : null };
  }).sort((x, y) => (y.non ?? -1) - (x.non ?? -1) || x.a.name.localeCompare(y.a.name));
  const top = ranked[0];
  const span = window ? `from ${monthDayShort(window.from)} to ${monthDayShort(window.to)}` : "";
  const answer =
    window && top && top.non !== null
      ? `Non-US passengers waited longest at ${airportNamed(top.a)}: ${waitWords(top.non)} on average ${span}, of ${AIRPORTS.length} US airports.`
      : "CBP's airport wait times aren't in yet.";
  const rows: (BarRow & { find: string })[] = ranked.map(({ a, r, non }) => {
    const us = r ? enoughAverage(r.sums.usSum, r.sums.usPax) : null;
    return {
      key: a.code,
      href: airportHref(a.code),
      find: `${a.code} ${a.city} ${a.state} ${a.words}`,
      label: <IntentLink href={airportHref(a.code)} className="link">{airportNamed(a)}</IntentLink>,
      sub: [us !== null ? `US citizens ${waitWords(us)}` : null, r ? `${formatInt(r.sums.nonPax)} non-US passengers` : null]
        .filter(Boolean)
        .join(", "),
      value: non,
      nullText: "Too few flights",
      text: non === null ? "" : waitWords(non),
      tone: "yellow",
    };
  });
  const dataset = datasetSchemaFor(SITE_URL, ["cbp-airport-waits"], {
    name: "US airport passport control wait times",
    description: DESCRIPTION,
    url: `${SITE_URL}${AIRPORT_WAITS_PATH}`,
    ...(window ? { dateModified: window.to, temporalCoverage: `${window.first}/${window.to}` } : {}),
    variableMeasured: ["Average wait of non-US passengers", "Average wait of US citizens", "Longest wait"],
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-12">
      <JsonLdScript schema={dataset} />
      <header className="max-w-3xl">
        <PagePicture name="plane" />{" "}
        <h1 className={PAGE_TITLE}>Airport wait times for immigration and customs</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed" data-answer="">
          {answer}
        </p>{" "}
        {window ? <AnswerShare line={answer} path={AIRPORT_WAITS_PATH} /> : null}{" "}
        {top && top.non !== null ? <NextTool href={airportHref(top.a.code)}>{`See the hours at ${airportNamed(top.a)}`}</NextTool> : null}
      </header>{" "}
      {window ? (
        <section aria-labelledby="airports-title" className="mt-10">
          <h2 id="airports-title" className={SECTION_TITLE}>
            Find your airport
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            <KeepWhole>{`The average wait of non-US passengers at each airport ${span}, the longest first. CBP counts the time to clear passport control, not bags or the rest of the airport.`}</KeepWhole>
          </p>{" "}
          <BarRowsSearch
            rows={rows}
            label="Search"
            placeholder="Code, airport or city"
            noun="airports"
            listLabel="Average wait of non-US passengers at the airports that match"
          >
            <BarRows inline rows={rows} id="cbp-airport-waits" label="Average wait of non-US passengers at each airport" className="mt-5" />{" "}
            <ListPages listId="cbp-airport-waits" total={rows.length} perPage={20} phonePerPage={10} noun="airports" />
          </BarRowsSearch>
        </section>
      ) : null}{" "}
      {changed.length > 0 ? (
        <section aria-labelledby="change-title" className="mt-12">
          <h2 id="change-title" className={SECTION_TITLE}>
            Slower or faster than a year ago
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
            <KeepWhole>{`Non-US passengers' average wait in ${month} against ${yearBefore}, the most slowed first. Red is slower, green is faster.`}</KeepWhole>
          </p>{" "}
          <BarRows inline rows={changed} id="airport-year-change" label={`Change in each airport's average wait, ${month} against ${yearBefore}`} className="mt-5" />{" "}
          <ListPages listId="airport-year-change" total={changed.length} perPage={12} phonePerPage={8} noun="airports" />
        </section>
      ) : null}{" "}
      <p className="mt-8 max-w-3xl text-base leading-relaxed text-soft">
        <KeepWhole>{NO_GLOBAL_ENTRY_LINE}</KeepWhole>
      </p>{" "}
      <p className="mt-8 text-base">
        Coming by road or on foot?{" "}
        <Link href={BORDER_WAITS_PATH} className="link inline-flex min-h-11 items-center">
          Border wait times
        </Link>
      </p>{" "}
      <DataProvenance datasets={["cbp-airport-waits"]} className="mt-10" />
    </div>
  );
}
