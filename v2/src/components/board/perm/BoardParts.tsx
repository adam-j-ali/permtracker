import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon, CalendarCheckIcon, CheckCircleIcon, HourglassMediumIcon, TimerIcon } from "@phosphor-icons/react/ssr";
import { Fragment, type ReactNode } from "react";

import { Spark } from "@/components/data/FigureVisual";
import { Figure, FigureRow, type FigureTrend } from "@/components/data/FigureRow";
import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import { sparkInk } from "@/lib/figureTrend";
import { formatInt } from "@/lib/format";
import { change } from "@/lib/search/compare";
import { changeWords } from "@/lib/step/summary";
import { closedLine, dayName, soFarLabel, type DayTally, type TodaySoFar } from "@/lib/todaySoFar";
import { cn } from "@/lib/utils";
import { easternDay } from "@convex/lib/time";
import { monthDay, weekdayName } from "@convex/lib/months";
import { PendingLink } from "@/components/ui/pending-link";

/**
 * The PERM board's own small parts (/perm-queue): the strip of four figures that opens it, and the row of next steps
 * each section ends on. Server components; the sections themselves live beside this file.
 */

export interface NowStripProps {
  /** Where DOL is: the month and the words under it. Null when neither our check nor DOL's table says. */
  working: { value: string; note: ReactNode; trend?: FigureTrend } | null;
  /** Today's reading (src/lib/db/todaySoFar.ts). */
  reading: TodaySoFar | null;
  now: number;
  /** PERM cases still waiting, by the census, and the day it was read. */
  waiting: { n: number; months: number; on: string | null; trend?: FigureTrend } | null;
  /** The measured wait: "about 9½ months" and the day of the decisions it was read from. */
  wait: { headline: string; on: string } | null;
  /**
   * The step page's strip (src/components/board/step/StepPage.tsx): the last whole day gets its own figure, set
   * beside the same weekday a week before it, counted by the same rule. Null when that day couldn't be counted or DOL
   * didn't work it; left out, the last whole day stays a line under today's figure.
   */
  weekBefore?: DayTally | null;
  /** The newest working days' decisions, oldest first, ending on the last whole day: its small line. */
  recent?: readonly { date: string; n: number }[];
}

/** "up 8% on the Tuesday before (1,120)", by the step pages' change words. */
/** A day's decisions, as both boards' readings tally them. */
interface DayDecided {
  day: string;
  counts: { decided: number };
}

function weekWords(now: number, before: DayDecided): { text: string; dir: FigureTrend["dir"] } {
  const m = { now, before: before.counts.decided, change: change(now, before.counts.decided), rateNow: null, rateBefore: null };
  const day = weekdayName(before.day) ?? "same day";
  return {
    text: `${changeWords(m, true)} on the ${day} before`,
    dir: m.change.direction === "up" ? "up" : m.change.direction === "down" ? "down" : "level",
  };
}

/**
 * The last whole day as its own figure, against the same weekday a week before (the step pages' strip, PERM's and the
 * wage request board's): the day's decisions, the change in words, and a link to the day.
 */
export function lastFigure(
  last: DayDecided | null,
  weekBefore: DayDecided | null,
  link: { href: string; text: string },
  /** Why today has no figure of its own beside this one, on a day DOL is closed. */
  closed: string | null = null,
): { label: string; value: string; note: ReactNode; trend?: FigureTrend } | null {
  if (!last) return null;
  const vs = weekBefore ? weekWords(last.counts.decided, weekBefore) : null;
  return {
    label: `Last full day, ${weekdayName(last.day)?.slice(0, 3) ?? ""} ${monthDay(last.day) ?? last.day}`,
    value: formatInt(last.counts.decided),
    trend: vs ? { text: vs.text, dir: vs.dir, tone: "info" } : undefined,
    note: (
      <>
        {/* The tap area reaches 44px around the words, so a link on two lines keeps its own height. */}
        <IntentLink href={link.href} className="link relative inline-block after:absolute after:inset-x-0 after:-inset-y-3">
          {link.text}
        </IntentLink>
        {closed ? <>{" "}<span className="mt-1 block">{closed}</span></> : null}
      </>
    ),
  };
}

/** Today's figure, and the last whole day under it with a link to its page (left off when the strip has its own). */
function todayFigure(reading: TodaySoFar, now: number, ownLast = false): { label: string; value: string; note: ReactNode } {
  const last = ownLast ? null : reading.last;
  const lastLink = last ? (
    <PendingLink href={`/perm-updates/${last.day}`} className="link -my-3 inline-flex min-h-11 items-center">
      {`${dayName(last.day)}: ${formatInt(last.counts.decided)}`}
    </PendingLink>
  ) : null;
  const closed = closedLine(reading.day, reading.today?.counts.decided ?? 0, now);
  if (closed && last) {
    return {
      label: `Decided ${monthDay(last.day) ?? last.day}`,
      value: formatInt(last.counts.decided),
      note: `${formatInt(last.counts.certified)} certified, ${dayName(last.day)}. ${closed}`,
    };
  }
  if (reading.today) {
    const t = reading.today.counts;
    return {
      label: easternDay(now) === reading.day ? "Decided today" : `Decided ${monthDay(reading.day) ?? reading.day}`,
      value: formatInt(t.decided),
      note: (
        <>
          {`${formatInt(t.certified)} certified. ${soFarLabel(reading, now)}.`}
          {lastLink ? <> {lastLink}</> : null}
        </>
      ),
    };
  }
  return {
    label: last ? `Decided ${monthDay(last.day) ?? last.day}` : "Decided today",
    value: last ? formatInt(last.counts.decided) : "Not read yet",
    note: last ? `${formatInt(last.counts.certified)} certified, ${dayName(last.day)}. Today's first read hasn't run yet.` : "Today's first read hasn't run yet.",
  };
}

export function NowStrip({ working, reading, now, waiting, wait, weekBefore, recent }: NowStripProps) {
  const ownLast = weekBefore !== undefined;
  const closed = reading ? closedLine(reading.day, reading.today?.counts.decided ?? 0, now) : null;
  const last =
    reading?.last && ownLast
      ? lastFigure(
          reading.last,
          weekBefore ?? null,
          {
            href: `/perm-updates/${reading.last.day}`,
            text: `${dayName(reading.last.day)}: ${formatInt(reading.last.counts.certified)} certified`,
          },
          closed,
        )
      : null;
  // On a day DOL is closed the last full day is the figure, and today gets none beside it.
  const today = reading && !(closed && last) ? todayFigure(reading, now, ownLast) : null;
  return (
    <FigureRow id="now" className="scroll-mt-24">
      {working ? (
        <Figure
          kind={["measured", "official"] as const}
          tone="lime"
          label="DOL is working"
          icon={<CalendarCheckIcon weight="bold" className="text-primary-text" />}
          trend={working.trend}
          value={working.value}
          note={working.note}
        />
      ) : null}{" "}
      {today ? (
        <Figure kind="measured" label={today.label} icon={<CheckCircleIcon weight="bold" className="text-primary-text" />} value={today.value} note={today.note} />
      ) : null}{" "}
      {last ? (
        <Figure
          kind="measured"
          label={last.label}
          icon={<CalendarCheckIcon weight="bold" className="text-primary-text" />}
          value={last.value}
          visual={recent && recent.length > 1 ? <Spark values={recent.map((d) => d.n)} label="Decided each working day" tips={recent.map((d) => `${monthDay(d.date)}\n${formatInt(d.n)} decided`)} className={sparkInk(last.trend?.tone)} /> : undefined}
          trend={last.trend}
          note={last.note}
        />
      ) : null}{" "}
      {waiting ? (
        <Figure
          kind="measured"
          label="Still waiting"
          icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
          trend={waiting.trend}
          value={formatInt(waiting.n)}
          note={`PERM cases across ${waiting.months} filing months${waiting.on ? `, by our check on ${monthDay(waiting.on) ?? waiting.on}` : ""}`}
        />
      ) : null}{" "}
      {wait ? (
        <Figure
          kind="measured"
          label={`Cases decided ${monthDay(wait.on) ?? wait.on} waited`}
          icon={<TimerIcon weight="bold" className="text-primary-text" />}
          value={wait.headline.replace(/^about /, "")}
          note={
            <IntentLink href="#wait" className="link -my-3 inline-flex min-h-11 items-center">
              How long PERM takes
            </IntentLink>
          }
        />
      ) : null}
    </FigureRow>
  );
}

/** One next step at a section's foot: the alert that fits what the reader just read, or the step after. */
export interface NextStep {
  href: string;
  label: string;
}

export function SectionNext({ steps, label = "Next steps" }: { steps: readonly NextStep[]; label?: string }) {
  return (
    <nav aria-label={label} className="mt-8">
      {/* Each step is a box, the site's link box (HeroSteps): full width on a phone, side by side from there up. */}
      <ul className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {steps.map((s) => (
          <Fragment key={s.href}>
            {" "}
            <li>
              <IntentLink href={s.href} className={cn(choiceVariants({ on: false }), "h-full w-full gap-2 py-2 font-semibold sm:w-auto")}>
                <span>{keepWhole(s.label)}</span>
                <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
              </IntentLink>
            </li>
          </Fragment>
        ))}
      </ul>
    </nav>
  );
}
