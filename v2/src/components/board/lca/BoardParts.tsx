import { IntentLink } from "@/components/ui/intent-link";
import {
  CalendarCheckIcon,
  CheckCircleIcon,
  HourglassMediumIcon,
} from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";

import { lastFigure } from "@/components/board/perm/BoardParts";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { SplitBar, type SplitPart } from "@/components/data/FigureVisual";
import { formatInt } from "@/lib/format";
import { lcaTodayText, type LcaDay, type LcaToday } from "@/lib/lcaBoard";
import { isLcaWorkday } from "@/lib/perm";
import { closedLine, dayName } from "@/lib/todaySoFar";

/**
 * The H-1B LCA board's strip of figures (/lca-cases): where DOL is in the line, what it decided today (the morning's
 * batch) with the time of the read and the last whole day, and what's still in process. The PERM and wage request boards'
 * strip in shape (src/components/board/pwd/BoardParts.tsx). Server component.
 */

export interface LcaNowStripProps {
  /** Where DOL is: the filing day it's deciding, with its picture and the words under it. */
  working: { value: string; note: ReactNode; split?: { parts: readonly SplitPart[]; label: string } } | null;
  /** Today's reading (src/lib/lcaBoard.ts). */
  reading: LcaToday | null;
  /** LCAs still in process, and their picture. */
  waiting: { n: number; note: string; split?: { parts: readonly SplitPart[]; label: string } } | null;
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

export function LcaNowStrip({ working, reading, waiting, weekBefore }: LcaNowStripProps) {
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
      ) : null}
    </FigureRow>
  );
}
