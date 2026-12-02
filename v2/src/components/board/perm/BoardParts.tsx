import Link from "next/link";
import { ArrowRightIcon, CalendarCheckIcon, CheckCircleIcon, HourglassMediumIcon, TimerIcon } from "@phosphor-icons/react/ssr";
import { Fragment, type ReactNode } from "react";

import { Figure, FigureRow, type FigureTrend } from "@/components/data/FigureRow";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { dayName, soFarLabel, type TodaySoFar } from "@/lib/todaySoFar";
import { easternDay } from "@convex/lib/time";
import { monthDay } from "@convex/lib/months";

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
}

/** Today's figure, and the last whole day under it with a link to its page. */
function todayFigure(reading: TodaySoFar, now: number): { label: string; value: string; note: ReactNode } {
  const last = reading.last;
  const lastLink = last ? (
    <Link href={`/perm-updates/${last.day}`} className="link -my-3 inline-flex min-h-11 items-center">
      {`${dayName(last.day)}: ${formatInt(last.counts.decided)}`}
    </Link>
  ) : null;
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

export function NowStrip({ working, reading, now, waiting, wait }: NowStripProps) {
  const today = reading ? todayFigure(reading, now) : null;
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
            <Link href="#wait" className="link -my-3 inline-flex min-h-11 items-center">
              How long PERM takes
            </Link>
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
      <ul className="flex flex-wrap gap-x-6 gap-y-1">
        {steps.map((s) => (
          <Fragment key={s.href}>
            {" "}
            <li>
              <Link href={s.href} className="link inline-flex min-h-11 items-center gap-1.5 font-semibold">
                {keepWhole(s.label)}
                <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4" />
              </Link>
            </li>
          </Fragment>
        ))}
      </ul>
    </nav>
  );
}
