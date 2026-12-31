/**
 * One land crossing: CBP's wait now in each lane, the nearest other crossings, the usual wait by hour for today once
 * two weeks of readings are held, and what to know before crossing with a case pending.
 */
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";
import { Fragment } from "react";

import { PendingCaseCrossing } from "@/components/border/PendingCaseCrossing";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { PageSection } from "@/components/data/PageSection";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { CrumbData } from "@/components/seo/CrumbData";
import { NextTool } from "@/components/tools/NextTool";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import {
  BORDER_WAITS_PATH,
  BORDER_WORDS,
  LANES,
  chartStart,
  chartStartWords,
  crossingAnswer,
  crossingBySlug,
  crossingHref,
  extremeWords,
  headlineLane,
  laneSays,
  nearby,
  portNow,
  usualByHour,
  type Crossing,
} from "@/lib/borderWaits";
import { getBorderNow, getBorderUsual } from "@/lib/db/borderWaits";
import { hourWords, waitWords, weekdayWords } from "@/lib/clockWords";
import { upperFirst } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";

export const revalidate = 900;

/** The crossings people search for most are built ahead; the rest render on their first visit. */
export function generateStaticParams() {
  return ["san-ysidro", "otay-mesa", "peace-arch", "ambassador-bridge", "peace-bridge", "paso-del-norte"].map((crossing) => ({ crossing }));
}

const TITLE_FRAMES = [(c: string) => `${c} Border Wait Time Now`, (c: string) => `${c} Border Wait Time`, (c: string) => `${c} Wait Time`];

/** The crossing an address names; a 404 for any other. */
async function crossingOf(params: Promise<{ crossing: string }>): Promise<Crossing> {
  const c = crossingBySlug((await params).crossing);
  if (!c) notFound();
  return c;
}

export async function generateMetadata({ params }: { params: Promise<{ crossing: string }> }): Promise<Metadata> {
  const c = await crossingOf(params);
  const path = crossingHref(c.slug);
  const fitted = fitTitle(c.name, TITLE_FRAMES);
  const description = `CBP's latest wait at ${c.name}, ${c.city}, ${c.state}, by lane, with the usual wait by hour and crossings nearby.`;
  return withSocialCard(
    {
      title: metadataTitle(fitted),
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${fitted.title} | PERM Tracker`, description, url: path },
    },
    "border-wait-times",
  );
}

export default async function CrossingPage({ params }: { params: Promise<{ crossing: string }> }) {
  const c = await crossingOf(params);
  const now = new Date();
  const today = portNow(c.tz, now);
  const [{ lanes, crossings }, usual] = await Promise.all([getBorderNow(), getBorderUsual(c.slug, today.weekday)]);
  const mine = lanes.get(c.slug) ?? [];
  const answer = crossingAnswer(c, mine, now);
  const path = crossingHref(c.slug);
  const info = crossings.get(c.slug);
  const lead = headlineLane(mine)?.lane ?? "car";
  const hours = usualByHour(usual.sums, lead);
  const starts = usual.firstDay ? chartStart(usual.firstDay) : null;
  const drawn = starts !== null && today.day >= starts && hours.length > 0;
  // Two readings at an hour before it can be named the busiest or quietest.
  const ranked = hours.filter((h) => h.readings >= 2);
  const laneLabel = (LANES.find((l) => l.key === lead)?.label ?? "Cars").toLowerCase();
  const columns: Column[] = Array.from({ length: 24 }, (_, hour) => {
    const h = hours.find((x) => x.hour === hour);
    return {
      key: String(hour),
      label: hourWords(hour),
      value: h?.minutes ?? 0,
      gap: !h,
      now: hour === today.hour,
      tip: h
        ? `${upperFirst(hourWords(hour))}\n${upperFirst(waitWords(h.minutes))} on average\n${h.readings} ${h.readings === 1 ? "reading" : "readings"}`
        : `${upperFirst(hourWords(hour))}\nNo reading yet`,
    };
  });
  const others = nearby(c.slug);
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <CrumbData path={path} name={c.name} />
      <header className="max-w-3xl">
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>{`${c.name} border wait time`}</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed" data-answer="">
          {keepWhole(answer)}
        </p>{" "}
        <AnswerShare line={answer} path={path} />{" "}
        <NextTool href="#pending-case">Crossing with a case pending</NextTool>
      </header>{" "}
      {mine.length > 0 ? (
        <FigureRow className="mt-8">
          {LANES.map(({ key, label }) => {
            const lane = mine.find((l) => l.lane === key);
            if (!lane) return null;
            const f = laneSays(lane, c.tz, now);
            return (
              <Fragment key={key}>
                <Figure kind="official" label={label} value={f.words} note={[lane.lanesOpen ? `${lane.lanesOpen} ${lane.lanesOpen === 1 ? "lane" : "lanes"} open` : "", f.at].filter(Boolean).join(", ") || "CBP has no current figure"} />{" "}
              </Fragment>
            );
          })}
        </FigureRow>
      ) : null}{" "}
      <p className="mt-4 max-w-3xl text-base leading-relaxed text-soft">
        {`${c.city}, ${c.state}, across from ${c.across}, ${BORDER_WORDS[c.border]}.`}
        {info?.hours ? ` Open ${info.hours}.` : null}
        {info?.notice ? ` CBP says: ${info.notice}` : null}
      </p>{" "}
      {others.length > 0 ? (
        <PageSection id="nearby" title="Crossings nearby" lede="The car wait at each, with the hour CBP read it.">
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((o) => {
              const car = laneSays(lanes.get(o.slug)?.find((l) => l.lane === "car"), o.tz, now);
              return (
                <Fragment key={o.slug}>
                  <li className="object min-w-0 p-4">
                    <IntentLink href={crossingHref(o.slug)} prefetch={false} className="link inline-flex min-h-11 items-center font-semibold">
                      {o.name}
                    </IntentLink>{" "}
                    <p className="text-base">{`Cars: ${car.words}`}</p>{" "}
                    {car.at ? <p className="text-sm text-muted-foreground">{car.at}</p> : null}
                  </li>{" "}
                </Fragment>
              );
            })}
          </ul>
        </PageSection>
      ) : null}{" "}
      <PageSection id="usual" title={`Usual wait on ${weekdayWords(today.weekday)}`} lede={`The average of CBP's hourly figures for ${laneLabel}, on the crossing's own clock.`}>
        {drawn ? (
          <>
            {ranked.length > 1 ? (
              <p className="mb-4 max-w-2xl text-base leading-relaxed">
                {`Busiest: ${extremeWords(ranked, "busiest")}. Quietest: ${extremeWords(ranked, "quietest")}.`}
              </p>
            ) : null}{" "}
            <ColumnChart
              columns={columns}
              label={`${c.name}: usual wait by hour on ${weekdayWords(today.weekday)}, in minutes`}
              unit="minutes"
              names={[0, 6, 12, 18].map((at) => ({ at, label: hourWords(at) }))}
              gapKey="No reading yet"
            />
          </>
        ) : (
          <p className="max-w-2xl text-base leading-relaxed">
            {starts && today.day < starts
              ? `The chart starts on ${chartStartWords(starts)}, after two weeks of readings.`
              : "The chart starts once two weeks of readings are held."}
          </p>
        )}
      </PageSection>{" "}
      <PendingCaseCrossing />{" "}
      <ToolPageFooter
        currentHref={path}
        reading={[
          { href: BORDER_WAITS_PATH, label: "Every crossing's wait", note: "search by name or town" },
          { href: "/border-encounters", label: "Border encounters", note: "CBP's counts of encounters by month" },
          { href: "/guides/automatic-visa-revalidation", label: "Automatic visa revalidation", note: "a short trip on an expired visa" },
        ]}
      />{" "}
      <DataProvenance datasets={["border-waits"]} />
    </div>
  );
}
