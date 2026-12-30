import { IntentLink } from "@/components/ui/intent-link";

import { TrendChip } from "@/components/data/FigureRow";
import { Spark } from "@/components/data/FigureVisual";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatAsOf } from "@/lib/dolFormat";
import { sparkInk } from "@/lib/figureTrend";
import type { BarsSpec } from "@/lib/shareSpecs";
import { yearChange, type H1bTime, type H1bTimes } from "@/lib/uscisPosted";
import { monthsLabel, monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { monthsVs } from "@/lib/uscisTrends";

const dayWords = (iso: string) => formatAsOf(iso) ?? iso;
const FIGURE = "font-mono text-2xl font-bold leading-none tabular-nums";
const LINK = "link inline-flex min-h-11 items-center font-bold";
const UNIT = "font-sans text-base font-bold tracking-normal";

/** "6 months", or "4 to 6.5 months" where offices differ. */
const rowMonths = (r: H1bTime) => (r.min === r.max ? monthsPhrase(r.max) : `${monthsLabel(r.min)} to ${monthsPhrase(r.max)}`);
const saysWhen = (times: H1bTimes) => `USCIS decided 8 in 10 within that time, its ${dayWords(times.published)} posting says.`;

/** The same answer as a picture to share: a bar for each kind. */
export function h1bPicture(times: H1bTimes): BarsSpec {
  const low = Math.min(...times.rows.map((r) => r.min));
  const high = Math.max(...times.rows.map((r) => r.max));
  return {
    kind: "bars",
    title: "H-1B petition (Form I-129)",
    lead: { value: low === high ? monthsPhrase(high) : `${monthsLabel(low)} to ${monthsPhrase(high)}`, rest: "by what it asks for" },
    rows: times.rows.map((r) => ({ label: r.label, value: r.max, text: rowMonths(r), fill: "orange" })),
    note: saysWhen(times),
  };
}

/**
 * The first screen's answer on the I-129 page, which people open for the H-1B: USCIS's posted time for each thing an
 * H-1B petition asks for, on one scale, each with its last year, then premium processing's own period. The I-129's
 * median covers every kind of petition the form is used for, so it's drawn under this, named as that.
 *
 * Premium's days sit apart from the bars: they're how soon USCIS has to act, and the bars are how long most cases took.
 */
export function H1bAnswer({
  times,
  histories,
  premiumDays,
  premiumHere,
}: {
  times: H1bTimes;
  /** Each row's every posting, [day, months] oldest first, by its place in `times.rows`; empty where it couldn't be read. */
  histories: readonly (readonly [string, number][])[];
  premiumDays: number;
  /** Whether this page holds how often USCIS meets premium's period (#premium-sample). */
  premiumHere: boolean;
}) {
  const longest = Math.max(...times.rows.map((r) => r.max));
  return (
    <div className="object p-4 sm:p-5 lg:col-span-2" data-h1b-answer="">
      <p className="text-base font-semibold leading-snug">
        <KeepWhole>H-1B petition, by what it asks for</KeepWhole>
      </p>{" "}
      <ul className="mt-4 grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-3">
        {times.rows.map((r, i) => {
          const points = [...(histories[i] ?? [])];
          const year = yearChange(points);
          const line = year ? points.filter(([on]) => on >= year.thenOn) : points.slice(-12);
          const trend = year ? monthsVs(year.now, year.then, "a year ago") : undefined;
          return (
            <li key={r.subtype} className="min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 sm:block">
                <p className="text-base leading-snug">
                  <KeepWhole>{r.label}</KeepWhole>
                </p>{" "}
                <p className={`${FIGURE} sm:mt-2 sm:text-4xl`}>
                  {r.min === r.max ? monthsLabel(r.max) : `${monthsLabel(r.min)} to ${monthsLabel(r.max)}`}
                  <span className={`${UNIT} sm:text-lg`}>{r.max === 1 ? " month" : " months"}</span>
                </p>
              </div>{" "}
              <div className="mt-2 h-4 border-2 border-border bg-tint" aria-hidden="true">
                <div className="h-full min-w-1 bg-data-warn" style={{ width: `${(r.max / longest) * 100}%` }} />
              </div>{" "}
              {line.length > 2 || trend ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  {line.length > 2 ? (
                    <Spark
                      values={line.map(([, m]) => m)}
                      tips={line.map(([on, m]) => `${dayWords(on)}\n${monthsPhrase(m)}`)}
                      label={`${r.label}: each posted time`}
                      className={sparkInk(trend?.tone)}
                    />
                  ) : null}{" "}
                  {trend ? <TrendChip trend={trend} /> : null}
                </div>
              ) : null}{" "}
            </li>
          );
        })}
      </ul>{" "}
      <p className="mt-4 text-base leading-relaxed text-soft">
        <KeepWhole>{saysWhen(times)}</KeepWhole>
      </p>{" "}
      <a href="#posted" className={LINK}>
        Every posted time
      </a>{" "}
      <div className="mt-2 border-t-2 border-border pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 sm:justify-start">
          <p className="text-base leading-snug">With premium processing</p>{" "}
          <p className={FIGURE}>
            {premiumDays}
            <span className={UNIT}> business days</span>
          </p>
        </div>{" "}
        <p className="mt-2 text-base leading-relaxed text-soft">USCIS acts by then: an approval, a denial, or a request for evidence.</p>{" "}
        {/* In the page, a plain anchor: a router link to a spot on its own page can miss the first tap. */}
        {premiumHere ? (
          <a href="#premium-sample" className={LINK}>
            How often it does
          </a>
        ) : (
          <IntentLink href="/premium-processing" className={LINK}>
            How premium processing works
          </IntentLink>
        )}
      </div>
    </div>
  );
}
