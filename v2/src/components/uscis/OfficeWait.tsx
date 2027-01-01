"use client";

import { useId, useState, type ReactNode } from "react";
import { BankIcon, UsersIcon } from "@phosphor-icons/react";

import { ChartTips } from "@/components/data/ChartTips";
import { TrendChip } from "@/components/data/FigureRow";
import { RingChart, RingFigure } from "@/components/data/RingChart";
import { FinePrint } from "@/components/data/FinePrint";
import { ChoiceBox } from "@/components/ui/time-frame";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { useEasternToday } from "@/hooks/useEasternToday";
import { formatInt } from "@/lib/format";
import { filingMonths, inMonths, lineEnd, placeOnLine, waitFigure, waitSentence, waitWords, type OfficeWait } from "@/lib/officeWait";
import { HOW_SURE, waitSentences } from "@/lib/stepTimes";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { cn } from "@/lib/utils";
import { longDate, monthWords } from "@convex/lib/months";

/** Months between two labels under the line: the first that keeps to MOST_TICKS, so no two touch on a 320px phone. */
const TICK_STEPS = [3, 6, 12, 24, 48] as const;
const MOST_TICKS = 4;

/** Where a flag stands over or under the line: hung inward near an end, so it never runs off a phone's card. */
const hang = (at: number): string => (at < 22 ? "translate-x-0 text-left" : at > 78 ? "-translate-x-full text-right" : "-translate-x-1/2 text-center");

/** One of the line's two marks: whose figure it is, and what's done by then. */
function Flag({ at, under = false, icon, figure, words }: { at: number; under?: boolean; icon: ReactNode; figure: string; words: string }) {
  return (
    <div className={cn("absolute leading-tight", under ? "top-0 pt-3" : "bottom-0 pb-3", hang(at))} style={{ left: `${at}%` }}>
      <span aria-hidden="true" className={cn("absolute h-3 w-0.5 bg-foreground", under ? "top-0" : "bottom-0", at < 22 ? "left-0" : at > 78 ? "right-0" : "left-1/2")} />
      <span className="block whitespace-nowrap font-heading text-lg font-bold">{figure}</span>{" "}
      <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm text-soft">
        {icon} {words}
      </span>
    </div>
  );
}

/** The whole wait as one line from the day of filing: people's half in green, on to USCIS's 8 in 10 in yellow, then the long tail. */
export function WaitLine({
  wait,
  waited,
  halfFrom = "people",
  mostWords = "8 in 10, says USCIS",
  halfFigure,
}: {
  wait: OfficeWait;
  waited: number | null;
  /** Whose the half-way mark is: people who posted their dates, or USCIS's own quarterly figure. */
  halfFrom?: "people" | "uscis";
  mostWords?: string;
  /** The half-way figure as the card above says it, so the two can't differ by rounding. */
  halfFigure?: string;
}) {
  const { people, posted } = wait;
  const end = lineEnd(wait);
  const at = (months: number) => Math.min(100, (months / end) * 100);
  const halfSaid = halfFigure ?? (people ? waitWords(people.median) : "");
  const half = people ? at(inMonths(people.median)) : 0;
  const most = posted ? at(posted.months) : people ? at(inMonths(people.p75 ?? people.median)) : 0;
  const step = TICK_STEPS.find((months) => end / months <= MOST_TICKS) ?? TICK_STEPS.at(-1)!;
  const ticks = Array.from({ length: Math.floor(end / step) + 1 }, (_, i) => i * step);
  const label = [
    people ? (halfFrom === "uscis" ? `USCIS decided half within ${halfSaid}` : `Half of the people who posted were done in ${waitWords(people.median)}`) : null,
    posted ? `USCIS decides 8 in 10 within ${monthsPhrase(posted.months)}` : null,
  ]
    .filter(Boolean)
    .join(". ");
  return (
    <ChartTips label={`The wait from the day of filing. ${label}.`} className="mt-5">
      <div>
        {people ? (
          <div className="relative h-16">
            <Flag at={half} icon={halfFrom === "uscis" ? <BankIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" /> : <UsersIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />} figure={halfSaid} words="half were done" />
          </div>
        ) : null}{" "}
        <div className="relative h-9 border-2 border-foreground bg-card text-input sm:h-10">
          <span aria-hidden="true" className="absolute inset-y-0 right-0 bg-hatch opacity-50" style={{ left: `${most}%` }} data-tip={`After ${waitWords((most / 100) * end * 30.44)}\nStill waiting: fewer people`} />
          <span aria-hidden="true" className="absolute inset-y-0 left-0 border-r-2 border-foreground bg-chart-yellow" style={{ width: `${most}%` }} data-tip={posted ? `Within ${monthsPhrase(posted.months)}\nUSCIS decides 8 in 10` : undefined} />
          {people && half < most ? (
            <span aria-hidden="true" className="absolute inset-y-0 left-0 border-r-2 border-foreground bg-chart-green" style={{ width: `${half}%` }} data-tip={halfFrom === "uscis" ? `Within ${halfSaid}\nUSCIS decided half` : `Within ${waitWords(people.median)}\nHalf of ${formatInt(people.n)} people were done`} />
          ) : null}
          {waited !== null ? (
            <span className="absolute -inset-y-1.5 flex w-1.5 -translate-x-1/2 items-center justify-center bg-primary ring-2 ring-foreground" style={{ left: `${at(waited)}%` }}>
              <span className="absolute whitespace-nowrap border-2 border-foreground bg-primary px-2 py-0.5 text-sm font-bold text-primary-foreground">You</span>
            </span>
          ) : null}
        </div>{" "}
        <div aria-hidden="true" className="relative h-6 font-mono text-sm text-muted-foreground">
          {ticks.map((t) => (
            <span key={t} className={cn("absolute top-1 whitespace-nowrap", t === 0 ? "" : at(t) > 90 ? "-translate-x-full" : "-translate-x-1/2")} style={{ left: `${at(t)}%` }}>
              {`${t === 0 ? "Filed" : `${t}${t === ticks.at(-1) ? " mo" : ""}`} `}
            </span>
          ))}
        </div>{" "}
        {posted ? (
          <div className="relative h-16">
            <Flag under at={most} icon={<BankIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />} figure={monthsPhrase(posted.months)} words={mostWords} />
          </div>
        ) : null}
      </div>
    </ChartTips>
  );
}

/** Who the people's figure counts, and who it can't: the finished against the still waiting, as a ring. */
function WhoIsCounted({ people }: { people: NonNullable<OfficeWait["people"]> }) {
  const { waiting } = waitSentences(people, waitWords);
  return (
    <aside aria-label="Who's in this figure" className="bg-soft-info p-4 sm:p-5 lg:self-start">
      <p className="font-heading text-lg font-bold">Who&apos;s in this?</p>{" "}
      {people.open ? (
        <>
          <RingChart
            className="mt-3 lg:grid-cols-1 lg:gap-4"
            label={`${formatInt(people.n)} finished, ${formatInt(people.open)} still waiting`}
            parts={[
              { key: "done", label: "Got it", value: people.n, color: "var(--chart-green)" },
              { key: "open", label: "Still waiting", value: people.open, color: "var(--chart-yellow)" },
            ]}
          >
            <RingFigure figure={formatInt(people.n + people.open)} words="people" />
          </RingChart>{" "}
          <p className="mt-3 text-base leading-relaxed">
            <KeepWhole>{`The ${waitWords(people.median)} counts only the ${formatInt(people.n)} who got it. ${waiting}`}</KeepWhole>
          </p>
        </>
      ) : (
        <p className="mt-2 text-base leading-relaxed">
          <KeepWhole>{`${formatInt(people.n)} people who posted their dates and got it in the last ${people.windowDays && people.windowDays <= 183 ? 6 : 12} months.`}</KeepWhole>
        </p>
      )}{" "}
      <FinePrint summary="How sure is this?" className="mt-2">
        <p>
          <KeepWhole>{HOW_SURE}</KeepWhole>
        </p>
      </FinePrint>
    </aside>
  );
}

/**
 * An office's answer: the wait in one figure, what each end of it is, the whole of it as one line, and the reader's own
 * filing month placed on it. The month stays in the browser.
 */
export function OfficeWaitAnswer({ wait, asked, had }: { wait: OfficeWait; /** What the figure measures: "From filing to a green card through family". */ asked: string; /** What the people who finished had: "their green card". */ had: string }) {
  const today = useEasternToday();
  const [month, setMonth] = useState("");
  const said = useId();
  const figure = waitFigure(wait);
  if (!figure) return null;
  const { people, posted } = wait;
  const mine = month && today ? placeOnLine(wait, month, today) : null;
  return (
    <div className="object p-4 sm:p-6">
      <div className={cn("grid grid-cols-1 gap-6 [&>*]:min-w-0", people && "lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-8")}>
        <div>
          <p className="text-base font-semibold text-soft">{keepWhole(asked)}</p>{" "}
          <p className="mt-1 font-heading text-7xl font-bold leading-none">{figure}</p>{" "}
          <p className="mt-3 max-w-2xl text-lg leading-snug" data-answer="">
            <KeepWhole>{waitSentence(wait, had) ?? ""}</KeepWhole>
          </p>{" "}
          <WaitLine wait={wait} waited={mine?.waited ?? null} />{" "}
          <div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-3 [&>*]:min-w-0">
            <ChoiceBox label="When did you file?" value={month} onChange={setMonth}>
              <option value="">Pick the month </option>
              {(today ? filingMonths(today) : []).map((m) => (
                <option key={m} value={m}>{`${monthWords(m)} `}</option>
              ))}
            </ChoiceBox>{" "}
            <p id={said} role="status" className={cn("max-w-md flex-1 basis-64 text-base", mine && "border-l-4 border-primary pl-3 font-semibold")}>
              {mine ? <KeepWhole>{mine.words}</KeepWhole> : null}
            </p>
          </div>{" "}
          {posted ? (
            <div className="mt-4 text-sm text-soft">
              {posted.yearAgo !== null && posted.yearAgo !== posted.months ? (
                <TrendChip
                  className="mb-1.5"
                  trend={{
                    dir: posted.months > posted.yearAgo ? "up" : "down",
                    tone: posted.months > posted.yearAgo ? "bad" : "good",
                    text: `USCIS's time here was ${monthsPhrase(posted.yearAgo)} a year ago`,
                  }}
                />
              ) : null}{" "}
              <p>
                <KeepWhole>
                  {`USCIS's posted time, ${longDate(posted.on)}, ${posted.everyOffice ? "one for every field office together" : "for this office"}.${people ? " The rest is from people's own posts." : ""}`}
                </KeepWhole>
              </p>
            </div>
          ) : null}
        </div>{" "}
        {people ? <WhoIsCounted people={people} /> : null}
      </div>
    </div>
  );
}
