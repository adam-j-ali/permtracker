"use client";

import { Fragment, useState, type ReactNode } from "react";

import { LineChart } from "@/components/numbers/LineChart";
import { ChoiceRow } from "@/components/ui/choice-row";
import { PhonePart } from "@/components/ui/phone-part";
import type { Compared } from "@/lib/admin/growth";
import type { GoogleSearch, SearchDay, SearchMove } from "@/lib/admin/googleSearch";
import { formatMonthDay } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { Change } from "./Change";
import { Part } from "./Part";
import { changeWords } from "./words";

type Count = "clicks" | "shown";
const COUNTS: ReadonlyArray<{ value: Count; label: string }> = [
  { value: "clicks", label: "Clicks" },
  { value: "shown", label: "Showings" },
];

/** One figure over the change from the period before it. */
function Figure({ title, figure, of, than = "the 7 days", children }: { title: string; figure: Compared; of?: string; than?: string; children?: ReactNode }) {
  const change = changeWords(figure, than, "before");
  return (
    <div>
      <p className="text-base font-bold">{title}</p>{" "}
      <p className="font-heading text-4xl font-bold tabular-nums">
        {formatInt(figure.now)}
        {of ? <span className="font-sans text-base font-normal text-muted-foreground">{` ${of}`}</span> : null}
      </p>{" "}
      {children ?? <Change words={change.words} direction={change.direction} className="text-base" />}
    </div>
  );
}

function Moves({ title, rows, up }: { title: string; rows: readonly SearchMove[]; up: boolean }) {
  return (
    <div>
      <h4 className="text-base font-bold">{title}</h4>{" "}
      {rows.length === 0 ? (
        <p className="mt-1 text-base text-muted-foreground">None this week.</p>
      ) : (
        <ul className="mt-1 divide-y-2 divide-border">
          {rows.map((m) => (
            <Fragment key={m.query}>
              {" "}
              <li className="py-2 text-base">
                <span className="line-clamp-2 font-semibold [overflow-wrap:anywhere]">{m.query}</span>{" "}
                <span className="flex flex-wrap items-center gap-x-3 text-sm">
                  <Change words={`${m.from.toFixed(1)} to ${m.to.toFixed(1)}`} direction={up ? "up" : "down"} className="font-semibold tabular-nums" />{" "}
                  <span className="text-muted-foreground">{`shown ${formatInt(m.shown)} times`}</span>
                </span>
              </li>
            </Fragment>
          ))}
        </ul>
      )}
    </div>
  );
}

function Week({ week }: { week: NonNullable<GoogleSearch["week"]> }) {
  const [count, setCount] = useState<Count>("clicks");
  const noun = count === "clicks" ? "clicks" : "showings";
  const { answers } = week;
  const sides: Array<{ title: string; figures: { clicks: Compared; shown: Compared }; days: SearchDay[]; note?: string }> = [
    { title: "Searches for our name", figures: week.ours, days: week.oursByDay },
    { title: "Every other search", figures: week.rest, days: week.restByDay },
    ...(answers
      ? [{ title: "Google's AI answers", figures: answers, days: answers.byDay, note: `${formatShareOf(answers.clicks.now, answers.allClicks)} of all our clicks from Google, for our name or not.` }]
      : []),
  ];
  return (
    <>
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 [&>*]:min-w-0 lg:grid-cols-2">
        {sides.map((s) => (
          <Fragment key={s.title}>
            {" "}
            <div>
              <h3 className="text-lg font-bold">{s.title}</h3>{" "}
              {s.note ? <p className="text-sm text-muted-foreground">{s.note}</p> : null}{" "}
              <div className="mt-2 grid grid-cols-2 gap-4">
                <Figure title="Clicks" figure={s.figures.clicks} />{" "}
                <Figure title="Showings" figure={s.figures.shown} />
              </div>
            </div>
          </Fragment>
        ))}
      </div>{" "}
      <ChoiceRow label="What the lines count" hideLabel options={COUNTS} value={count} onChange={setCount} className="mt-6" />{" "}
      <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-5 [&>*]:min-w-0 lg:grid-cols-2">
        {sides.map((s) => (
          <Fragment key={s.title}>
            {" "}
            <div>
              <h4 className="text-base font-bold">{`${s.title}, ${noun} a day`}</h4>{" "}
              {s.days.length < 2 ? (
                <p className="mt-2 text-base text-muted-foreground">Waiting for a second day to draw.</p>
              ) : (
                <LineChart
                  className="mt-2"
                  points={s.days.map((d) => ({ date: d.day, value: d[count] }))}
                  label={`${s.title}: ${noun} by day`}
                  noun={noun}
                />
              )}
            </div>
          </Fragment>
        ))}
      </div>{" "}
      {answers && answers.pages.length > 0 ? (
        <PhonePart title="Pages the AI answers send people to" className="mt-5">
          <ul className="divide-y-2 divide-border max-sm:pb-3">
            {answers.pages.map((p) => {
              const change = changeWords(p.clicks, "the 7 days", "before");
              return (
                <Fragment key={p.path}>
                  {" "}
                  <li className="flex flex-wrap items-center justify-between gap-x-3 py-2 text-base">
                    <a href={p.path} className="link inline-flex min-h-11 items-center font-semibold [overflow-wrap:anywhere]">
                      {p.path}
                    </a>{" "}
                    <span className="flex flex-wrap items-center gap-x-3 text-sm tabular-nums">
                      <b>{`${formatInt(p.clicks.now)} clicks`}</b> <Change words={change.words} direction={change.direction} />
                    </span>
                  </li>
                </Fragment>
              );
            })}
          </ul>
        </PhonePart>
      ) : null}{" "}
      <h3 className="mt-8 text-lg font-bold">Where we rank</h3>{" "}
      <p className="text-sm text-muted-foreground">Searches shown at least 10 times in the week, by our average place in it.</p>{" "}
      <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-5 [&>*]:min-w-0 sm:grid-cols-2">
        <Figure title="Place 1 to 3" figure={week.topThree} of="searches" />{" "}
        <Figure title="Place 4 to 10" figure={week.restOfPageOne} of="searches" />
      </div>{" "}
      <PhonePart title="The searches that moved most" className="mt-5">
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 max-sm:pb-3 [&>*]:min-w-0 sm:grid-cols-2">
          <Moves title="Climbed most" rows={week.up} up />{" "}
          <Moves title="Fell most" rows={week.down} up={false} />
        </div>
      </PhonePart>
    </>
  );
}

/** How people find the site through Google and AI answers: the week's searches, our places in them, and who links here. */
export function GooglePart({ search }: { search: GoogleSearch }) {
  const { week, ai, links } = search;
  if (!week && !ai && !links) return null;
  const linkChange = links?.before ? changeWords({ now: links.sites, before: links.before.sites }, "on", formatMonthDay(links.before.day) ?? "") : null;
  return (
    <Part
      id="google-h"
      title="Found on Google and in AI answers"
      note={
        week
          ? `The 7 days to ${formatMonthDay(week.end)}, against the 7 before. Google leaves out rare searches, so the two sides come to less than all our clicks and showings.`
          : undefined
      }
    >
      {week ? <Week week={week} /> : <p className="text-base text-muted-foreground">Waiting for the next nightly read of Google&apos;s searches.</p>}{" "}
      {ai || links ? (
        <div className="mt-8 grid grid-cols-1 gap-x-8 gap-y-5 border-t-2 border-border pt-5 [&>*]:min-w-0 sm:grid-cols-3">
          {ai ? (
            <Figure title="AI answers that link to us" figure={ai.linked} of={`of ${ai.asked} questions`} than="the check">
              {ai.linked.before === null ? <p className="text-sm text-muted-foreground">{`Asked ${formatMonthDay(ai.day)}. The next check compares.`}</p> : undefined}
            </Figure>
          ) : null}{" "}
          {ai?.named ? (
            <Figure title="AI answers that name us" figure={ai.named} of={`of ${ai.asked} questions`} than="the check">
              {ai.named.before === null ? <p className="text-sm text-muted-foreground">{`Asked ${formatMonthDay(ai.day)}. The next check compares.`}</p> : undefined}
            </Figure>
          ) : ai ? (
            <div>
              <p className="text-base font-bold">AI answers that name us</p>{" "}
              <p className="text-base text-muted-foreground">Counted from the next Monday check.</p>
            </div>
          ) : null}{" "}
          {links ? (
            <Figure title="Sites that link to us" figure={{ now: links.sites, before: links.before?.sites ?? null }}>
              {linkChange ? (
                <Change words={linkChange.words} direction={linkChange.direction} className="text-base" />
              ) : (
                <p className="text-sm text-muted-foreground">{`Read ${formatMonthDay(links.day)}.`}</p>
              )}
            </Figure>
          ) : null}
        </div>
      ) : null}
    </Part>
  );
}
