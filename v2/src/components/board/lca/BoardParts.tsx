import { IntentLink } from "@/components/ui/intent-link";
import {
  CalendarCheckIcon,
  CalendarPlusIcon,
  CheckCircleIcon,
  FileTextIcon,
  HourglassMediumIcon,
  TimerIcon,
} from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { lastFigure } from "@/components/board/perm/BoardParts";
import { Figure, FigureRow, type FigureTrend } from "@/components/data/FigureRow";
import { Spark, SplitBar, type SplitPart } from "@/components/data/FigureVisual";
import { sparkInk } from "@/lib/figureTrend";
import { formatInt } from "@/lib/format";
import { lcaTodayText, type LcaDay, type LcaToday } from "@/lib/lcaBoard";
import { isLcaWorkday } from "@/lib/perm";
import { closedLine, dayName } from "@/lib/todaySoFar";
import { monthDay } from "@convex/lib/months";

/**
 * The H-1B LCA board's strip of figures (/lca-cases): where DOL is in the line, what it decided today (the morning's
 * batch) with the time of the read and the last whole day, what's still in process, how long the LCAs it just
 * certified waited, how many were filed in the last whole month, and what DOL's published files hold. The PERM and
 * wage request boards' strip in shape (src/components/board/pwd/BoardParts.tsx). Server component.
 */

export interface LcaNowStripProps {
  /** Where DOL is: the filing day it's deciding, with its picture and the words under it. */
  working: { value: string; note: ReactNode; split?: { parts: readonly SplitPart[]; label: string } } | null;
  /** Today's reading (src/lib/lcaBoard.ts). */
  reading: LcaToday | null;
  /** LCAs still in process, and their picture. */
  waiting: { n: number; note: string; split?: { parts: readonly SplitPart[]; label: string } } | null;
  /** How long the LCAs DOL certified on its newest day waited: DOL working days, and that day. */
  wait: { workdays: number; on: string } | null;
  /** The last whole month's filings against the eleven before (src/lib/figureVisuals.ts, filedLastMonth). */
  filed: { label: string; value: string; spark: readonly number[]; sparkTips: readonly string[]; trend?: FigureTrend } | null;
  /** DOL's published files: the LCAs they hold and the day they run through. */
  file: { rows: number; through: string | null } | null;
  /**
   * The step page's strip (src/components/board/step/StepPage.tsx): the last full day gets its own figure, set beside
   * the same weekday a week before (src/lib/step/lcaRecords.ts). Null when DOL didn't work that day; left out, the last
   * full day stays a line under today's figure.
   */
  weekBefore?: LcaDay | null;
}

/** An LCA day as the boards' last-full-day figure reads it. */
const decidedOf = (d: LcaDay) => ({ day: d.date, counts: { decided: d.total } });

const ICON = "text-primary-text";

export function LcaNowStrip({ working, reading, waiting, wait, filed, file, weekBefore }: LcaNowStripProps) {
  const ownLast = weekBefore !== undefined;
  const closed = reading ? closedLine(reading.day, reading.today?.total ?? 0, reading.now, isLcaWorkday) : null;
  // Before today's batch is read, today's figure already shows the last full day: it gets no second figure.
  const last =
    ownLast && reading?.last && reading.today
      ? lastFigure(
          decidedOf(reading.last),
          weekBefore ? decidedOf(weekBefore) : null,
          { href: "#days", text: `${dayName(reading.last.date)}: ${formatInt(reading.last.certified)} certified` },
          closed,
        )
      : null;
  // On a day DOL is closed the last full day is the figure, and today gets none beside it.
  const text = reading && !(closed && last) ? lcaTodayText(reading) : null;
  const today = text && ownLast ? { ...text, last: null } : text;
  return (
    <FigureRow id="now" className="scroll-mt-24">
      {working ? (
        <Figure
          kind="measured"
          tone="lime"
          label="DOL is deciding LCAs filed on"
          // Ink on the lime card: the green icon the paper cards carry vanishes on lime in the dark theme.
          icon={<CalendarCheckIcon weight="bold" className="text-primary-foreground" />}
          value={working.value}
          visual={working.split ? <SplitBar parts={working.split.parts} label={working.split.label} /> : undefined}
          note={working.note}
        />
      ) : null}{" "}
      {today ? (
        <Figure
          kind="measured"
          label={today.label}
          icon={<CheckCircleIcon weight="bold" className={ICON} />}
          value={today.value}
          note={
            <>
              {today.note}
              {today.last ? (
                <>
                  {" "}
                  <IntentLink href="#days" className="link -my-3 inline-flex min-h-11 items-center">
                    {today.last}
                  </IntentLink>
                </>
              ) : null}
            </>
          }
        />
      ) : null}{" "}
      {last ? (
        <Figure
          kind="measured"
          label={last.label}
          icon={<CalendarCheckIcon weight="bold" className={ICON} />}
          value={last.value}
          trend={last.trend}
          note={last.note}
        />
      ) : null}{" "}
      {waiting ? (
        <Figure
          kind="measured"
          label="Waiting at DOL now"
          icon={<HourglassMediumIcon weight="bold" className={ICON} />}
          value={formatInt(waiting.n)}
          visual={waiting.split ? <SplitBar parts={waiting.split.parts} label={waiting.split.label} /> : undefined}
          note={waiting.note}
        />
      ) : null}{" "}
      {wait ? (
        <Figure
          kind="measured"
          label={`LCAs certified ${monthDay(wait.on) ?? wait.on} waited`}
          icon={<TimerIcon weight="bold" className={ICON} />}
          value={`${wait.workdays} working ${wait.workdays === 1 ? "day" : "days"}`}
          note={
            <IntentLink href="#wait" className="link -my-3 inline-flex min-h-11 items-center">
              How long LCAs take
            </IntentLink>
          }
        />
      ) : null}{" "}
      {filed ? (
        <Figure
          kind="measured"
          label={filed.label}
          icon={<CalendarPlusIcon weight="bold" className={ICON} />}
          value={filed.value}
          trend={filed.trend}
          visual={filed.spark.length > 1 ? <Spark values={filed.spark} label="Filed each month" tips={filed.sparkTips} className={sparkInk(filed.trend?.tone)} /> : undefined}
          note="By the month filed"
        />
      ) : null}{" "}
      {file ? (
        <Figure
          kind="measured"
          label="Decided, with the wage offered"
          icon={<FileTextIcon weight="bold" className={ICON} />}
          value={formatInt(file.rows)}
          note={file.through ? `In DOL's published files, through ${file.through}` : "In DOL's published files"}
        />
      ) : null}
    </FigureRow>
  );
}
