/**
 * One airport's passport-control waits (/airport-wait-times/jfk): the usual wait of non-US passengers, the best and
 * worst hours to land, by hour, weekday, month and terminal, from CBP's Airport Wait Times
 * (scripts/ingest_airport_waits.py). Arrival hours are on the airport's own clock, as CBP prints them.
 */
import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";
import { ClockIcon, TimerIcon, UsersThreeIcon, WarningCircleIcon } from "@phosphor-icons/react/ssr";

import { AirportHourPick, type HourGrid } from "@/components/airports/AirportHourPick";
import { AirportMonthLines, type MonthLines } from "@/components/airports/AirportMonthLines";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { SeriesLines, type SeriesPoint } from "@/components/data/SeriesLines";
import { FactRows } from "@/components/data/FactRows";
import { Figure, FigureRow, type FigureTrend } from "@/components/data/FigureRow";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { NextTool } from "@/components/tools/NextTool";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import {
  AIRPORTS,
  airportAnswer,
  airportBySlug,
  airportHref,
  airportNamed,
  airportPlace,
  nearbyAirports,
  NO_GLOBAL_ENTRY_LINE,
  averageMinutes,
  bestAndWorst,
  bestAndWorstWeek,
  busiestDays,
  enoughAverage,
  halfWaitedWords,
  usualByHour,
  waitByWeek,
  weekWords,
  type Airport,
  type DayTotal,
  type Sums,
  type UsualHour,
} from "@/lib/airportWaits";
import { hourWords, waitWords, weekdayWords } from "@/lib/clockWords";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getAirportDayTotals, getAirportDetail, getAirportsRecent, getAirportWindow, type AirportDetail, type AirportRecent, type Window } from "@/lib/db/airportWaits";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { fitTitle, metadataTitle, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { longDate, MONTH_ABBR, MONTH_NAMES, monthYear, monthDayShort } from "@convex/lib/months";

export const revalidate = 86400;

/** The airports most of our readers fly into are built ahead; the rest render on their first visit. */
const BUILT_AHEAD = ["jfk", "sfo", "lax", "ord", "ewr", "iad", "sea", "dfw", "atl", "bos"];

export function generateStaticParams() {
  return BUILT_AHEAD.map((airport) => ({ airport }));
}

const TITLE_FRAMES = [(c: string) => `${c} Immigration Wait Times and Best Hour`, (c: string) => `${c} Immigration Wait Times`, (c: string) => `${c} Wait Times`];

async function airportOf(params: Promise<{ airport: string }>): Promise<Airport> {
  const a = airportBySlug((await params).airport);
  if (!a) notFound();
  return a;
}

export async function generateMetadata({ params }: { params: Promise<{ airport: string }> }): Promise<Metadata> {
  const a = await airportOf(params);
  const window = await getAirportWindow();
  const path = airportHref(a.code);
  // The city's name is what's typed ("Miami airport immigration wait time"), so it leads where it fits.
  const fitted = fitTitle(airportNamed(a), TITLE_FRAMES);
  const description = `Passport control, immigration and customs wait times at ${airportPlace(a)}: your date and hour, best hours to land, each terminal.`;
  return withSocialCard(
    {
      title: metadataTitle(fitted),
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${fitted.title} | PERM Tracker`, description, url: path },
      ...(window ? {} : { robots: { index: false, follow: true } }),
    },
    "airport-wait-times",
  );
}

/** Non-US waits' change from the 28 days before, when both have enough passengers. */
function trendOf(now: Sums | null, before: Sums | null): FigureTrend | undefined {
  const a = now ? enoughAverage(now.nonSum, now.nonPax) : null;
  const b = before ? enoughAverage(before.nonSum, before.nonPax) : null;
  if (a === null || b === null || a === b) return undefined;
  return {
    text: `${waitWords(Math.abs(a - b))} ${a > b ? "longer" : "shorter"} than the 4 weeks before`,
    dir: a > b ? "up" : "down",
    tone: a > b ? "bad" : "good",
  };
}

/** Fewer hours than this with enough passengers and a chart of the whole day is mostly empty: they're listed. */
const HOURS_TO_CHART = 12;

const hourRows = (hours: readonly UsualHour[], who: "non" | "us"): BarRow[] =>
  hours.flatMap((h) => {
    const value = h[who];
    return value === null ? [] : [{ key: String(h.hour), label: hourWords(h.hour), value, text: waitWords(value), tone: who === "non" ? ("yellow" as const) : ("blue" as const) }];
  });

const hourColumns = (hours: readonly UsualHour[], who: "non" | "us", words: string): Column[] =>
  hours.map((h) => {
    const value = h[who];
    return {
      key: String(h.hour),
      label: hourWords(h.hour),
      value: value ?? 0,
      gap: value === null,
      tip: `${hourWords(h.hour)}\n${value === null ? "Too few passengers to say" : `${words}: ${waitWords(value)}`}`,
    };
  });

/** A line needs a colour of its own, so the newest four years are drawn. */
const YEAR_LOOKS = ["yellow", "blue", "purple", "green"] as const;

/** Twelve months across, one line a year, newest first. */
function monthLines(months: AirportDetail["months"], who: "non" | "us"): Pick<MonthLines, "points" | "series"> {
  const years = [...new Set(months.map((m) => m.month.slice(0, 4)))].sort().reverse().slice(0, YEAR_LOOKS.length);
  const held = new Map(months.map((m) => [m.month, who === "non" ? enoughAverage(m.sums.nonSum, m.sums.nonPax) : enoughAverage(m.sums.usSum, m.sums.usPax)]));
  return {
    series: years.map((year, i) => ({ key: year, label: year, look: YEAR_LOOKS[i]! })),
    points: MONTH_NAMES.map((name, i) => {
      const month = String(i + 1).padStart(2, "0");
      return { key: month, label: name, tick: MONTH_ABBR[i]!, values: Object.fromEntries(years.map((year) => [year, held.get(`${year}-${month}`) ?? null])) };
    }),
  };
}

/** The metro area's other airports over the same days, for a traveller who can choose where to land. */
function nearbyRows(nearby: readonly Airport[], recent: readonly AirportRecent[]): BarRow[] {
  return nearby.map((other) => {
    const sums = recent.find((r) => r.airport === other.code)?.sums;
    const non = sums ? enoughAverage(sums.nonSum, sums.nonPax) : null;
    return {
      key: other.code,
      href: airportHref(other.code),
      label: <IntentLink href={airportHref(other.code)} className="link">{airportNamed(other)}</IntentLink>,
      value: non,
      nullText: "Too few flights",
      text: non === null ? "" : waitWords(non),
      tone: "yellow",
    };
  });
}

function terminalRows(detail: AirportDetail): BarRow[] {
  return detail.terminals
    .map((t) => {
      const non = enoughAverage(t.sums.nonSum, t.sums.nonPax);
      const us = enoughAverage(t.sums.usSum, t.sums.usPax);
      return {
        key: t.terminal,
        label: <span className="font-semibold">{t.name}</span>,
        sub: [us !== null ? `US citizens ${waitWords(us)}` : null, `${formatInt(t.sums.nonPax)} non-US passengers`].filter(Boolean).join(", "),
        value: non,
        nullText: "Too few flights",
        text: non === null ? "" : waitWords(non),
        tone: "yellow" as const,
      };
    })
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
}

const GUIDES = [
  { href: "/guides/travel-while-i-485-is-pending", words: "Travel while your I-485 is pending" },
  { href: "/guides/h1b-visa-stamping", words: "Getting your H-1B visa stamped" },
  { href: "/guides/automatic-visa-revalidation", words: "Short trips to Canada or Mexico" },
  { href: "/guides/wrong-i-94-how-to-correct-it", words: "Check your I-94 after you land" },
];

export default async function AirportPage({ params }: { params: Promise<{ airport: string }> }) {
  const a = await airportOf(params);
  const window = await getAirportWindow();
  const path = airportHref(a.code);
  const nearby = nearbyAirports(a.code);
  const [detail, days, recent] = window
    ? await Promise.all([getAirportDetail(a.code, window), getAirportDayTotals(a.code), nearby.length ? getAirportsRecent(window.from) : []])
    : [null, [], []];
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <CrumbData path={path} name={a.code} />
      {window && detail ? <AirportBody a={a} window={window} detail={detail} days={days} nearby={nearbyRows(nearby, recent)} path={path} /> : (
        <header className="max-w-3xl">
          <PagePicture name="plane" />{" "}
          <h1 className={PAGE_TITLE}>{`${a.code} immigration and customs wait times`}</h1>{" "}
          <p className="mt-4 text-lg leading-relaxed">{"CBP's airport wait times aren't in yet."}</p>
        </header>
      )}{" "}
      <DataProvenance datasets={["cbp-airport-waits"]} className="mt-10" />
    </div>
  );
}

/** The busiest days on record, and each week of this year against the same week last year. */
function BusyTimes({ a, days, newestDay }: { a: Airport; days: readonly DayTotal[]; newestDay: string }) {
  const year = Number(newestDay.slice(0, 4));
  const ofYear = (y: number) => waitByWeek(days.filter((d) => d.day.startsWith(`${y}-`)));
  const now = ofYear(year);
  const before = ofYear(year - 1);
  const usual = bestAndWorstWeek(waitByWeek(days));
  const points: SeriesPoint[] = now.map((wait, week) => ({
    key: String(week),
    label: `Week of ${weekWords(week)}`,
    tick: weekWords(week),
    values: { before: before[week]!, now: wait },
  }));
  const busiest: BarRow[] = busiestDays(days).map((d) => {
    const non = enoughAverage(d.nonSum, d.nonPax);
    return {
      key: d.day,
      label: longDate(d.day) ?? d.day,
      sub: non === null ? undefined : `Non-US passengers waited ${waitWords(non)}`,
      value: d.passengers,
      text: `${formatInt(d.passengers)} passengers`,
      tone: "blue",
    };
  });
  return (
    <>
      {points.some((p) => p.values.now !== null || p.values.before !== null) ? (
        <FigurePlate
          title="This year against last, week by week"
          subject={usual ? `Usually shortest the week of ${weekWords(usual.best.week)}, longest the week of ${weekWords(usual.worst.week)}` : "Non-US passengers"}
          caption="Average wait of non-US passengers in each week of the year. The shortest and longest weeks are over every year held."
          source="CBP Airport Wait Times"
          className="mt-10"
        >
          <SeriesLines
            points={points}
            series={[
              { key: "now", label: String(year), look: "yellow" },
              { key: "before", label: String(year - 1), look: "blue" },
            ]}
            label={`Non-US passengers' average wait at ${a.code} each week, ${year} and ${year - 1}`}
            unit="Minutes"
            counts={["minute", "minutes"]}
          />
        </FigurePlate>
      ) : null}{" "}
      <FigurePlate
        title={`The busiest days at ${a.code}`}
        subject={`Most arriving passengers since ${longDate(days.reduce((first, d) => (d.day < first ? d.day : first), newestDay)) ?? ""}`}
        caption="Passengers counted by CBP on international flights that day."
        source="CBP Airport Wait Times"
        className="mt-10"
      >
        <BarRows inline rows={busiest} label={`The busiest days at ${a.code}`} />
      </FigurePlate>
    </>
  );
}

function AirportBody({ a, window, detail, days, nearby, path }: { a: Airport; window: Window; detail: AirportDetail; days: readonly DayTotal[]; nearby: BarRow[]; path: string }) {
  const hours = usualByHour(detail.hours);
  const pick = bestAndWorst(hours);
  const answer = airportAnswer(a, detail.recent, hours, window.from, window.to);
  const span = `${monthDayShort(window.from)} to ${monthDayShort(window.to)}`;
  const hourSpan = `${MONTH_ABBR[Number(window.hourMonth.slice(5, 7)) - 1]} to ${monthDayShort(window.to)}`;
  const r = detail.recent;
  const non = r ? enoughAverage(r.nonSum, r.nonPax) : null;
  const us = r ? enoughAverage(r.usSum, r.usPax) : null;
  const half = halfWaitedWords(detail.bands);
  const byDay = Array.from({ length: 7 }, (_, d) => usualByHour(detail.hours, d));
  const grid: HourGrid = { non: byDay.map((h) => h.map((x) => x.non)), us: byDay.map((h) => h.map((x) => x.us)) };
  const weekdays: Column[] = Array.from({ length: 7 }, (_, d) => {
    const mine = detail.hours.filter((h) => h.weekday === d);
    const value = averageMinutes(mine.reduce((s, h) => s + h.nonSum, 0), mine.reduce((s, h) => s + h.nonPax, 0));
    const name = weekdayWords(d);
    return {
      key: String(d),
      // Seven names have to stand side by side on a phone.
      label: name.slice(0, 2),
      value: value ?? 0,
      gap: value === null,
      tip: `${name}\n${value === null ? "Too few passengers to say" : `Non-US passengers: ${waitWords(value)}`}`,
    };
  });
  // Two charts side by side share one scale, so a taller column is a longer wait in either.
  const hourTop = Math.max(1, ...hours.flatMap((h) => [h.non ?? 0, h.us ?? 0]));
  const charted = hours.filter((h) => h.non !== null || h.us !== null).length >= HOURS_TO_CHART;
  const firstMonth = monthYear(detail.months[0]?.month ?? "") ?? "";
  // Only the passengers with a month to draw: a small airport has none for one kind, or for either.
  const monthSets = [
    { who: "Non-US passengers", ...monthLines(detail.months, "non") },
    { who: "US citizens", ...monthLines(detail.months, "us") },
  ].filter((set) => set.points.some((p) => Object.values(p.values).some((v) => v !== null)));
  const terminals = terminalRows(detail);
  const dataset = datasetSchemaFor(SITE_URL, ["cbp-airport-waits"], {
    name: `${a.code} passport control wait times`,
    description: `How long arriving passengers took to clear passport control at ${a.name} (${a.code}), by hour, weekday, month and terminal.`,
    url: `${SITE_URL}${path}`,
    dateModified: window.to,
    temporalCoverage: `${days.reduce((first, d) => (d.day < first ? d.day : first), window.to)}/${window.to}`,
    place: `${a.city}, ${a.state}`,
    variableMeasured: ["Average wait of non-US passengers", "Average wait of US citizens", "Longest wait"],
  });
  const terminalWord = detail.terminals.length > 1 ? "Each terminal" : "The arrivals hall";
  return (
    <>
      <JsonLdScript schema={dataset} />
      <header className="max-w-3xl">
        <PagePicture name="plane" />{" "}
        <h1 className={PAGE_TITLE}>{`${a.code} immigration and customs wait times`}</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed" data-answer="">
          {keepWhole(answer)}
        </p>{" "}
        <p className="mt-2 text-base text-soft">{`${airportPlace(a)}. CBP's figures run to ${monthDayShort(window.to)}.`}</p>{" "}
        <AnswerShare line={answer} path={path} />{" "}
        <NextTool href="/guides/travel-while-i-485-is-pending">Check what to carry at the desk</NextTool>
      </header>{" "}
      <FigurePlate
        title={`How long is the line when you land at ${a.code}?`}
        subject="Your date and hour, on the airport's clock"
        caption="The wait of the flights that arrived then, weighted by passengers. A date is compared with the same days in past years, by the holiday where one is near."
        source="CBP Airport Wait Times"
        className="mt-8"
      >
        <AirportHourPick grid={grid} code={a.code} usualSpan={hourSpan} />
      </FigurePlate>{" "}
      {r ? (
        <FigureRow className="mt-8">
          {non !== null ? (
            <Figure
              kind="official"
              tone="ink"
              label="Non-US passengers, on average"
              icon={<ClockIcon weight="bold" />}
              value={waitWords(non)}
              note={span}
              trend={trendOf(r, detail.before)}
            />
          ) : (
            <Figure kind="official" label="Non-US passengers" icon={<ClockIcon weight="bold" />} value="Too few flights" note={`${formatInt(r.nonPax)} landed ${span}`} />
          )}{" "}
          <Figure
            kind="official"
            label="US citizens, on average"
            icon={<UsersThreeIcon weight="bold" className="text-primary-text" />}
            value={us === null ? "Too few flights" : waitWords(us)}
            note={span}
          />{" "}
          {half ? (
            <Figure
              kind="measured"
              label="Every arriving passenger"
              icon={<TimerIcon weight="bold" className="text-primary-text" />}
              value={half.replace("half waited ", "")}
              note={`for half of them, ${span}`}
            />
          ) : null}{" "}
          {detail.longest ? (
            <Figure
              kind="official"
              label="Longest non-US wait"
              icon={<WarningCircleIcon weight="bold" className="text-primary-text" />}
              value={waitWords(detail.longest.minutes)}
              note={`on ${monthDayShort(detail.longest.day)}${detail.terminals.length > 1 ? `, ${detail.longest.terminal}` : ""}`}
            />
          ) : null}
        </FigureRow>
      ) : null}{" "}
      <FigurePlate
        title="Usual wait by arrival hour"
        subject={pick ? `Best ${hourWords(pick.best.hour)}, worst ${hourWords(pick.worst.hour)}` : "Each hour of the day"}
        caption={`Average wait of passengers on flights landing in each hour, ${hourSpan}. ${charted ? "An empty frame is an hour with too few passengers to say." : "Hours with too few passengers to say aren't listed."}`}
        source="CBP Airport Wait Times"
        className="mt-10"
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          {(["non", "us"] as const).map((who) => (
            <div key={who}>
              <p className="font-heading text-lg font-bold">{keepWhole(who === "non" ? "Non-US passengers" : "US citizens")}</p>{" "}
              {charted ? (
                <ColumnChart
                  columns={hourColumns(hours, who, who === "non" ? "Non-US passengers" : "US citizens")}
                  tone={who === "non" ? "yellow" : "blue"}
                  label={`${who === "non" ? "Non-US passengers'" : "US citizens'"} usual wait at ${a.code} by arrival hour`}
                  first="Midnight"
                  last="11 PM"
                  unit="minutes"
                  scaleMax={hourTop}
                  format={waitWords}
                  gapKey="Too few passengers"
                />
              ) : hourRows(hours, who).length > 0 ? (
                <BarRows rows={hourRows(hours, who)} max={hourTop} label={`${who === "non" ? "Non-US passengers'" : "US citizens'"} usual wait at ${a.code} by arrival hour`} className="mt-3" />
              ) : (
                <p className="mt-3 text-base text-soft">Too few passengers to say</p>
              )}
            </div>
          ))}
        </div>
      </FigurePlate>{" "}
      <FigurePlate
        title="Usual wait by day of the week"
        subject="Non-US passengers"
        caption={`Average wait of non-US passengers on each day of the week, ${hourSpan}.`}
        source="CBP Airport Wait Times"
        className="mt-10"
      >
        <ColumnChart
          columns={weekdays}
          tone="yellow"
          label={`Non-US passengers' usual wait at ${a.code} by day of the week`}
          nameEach
          unit="minutes"
          format={waitWords}
          gapKey="Too few passengers"
        />
      </FigurePlate>{" "}
      {monthSets.length > 0 ? (
        <FigurePlate
          title={`Wait by month since ${firstMonth}`}
          subject="One line a year"
          caption={`Each month's average wait. ${monthYear(window.to.slice(0, 7))} runs only to ${monthDayShort(window.to)}.`}
          source="CBP Airport Wait Times"
          className="mt-10"
        >
          <AirportMonthLines code={a.code} sets={monthSets} />
        </FigurePlate>
      ) : null}{" "}
      {days.length > 0 ? <BusyTimes a={a} days={days} newestDay={window.to} /> : null}{" "}
      {terminals.length > 0 ? (
        <section aria-labelledby="terminals-title" className="mt-12">
          <h2 id="terminals-title" className={SECTION_TITLE}>
            {terminalWord}
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft"><KeepWhole>{`Average wait of non-US passengers, ${span}. A longer bar is a longer wait.`}</KeepWhole></p>{" "}
          <BarRows inline rows={terminals} label={`Average wait at each ${a.code} terminal`} className="mt-5" />
        </section>
      ) : null}{" "}
      {nearby.length > 0 ? (
        <section aria-labelledby="nearby-title" className="mt-12">
          <h2 id="nearby-title" className={SECTION_TITLE}>
            Airports nearby
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft"><KeepWhole>{`Average wait of non-US passengers, ${span}.`}</KeepWhole></p>{" "}
          <BarRows inline rows={nearby} label={`Average wait at the airports near ${a.code}`} className="mt-5" />
        </section>
      ) : null}{" "}
      <section aria-labelledby="desk-title" className="mt-12 max-w-3xl">
        <h2 id="desk-title" className={SECTION_TITLE}>
          Before you reach the desk
        </h2>{" "}
        <ul className="mt-3 space-y-1">
          {GUIDES.map((g) => (
            <Fragment key={g.href}>
              {" "}
              <li>
                <IntentLink href={g.href} className="link inline-flex min-h-11 items-center font-bold">
                  {keepWhole(g.words)}
                </IntentLink>
              </li>
            </Fragment>
          ))}
        </ul>{" "}
        <FactRows
          className="mt-4"
          rows={[
            { label: "The wait", body: "CBP's flight processing time: how long arriving passengers took to clear passport control. Bags and the walk through the airport aren't in it." },
            { label: "The hour", body: "The hour the flight landed, on the airport's own clock." },
            { label: "Averages", body: "Each hour's average counts for as many passengers as it covers." },
            { label: "Updates", body: "CBP posts its figures about two days behind and can revise recent days." },
            { label: "Global Entry", body: NO_GLOBAL_ENTRY_LINE },
          ]}
        />
      </section>{" "}
      <p className="mt-8 text-base">
        <Link href="/airport-wait-times" className="link inline-flex min-h-11 items-center font-bold">
          {`All ${AIRPORTS.length} airports`}
        </Link>
      </p>
    </>
  );
}
